/**
 * Deterministic 3D force-directed layout for the constellation graph.
 *
 * Inputs are the graph's nodes (kind = 0 skills · 1 coursework · 2 experiences
 * · 3 projects) and its real wiring edges. There are no column X constants and
 * no "one Y row per head" rule any more:
 *
 *   - springs pull connected nodes to a rest length
 *   - repulsion pushes every pair of nodes apart
 *   - weak gravity pulls the whole graph to the origin
 *   - weak per-kind bias keeps projects / roles toward the outer shell and
 *     heavily-used skills (hubs) toward the core
 *   - seeded PRNG initial positions make a cold layout deterministic
 *   - a minimum-separation pass keeps every pair of output heads apart in 3D
 *     and in the screen plane (XY)
 *
 * Run ~300 iterations synchronously (~70–90 ms for 86 nodes — well under the
 * 400 ms budget) and cache the result keyed by the graph signature in memory
 * and sessionStorage. When a rebuild adds nodes, the existing nodes are held
 * at their cached positions and only the new nodes relax locally, so existing
 * nodes do not move (HANDOFF open item #10).
 */

export type Vec3 = [number, number, number]

export interface ForceNode {
  id: string
  /** 0 skills · 1 coursework · 2 experiences · 3 projects */
  kind: number
  output: boolean
  /** number of outputs that depend on this node (hub weight) */
  hub: number
}

export interface ForceEdge {
  from: string
  to: string
}

export interface ForceLayoutResult {
  positions: Record<string, Vec3>
  ms: number
  cached: boolean
  incremental: boolean
  iterations: number
}

const LAYOUT_VERSION = 3
const STORAGE_PREFIX = `ahzam_force_layout_v${LAYOUT_VERSION}:`
const ITERATIONS = 300
const LOCAL_ITERATIONS = 140
const GRAPH_SEED = 0x9e3779b9

// Tuned for the 86-node / 67-edge seed graph: the constellation fits inside
// ~8 units of radius, outputs sit on the outer shell, hubs sit near the core.
const REPULSION = 0.8
const SPRING = 0.08
const SPRING_REST = 2.5
const GRAVITY = 0.115
const SHELL_BIAS = 0.28
const MAX_STEP = 0.55
const OUTPUT_MIN_SEP = 4.2
// Screen-plane (XY) separation: the default camera looks down -Z, so two
// heads that differ only in depth would still overlap on a narrow phone.
const OUTPUT_MIN_SEP_XY = 3.4
const NODE_MIN_SEP = 0.7
const TARGET_ROLE_RADIUS = 8.0
const TARGET_PROJECT_RADIUS = 9.2
const CORE_BASE = 5.6

const memo = new Map<string, Record<string, Vec3>>()
let last: { signature: string; positions: Record<string, Vec3> } | null = null

function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function round(v: number): number {
  return Math.round(v * 1000) / 1000
}

function serialize(positions: Record<string, Vec3>): Record<string, Vec3> {
  const out: Record<string, Vec3> = {}
  for (const [id, p] of Object.entries(positions)) {
    out[id] = [round(p[0]), round(p[1]), round(p[2])]
  }
  return out
}

function clonePositions(p: Record<string, Vec3>): Record<string, Vec3> {
  const out: Record<string, Vec3> = {}
  for (const [id, v] of Object.entries(p)) out[id] = [v[0], v[1], v[2]]
  return out
}

function isValid(raw: unknown, nodes: ForceNode[]): raw is Record<string, Vec3> {
  if (!raw || typeof raw !== 'object') return false
  const rec = raw as Record<string, unknown>
  for (const n of nodes) {
    const p = rec[n.id]
    if (!Array.isArray(p) || p.length < 3) return false
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1]) || !Number.isFinite(p[2])) return false
  }
  return true
}

function readStored(signature: string): Record<string, Vec3> | null {
  if (typeof sessionStorage === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + signature)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, Vec3>) : null
  } catch {
    return null
  }
}

function writeStored(signature: string, positions: Record<string, Vec3>): void {
  if (typeof sessionStorage === 'undefined') return
  try {
    // Keep only a small ring of recent layouts so storage never grows without bound.
    const keys: string[] = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i)
      if (k && k.startsWith(STORAGE_PREFIX)) keys.push(k)
    }
    for (const k of keys.slice(0, Math.max(0, keys.length - 2))) {
      if (k !== STORAGE_PREFIX + signature) sessionStorage.removeItem(k)
    }
    sessionStorage.setItem(STORAGE_PREFIX + signature, JSON.stringify(positions))
  } catch {
    /* storage unavailable or full — memory cache still works */
  }
}

function targetRadius(node: ForceNode): number {
  if (node.output) {
    return node.kind === 3 ? TARGET_PROJECT_RADIUS : TARGET_ROLE_RADIUS
  }
  // Heavily-used skills / courses sit closer to the core.
  return Math.max(1.8, CORE_BASE - Math.min(3.8, node.hub * 0.55))
}

/** Deterministic seeded initial positions on the spherical shells. */
function seedPositions(nodes: ForceNode[], signature: string): Record<string, Vec3> {
  const rand = mulberry32((hashString(signature) ^ GRAPH_SEED) >>> 0)
  const out: Record<string, Vec3> = {}

  const outputs = nodes.filter((n) => n.output)
  // Even angular spread (spherical Fibonacci) so suns start well apart.
  const outIndex = new Map<string, number>()
  outputs.forEach((n, i) => outIndex.set(n.id, i))

  for (const n of nodes) {
    if (n.output) {
      const i = outIndex.get(n.id) ?? 0
      const m = Math.max(1, outputs.length)
      const y = 1 - (2 * (i + 0.5)) / m
      const r = Math.sqrt(Math.max(0, 1 - y * y))
      const theta = i * 2.399963229728653
      const radius = targetRadius(n) + (rand() - 0.5) * 1.2
      out[n.id] = [
        Math.cos(theta) * r * radius,
        y * radius,
        Math.sin(theta) * r * radius,
      ]
    } else {
      const u = rand() * 2 - 1
      const phi = rand() * Math.PI * 2
      const r = Math.sqrt(Math.max(0, 1 - u * u))
      const radius = 1.4 + rand() * 4.8
      out[n.id] = [
        Math.cos(phi) * r * radius,
        u * radius,
        Math.sin(phi) * r * radius,
      ]
    }
  }
  return out
}

/**
 * Push overlapping nodes apart. `xyOnly` ignores depth so the pass works in
 * the screen plane; `mobile` limits movement to the given ids (incremental
 * rebuilds), leaving every other node untouched.
 */
function separate(
  nodes: ForceNode[],
  pos: Record<string, Vec3>,
  minSep: number,
  mobile: Set<string> | null,
  maxPasses: number,
  xyOnly = false,
): void {
  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i]
      const pa = pos[a.id]
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j]
        const pb = pos[b.id]
        let dx = pb[0] - pa[0]
        let dy = pb[1] - pa[1]
        let dz = xyOnly ? 0 : pb[2] - pa[2]
        let d = Math.hypot(dx, dy, dz)
        if (d >= minSep) continue
        changed = true
        if (d < 1e-4) {
          // deterministic nudge when two nodes coincide
          dx = ((i + 1) % 3) - 1 || 1
          dy = ((j + 1) % 3) - 1 || 0.5
          dz = xyOnly ? 0 : ((i + j) % 3) - 1 || 0.25
          d = Math.hypot(dx, dy, dz) || 1
        }
        const push = (minSep - d) / d + 0.001
        const aMobile = !mobile || mobile.has(a.id)
        const bMobile = !mobile || mobile.has(b.id)
        if (aMobile && bMobile) {
          pa[0] -= dx * push * 0.5
          pa[1] -= dy * push * 0.5
          pb[0] += dx * push * 0.5
          pb[1] += dy * push * 0.5
          if (!xyOnly) {
            pa[2] -= dz * push * 0.5
            pb[2] += dz * push * 0.5
          }
        } else if (aMobile) {
          pa[0] -= dx * push
          pa[1] -= dy * push
          if (!xyOnly) pa[2] -= dz * push
        } else if (bMobile) {
          pb[0] += dx * push
          pb[1] += dy * push
          if (!xyOnly) pb[2] += dz * push
        }
      }
    }
    if (!changed) break
  }
}

function separateOutputs(
  nodes: ForceNode[],
  pos: Record<string, Vec3>,
  mobile: Set<string> | null,
): void {
  const outputs = nodes.filter((n) => n.output)
  separate(outputs, pos, OUTPUT_MIN_SEP, mobile, 60)
  separate(outputs, pos, OUTPUT_MIN_SEP_XY, mobile, 60, true)
}

interface ForceArrays {
  x: Float64Array
  y: Float64Array
  z: Float64Array
  fx: Float64Array
  fy: Float64Array
  fz: Float64Array
  vx: Float64Array
  vy: Float64Array
  vz: Float64Array
  index: Map<string, number>
}

function makeArrays(nodes: ForceNode[], pos: Record<string, Vec3>): ForceArrays {
  const n = nodes.length
  const x = new Float64Array(n)
  const y = new Float64Array(n)
  const z = new Float64Array(n)
  const index = new Map<string, number>()
  nodes.forEach((node, i) => {
    const p = pos[node.id]
    x[i] = p[0]
    y[i] = p[1]
    z[i] = p[2]
    index.set(node.id, i)
  })
  return {
    x,
    y,
    z,
    fx: new Float64Array(n),
    fy: new Float64Array(n),
    fz: new Float64Array(n),
    vx: new Float64Array(n),
    vy: new Float64Array(n),
    vz: new Float64Array(n),
    index,
  }
}

function relax(
  nodes: ForceNode[],
  edges: ForceEdge[],
  a: ForceArrays,
  iterations: number,
  mobile: Set<string> | null,
): void {
  const n = nodes.length
  const { x, y, z, fx, fy, fz, vx, vy, vz, index } = a
  const fixed = mobile ? nodes.map((node) => !mobile.has(node.id)) : null

  for (let iter = 0; iter < iterations; iter++) {
    fx.fill(0)
    fy.fill(0)
    fz.fill(0)

    // Repulsion between all pairs (skip pairs where both nodes are fixed in
    // incremental mode — their forces are irrelevant).
    for (let i = 0; i < n; i++) {
      const xi = x[i]
      const yi = y[i]
      const zi = z[i]
      for (let j = i + 1; j < n; j++) {
        if (fixed && fixed[i] && fixed[j]) continue
        const dx = x[j] - xi
        const dy = y[j] - yi
        const dz = z[j] - zi
        const d2 = dx * dx + dy * dy + dz * dz + 0.04
        const d = Math.sqrt(d2)
        const f = REPULSION / (d2 + 0.35)
        const inv = f / d
        // repulsion pushes j away from i
        if (!fixed || !fixed[i]) {
          fx[i] -= dx * inv
          fy[i] -= dy * inv
          fz[i] -= dz * inv
        }
        if (!fixed || !fixed[j]) {
          fx[j] += dx * inv
          fy[j] += dy * inv
          fz[j] += dz * inv
        }
      }
    }

    // Springs along real wiring edges.
    for (const e of edges) {
      const i = index.get(e.from)
      const j = index.get(e.to)
      if (i === undefined || j === undefined) continue
      if (fixed && fixed[i] && fixed[j]) continue
      const dx = x[j] - x[i]
      const dy = y[j] - y[i]
      const dz = z[j] - z[i]
      const d = Math.hypot(dx, dy, dz) || 0.001
      const f = SPRING * (d - SPRING_REST)
      const inv = f / d
      if (!fixed || !fixed[i]) {
        fx[i] += dx * inv
        fy[i] += dy * inv
        fz[i] += dz * inv
      }
      if (!fixed || !fixed[j]) {
        fx[j] -= dx * inv
        fy[j] -= dy * inv
        fz[j] -= dz * inv
      }
    }

    // Gravity toward origin + weak per-kind radial bias.
    for (let i = 0; i < n; i++) {
      if (fixed && fixed[i]) continue
      const node = nodes[i]
      const r = Math.hypot(x[i], y[i], z[i]) || 0.001
      const target = targetRadius(node)
      const bias = SHELL_BIAS * (target - r)
      const rx = x[i] / r
      const ry = y[i] / r
      const rz = z[i] / r
      fx[i] += rx * bias - x[i] * GRAVITY
      fy[i] += ry * bias - y[i] * GRAVITY
      fz[i] += rz * bias - z[i] * GRAVITY
    }

    // Damped integration; fixed (existing) nodes never move in incremental mode.
    for (let i = 0; i < n; i++) {
      if (fixed && fixed[i]) continue
      vx[i] = (vx[i] + fx[i] * 0.2) * 0.76
      vy[i] = (vy[i] + fy[i] * 0.2) * 0.76
      vz[i] = (vz[i] + fz[i] * 0.2) * 0.76
      let sx = vx[i]
      let sy = vy[i]
      let sz = vz[i]
      const len = Math.hypot(sx, sy, sz)
      if (len > MAX_STEP) {
        const k = MAX_STEP / len
        sx *= k
        sy *= k
        sz *= k
      }
      x[i] += sx
      y[i] += sy
      z[i] += sz
    }
  }
}

function writeBack(nodes: ForceNode[], a: ForceArrays, pos: Record<string, Vec3>): void {
  nodes.forEach((node, i) => {
    pos[node.id] = [a.x[i], a.y[i], a.z[i]]
  })
}

export function computeForceLayout(
  signature: string,
  nodes: ForceNode[],
  edges: ForceEdge[],
): ForceLayoutResult {
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
  const t0 = now()

  // 1. exact cache: memory, then sessionStorage
  let cached = memo.get(signature) ?? null
  if (!cached) {
    const stored = readStored(signature)
    if (isValid(stored, nodes)) cached = stored
  }
  if (cached) {
    const positions = clonePositions(cached)
    memo.set(signature, positions)
    last = { signature, positions }
    return { positions, ms: now() - t0, cached: true, incremental: false, iterations: 0 }
  }

  // 2. incremental: existing nodes keep their previous positions and only new
  //    nodes relax locally (existing nodes move 0 units).
  const prev = last?.positions ?? null
  const newNodes = prev ? nodes.filter((n) => !prev[n.id]) : []
  if (prev && newNodes.length > 0) {
    const positions: Record<string, Vec3> = {}
    const existing: ForceNode[] = []
    for (const n of nodes) {
      const p = prev[n.id]
      if (!p) continue
      existing.push(n)
      positions[n.id] = [p[0], p[1], p[2]]
    }
    // Seed each new node near its wired neighbours (or its kind centroid).
    const adjacency = new Map<string, string[]>()
    for (const e of edges) {
      if (!adjacency.has(e.from)) adjacency.set(e.from, [])
      if (!adjacency.has(e.to)) adjacency.set(e.to, [])
      adjacency.get(e.from)!.push(e.to)
      adjacency.get(e.to)!.push(e.from)
    }
    const kindCentroid = (kind: number): Vec3 => {
      const peers = existing.filter((n) => n.kind === kind)
      const pool = peers.length ? peers : existing
      if (!pool.length) return [0, 0, 0]
      const c: Vec3 = [0, 0, 0]
      for (const p of pool) {
        const q = positions[p.id]
        c[0] += q[0]
        c[1] += q[1]
        c[2] += q[2]
      }
      return [c[0] / pool.length, c[1] / pool.length, c[2] / pool.length]
    }
    const rand = mulberry32((hashString(signature) ^ 0x85ebca6b) >>> 0)
    for (const node of newNodes) {
      const neighbours = (adjacency.get(node.id) ?? []).filter((id) => positions[id])
      const base = neighbours.length
        ? (() => {
            const c: Vec3 = [0, 0, 0]
            for (const id of neighbours) {
              const q = positions[id]
              c[0] += q[0]
              c[1] += q[1]
              c[2] += q[2]
            }
            return [c[0] / neighbours.length, c[1] / neighbours.length, c[2] / neighbours.length] as Vec3
          })()
        : kindCentroid(node.kind)
      const jitter = 0.55
      positions[node.id] = [
        base[0] + (rand() - 0.5) * jitter,
        base[1] + (rand() - 0.5) * jitter,
        base[2] + (rand() - 0.5) * jitter,
      ]
    }
    const mobile = new Set(newNodes.map((n) => n.id))
    const arrays = makeArrays(nodes, positions)
    relax(nodes, edges, arrays, LOCAL_ITERATIONS, mobile)
    writeBack(nodes, arrays, positions)
    separateOutputs(nodes, positions, mobile)
    separate(nodes, positions, NODE_MIN_SEP, mobile, 16)
    const rounded = serialize(positions)
    memo.set(signature, rounded)
    last = { signature, positions: rounded }
    writeStored(signature, rounded)
    return {
      positions: clonePositions(rounded),
      ms: now() - t0,
      cached: false,
      incremental: true,
      iterations: LOCAL_ITERATIONS,
    }
  }

  // 3. full cold layout (seeded, deterministic)
  const seeded = seedPositions(nodes, signature)
  const arrays = makeArrays(nodes, seeded)
  relax(nodes, edges, arrays, ITERATIONS, null)
  const positions: Record<string, Vec3> = {}
  writeBack(nodes, arrays, positions)
  separateOutputs(nodes, positions, null)
  separate(nodes, positions, NODE_MIN_SEP, null, 16)
  // Recenter the whole constellation on the origin.
  if (nodes.length) {
    let cx = 0
    let cy = 0
    let cz = 0
    for (const node of nodes) {
      const p = positions[node.id]
      cx += p[0]
      cy += p[1]
      cz += p[2]
    }
    cx /= nodes.length
    cy /= nodes.length
    cz /= nodes.length
    for (const node of nodes) {
      const p = positions[node.id]
      p[0] -= cx
      p[1] -= cy
      p[2] -= cz
    }
  }
  const rounded = serialize(positions)
  memo.set(signature, rounded)
  last = { signature, positions: rounded }
  writeStored(signature, rounded)
  return {
    positions: clonePositions(rounded),
    ms: now() - t0,
    cached: false,
    incremental: false,
    iterations: ITERATIONS,
  }
}

/** Test hook: forget the in-memory cache (sessionStorage is left alone). */
export function clearForceLayoutCache(): void {
  memo.clear()
  last = null
}

// Dev-only handle so tests can exercise the same module instance as the app.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__forceLayout = {
    computeForceLayout,
    clearForceLayoutCache,
  }
}
