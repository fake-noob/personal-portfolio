import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Briefcase, ChevronLeft, ChevronRight, MapPin } from 'lucide-react'
import { usePortfolioData } from '../../data/portfolioStore'
import { useNetworkGraph } from '../../three/networkData'
import { selectProject } from '../../three/sceneStore'
import { ScrambleText } from '../../utils/useScramble'

const KICKER = '03 — Experiences'

/**
 * Tab 02 — Applied Experiences, as a "debrief": three roles, one at a time.
 *
 * A vertical timeline rail on the left steps between roles; picking a role
 * also selects that role's gold output head in the neural network behind the
 * glass, so the prerequisite skills and coursework it drew on light up (the
 * depth-of-field relaxes while a role is selected, per SceneCanvas).
 */

const RAIL: Record<string, string> = {
  edgefirm: 'EdgeFirm',
  ibagrads: 'IBAGrads',
  enigma: 'Enigma',
}

const STATS: Record<string, { k: string; l: string }[]> = {
  edgefirm: [
    { k: '3', l: 'sprints delivered' },
    { k: '3', l: 'repos in the live stack' },
    { k: '1', l: 'client project through UAT' },
  ],
  ibagrads: [
    { k: '~70', l: 'students taught' },
    { k: '4', l: 'batches' },
    { k: '1st', l: 'in the IBA entry test' },
  ],
  enigma: [
    { k: '20', l: 'person team led' },
    { k: '16', l: 'competing teams' },
    { k: '144', l: 'participants' },
  ],
}

export default function ExperienceTab() {
  const { experiences: experience } = usePortfolioData()
  const graph = useNetworkGraph()
  const [active, setActive] = useState(0)
  const index = Math.min(active, Math.max(0, experience.length - 1))
  const role = experience[index]
  const nodeId = role ? graph.roleNodeId[role.id] : null

  // Selecting a role lights its head + prerequisites in the network behind.
  useEffect(() => {
    if (nodeId) selectProject(nodeId)
  }, [nodeId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') setActive((i) => Math.max(0, i - 1))
      else if (e.key === 'ArrowRight') setActive((i) => Math.min(experience.length - 1, i + 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [experience.length])

  const stats = useMemo(() => (role ? STATS[role.id] ?? [] : []), [role])

  // Deleting roles can leave the cursor past the end; keep it in range.
  useEffect(() => {
    setActive((i) => Math.min(i, Math.max(0, experience.length - 1)))
  }, [experience.length])
  const railLabel = (r: (typeof experience)[number]) => RAIL[r.id] ?? (r.org || r.title || 'Role')

  // The store can legitimately be empty (fresh import, cleared data).
  if (!role) return null

  return (
    <div className="flex h-full items-stretch px-4 pt-5 pb-24 sm:px-8">
      <div className="mx-auto flex w-full max-w-5xl gap-5 sm:gap-8">
        {/* timeline rail */}
        <div className="pointer-events-auto flex w-[132px] shrink-0 flex-col justify-center gap-1 sm:w-[176px]">
          <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.32em] text-teal-300/70">
            <ScrambleText text={KICKER} delay={40} ms={650} />
          </p>
          {/* Scrolls on its own when the store grows past what fits. */}
          <div
            data-scroll
            className="relative flex max-h-[52vh] flex-col gap-1 overflow-y-auto pr-1 [scrollbar-width:thin]"
          >
            <span className="absolute left-[7px] top-3 bottom-3 w-px bg-gradient-to-b from-teal-400/40 via-white/10 to-transparent" />
            {experience.map((r, i) => {
              const on = i === index
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setActive(i)}
                  aria-current={on}
                  className="group relative flex items-start gap-3 rounded-xl py-2 pr-2 text-left transition-colors"
                >
                  <span
                    className={`relative z-10 mt-[5px] h-[15px] w-[15px] shrink-0 rounded-full border transition-all duration-300 ${
                      on
                        ? 'border-teal-300/80 bg-teal-400/30 shadow-[0_0_14px_rgba(0,180,210,0.55)]'
                        : 'border-white/20 bg-[#050b16] group-hover:border-white/40'
                    }`}
                  >
                    {on && (
                      <span className="absolute inset-[3px] rounded-full bg-teal-200/90" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span
                      className={`block truncate text-[12px] font-medium transition-colors ${
                        on ? 'text-zinc-50' : 'text-zinc-500 group-hover:text-zinc-300'
                      }`}
                    >
                      {railLabel(r)}
                    </span>
                    <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-[0.16em] text-zinc-600">
                      {r.period}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          <div className="mt-4 flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous role"
              disabled={index === 0}
              onClick={() => setActive(index - 1)}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 text-zinc-400 transition-colors hover:border-teal-300/50 hover:text-teal-200 disabled:opacity-25"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Next role"
              disabled={index === experience.length - 1}
              onClick={() => setActive(Math.min(experience.length - 1, index + 1))}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 text-zinc-400 transition-colors hover:border-teal-300/50 hover:text-teal-200 disabled:opacity-25"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <span className="ml-1 font-mono text-[9px] uppercase tracking-[0.2em] text-zinc-600">
              ← →
            </span>
          </div>
        </div>

        {/* the debrief card */}
        <div className="pointer-events-auto flex min-w-0 flex-1 items-center">
          <AnimatePresence mode="wait">
            <motion.article
              key={role.id}
              initial={{ opacity: 0, y: 18, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -14, filter: 'blur(6px)' }}
              transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              className="glass w-full rounded-[24px] p-5 sm:p-7"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-balance break-words text-lg font-semibold leading-snug text-zinc-50 sm:text-2xl">
                    {role.title}
                  </h2>
                  <p className="mt-1 break-words text-sm font-medium accent-text">{role.org}</p>
                </div>
                {role.highlight && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[9px] accent-text">
                    <Briefcase className="h-2.5 w-2.5" /> highlight
                  </span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10px] text-zinc-500">
                <span>{role.period}</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" /> {role.location}
                </span>
              </div>

              {stats.length > 0 && (
                <div className="mt-4 grid grid-cols-3 gap-2 border-y border-white/10 py-3">
                  {stats.map((s) => (
                    <div key={s.l}>
                      <p className="font-display text-lg font-semibold leading-none text-teal-100 sm:text-2xl">
                        {s.k}
                      </p>
                      <p className="mt-1 font-mono text-[9px] uppercase leading-tight tracking-[0.12em] text-zinc-500">
                        {s.l}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <ul
                data-scroll
                className="mt-3 max-h-[34vh] space-y-2 overflow-y-auto pr-1.5 [scrollbar-width:thin]"
              >
                {role.bullets.map((b, i) => (
                  <li
                    key={`${i}-${b.text}`}
                    className="flex gap-2 break-words text-[12.5px] leading-relaxed text-zinc-400 sm:text-[13px]"
                  >
                    <span className="accent-text mt-[1px] shrink-0">▸</span>
                    <span className="min-w-0 whitespace-pre-line">{b.text}</span>
                  </li>
                ))}
              </ul>

              {nodeId && (
                <p className="mt-3 truncate font-mono text-[9px] uppercase tracking-[0.2em] text-zinc-600">
                  network: {role.networkLabel} · prerequisites lit
                </p>
              )}
            </motion.article>
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
