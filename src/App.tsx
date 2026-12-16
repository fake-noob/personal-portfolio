import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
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
import { beginBoot, selectProject, setTab, TAB_COUNT } from './three/sceneStore'
import BootSequence from './components/BootSequence'

const TABS = [IntroTab, NetworkTab, ExperienceTab, ProjectsTab, CertsTab, ContactTab]
const SLUGS = ['intro', 'network', 'experience', 'projects', 'certifications', 'contact']

function tabFromHash(): number {
  const i = SLUGS.indexOf(window.location.hash.replace('#', '').trim())
  return i < 0 ? 0 : i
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

  // First-load boot sequence — once per session, skipped for reduced motion
  // and deep links to tabs other than the intro (see sceneStore.beginBoot).
  useEffect(() => {
    beginBoot()
  }, [])

  // Losing the unlock (relock, expired tab) must take the editor with it —
  // the drawer is never left mounted for a locked session.
  useEffect(() => {
    if (!owner.unlocked) {
      setStudioOpen(false)
      setGateOpen(false)
    }
  }, [owner.unlocked])

  const go = useCallback((next: number) => {
    const t = Math.max(0, Math.min(TAB_COUNT - 1, next))
    setTabState(t)
    setTab(t) // mirror into the scene store for the canvas
    if (window.location.hash !== `#${SLUGS[t]}`) {
      history.replaceState(null, '', `#${SLUGS[t]}`)
    }
  }, [])

  // Adopt the hash the page was opened with, and follow later changes to it
  // (a shared #projects link opened in an existing tab).
  useEffect(() => {
    const adopt = () => {
      const t = tabFromHash()
      setTabState(t)
      setTab(t)
    }
    adopt()
    window.addEventListener('hashchange', adopt)
    return () => window.removeEventListener('hashchange', adopt)
  }, [])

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
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        go(tab + 1)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        go(tab - 1)
      } else if (e.key === 'Escape') {
        selectProject(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tab, go, studioOpen, gateOpen])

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
      go(tab + (e.deltaY > 0 ? 1 : -1))
    }
    window.addEventListener('wheel', onWheel, { passive: true })
    return () => window.removeEventListener('wheel', onWheel)
  }, [tab, go, studioOpen, gateOpen])

  const Active = TABS[tab]

  return (
    <div className="grain relative h-[100dvh] w-full overflow-hidden bg-gradient-to-b from-black to-[#020813]">
      {/* Full-screen WebGL background, fixed across all tabs */}
      <SceneCanvas />

      {/* First-load hairline; decorative and non-blocking */}
      <BootSequence />

      {/* Tab panels cross-fade above it; each panel decides its own hit-testing */}
      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 14, scale: 1.03, filter: 'blur(14px)' }}
          animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -10, scale: 0.985, filter: 'blur(12px)' }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-none absolute inset-0 z-10"
        >
          <Active />
        </motion.div>
      </AnimatePresence>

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
