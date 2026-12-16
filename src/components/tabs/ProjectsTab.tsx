import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUpRight, Github, X } from 'lucide-react'
import { usePortfolioData, type ProjectItem } from '../../data/portfolioStore'
import { useNetworkGraph } from '../../three/networkData'
import { selectProject } from '../../three/sceneStore'
import { ScrambleText } from '../../utils/useScramble'

const KICKER = '04 — Projects & Deliverables'

/**
 * Tab 03 — Projects & Deliverables, as a "build inspector".
 *
 * A bento grid keeps all six projects on one screen (no scrolling). Hovering
 * a tile lights that project's subgraph in the network behind the glass —
 * sweeping across the grid visibly flickers the graph between traversals.
 * Clicking expands a compact case study next to the grid.
 */

function tileSpan(p: ProjectItem) {
  if (p.span === 'large') return 'col-span-2 row-span-1'
  return 'col-span-1'
}

export default function ProjectsTab() {
  const { projects } = usePortfolioData()
  const { projectNodeId } = useNetworkGraph()
  const [openId, setOpenId] = useState<string | null>(null)
  const open = projects.find((p) => p.id === openId) ?? null

  // Keep the network in sync with whatever is being inspected.
  useEffect(() => {
    if (openId) selectProject(projectNodeId[openId] ?? null)
  }, [openId, projectNodeId])

  // Leaving the tab clears the highlight (the tab wrapper unmounts us, but the
  // selection lives in the scene store).
  useEffect(() => () => selectProject(null), [])

  const hover = (id: string | null) => {
    if (openId) return // an open case study owns the selection
    selectProject(id ? projectNodeId[id] ?? null : null)
  }

  return (
    <div className="flex h-full gap-4 px-4 pt-5 pb-24 sm:gap-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-6xl gap-4 sm:gap-6">
        {/* bento grid */}
        <div className="pointer-events-auto flex min-w-0 flex-1 flex-col">
          <div className="mb-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.32em] text-teal-300/70">
              <ScrambleText text={KICKER} delay={40} ms={650} />
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
              Things I&apos;ve shipped
            </h2>
            <p className="mt-1.5 font-mono text-[10px] text-zinc-600">
              hover a tile — the network behind lights its prerequisites
            </p>
          </div>

          {/* Rows share the height while they fit; once the store has more
              projects than that, the grid scrolls (and data-scroll keeps the
              wheel from paging to another tab). */}
          <div
            data-scroll
            className="grid min-h-0 flex-1 auto-rows-[minmax(92px,1fr)] grid-cols-2 gap-2.5 overflow-y-auto pr-0.5 [scrollbar-width:thin] sm:gap-3"
          >
            {projects.map((p, i) => {
              const on = openId === p.id
              return (
                <motion.button
                  key={p.id}
                  type="button"
                  initial={{ opacity: 0, y: 22 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.05 * i, ease: [0.22, 1, 0.36, 1] }}
                  onMouseEnter={() => hover(p.id)}
                  onMouseLeave={() => hover(null)}
                  onFocus={() => hover(p.id)}
                  onBlur={() => hover(null)}
                  onClick={() => setOpenId(on ? null : p.id)}
                  className={`${tileSpan(p)} group relative flex flex-col justify-between overflow-hidden rounded-2xl border p-3.5 text-left transition-all duration-300 sm:p-4 ${
                    on
                      ? 'border-teal-300/55 bg-[rgba(0,150,180,0.18)] shadow-[0_0_40px_rgba(0,150,180,0.18)]'
                      : 'border-[rgba(0,150,180,0.18)] bg-[rgba(4,12,24,0.55)] hover:border-teal-300/40 hover:bg-[rgba(0,150,180,0.12)]'
                  } backdrop-blur-xl`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="break-words text-[13px] font-semibold leading-tight text-zinc-50 sm:text-[15px]">
                        {p.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 font-mono text-[9px] leading-relaxed text-zinc-500">
                        {p.subtitle}
                      </p>
                    </div>
                    <ArrowUpRight
                      className={`h-3.5 w-3.5 shrink-0 transition-transform duration-300 ${
                        on ? 'text-teal-200' : 'text-zinc-600 group-hover:text-zinc-400'
                      }`}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1">
                    {p.tech.slice(0, p.span === 'large' ? 5 : 3).map((t) => (
                      <span
                        key={t}
                        className="rounded-full border border-[rgba(0,150,180,0.25)] bg-[rgba(0,150,180,0.07)] px-1.5 py-0.5 font-mono text-[8.5px] text-teal-100/70"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </motion.button>
              )
            })}
          </div>
        </div>

        {/* case study */}
        <div className="pointer-events-auto hidden w-[380px] shrink-0 lg:block">
          <AnimatePresence mode="wait">
            {open ? (
              <motion.article
                key={open.id}
                initial={{ opacity: 0, x: 26 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                className="glass flex h-full flex-col rounded-[22px] p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="break-words text-base font-semibold leading-snug text-zinc-50">
                      {open.title}
                    </h3>
                    <p className="mt-1 break-words font-mono text-[9px] uppercase tracking-[0.16em] text-zinc-500">
                      {open.subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close case study"
                    onClick={() => setOpenId(null)}
                    className="shrink-0 rounded-full border border-white/10 p-1 text-zinc-500 transition-colors hover:border-white/30 hover:text-zinc-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>

                {/* Long descriptions scroll in place rather than pushing the
                    bullets and the repository link out of the card. */}
                <p
                  data-scroll
                  className="mt-3 max-h-[24vh] shrink-0 overflow-y-auto whitespace-pre-line break-words pr-1 text-[12.5px] leading-relaxed text-zinc-400 [scrollbar-width:thin]"
                >
                  {open.description}
                </p>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {open.tech.map((t) => (
                    <span
                      key={t}
                      className="rounded-full border border-[rgba(0,150,180,0.3)] bg-[rgba(0,150,180,0.1)] px-2 py-0.5 font-mono text-[9px] text-teal-100/85"
                    >
                      {t}
                    </span>
                  ))}
                </div>

                <ul
                  data-scroll
                  className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto border-t border-white/10 pt-3 pr-1 [scrollbar-width:thin]"
                >
                  {open.bullets.map((b, i) => (
                    <li
                      key={`${i}-${b}`}
                      className="flex gap-2 break-words text-[12.5px] leading-relaxed text-zinc-400"
                    >
                      <span className="accent-text mt-[1px] shrink-0">▸</span>
                      <span className="min-w-0 whitespace-pre-line">{b}</span>
                    </li>
                  ))}
                </ul>

                {open.github && (
                  <a
                    href={open.github}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1.5 self-start rounded-full border border-[rgba(0,150,180,0.3)] bg-[rgba(0,150,180,0.1)] px-3 py-1.5 font-mono text-[10px] text-teal-100/85 transition-colors hover:border-teal-300/60 hover:text-white"
                  >
                    <Github className="h-3 w-3" /> repository
                  </a>
                )}
              </motion.article>
            ) : (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex h-full flex-col justify-center rounded-[22px] border border-dashed border-white/10 p-6 text-center"
              >
                <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-zinc-600">
                  open a tile
                </p>
                <p className="mt-2 text-[12.5px] leading-relaxed text-zinc-500">
                  Click any project to read the build notes. Hovering lights up
                  the stack it was made from in the network behind.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
