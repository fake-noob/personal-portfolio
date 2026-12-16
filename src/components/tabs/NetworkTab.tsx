import { traverse, useNetworkGraph } from '../../three/networkData'
import { frame, selectProject, useSceneValue } from '../../three/sceneStore'
import { ScrambleText } from '../../utils/useScramble'

const KICKER = '02 — The Network'

/** Read-out name that scramble-decodes once per selection (keeps real text for AT). */
function TraversalName({ text }: { text: string }) {
  return <ScrambleText text={text} ms={420} />
}

/**
 * Tab 1 — the interactive neural network overlay.
 *
 * Purely informational (pointer-events-none) so the entire screen stays a
 * drag-to-revolve zone over the WebGL canvas. When an output node is clicked,
 * the small card lists exactly what the reverse traversal lit up.
 */
export default function NetworkTab() {
  const graph = useNetworkGraph()
  const { columns } = graph
  const selectedId = useSceneValue(() => frame.selectedId)
  const lit = selectedId ? traverse(selectedId, graph) : null
  const selected = selectedId ? graph.nodeById.get(selectedId) : undefined
  // Project heads only zoom halfway — the read-out stays a hint, not a card,
  // because the user keeps free camera to explore the lit graph.
  const freeLook = !!selected && selected.col === 3

  const litNames = lit
    ? [...lit.nodes].filter((n) => n !== selectedId)
    : []

  const heads = columns
    .map((c, i) => ({ col: c, i }))
    .filter(({ col }) => col.output)

  return (
    <div className="relative flex h-full flex-col justify-between p-5 sm:p-7">
      {/* Kicker */}
      <div>
        <p className="font-mono text-[10px] uppercase tracking-[0.35em] text-teal-300/70">
          <ScrambleText text={KICKER} delay={40} ms={650} />
        </p>
        <h2 className="mt-1 max-w-md text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
          Multi-head architecture
        </h2>
      </div>

      {/* Head index — the 9 clickable outputs, without hunting for dots */}
      <aside className="pointer-events-auto absolute right-3 top-4 hidden w-[196px] flex-col gap-3 sm:flex">
        {heads.map(({ col }) => (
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
                        ? 'border-teal-300/60 bg-[rgba(0,150,180,0.26)] text-zinc-50'
                        : 'border-white/[0.07] bg-[rgba(4,12,24,0.45)] text-zinc-400 hover:border-teal-300/35 hover:text-zinc-100'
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

      {/* Legend + instructions + traversal read-out, pinned bottom-left */}
      <div className="max-w-md space-y-3">
        {lit && selected && (
          <div className="glass rounded-2xl p-4">
            <p className="font-mono text-[9px] uppercase tracking-[0.28em] text-teal-300/70">
              reverse traversal
            </p>
            <p className="mt-1 text-sm font-semibold text-zinc-50">
              <TraversalName key={selected.id} text={selected.id} />
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              {litNames.length} prerequisite{litNames.length === 1 ? '' : 's'} lit ·{' '}
              {lit.edges.size} connections active
            </p>
            {freeLook ? (
              <p className="mt-2 font-mono text-[10px] leading-relaxed text-teal-200/80">
                free look — drag anywhere to revolve around the highlighted path
              </p>
            ) : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {litNames.slice(0, 10).map((n) => (
                <span
                  key={n}
                  className="rounded-full border border-[rgba(0,150,180,0.35)] bg-[rgba(0,150,180,0.12)] px-2 py-0.5 font-mono text-[9px] text-teal-100/90"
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
            drag to revolve 360° · gold head = fly-in focus · cyan head = mid-zoom
            highlight you can orbit · esc to release
          </p>
        </div>
      </div>
    </div>
  )
}
