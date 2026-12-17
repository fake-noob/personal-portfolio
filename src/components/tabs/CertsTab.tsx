import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { ShieldCheck } from 'lucide-react'
import { usePortfolioData } from '../../data/portfolioStore'
import { ScrambleText } from '../../utils/useScramble'

const KICKER = '05 — Certifications'

/**
 * Tab 04 — Certifications as a shelf in a dark room.
 *
 * The cards are rendered bright; a near-opaque dark layer sits on top with a
 * radial-gradient MASK mapped to the smoothed pointer, so the beam is what
 * lights them. The root opts back into pointer events — the tab wrapper in
 * App.tsx is pointer-events-none, which is why the torch used to be frozen at
 * its default position.
 *
 * Each plaque also measures its own distance to the beam and writes a 0..1
 * --lit variable, so the glass lifts, the border warms and a specular glint
 * sweeps across it only when the light is actually on it.
 */

const BEAM = 330 // px radius
const CLEAR = 58 // % of the radius that is fully lit

export default function CertsTab() {
  const { certifications } = usePortfolioData()
  const frame = useRef<HTMLDivElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const cards = useRef<(HTMLElement | null)[]>([])
  const target = useRef({ x: -1, y: -1 })
  const cur = useRef({ x: -1, y: -1 })
  // Grown lazily: the store can hydrate or change length at any time.
  const levels = useRef<number[]>([])
  const entered = useRef(false)
  const start = useRef(0)

  useEffect(() => {
    const el = frame.current
    if (!el) return
    const r = el.getBoundingClientRect()
    cur.current.x = r.width * 0.5
    cur.current.y = r.height * 0.42
    start.current = performance.now()
  }, [])

  useEffect(() => {
    let raf = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const el = frame.current
      if (!el) return
      const rect = el.getBoundingClientRect()

      // Teach the interaction: one slow sweep across the shelf on arrival.
      // Until the pointer arrives the beam rests where the sweep left it
      // instead of drifting off-screen toward an unset target.
      if (!entered.current) {
        const p = Math.min(1, (now - start.current) / 1500)
        const ease = p * p * (3 - 2 * p)
        cur.current.x = rect.width * (0.08 + ease * 0.78)
        cur.current.y = rect.height * (0.34 + Math.sin(ease * Math.PI) * 0.1)
      } else {
        cur.current.x += (target.current.x - cur.current.x) * 0.16
        cur.current.y += (target.current.y - cur.current.y) * 0.16
      }

      el.style.setProperty('--fx', `${cur.current.x.toFixed(1)}px`)
      el.style.setProperty('--fy', `${cur.current.y.toFixed(1)}px`)

      // per-plaque light level
      cards.current.forEach((card, i) => {
        if (!card) return
        const c = card.getBoundingClientRect()
        const dx = c.left + c.width / 2 - rect.left - cur.current.x
        const dy = c.top + c.height / 2 - rect.top - cur.current.y
        const d = Math.hypot(dx, dy)
        const want = Math.max(0, Math.min(1, 1 - d / (BEAM * 0.92)))
        const prev = levels.current[i] ?? 0
        levels.current[i] = prev + (want - prev) * 0.14
        card.style.setProperty('--lit', levels.current[i].toFixed(3))
      })
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  const onMove = (e: ReactPointerEvent<HTMLElement>) => {
    const r = frame.current?.getBoundingClientRect()
    if (!r) return
    if (!entered.current) {
      entered.current = true
      cur.current.x = e.clientX - r.left
      cur.current.y = e.clientY - r.top
    }
    target.current.x = e.clientX - r.left
    target.current.y = e.clientY - r.top
  }

  // Three plaques per ledge, as many ledges as the store needs.
  const perShelf = 3
  const shelves: (typeof certifications)[] = []
  for (let i = 0; i < certifications.length; i += perShelf) {
    shelves.push(certifications.slice(i, i + perShelf))
  }

  return (
    <div
      className="pointer-events-auto flex h-full flex-col px-4 pt-5 pb-24 sm:px-8"
      onPointerMove={onMove}
      onPointerDown={onMove}
    >
      <div className="mx-auto w-full max-w-5xl">
        <p className="font-mono text-[10px] uppercase tracking-[0.35em] text-amber/70">
          <ScrambleText text={KICKER} delay={40} ms={650} />
        </p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
          The shelf, lit by your cursor
        </h2>
        <p className="mt-2 max-w-lg text-sm text-zinc-500">
          {certifications.length === 1
            ? 'One plaque in a dark room.'
            : `${certifications.length} plaques in a dark room.`}{' '}
          Move the light — or drag on a touch screen — to read them.
        </p>
      </div>

      <div
        ref={frame}
        className="relative mx-auto mt-6 flex min-h-0 w-full max-w-5xl flex-1 [perspective:1100px]"
      >
        {/* The shelves scroll if the store grows; the beam and the darkness
            stay pinned to the frame, so the light never scrolls away. */}
        <div
          ref={layer}
          data-scroll
          className="flex min-h-0 w-full flex-col justify-center gap-9 overflow-y-auto pr-1 [scrollbar-width:thin]"
        >
        {shelves.map((shelf, si) => (
          <div key={si} className="relative">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {shelf.map((c, i) => {
                const idx = si * perShelf + i
                return (
                  <article
                    key={c.id}
                    ref={(el) => {
                      cards.current[idx] = el
                    }}
                    className="cert-card group relative rounded-2xl border bg-amber/[0.08] p-4 backdrop-blur-xl"
                    style={{ ['--lit' as string]: 0 }}
                  >
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-amber" />
                      <span className="font-mono text-[8.5px] uppercase tracking-[0.24em] text-bone/60">
                        certified
                      </span>
                    </div>
                    <h3 className="mt-2 text-[13.5px] font-medium leading-snug text-zinc-50">
                      {c.title}
                    </h3>
                    <p className="cert-issuer mt-1 font-mono text-[10px] uppercase tracking-[0.16em] text-amber/80">
                      {c.issuer}
                    </p>
                  </article>
                )
              })}
            </div>

            {/* the ledge the plaques stand on */}
            <div className="shelf-ledge pointer-events-none mt-2 h-px w-full" />
          </div>
        ))}
        </div>

        {/* darkness everywhere except the beam */}
        <div
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            background: 'rgba(11, 9, 7, 0.955)',
            maskImage: `radial-gradient(circle ${BEAM}px at var(--fx, 50%) var(--fy, 42%), transparent 0%, transparent ${CLEAR}%, black 96%)`,
            WebkitMaskImage: `radial-gradient(circle ${BEAM}px at var(--fx, 50%) var(--fy, 42%), transparent 0%, transparent ${CLEAR}%, black 96%)`,
            maskRepeat: 'no-repeat',
            WebkitMaskRepeat: 'no-repeat',
          }}
        />

        {/* amber halo + warm edge inside the beam */}
        <div
          className="pointer-events-none absolute inset-0 z-20 mix-blend-screen"
          style={{
            background: `radial-gradient(circle ${BEAM * 0.86}px at var(--fx, 50%) var(--fy, 42%), rgba(var(--amber-rgb), 0.17), rgba(var(--amber-rgb), 0.05) 54%, transparent 78%)`,
          }}
        />

        {/* a few motes that only exist inside the beam */}
        <div
          className="pointer-events-none absolute inset-0 z-20"
          style={{
            backgroundImage:
              'radial-gradient(1.5px 1.5px at 20% 30%, rgba(var(--bone-rgb), 0.9), transparent), radial-gradient(1px 1px at 63% 68%, rgba(var(--bone-rgb), 0.7), transparent), radial-gradient(1.5px 1.5px at 82% 22%, rgba(var(--amber-rgb), 0.65), transparent), radial-gradient(1px 1px at 38% 78%, rgba(var(--bone-rgb), 0.75), transparent), radial-gradient(1px 1px at 55% 18%, rgba(var(--bone-rgb), 0.55), transparent)',
            maskImage: `radial-gradient(circle ${BEAM * 0.8}px at var(--fx, 50%) var(--fy, 42%), black 0%, transparent 72%)`,
            WebkitMaskImage: `radial-gradient(circle ${BEAM * 0.8}px at var(--fx, 50%) var(--fy, 42%), black 0%, transparent 72%)`,
            mixBlendMode: 'screen',
          }}
        />
      </div>
    </div>
  )
}
