import { useCallback, useEffect, useRef, useState } from 'react'
import SceneCanvas from './three/SceneCanvas'
import TabControls from './components/TabControls'
import IntroTab from './components/tabs/IntroTab'
import NetworkTab from './components/tabs/NetworkTab'
import ExperienceTab from './components/tabs/ExperienceTab'
import ProjectsTab from './components/tabs/ProjectsTab'
import CertsTab from './components/tabs/CertsTab'
import ContactTab from './components/tabs/ContactTab'
import StudioTrigger from './components/studio/StudioTrigger'
import PortfolioManagerDrawer from './components/studio/PortfolioManagerDrawer'
import OwnerGate from './components/owner/OwnerGate'
import { lockOwner, useOwnerMode } from './data/portfolioStore'
import { beginBoot, selectProject, setGraphHighlight, setTab, TAB_COUNT, useQuality, REDUCED_MOTION } from './three/sceneStore'
import BootSequence from './components/BootSequence'

const TABS = [IntroTab, NetworkTab, ExperienceTab, ProjectsTab, CertsTab, ContactTab]
const SLUGS = ['intro', 'network', 'experience', 'projects', 'certifications', 'contact']

function tabFromHash(): number {
  const i = SLUGS.indexOf(window.location.hash.replace('#', '').trim())
  return i < 0 ? 0 : i
}

/**
 * Shutter transition — 6-blade iris over the tab swap (Task 7).
 * Closes in 180 ms, the content swaps at full close, then the iris opens in
 * 260 ms. Low quality uses a simple fade. Reduced motion never mounts it.
 */
function Shutter({
  phase,
  mode,
  run,
}: {
  phase: 'closing' | 'opening'
  mode: 'iris' | 'fade'
  run: number
}) {
  return (
    <div className="shutter-root" aria-hidden="true" data-shutter={phase} data-mode={mode}>
      <div key={run} className="absolute inset-0">
        {mode === 'iris' ? (
          <>
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="shutter-blade"
                data-phase={phase}
                style={{ ['--rot' as string]: `${i * 60}deg` }}
              />
            ))}
            <div className="shutter-grain" />
          </>
        ) : (
          <div className="shutter-fade" data-phase={phase} />
        )}
      </div>
    </div>
  )
}

/**
 * Discrete tab system: no navigation bar, no free scrolling.
 * The user moves strictly with the on-screen Up/Down buttons, the
 * ArrowUp / ArrowDown keys, or one wheel notch per step; the WebGL canvas
 * stays fixed behind everything and the tab is mirrored into the URL hash.
 */
export default function App() {
  const [tab, setTabState] = useState(tabFromHash)
  const [studioOpen, setStudioOpen] = useState(false)
  const [gateOpen, setGateOpen] = useState(false)
  const owner = useOwnerMode()
  const quality = useQuality()

  const tabRef = useRef(tab)
  tabRef.current = tab
  const tierRef = useRef(quality.tier)
  tierRef.current = quality.tier
  const closingRef = useRef(false)
  const shutterTimers = useRef<number[]>([])
  const [shutter, setShutter] = useState<{
    phase: 'closing' | 'opening'
    mode: 'iris' | 'fade'
    run: number
  } | null>(null)

  // First-load boot sequence — once per session, skipped for reduced motion
  // and deep links to tabs other than the intro (see sceneStore.beginBoot).
  useEffect(() => {
    beginBoot()
  }, [])

  useEffect(
    () => () => {
      shutterTimers.current.forEach((id) => window.clearTimeout(id))
      shutterTimers.current = []
    },
    [],
  )

  // Losing the unlock (relock, expired tab) must take the editor with it —
  // the drawer is never left mounted for a locked session.
  useEffect(() => {
    if (!owner.unlocked) {
      setStudioOpen(false)
      setGateOpen(false)
    }
  }, [owner.unlocked])

  const applyTab = useCallback((t: number) => {
    setTabState(t)
    setTab(t) // mirror into the scene store for the canvas
    if (window.location.hash !== `#${SLUGS[t]}`) {
      history.replaceState(null, '', `#${SLUGS[t]}`)
    }
  }, [])

  const go = useCallback(
    (next: number) => {
      const t = Math.max(0, Math.min(TAB_COUNT - 1, next))
      if (t === tabRef.current || closingRef.current) return
      // Reduced motion: instant swap, no iris.
      if (REDUCED_MOTION) {
        applyTab(t)
        return
      }
      // A new step during the iris-open phase interrupts it cleanly.
      shutterTimers.current.forEach((id) => window.clearTimeout(id))
      shutterTimers.current = []
      closingRef.current = true
      // Low quality: simple fade. Otherwise: 6-blade iris shutter.
      const mode: 'iris' | 'fade' = tierRef.current === 'low' ? 'fade' : 'iris'
      const closeMs = mode === 'fade' ? 110 : 180
      const openMs = mode === 'fade' ? 140 : 260
      const run = Date.now()
      setShutter({ phase: 'closing', mode, run })
      const closeTimer = window.setTimeout(() => {
        // Content swaps at full close. Navigation input is unblocked here, so
        // the block lasts only the closing phase (180 ms, well under 450 ms).
        applyTab(t)
        closingRef.current = false
        setShutter({ phase: 'opening', mode, run })
        const openTimer = window.setTimeout(() => {
          setShutter(null)
        }, openMs)
        shutterTimers.current.push(openTimer)
      }, closeMs)
      shutterTimers.current.push(closeTimer)
    },
    [applyTab],
  )

  // Adopt the hash the page was opened with, and follow later changes to it
  // (a shared #projects link opened in an existing tab).
  useEffect(() => {
    const adopt = () => {
      const t = tabFromHash()
      applyTab(t)
    }
    adopt()
    window.addEventListener('hashchange', adopt)
    return () => window.removeEventListener('hashchange', adopt)
  }, [applyTab])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The studio owns the keyboard while it is open: Escape closes it and
      // arrows must not page the tabs underneath.
      if (studioOpen || gateOpen) {
        if (e.key === 'Escape') {
          e.preventDefault()
          if (studioOpen) setStudioOpen(false)
          else setGateOpen(false)
        }
        return
      }
      // Typing in a field (search, job description, studio) must not page tabs.
      const target = e.target as HTMLElement | null
      const typing =
        !!target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (typing) {
        if (e.key === 'Escape') {
          target.blur()
          selectProject(null)
          setGraphHighlight(null)
        }
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        go(tabRef.current + 1)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        go(tabRef.current - 1)
      } else if (e.key === 'Escape') {
        selectProject(null)
        setGraphHighlight(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, studioOpen, gateOpen])

  /** One discrete step per wheel notch / trackpad flick. */
  useEffect(() => {
    let last = 0
    const onWheel = (e: WheelEvent) => {
      if (studioOpen || gateOpen) return
      if (Math.abs(e.deltaY) < 4) return
      // Anything marked data-scroll keeps native scrolling.
      if ((e.target as HTMLElement | null)?.closest?.('[data-scroll]')) return
      const now = performance.now()
      if (now - last < 680) return
      last = now
      go(tabRef.current + (e.deltaY > 0 ? 1 : -1))
    }
    window.addEventListener('wheel', onWheel, { passive: true })
    return () => window.removeEventListener('wheel', onWheel)
  }, [go, studioOpen, gateOpen])

  const Active = TABS[tab]

  return (
    <div className="grain relative h-[100dvh] w-full overflow-hidden bg-gradient-to-b from-bg to-bg-1">
      {/* Full-screen WebGL background, fixed across all tabs */}
      <SceneCanvas />

      {/* First-load hairline; decorative and non-blocking */}
      <BootSequence />

      {/* Tab panels swap at full shutter close; each panel decides its own hit-testing */}
      <div key={tab} className="pointer-events-none absolute inset-0 z-10">
        <Active />
      </div>

      {shutter && <Shutter phase={shutter.phase} mode={shutter.mode} run={shutter.run} />}

      <TabControls tab={tab} onTab={go} />

      {/* Owner gate → content studio.
          A locked visitor only ever sees the small padlock; the trigger pill and
          the drawer itself are not mounted until the passphrase check passes. */}
      {!studioOpen && (
        <StudioTrigger
          locked={!owner.unlocked}
          onOpen={() => (owner.unlocked ? setStudioOpen(true) : setGateOpen(true))}
          onLock={lockOwner}
        />
      )}
      {owner.unlocked && (
        <PortfolioManagerDrawer open={studioOpen} onClose={() => setStudioOpen(false)} />
      )}
      <OwnerGate
        open={gateOpen}
        onClose={() => setGateOpen(false)}
        onUnlocked={() => setStudioOpen(true)}
      />
    </div>
  )
}
