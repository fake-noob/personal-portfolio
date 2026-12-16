import * as THREE from 'three'
import type { EdgeDef, NetworkGraph, NetworkNodeDef } from './networkData'

/**
 * Wires as real geometry — GPU-driven comets.
 *
 * WebGL's native `lineWidth` is stuck at 1px on almost every platform, so the
 * old straight `lineSegments` field read as a flat wireframe. Every edge is a
 * quadratic Bézier tube (bulging up and toward the viewer) merged into ONE
 * non-indexed geometry — a single additive draw call with genuine thickness
 * and a taper toward the head.
 *
 * The geometry carries only STATIC attributes:
 *   position — vertex xyz
 *   aColor   — the edge's base rgb (un-multiplied; intensity lives in shader)
 *   aT       — 0..1 along the edge (0 at the output head, 1 at prerequisite)
 *   aEdge    — edge index, so the shader can look up its per-edge state
 *   aStart   — boot reveal start for that edge's column (source col × 0.18)
 *
 * Per-edge selection state (lit flag + hop depth from `traverse()`) is passed
 * through a tiny DataTexture built ONLY when the traversal changes — nothing
 * is rewritten per frame on the CPU. The travelling comets, ambient drift and
 * rest/lit intensities are all computed in the fragment shader (see
 * NeuralNetwork's EdgeField), replacing the old per-frame colour-buffer loop.
 *
 * REACTIVITY
 *   `getWires(graph)` rebuilds only when the graph's structure changes. The
 *   cache key is a numeric hash over node ids/positions and edge endpoints, so
 *   an unrelated store edit (a certification, a profile tweak) costs nothing,
 *   and editing wiring or skills produces fresh tube geometry — the previous
 *   buffer is disposed so repeated rebuilds do not leak GPU memory.
 */

const SEGMENTS = 14
const SIDES = 4

/** Resting / lit wire brightness levels consumed by the shader. */
export const REST = 0.16
export const LIT = 2.45

export interface WireField {
  /** structural key this field was built from */
  key: number
  geometry: THREE.BufferGeometry
  /** number of edges encoded in the geometry */
  edgeCount: number
  /** flat rgb per edge (handy for debugging / parity checks) */
  edgeRgb: Float32Array
}

const _a = new THREE.Vector3()
const _ctrl = new THREE.Vector3()
const _p = new THREE.Vector3()
const _tangent = new THREE.Vector3()
const _n1 = new THREE.Vector3()
const _n2 = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)

/**
 * Structural signature of a wire field: node ids + quantised positions + edge
 * endpoints + colours. Two graphs with the same key produce identical geometry.
 */
export function wireSignature(
  nodes: NetworkNodeDef[],
  edges: EdgeDef[],
): number {
  let h = 2166136261 // FNV-1a
  const mixNum = (n: number) => {
    h ^= Math.round(n * 1000) | 0
    h = Math.imul(h, 16777619)
  }
  const mixStr = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
  }

  mixNum(nodes.length)
  for (const n of nodes) {
    mixStr(n.id)
    mixNum(n.pos.x)
    mixNum(n.pos.y)
    mixNum(n.pos.z)
  }
  mixNum(edges.length)
  for (const e of edges) {
    mixStr(e.from)
    mixStr(e.to)
    mixNum(e.color.r)
    mixNum(e.color.g)
    mixNum(e.color.b)
  }
  return h >>> 0
}

/** Build the merged tube geometry for an arbitrary node/edge set. */
export function buildWiresGeometry(
  nodes: NetworkNodeDef[],
  edges: EdgeDef[],
): WireField {
  const positions: number[] = []
  const colors: number[] = []
  const ts: number[] = []
  const edgeIds: number[] = []
  const starts: number[] = []
  const edgeRgb = new Float32Array(edges.length * 3)
  const rings: THREE.Vector3[][] = []

  // Source column per node — drives the boot reveal ("wires draw in with
  // their columns").
  const colOf = new Map<string, number>()
  for (const n of nodes) colOf.set(n.id, n.col)

  edges.forEach((edge, ei) => {
    const len = edge.a.distanceTo(edge.b)
    const startCol = colOf.get(edge.from) ?? 0
    const aStart = startCol * 0.18

    // Control point: halfway, lifted and pushed forward so the wires arc out
    // of the slab instead of cutting straight through it.
    _ctrl.copy(edge.a).add(edge.b).multiplyScalar(0.5)
    _ctrl.y += 0.14 * len
    _ctrl.z += 0.2 * len

    rings.length = 0
    for (let i = 0; i <= SEGMENTS; i++) {
      const t = i / SEGMENTS
      const it = 1 - t
      _p.set(
        it * it * edge.a.x + 2 * it * t * _ctrl.x + t * t * edge.b.x,
        it * it * edge.a.y + 2 * it * t * _ctrl.y + t * t * edge.b.y,
        it * it * edge.a.z + 2 * it * t * _ctrl.z + t * t * edge.b.z,
      )

      // derivative of the quadratic
      _tangent
        .set(
          2 * it * (_ctrl.x - edge.a.x) + 2 * t * (edge.b.x - _ctrl.x),
          2 * it * (_ctrl.y - edge.a.y) + 2 * t * (edge.b.y - _ctrl.y),
          2 * it * (_ctrl.z - edge.a.z) + 2 * t * (edge.b.z - _ctrl.z),
        )
        .normalize()

      _n1.crossVectors(_tangent, _up)
      if (_n1.lengthSq() < 1e-6) _n1.set(1, 0, 0)
      _n1.normalize()
      _n2.crossVectors(_tangent, _n1).normalize()

      // taper: fat at the output head, fine at the prerequisite
      const r = 0.013 + 0.024 * it
      const ring: THREE.Vector3[] = []
      for (let s = 0; s < SIDES; s++) {
        const ang = (s / SIDES) * Math.PI * 2
        const cos = Math.cos(ang) * r
        const sin = Math.sin(ang) * r
        ring.push(
          new THREE.Vector3(
            _p.x + _n1.x * cos + _n2.x * sin,
            _p.y + _n1.y * cos + _n2.y * sin,
            _p.z + _n1.z * cos + _n2.z * sin,
          ),
        )
      }
      rings.push(ring)
    }

    const c = edge.color
    edgeRgb[ei * 3] = c.r
    edgeRgb[ei * 3 + 1] = c.g
    edgeRgb[ei * 3 + 2] = c.b

    const pushVert = (v: THREE.Vector3, t: number) => {
      positions.push(v.x, v.y, v.z)
      colors.push(c.r, c.g, c.b)
      ts.push(t)
      edgeIds.push(ei)
      starts.push(aStart)
    }

    for (let i = 0; i < SEGMENTS; i++) {
      const t0 = i / SEGMENTS
      const t1 = (i + 1) / SEGMENTS
      for (let s = 0; s < SIDES; s++) {
        const s2 = (s + 1) % SIDES
        const a1 = rings[i][s]
        const a2 = rings[i][s2]
        const b1 = rings[i + 1][s]
        const b2 = rings[i + 1][s2]
        // triangle 1: a1, b1, a2
        pushVert(a1, t0)
        pushVert(b1, t1)
        pushVert(a2, t0)
        // triangle 2: a2, b1, b2
        pushVert(a2, t0)
        pushVert(b1, t1)
        pushVert(b2, t1)
      }
    }
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('aT', new THREE.Float32BufferAttribute(ts, 1))
  geometry.setAttribute('aEdge', new THREE.Float32BufferAttribute(edgeIds, 1))
  geometry.setAttribute('aStart', new THREE.Float32BufferAttribute(starts, 1))
  geometry.computeBoundingSphere()

  return {
    key: wireSignature(nodes, edges),
    geometry,
    edgeCount: edges.length,
    edgeRgb,
  }
}

let cached: WireField | null = null

/** Cached wire field for the current graph — rebuilds only on structural change. */
export function getWires(graph: NetworkGraph): WireField {
  const key = wireSignature(graph.nodeDefs, graph.edges)
  if (cached && cached.key === key) return cached
  const previous = cached
  cached = buildWiresGeometry(graph.nodeDefs, graph.edges)
  // Free the replaced buffers, but not inside the current frame — the mesh
  // still renders the old geometry until React re-renders it a tick later.
  if (previous) setTimeout(() => previous.geometry.dispose(), 1000)
  return cached
}

/** Drop the cache (used when the whole graph is rebuilt). */
export function clearWiresCache(): void {
  cached?.geometry.dispose()
  cached = null
}
