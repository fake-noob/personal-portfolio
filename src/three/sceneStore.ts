/**
 * Mutable per-frame scene state shared between the tab system, DOM pointer
 * handlers and the R3F render loop — avoids React re-renders inside
 * useFrame. React-facing values (selection, active tab) go through pub/sub
 * so DOM overlays stay in sync.
 */
import { useSyncExternalStore } from 'react'
import * as THREE from 'three'

export const TAB_COUNT = 6
export const TAB_NAMES = [
  'Introduction',
  'Neural Network',
  'Applied Experiences',
  'Projects & Deliverables',
  'Certifications',
  'Contact',
] as const

export const frame = {
  /** raw normalized pointer, -1..1, y up */
  mouse: { x: 0, y: 0 },
  /** smoothed pointer used for camera parallax */
  pointer: { x: 0, y: 0 },
  /** pointer parallax strength in world units */
  parallaxStrength: 1.5,

  /** discrete tab state, 0..4 — drives camera pose, blur and interactivity */
  tab: 0,

  /** node focus blend 0..1 + the poses it blends toward */
  focusBlend: 0,
  focusCam: new THREE.Vector3(),
  focusTarget: new THREE.Vector3(),

  /**
   * 1 while the user is click-drag orbiting in Tab 1 (OrbitControls owns the
   * camera), 0 while CameraRig drives it. Reset by tab changes / selection.
   */
  orbitActive: 0,

  /** global lights-out factor (Tab 3 is fully dark, Tab 4 half) */
  certDim: 0,
  /** pointer currently inside the certifications flashlight (0/1) */
  certHover: 0,

  /** selected output node id (drives reverse-traversal glow + focus) */
  selectedId: null as string | null,

  /** world-space position of the pointer light (network tab) */
  cursorWorld: new THREE.Vector3(),
  /** 0..1 presence of the pointer light — smoothed so nodes settle on exit */
  cursorStrength: 0,

  /** 0..1 first-load boot progress (1 = finished or skipped) */
  boot: 0,
}

/**
 * Short-lived one-shot effects. `kick` is set to 1 by a tab change and decays
 * every frame — it drives the FOV lunge, chromatic aberration pulse and bloom
 * flare that make a tab switch feel like a synaptic jump.
 */
export const fx = {
  kick: 0,
}

/** Honor prefers-reduced-motion for the one-shot transition effects. */
export const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/* ------------------------------------------------------------------ */
/* Adaptive quality — one-way tiers decided from the rolling frame time */
/* ------------------------------------------------------------------ */

export type QualityTier = 'high' | 'mid' | 'low'

export interface QualityState {
  tier: QualityTier
}

function initialQualityTier(): QualityTier {
  if (typeof window === 'undefined') return 'high'
  const coarse = !!window.matchMedia?.('(pointer: coarse)').matches
  const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0
  const cores = navigator.hardwareConcurrency || 8
  // Touch / coarse-pointer hardware with <= 4 cores starts on the light tier.
  if ((coarse || touch) && cores <= 4) return 'low'
  return 'high'
}

let qualityTier: QualityTier = initialQualityTier()
let qualitySnap: QualityState = { tier: qualityTier }
const qualityListeners = new Set<() => void>()

/** Rolling frame-time diagnostics (ms) — read by the DEV bridge only. */
const perf = { warmup: 3, frames: 0, accum: 0, avgFrameMs: 0, samples: 0, hold: false }

export function getQuality(): QualityState {
  return qualitySnap
}

export function useQuality(): QualityState {
  return useSyncExternalStore(
    (l) => {
      qualityListeners.add(l)
      return () => {
        qualityListeners.delete(l)
      }
    },
    () => qualitySnap,
    () => qualitySnap,
  )
}

/** Set a tier explicitly (dev tools / tests). Downgrades are the normal path. */
export function setQualityTier(tier: QualityTier): void {
  if (tier === qualityTier) return
  qualityTier = tier
  qualitySnap = { tier }
  if (import.meta.env.DEV) console.info(`[quality] tier → ${tier}`)
  qualityListeners.forEach((l) => l())
}

/** Step down exactly one tier. Never steps back up within a session. */
export function stepQualityDown(): boolean {
  if (qualityTier === 'low') return false
  setQualityTier(qualityTier === 'high' ? 'mid' : 'low')
  return true
}

/**
 * Feed one frame's delta (seconds) into the adaptive-quality monitor.
 * 3 s warm-up, then 60-frame windows; a window averaging above 22 ms steps
 * the tier down once (no upward transitions, so it can never flap).
 */
export function sampleFrameTime(delta: number): void {
  if (!(delta > 0) || !isFinite(delta)) return
  if (perf.warmup > 0) {
    perf.warmup -= delta
    return
  }
  perf.frames += 1
  perf.accum += delta * 1000
  if (perf.frames < 60) return
  const avg = perf.accum / perf.frames
  perf.frames = 0
  perf.accum = 0
  perf.samples += 1
  perf.avgFrameMs = perf.avgFrameMs === 0 ? avg : perf.avgFrameMs * 0.5 + avg * 0.5
  // `hold` (DEV bridge only) freezes automatic downgrades so each tier can be
  // measured independently; it is false in normal use.
  if (!perf.hold && avg > 22) stepQualityDown()
}

/** Dev-only snapshot + forced-downgrade hook for the console bridge. */
export const qualityDebug = {
  get tier() {
    return qualityTier
  },
  get avgFrameMs() {
    return perf.avgFrameMs
  },
  get samples() {
    return perf.samples
  },
  setTier: setQualityTier,
  stepDown: stepQualityDown,
  setHold(hold: boolean) {
    perf.hold = hold
  },
  /** Reset the rolling window (used when measuring per-tab frame times). */
  resetSamples() {
    perf.warmup = 1.2
    perf.frames = 0
    perf.accum = 0
    perf.avgFrameMs = 0
    perf.samples = 0
  },
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  console.info(`[quality] initial tier: ${qualityTier}`)
}

type Listener = () => void
const listeners = new Set<Listener>()
function emit() {
  listeners.forEach((l) => l())
}
function subscribe(l: Listener) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Select an output node (or null to clear). Drives camera focus + glow. */
export function selectProject(id: string | null) {
  frame.orbitActive = 0 // any selection change returns the camera to the rig
  const hadHighlight = clearGraphHighlight()
  if (frame.selectedId === id) {
    if (hadHighlight) emit()
    return
  }
  frame.selectedId = id
  emit()
}

/* ------------------------------------------------------------------ */
/* Graph highlight — search / recruiter focus over many nodes at once  */
/* ------------------------------------------------------------------ */

export interface GraphHighlightInput {
  key: string
  nodeIds: string[]
  edgeIds: number[]
  /** true = fly the camera to frame the highlighted nodes */
  frame?: boolean
}

/** Mutable snapshot read inside the render loop + via useSceneValue(version). */
export const graphHighlight = {
  key: null as string | null,
  nodeIds: [] as string[],
  edgeIds: [] as number[],
  frame: true,
  version: 0,
}

/** Clear the highlight; returns true if anything was cleared. */
function clearGraphHighlight(): boolean {
  if (graphHighlight.key === null) return false
  graphHighlight.key = null
  graphHighlight.nodeIds = []
  graphHighlight.edgeIds = []
  graphHighlight.frame = true
  graphHighlight.version++
  return true
}

/** Set or clear the multi-node highlight (search / recruiter mode). */
export function setGraphHighlight(next: GraphHighlightInput | null): void {
  if (next === null) {
    if (clearGraphHighlight()) emit()
    return
  }
  graphHighlight.key = next.key
  graphHighlight.nodeIds = next.nodeIds
  graphHighlight.edgeIds = next.edgeIds
  graphHighlight.frame = next.frame !== false
  graphHighlight.version++
  frame.orbitActive = 0
  if (frame.selectedId) frame.selectedId = null
  emit()
}

/* ------------------------------------------------------------------ */
/* Boot sequence — first load per session, skippable                   */
/* ------------------------------------------------------------------ */

export const BOOT_MS = 2200
const BOOT_STORAGE_KEY = 'ahzam_boot_seen'

type BootSkipHandler = () => void
let bootStarted = false
let bootSkipHandler: BootSkipHandler | null = null

function clearBootSkipListeners() {
  if (!bootSkipHandler) return
  window.removeEventListener('keydown', bootSkipHandler)
  window.removeEventListener('pointerdown', bootSkipHandler)
  window.removeEventListener('wheel', bootSkipHandler)
  window.removeEventListener('touchstart', bootSkipHandler)
  bootSkipHandler = null
}

/** Jump straight to the finished state (key / click / deep link / reduced motion). */
export function skipBoot() {
  if (frame.boot < 1) frame.boot = 1
  clearBootSkipListeners()
}

/**
 * Start the boot sequence: runs once per session (sessionStorage flag), is
 * skipped for prefers-reduced-motion and for any deep-link hash other than
 * #intro, and skips instantly on the first key, click, wheel or touch.
 */
export function beginBoot() {
  if (bootStarted) return
  bootStarted = true
  if (REDUCED_MOTION) {
    frame.boot = 1
    return
  }
  let seen = false
  try {
    seen = sessionStorage.getItem(BOOT_STORAGE_KEY) === '1'
  } catch {
    seen = false
  }
  const hash = (window.location.hash || '').replace('#', '').trim()
  const deepLink = hash !== '' && hash !== 'intro'
  if (seen || deepLink) {
    frame.boot = 1
    try {
      sessionStorage.setItem(BOOT_STORAGE_KEY, '1')
    } catch {
      /* storage unavailable — nothing to persist */
    }
    return
  }
  frame.boot = 0
  try {
    // Mark the session now, so a reload mid-boot does not replay it.
    sessionStorage.setItem(BOOT_STORAGE_KEY, '1')
  } catch {
    /* storage unavailable */
  }
  bootSkipHandler = () => skipBoot()
  window.addEventListener('keydown', bootSkipHandler)
  window.addEventListener('pointerdown', bootSkipHandler)
  window.addEventListener('wheel', bootSkipHandler, { passive: true })
  window.addEventListener('touchstart', bootSkipHandler, { passive: true })
}

/** Advance boot progress from the render loop (delta in seconds). */
export function advanceBoot(delta: number) {
  if (frame.boot >= 1) {
    clearBootSkipListeners()
    return
  }
  frame.boot = Math.min(1, frame.boot + delta / (BOOT_MS / 1000))
  if (frame.boot >= 1) {
    frame.boot = 1
    clearBootSkipListeners()
  }
}

/** Switch tabs: clears the selection / highlight and hands the camera back to the rig. */
export function setTab(tab: number) {
  const t = tab < 0 ? 0 : tab > TAB_COUNT - 1 ? TAB_COUNT - 1 : tab
  if (frame.tab === t) return
  if (frame.selectedId) {
    frame.selectedId = null
  }
  clearGraphHighlight()
  frame.orbitActive = 0
  frame.focusBlend = 0
  frame.tab = t
  fx.kick = 1
  emit()
}

/** React subscription for values that must re-render UI. */
export function useSceneValue<T>(read: () => T): T {
  return useSyncExternalStore(subscribe, read)
}

/** Clamp helpers */
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
export const smooth = (v: number) => {
  const t = clamp01(v)
  return t * t * (3 - 2 * t)
}
export const ramp = (v: number, a: number, b: number) => clamp01((v - a) / (b - a))
