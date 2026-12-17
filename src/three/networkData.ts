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
import { computeForceLayout, type ForceEdge, type ForceNode } from './forceLayout'

/**
 * The multi-head neural network for Tab 1 — now a force-directed constellation.
 *
 * Content — the skills, coursework, experiences, projects and wiring — lives
 * in `src/data/portfolioStore.ts`. This module builds the graph from a store
 * snapshot: node defs by kind, real wiring edges, the force-directed 3D layout
 * from `forceLayout.ts` (cached by signature), traversal helpers and the
 * derived lookups the 3D layer and DOM overlays share.
 *
 * Kinds (kept as `col` for colours / semantics):
 *   0  Core Skills & Tools      (skill nodes)
 *   1  Highlighted Coursework   (course nodes)
 *   2  Applied Experiences      (Output Head A)
 *   3  Projects & Deliverables  (Output Head B)
 *
 * REACTIVITY
 *   `buildNetworkGraph(state)` is pure: same store content → same graph.
 *   A module-level subscription watches the store; when the structural
 *   signature changes the graph is rebuilt once and every subscriber notified.
 */

/* ------------------------------------------------------------------ */
/* Deterministic PRNG — dust only; the layout has its own seeded PRNG   */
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
  color: string
  nodes: string[]
  radius: number
  /** output kinds are clickable (raycast → reverse traversal) */
  output: boolean
}

/** Presentation of the four kinds. Positions now come from forceLayout.ts. */
export const COLUMN_META: Omit<ColumnDef, 'nodes'>[] = [
  {
    id: 'skills',
    title: 'Core Skills & Tools',
    hint: 'input layer',
    color: '#e9e2d3',
    radius: 0.105,
    output: false,
  },
  {
    id: 'coursework',
    title: 'Highlighted Coursework',
    hint: 'hidden layer',
    color: '#d9a15b',
    radius: 0.11,
    output: false,
  },
  {
    id: 'experience',
    title: 'Applied Experiences',
    hint: 'output head A',
    color: '#a4492f',
    radius: 0.26,
    output: true,
  },
  {
    id: 'projects',
    title: 'Projects & Deliverables',
    hint: 'output head B',
    color: '#5f8f84',
    radius: 0.26,
    output: true,
  },
]

export interface NetworkNodeDef {
  id: string
  /** kind index: 0 skills · 1 coursework · 2 experiences · 3 projects */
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

export interface LayoutInfo {
  ms: number
  cached: boolean
  incremental: boolean
  iterations: number
}

/** Everything the 3D layer, the camera rig and the DOM overlays need. */
export interface NetworkGraph {
  /** structural key — two states with the same key lay out identically */
  signature: string
  columns: ColumnDef[]
  nodeDefs: NetworkNodeDef[]
  nodeById: Map<string, NetworkNodeDef>
  edges: EdgeDef[]
  /** direct prerequisites of each node (outgoing edges) */
  outgoing: Record<string, string[]>
  /** source label → prerequisite labels (flattened from the store) */
  wiring: Record<string, string[]>
  /** store project id → its network node id */
  projectNodeId: Record<string, string>
  /** store experience id → its network node id */
  roleNodeId: Record<string, string>
  /** output-kind ids (the clickable raycast targets) */
  outputNodeIds: Set<string>
  /** diagnostics for the last layout run */
  layout: LayoutInfo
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
  const signature = graphSignature(state)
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

  /* ---- node defs (positions filled in after the layout) ---- */
  const nodeDefs: NetworkNodeDef[] = []
  const nodeById = new Map<string, NetworkNodeDef>()

  columns.forEach((col, ci) => {
    col.nodes.forEach((id) => {
      // A duplicated label would collide in the lookup map, so later
      // duplicates get a suffixed id.
      let nodeId = id
      let dup = 2
      while (nodeById.has(nodeId)) nodeId = `${id} #${dup++}`
      const def: NetworkNodeDef = {
        id: nodeId,
        col: ci,
        pos: new THREE.Vector3(),
        radius: col.radius,
        color: col.color,
        output: col.output,
      }
      nodeDefs.push(def)
      nodeById.set(nodeId, def)
    })
  })

  /* ---- raw wiring edges by node id ---- */
  const rawEdges: { from: string; to: string }[] = []
  for (const [from, targets] of Object.entries(wiring)) {
    const src = nodeById.get(from)
    if (!src) continue
    for (const rawTo of targets) {
      const dst = nodeById.get(rawTo)
      if (!dst) continue
      rawEdges.push({ from: src.id, to: dst.id })
    }
  }

  /* ---- hub size: how many outputs depend on a node ---- */
  const dependents = new Map<string, number>()
  for (const e of rawEdges) dependents.set(e.to, (dependents.get(e.to) ?? 0) + 1)

  for (const def of nodeDefs) {
    if (def.output) continue
    const d = dependents.get(def.id) ?? 0
    // Python / Node.js / Software Engineering become visibly important hubs.
    def.radius *= 1 + Math.min(0.75, Math.log1p(d) * 0.24)
  }

  /* ---- force-directed constellation layout (cached by signature) ---- */
  const forceNodes: ForceNode[] = nodeDefs.map((def) => ({
    id: def.id,
    kind: def.col,
    output: def.output,
    hub: dependents.get(def.id) ?? 0,
  }))
  const forceEdges: ForceEdge[] = rawEdges.map((e) => ({ from: e.from, to: e.to }))
  const layoutResult = computeForceLayout(signature, forceNodes, forceEdges)
  for (const def of nodeDefs) {
    const p = layoutResult.positions[def.id]
    if (p) def.pos.set(p[0], p[1], p[2])
  }

  /* ---- edges with real positions and blended colours ---- */
  const edges: EdgeDef[] = []
  for (const e of rawEdges) {
    const src = nodeById.get(e.from)
    const dst = nodeById.get(e.to)
    if (!src || !dst) continue
    const c = new THREE.Color(src.color).lerp(new THREE.Color(dst.color), 0.5)
    edges.push({ from: src.id, to: dst.id, a: src.pos, b: dst.pos, color: c })
  }

  const outgoing: Record<string, string[]> = {}
  for (const e of edges) (outgoing[e.from] ??= []).push(e.to)

  return {
    signature,
    columns,
    nodeDefs,
    nodeById,
    edges,
    outgoing,
    wiring,
    projectNodeId,
    roleNodeId,
    outputNodeIds: new Set(nodeDefs.filter((n) => n.output).map((n) => n.id)),
    layout: {
      ms: Math.round(layoutResult.ms * 100) / 100,
      cached: layoutResult.cached,
      incremental: layoutResult.incremental,
      iterations: layoutResult.iterations,
    },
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

/**
 * Every output head (project or role) whose reverse traversal includes
 * `nodeId` — i.e. everything that depends on a skill or course.
 */
export function outputsDependingOn(
  nodeId: string,
  graph: NetworkGraph = getNetworkGraph(),
): string[] {
  const out: string[] = []
  for (const id of graph.outputNodeIds) {
    if (id === nodeId) {
      out.push(id)
      continue
    }
    if (traverse(id, graph).nodes.has(nodeId)) out.push(id)
  }
  // Stable display order: projects first, then roles, by node id.
  out.sort((a, b) => {
    const da = graph.nodeById.get(a)
    const db = graph.nodeById.get(b)
    return (da?.col ?? 0) - (db?.col ?? 0) || a.localeCompare(b)
  })
  return out
}

/** Merge the reverse traversals of several output heads into one lit set. */
export function unionTraversal(
  startIds: string[],
  graph: NetworkGraph = getNetworkGraph(),
): Traversal {
  const nodes = new Set<string>()
  const edges = new Set<number>()
  const depth = new Map<string, number>()
  for (const id of startIds) {
    const t = traverse(id, graph)
    for (const n of t.nodes) {
      nodes.add(n)
      const d = t.depth.get(n) ?? 0
      const prev = depth.get(n)
      if (prev === undefined || d < prev) depth.set(n, d)
    }
    for (const e of t.edges) edges.add(e)
  }
  return { nodes, edges, depth }
}

/** The reveal set for hovering a node: full reverse traversal for outputs,
 *  direct edges for any other node. */
export function hoverTraversal(
  nodeId: string,
  graph: NetworkGraph = getNetworkGraph(),
): Traversal {
  const def = graph.nodeById.get(nodeId)
  if (def?.output) return traverse(nodeId, graph)
  const nodes = new Set<string>([nodeId])
  const edges = new Set<number>()
  graph.edges.forEach((e, i) => {
    if (e.from === nodeId || e.to === nodeId) {
      edges.add(i)
      nodes.add(e.from)
      nodes.add(e.to)
    }
  })
  return { nodes, edges, depth: new Map([[nodeId, 0]]) }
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
export let edges: EdgeDef[]
export let outgoing: Record<string, string[]>
export let wiring: Record<string, string[]>
export let projectNodeId: Record<string, string>
export let roleNodeId: Record<string, string>

function syncLegacy(g: NetworkGraph) {
  columns = g.columns
  nodeDefs = g.nodeDefs
  nodeById = g.nodeById
  edges = g.edges
  outgoing = g.outgoing
  wiring = g.wiring
  projectNodeId = g.projectNodeId
  roleNodeId = g.roleNodeId
}

/* Build immediately so the legacy exports are populated for any module that
   reads them at import time (they are reassigned on every rebuild). */
getNetworkGraph()
