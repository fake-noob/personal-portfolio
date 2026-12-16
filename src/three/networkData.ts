import { useSyncExternalStore } from 'react'
import * as THREE from 'three'
import {
  experienceNodeLabels,
  flatWiring,
  getPortfolioData,
  projectNodeLabels,
  subscribePortfolio,
  type PortfolioState,
} from '../data/portfolioStore'

/**
 * The multi-head neural network for Tab 1.
 *
 * Content — the skills, coursework, experiences, projects and wiring — lives
 * in `src/data/portfolioStore.ts`. This module builds the *layout* from a
 * store snapshot: four volumetric columns spaced along X, deterministic
 * organic scatter inside each column, curved edges, traversal and the derived
 * lookups the 3D layer and DOM overlays share.
 *
 *   1. Core Skills & Tools      (skill nodes)
 *   2. Highlighted Coursework   (course nodes)
 *   3. Applied Experiences      (Output Head A)
 *   4. Projects & Deliverables  (Output Head B)
 *
 * REACTIVITY
 *   `buildNetworkGraph(state)` is pure: same store content → same graph, so
 *   the deterministic jitter never reflows on an unrelated re-render.
 *   A module-level subscription watches the store; when the structural
 *   signature changes (skills / courses / experiences / projects / wiring) the
 *   graph is rebuilt once and every subscriber is notified:
 *
 *     useNetworkGraph()   React hook (renders the 3D layer + overlays)
 *     getNetworkGraph()   non-React read (frame loops, event handlers)
 *
 *   `columns`, `nodeDefs`, `nodeById`, `edges`, … remain as live exports of the
 *   current graph for backwards compatibility, but new code should read them
 *   off the graph object so it re-renders when the graph changes.
 */

/* ------------------------------------------------------------------ */
/* Deterministic PRNG — organic offsets stay stable across builds      */
/* ------------------------------------------------------------------ */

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

const GRAPH_SEED = 20261024

export interface ColumnDef {
  id: 'skills' | 'coursework' | 'experience' | 'projects'
  title: string
  hint: string
  x: number
  color: string
  nodes: string[]
  /** nodes per Z slice — the column is a slab, not a flat wall */
  zCols: number
  rowGap: number
  zGap: number
  radius: number
  /** output columns are clickable (raycast → reverse traversal) */
  output: boolean
}

/** Presentation of each of the four columns. Content comes from the store. */
export const COLUMN_META: Omit<ColumnDef, 'nodes'>[] = [
  {
    id: 'skills',
    title: 'Core Skills & Tools',
    hint: 'input layer',
    x: -11.6,
    color: '#0096b4',
    zCols: 5,
    rowGap: 0.86,
    zGap: 1.15,
    radius: 0.105,
    output: false,
  },
  {
    id: 'coursework',
    title: 'Highlighted Coursework',
    hint: 'hidden layer',
    x: -3.9,
    color: '#4577c9',
    zCols: 4,
    rowGap: 0.92,
    zGap: 1.2,
    radius: 0.11,
    output: false,
  },
  {
    id: 'experience',
    title: 'Applied Experiences',
    hint: 'output head A',
    x: 4.1,
    color: '#a8946b',
    zCols: 1,
    rowGap: 2.0,
    zGap: 0,
    radius: 0.26,
    output: true,
  },
  {
    id: 'projects',
    title: 'Projects & Deliverables',
    hint: 'output head B',
    x: 11.2,
    color: '#58b7cf',
    zCols: 2,
    rowGap: 1.35,
    zGap: 1.5,
    radius: 0.26,
    output: true,
  },
]

export interface NetworkNodeDef {
  id: string
  col: number
  pos: THREE.Vector3
  radius: number
  color: string
  output: boolean
}

export interface EdgeDef {
  from: string
  to: string
  a: THREE.Vector3
  b: THREE.Vector3
  color: THREE.Color
}

export interface Traversal {
  nodes: Set<string>
  edges: Set<number>
  /** hop distance from the clicked head — drives the backprop pulse delay */
  depth: Map<string, number>
}

/** Everything the 3D layer, the camera rig and the DOM overlays need. */
export interface NetworkGraph {
  /** structural key — two states with the same key lay out identically */
  signature: string
  columns: ColumnDef[]
  nodeDefs: NetworkNodeDef[]
  nodeById: Map<string, NetworkNodeDef>
  /** top of each column — where the billboard heading floats */
  columnTop: number[]
  edges: EdgeDef[]
  edgePositions: Float32Array
  /** direct prerequisites of each node (outgoing edges) */
  outgoing: Record<string, string[]>
  /** source label → prerequisite labels (flattened from the store) */
  wiring: Record<string, string[]>
  /** store project id → its network node id */
  projectNodeId: Record<string, string>
  /** store experience id → its network node id */
  roleNodeId: Record<string, string>
  /** output-column ids (the clickable raycast targets) */
  outputNodeIds: Set<string>
  /** ids of nodes that carry a wiring entry */
  wiredSources: Set<string>
}

/* ------------------------------------------------------------------ */
/* Structural signature                                                */
/* ------------------------------------------------------------------ */

/**
 * Changes exactly when the graph would lay out differently. Certifications and
 * the profile are deliberately excluded: editing them must not rebuild the
 * network geometry.
 */
export function graphSignature(s: PortfolioState): string {
  const wiring = Object.keys(s.wiring)
    .sort()
    .map((k) => {
      const w = s.wiring[k]
      return `${k}|${w.skills.join(',')}|${w.courses.join(',')}|${w.experiences.join(',')}`
    })
    .join('\u0001')
  return [
    s.skills.map((x) => x.name).join('\u0001'),
    s.courses.map((x) => x.name).join('\u0001'),
    s.experiences.map((x) => `${x.id}:${x.networkLabel}`).join('\u0001'),
    s.projects.map((x) => `${x.id}:${x.networkLabel ?? x.title}`).join('\u0001'),
    wiring,
  ].join('\u0002')
}

/* ------------------------------------------------------------------ */
/* Graph builder — pure function of the store state                    */
/* ------------------------------------------------------------------ */

export function buildNetworkGraph(state: PortfolioState): NetworkGraph {
  /* A fresh PRNG per build: the same content always yields the same layout,
     and a content change reflows deterministically instead of accumulating
     random drift across rebuilds. */
  const rand = mulberry32(GRAPH_SEED)

  const projectNodeId = projectNodeLabels(state)
  const roleNodeId = experienceNodeLabels(state)

  const columnNodes: Record<ColumnDef['id'], string[]> = {
    skills: state.skills.map((s) => s.name),
    coursework: state.courses.map((c) => c.name),
    experience: state.experiences.map((e) => e.networkLabel),
    projects: state.projects.map((p) => p.networkLabel ?? p.title),
  }

  const columns: ColumnDef[] = COLUMN_META.map((meta) => ({
    ...meta,
    nodes: columnNodes[meta.id].filter((n, i, all) => all.indexOf(n) === i),
  }))

  const wiring = flatWiring(state)

  /* ---- node positions ---- */
  const nodeDefs: NetworkNodeDef[] = []
  const nodeById = new Map<string, NetworkNodeDef>()

  columns.forEach((col, ci) => {
    const n = col.nodes.length
    col.nodes.forEach((id, i) => {
      /* Layout:
         - input/hidden columns: a volumetric slab (rows × Z slices)
         - output columns: a single zigzag column — every node gets its own Y
           row (no two output nodes ever stack behind each other on screen)
           while alternating Z keeps the column genuinely 3D. */
      const output = col.output
      const row = output ? i : Math.floor(i / col.zCols)
      const zi = i % col.zCols
      const rows = output
        ? n
        : Math.ceil(n / col.zCols)
      const zSpread = output ? (col.zGap || 0.9) * 0.6 : col.zGap
      const pos = new THREE.Vector3(
        col.x + (rand() - 0.5) * 1.3, // loose X scatter inside the layer
        (row - (rows - 1) / 2) * col.rowGap + (rand() - 0.5) * 0.62, // organic Y
        (output
          ? (i % 2 === 0 ? -1 : 1) * zSpread
          : (zi - (col.zCols - 1) / 2) * zSpread) + (rand() - 0.5) * 0.8, // organic Z
      )
      // A duplicated label (two skills with the same name) would collide in
      // the lookup map, so later duplicates get a suffixed id.
      let nodeId = id
      let dup = 2
      while (nodeById.has(nodeId)) nodeId = `${id} #${dup++}`

      const def: NetworkNodeDef = {
        id: nodeId,
        col: ci,
        pos,
        radius: col.radius,
        color: col.color,
        output,
      }
      nodeDefs.push(def)
      nodeById.set(nodeId, def)
    })
  })

  const columnTop: number[] = columns.map((_, ci) => {
    const tops = nodeDefs.filter((n) => n.col === ci).map((n) => n.pos.y)
    return tops.length ? Math.max(...tops) : 0
  })

  /* ---- edges ---- */
  const edges: EdgeDef[] = []
  for (const [from, targets] of Object.entries(wiring)) {
    const src = nodeById.get(from)
    if (!src) continue
    for (const rawTo of targets) {
      const dst = nodeById.get(rawTo)
      if (!dst) continue
      // Blend source → target column colour so wires read as flow direction.
      const c = new THREE.Color(src.color).lerp(new THREE.Color(dst.color), 0.5)
      edges.push({ from, to: dst.id, a: src.pos, b: dst.pos, color: c })
    }
  }

  const edgePositions = new Float32Array(
    edges.flatMap((e) => [e.a.x, e.a.y, e.a.z, e.b.x, e.b.y, e.b.z]),
  )

  const outgoing: Record<string, string[]> = {}
  for (const e of edges) (outgoing[e.from] ??= []).push(e.to)

  /* ---- hub size: how many outputs depend on a node ---- */
  const dependents = new Map<string, number>()
  for (const e of edges) dependents.set(e.to, (dependents.get(e.to) ?? 0) + 1)

  for (const def of nodeDefs) {
    if (def.output) continue
    const d = dependents.get(def.id) ?? 0
    // Python / Node.js / Software Engineering become visibly important hubs.
    def.radius *= 1 + Math.min(0.75, Math.log1p(d) * 0.24)
  }

  return {
    signature: graphSignature(state),
    columns,
    nodeDefs,
    nodeById,
    columnTop,
    edges,
    edgePositions,
    outgoing,
    wiring,
    projectNodeId,
    roleNodeId,
    outputNodeIds: new Set(nodeDefs.filter((n) => n.output).map((n) => n.id)),
    wiredSources: new Set(Object.keys(wiring)),
  }
}

/** Reverse traversal: from a clicked output head, walk every outgoing edge. */
export function traverse(
  startId: string,
  graph: NetworkGraph = getNetworkGraph(),
): Traversal {
  const nodes = new Set<string>([startId])
  const depth = new Map<string, number>([[startId, 0]])
  const edgeIdx = new Set<number>()
  const queue = [startId]
  const { edges } = graph
  while (queue.length) {
    const cur = queue.shift()!
    const d = depth.get(cur) ?? 0
    edges.forEach((e, i) => {
      if (e.from !== cur || edgeIdx.has(i)) return
      edgeIdx.add(i)
      if (!nodes.has(e.to)) {
        nodes.add(e.to)
        depth.set(e.to, d + 1)
        queue.push(e.to)
      }
    })
  }
  return { nodes, edges: edgeIdx, depth }
}

/* ------------------------------------------------------------------ */
/* Ambient dust — independent of content, built once                   */
/* ------------------------------------------------------------------ */

export const dustPositions: Float32Array = (() => {
  const rand = mulberry32(GRAPH_SEED ^ 0x9e3779b9)
  const arr = new Float32Array(260 * 3)
  for (let i = 0; i < 260; i++) {
    arr[i * 3] = (rand() - 0.5) * 26
    arr[i * 3 + 1] = (rand() - 0.5) * 14
    arr[i * 3 + 2] = (rand() - 0.5) * 14
  }
  return arr
})()

/* ------------------------------------------------------------------ */
/* Store subscription + React binding                                  */
/* ------------------------------------------------------------------ */

type GraphListener = () => void

let current: NetworkGraph | null = null
const graphListeners = new Set<GraphListener>()

function onStoreChange() {
  const state = getPortfolioData()
  const next = graphSignature(state)
  if (current && next === current.signature) return // nothing structural moved
  current = buildNetworkGraph(state)
  syncLegacy(current)
  graphListeners.forEach((l) => l())
}

/** The graph for the current store state (built lazily, rebuilt on change). */
export function getNetworkGraph(): NetworkGraph {
  if (!current) {
    current = buildNetworkGraph(getPortfolioData())
    syncLegacy(current)
    subscribePortfolio(onStoreChange)
  }
  return current
}

export function subscribeNetworkGraph(listener: GraphListener): () => void {
  getNetworkGraph() // ensure the store subscription exists
  graphListeners.add(listener)
  return () => {
    graphListeners.delete(listener)
  }
}

/** React binding — re-renders exactly when the graph is rebuilt. */
export function useNetworkGraph(): NetworkGraph {
  return useSyncExternalStore(subscribeNetworkGraph, getNetworkGraph, getNetworkGraph)
}

/* ------------------------------------------------------------------ */
/* Legacy live exports (current graph) — kept so existing imports work  */
/* ------------------------------------------------------------------ */

export let columns: ColumnDef[]
export let nodeDefs: NetworkNodeDef[]
export let nodeById: Map<string, NetworkNodeDef>
export let columnTop: number[]
export let edges: EdgeDef[]
export let edgePositions: Float32Array
export let outgoing: Record<string, string[]>
export let wiring: Record<string, string[]>
export let projectNodeId: Record<string, string>
export let roleNodeId: Record<string, string>
export let outputNodeIds: Set<string>
export let wiredSources: Set<string>

function syncLegacy(g: NetworkGraph) {
  columns = g.columns
  nodeDefs = g.nodeDefs
  nodeById = g.nodeById
  columnTop = g.columnTop
  edges = g.edges
  edgePositions = g.edgePositions
  outgoing = g.outgoing
  wiring = g.wiring
  projectNodeId = g.projectNodeId
  roleNodeId = g.roleNodeId
  outputNodeIds = g.outputNodeIds
  wiredSources = g.wiredSources
}

/* Build immediately so the legacy exports are populated for any module that
   reads them at import time (they are reassigned on every rebuild). */
getNetworkGraph()
