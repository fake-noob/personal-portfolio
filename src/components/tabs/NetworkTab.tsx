import { useEffect, useMemo, useState } from 'react'
import { Briefcase, Search, X } from 'lucide-react'
import { usePortfolioData } from '../../data/portfolioStore'
import { matchJobDescription, type JobMatchResult } from '../studio/autoMatch'
import {
  outputsDependingOn,
  traverse,
  unionTraversal,
  useNetworkGraph,
} from '../../three/networkData'
import {
  frame,
  graphHighlight,
  selectProject,
  setGraphHighlight,
  useSceneValue,
} from '../../three/sceneStore'
import { ScrambleText } from '../../utils/useScramble'

const KICKER = '02 — The Network'

interface Suggestion {
  id: string
  nodeId: string
  name: string
  kind: 'skill' | 'course'
}

/**
 * Tab 1 — the interactive neural network overlay.
 *
 * The overlay stays pointer-events-none so the whole screen is a drag-to-revolve
 * zone over the WebGL canvas; only the head index, the search field and the
 * recruiter panel opt back in.
 *
 *  - Search: type a skill/course name, autocomplete from the store, light every
 *    project/role that depends on it (reverse traversal) and fly the camera to
 *    frame the lit set. Enter cycles results, Esc clears.
 *  - Recruiter mode: paste a job description; matching runs locally in the tab
 *    and lights the matched skills/courses + ranked projects/roles.
 */
export default function NetworkTab() {
  const graph = useNetworkGraph()
  const { columns } = graph
  const state = usePortfolioData()
  const selectedId = useSceneValue(() => frame.selectedId)
  const lit = selectedId ? traverse(selectedId, graph) : null
  const selected = selectedId ? graph.nodeById.get(selectedId) : undefined
  // Project heads only zoom halfway — the read-out stays a hint, not a card,
  // because the user keeps free camera to explore the lit graph.
  const freeLook = !!selected && selected.col === 3

  const litNames = lit
    ? [...lit.nodes].filter((n) => n !== selectedId)
    : []

  const heads = columns.filter((c) => c.output)

  /* ---------------- search / command field ---------------- */

  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const allItems = useMemo<Suggestion[]>(
    () => [
      ...state.skills.map((s) => ({ id: s.id, nodeId: s.name, name: s.name, kind: 'skill' as const })),
      ...state.courses.map((c) => ({ id: c.id, nodeId: c.name, name: c.name, kind: 'course' as const })),
    ],
    [state.skills, state.courses],
  )

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const starts = allItems.filter((i) => i.name.toLowerCase().startsWith(q))
    const contains = allItems.filter(
      (i) => !i.name.toLowerCase().startsWith(q) && i.name.toLowerCase().includes(q),
    )
    return [...starts, ...contains].slice(0, 8)
  }, [query, allItems])

  const clampedIndex = matches.length ? Math.min(activeIndex, matches.length - 1) : 0
  const active = matches[clampedIndex] ?? null
  const activeNodeId = active?.nodeId ?? null

  const activeOutputs = useMemo(
    () => (activeNodeId ? outputsDependingOn(activeNodeId, graph) : []),
    [activeNodeId, graph],
  )

  // Light the dependent heads (and their prerequisite subgraph) as the active
  // suggestion changes; fly the camera to frame the lit set.
  useEffect(() => {
    if (!activeNodeId) {
      if (graphHighlight.key?.startsWith('search:')) setGraphHighlight(null)
      return
    }
    const starts = activeOutputs.length ? activeOutputs : [activeNodeId]
    const union = unionTraversal(starts, graph)
    setGraphHighlight({
      key: `search:${activeNodeId}`,
      nodeIds: [...union.nodes],
      edgeIds: [...union.edges],
    })
  }, [activeNodeId, activeOutputs, graph])

  // Leaving tab 1 clears any highlight (search or recruiter).
  useEffect(() => () => setGraphHighlight(null), [])

  const clearSearch = () => {
    setQuery('')
    setActiveIndex(0)
    if (graphHighlight.key?.startsWith('search:')) setGraphHighlight(null)
  }

  /* ---------------- recruiter mode ---------------- */

  const [recruiterOpen, setRecruiterOpen] = useState(false)
  const [jd, setJd] = useState('')
  const [match, setMatch] = useState<JobMatchResult | null>(null)
  const [recruiterError, setRecruiterError] = useState<string | null>(null)

  const clearRecruiterHighlight = () => {
    if (graphHighlight.key?.startsWith('jd:')) setGraphHighlight(null)
  }

  const runMatch = () => {
    const text = jd.trim()
    if (!text) {
      setMatch(null)
      setRecruiterError('Paste a job description first.')
      return
    }
    setRecruiterError(null)
    const result = matchJobDescription(text, state)
    setMatch(result)
    const nodeIds = new Set<string>()
    for (const item of [...result.skills, ...result.courses]) nodeIds.add(item.name)
    for (const r of result.ranked) {
      if (r.matchedCount === 0) continue
      const nodeId = r.kind === 'project' ? graph.projectNodeId[r.id] : graph.roleNodeId[r.id]
      if (nodeId) nodeIds.add(nodeId)
    }
    const edgeIds: number[] = []
    graph.edges.forEach((e, i) => {
      if (nodeIds.has(e.from) && nodeIds.has(e.to)) edgeIds.push(i)
    })
    if (nodeIds.size) {
      setGraphHighlight({ key: `jd:${Date.now()}`, nodeIds: [...nodeIds], edgeIds })
    } else {
      setGraphHighlight(null)
    }
  }

  const clearRecruiter = () => {
    setJd('')
    setMatch(null)
    setRecruiterError(null)
    clearRecruiterHighlight()
  }

  const closeRecruiter = () => {
    setRecruiterOpen(false)
    clearRecruiterHighlight()
  }

  const matchedItems = match ? [...match.skills, ...match.courses] : []
  const rankedMatches = match ? match.ranked.filter((r) => r.matchedCount > 0) : []

  const cycle = (dir: number) => {
    if (!matches.length) return
    setActiveIndex((i) => (Math.min(i, matches.length - 1) + dir + matches.length) % matches.length)
  }

  return (
    <div className="relative flex h-full flex-col justify-between p-5 sm:p-7">
      {/* Kicker */}
      <div>
        <p className="font-mono text-[10px] uppercase tracking-[0.35em] text-amber/70">
          <ScrambleText text={KICKER} delay={40} ms={650} />
        </p>
        <h2 className="mt-1 max-w-md text-2xl font-bold tracking-tight text-bone sm:text-3xl">
          Multi-head architecture
        </h2>
      </div>

      {/* Head index — the 9 clickable outputs, without hunting for dots */}
      <aside className="pointer-events-auto absolute right-3 top-4 hidden w-[196px] flex-col gap-3 sm:flex">
        {heads.map((col) => (
          <div key={col.id}>
            <p className="mb-1.5 flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.24em] text-zinc-500">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: col.color }}
              />
              {col.hint}
            </p>
            <div className="flex flex-col gap-1">
              {col.nodes.map((n) => {
                const on = selectedId === n
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => selectProject(on ? null : n)}
                    className={`truncate rounded-md border px-2 py-1 text-left font-mono text-[10px] transition-all duration-200 ${
                      on
                        ? 'border-amber/60 bg-amber/[0.20] text-bone'
                        : 'border-white/[0.07] bg-bg-1/[0.45] text-zinc-400 hover:border-amber/35 hover:text-bone'
                    }`}
                  >
                    {n}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </aside>

      {/* Legend + instructions + traversal read-out, pinned bottom-left (desktop) */}
      <div className="hidden max-w-md space-y-3 sm:block">
        {lit && selected && (
          <div className="glass rounded-2xl p-4">
            <p className="font-mono text-[9px] uppercase tracking-[0.28em] text-amber/70">
              reverse traversal
            </p>
            <p className="mt-1 text-sm font-semibold text-bone">
              <ScrambleText key={selected.id} text={selected.id} ms={420} />
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              {litNames.length} prerequisite{litNames.length === 1 ? '' : 's'} lit ·{' '}
              {lit.edges.size} connections active
            </p>
            {freeLook ? (
              <p className="mt-2 font-mono text-[10px] leading-relaxed text-amber/80">
                free look — drag anywhere to revolve around the highlighted path
              </p>
            ) : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {litNames.slice(0, 10).map((n) => (
                <span
                  key={n}
                  className="rounded-full border border-amber/35 bg-amber/[0.10] px-2 py-0.5 font-mono text-[9px] text-bone/90"
                >
                  {n}
                </span>
              ))}
              {litNames.length > 10 && (
                <span className="font-mono text-[9px] text-zinc-500">
                  +{litNames.length - 10} more
                </span>
              )}
            </div>
            )}
          </div>
        )}

        <div className="glass rounded-2xl p-4">
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            {columns.map((c) => (
              <li key={c.id} className="flex items-center gap-2">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: c.color }}
                />
                <span className="truncate text-[11px] text-zinc-300">
                  {c.title}
                </span>
                <span className="ml-auto font-mono text-[9px] text-zinc-600">
                  {c.nodes.length}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 font-mono text-[10px] leading-relaxed text-zinc-500">
            drag to revolve 360° · hover a node to reveal its wires · oxide head =
            fly-in focus · verdigris head = mid-zoom highlight you can orbit · esc
            to release
          </p>
        </div>
      </div>

      {/* Search / command field — bottom-centre of tab 1 */}
      <div
        data-scroll
        className="pointer-events-auto absolute bottom-[118px] left-3 right-[76px] z-20 sm:left-1/2 sm:right-auto sm:w-[420px] sm:-translate-x-1/2"
      >
        <div className="glass rounded-2xl p-2">
          <div className="flex items-center gap-2 rounded-xl border border-amber/20 bg-bg/50 px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-amber/70" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActiveIndex(0)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  e.stopPropagation()
                  clearSearch()
                  selectProject(null)
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  cycle(1)
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  e.stopPropagation()
                  cycle(1)
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  e.stopPropagation()
                  cycle(-1)
                }
              }}
              placeholder="search a skill or course"
              aria-label="Search the graph"
              spellCheck={false}
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent font-mono text-[11.5px] text-bone placeholder:text-slate/60 outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={clearSearch}
                className="shrink-0 rounded-full p-0.5 text-slate/70 transition-colors hover:text-bone"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {matches.length > 0 && (
            <div
              data-scroll
              className="mt-1.5 max-h-40 space-y-0.5 overflow-y-auto pr-1 [scrollbar-width:thin]"
            >
              {matches.map((m, i) => {
                const on = i === clampedIndex
                return (
                  <button
                    key={`${m.kind}-${m.id}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setActiveIndex(i)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left font-mono text-[10.5px] transition-colors ${
                      on ? 'bg-amber/[0.16] text-bone' : 'text-zinc-400 hover:bg-white/5 hover:text-bone'
                    }`}
                  >
                    <span className="truncate">{m.name}</span>
                    <span className="shrink-0 font-mono text-[8px] uppercase tracking-[0.16em] text-slate/60">
                      {m.kind}
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {active && (
            <p className="mt-1.5 px-1 font-mono text-[9px] leading-relaxed text-slate/80">
              {activeOutputs.length
                ? `${active.name} → lights ${activeOutputs.length} head${activeOutputs.length === 1 ? '' : 's'}: ${activeOutputs.join(', ')}`
                : `${active.name} → no wired dependents`}
              {' · '}Enter cycles · Esc clears
            </p>
          )}
        </div>
      </div>

      {/* Recruiter mode toggle — small button on tab 1 */}
      <button
        type="button"
        onClick={() => (recruiterOpen ? closeRecruiter() : setRecruiterOpen(true))}
        aria-expanded={recruiterOpen}
        aria-label="Recruiter mode — match a job description"
        className="pointer-events-auto absolute bottom-[122px] right-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-amber/35 bg-bg/70 px-3 py-2 font-mono text-[9.5px] uppercase tracking-[0.18em] text-bone/85 backdrop-blur-xl transition-colors hover:border-amber/70 hover:text-bone"
      >
        <Briefcase className="h-3 w-3" />
        <span className="hidden sm:inline">recruiter mode</span>
        <span className="sm:hidden">JD</span>
      </button>

      {/* Recruiter mode panel */}
      {recruiterOpen && (
        <div
          data-scroll
          className="glass pointer-events-auto absolute bottom-[166px] right-3 z-30 flex max-h-[58vh] w-[min(92vw,360px)] flex-col rounded-2xl p-3.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-amber/70">
                recruiter mode
              </p>
              <p className="mt-0.5 text-[12.5px] font-semibold text-bone">
                Match a job description
              </p>
            </div>
            <button
              type="button"
              aria-label="Close recruiter mode"
              onClick={closeRecruiter}
              className="shrink-0 rounded-full border border-white/10 p-1 text-zinc-500 transition-colors hover:border-white/30 hover:text-bone"
            >
              <X className="h-3 w-3" />
            </button>
          </div>

          <p className="mt-1.5 font-mono text-[9px] leading-relaxed text-slate/70">
            Paste a job description. Matching runs in this tab only — nothing is
            sent anywhere.
          </p>

          <textarea
            value={jd}
            onChange={(e) => setJd(e.target.value)}
            rows={4}
            placeholder="Paste the job description…"
            aria-label="Job description"
            spellCheck={false}
            className="mt-2 w-full resize-y rounded-lg border border-amber/25 bg-bg/60 px-2.5 py-2 font-mono text-[10.5px] leading-relaxed text-bone placeholder:text-slate/50 outline-none transition-colors focus:border-amber/60"
          />

          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={runMatch}
              className="rounded-lg border border-amber/60 bg-amber/[0.22] px-3 py-1.5 font-mono text-[9.5px] uppercase tracking-[0.16em] text-bone transition-colors hover:bg-amber/[0.36]"
            >
              match
            </button>
            <button
              type="button"
              onClick={clearRecruiter}
              className="rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 font-mono text-[9.5px] uppercase tracking-[0.16em] text-zinc-300 transition-colors hover:border-white/30 hover:text-bone"
            >
              clear
            </button>
          </div>

          {recruiterError && (
            <p className="mt-2 font-mono text-[9.5px] leading-relaxed text-rose-300">
              {recruiterError}
            </p>
          )}

          {match && (
            <div
              data-scroll
              className="mt-2.5 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 [scrollbar-width:thin]"
            >
              <div>
                <p className="font-mono text-[8.5px] uppercase tracking-[0.18em] text-amber/70">
                  matched skills &amp; courses · {matchedItems.length}
                </p>
                {matchedItems.length > 0 ? (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {matchedItems.map((m) => (
                      <span
                        key={`${m.kind}-${m.id}`}
                        className="rounded-full border border-amber/40 bg-amber/[0.12] px-1.5 py-0.5 font-mono text-[8.5px] text-bone/90"
                      >
                        {m.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 font-mono text-[9px] text-slate/70">
                    no skills or courses recognised — try naming tools or courses.
                  </p>
                )}
              </div>

              {rankedMatches.length === 0 && (
                <p className="font-mono text-[9px] leading-relaxed text-slate/70">
                  No projects or roles match yet — try naming tools or courses.
                </p>
              )}

              {rankedMatches.map((r) => (
                <div
                  key={`${r.kind}-${r.id}`}
                  className="rounded-xl border border-amber/20 bg-bg/40 p-2.5"
                >
                  <p className="text-[12px] font-semibold leading-snug text-bone">
                    Fit: {r.title} {r.matchedCount}/{r.total} skills matched
                  </p>
                  <p className="mt-0.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate/60">
                    {r.kind} · {r.subtitle}
                  </p>
                  {r.matched.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {r.matched.map((m) => (
                        <span
                          key={m.name}
                          className="rounded-full border border-amber/40 bg-amber/[0.12] px-1.5 py-0.5 font-mono text-[8.5px] text-bone/90"
                        >
                          {m.name}
                        </span>
                      ))}
                    </div>
                  )}
                  {r.missing.length > 0 && (
                    <p className="mt-1.5 font-mono text-[8.5px] leading-relaxed text-slate/70">
                      missing: {r.missing.map((m) => m.name).join(', ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
