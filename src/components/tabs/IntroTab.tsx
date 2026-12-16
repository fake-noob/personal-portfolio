import { useEffect, useRef } from 'react'
import { usePortfolioData } from '../../data/portfolioStore'
import { REDUCED_MOTION, frame, ramp, smooth } from '../../three/sceneStore'
import { ScrambleText } from '../../utils/useScramble'
import ParticlePortrait from '../ParticlePortrait'

/**
 * Tab 0 — Introduction.
 * A centered glassmorphism container, side-by-side layout: rounded-square
 * profile image with a glowing teal border + the intro copy.
 * The neural network sits far behind this glass, blurred and rotating.
 *
 * Every string here comes from the live store, so editing the profile (name,
 * kicker, intro paragraph, photo) updates the tab without a reload.
 */
const KICKER = '01 — Introduction'

export default function IntroTab() {
  const { profile } = usePortfolioData()
  const { education } = profile
  const cardRef = useRef<HTMLDivElement>(null)

  // Boot sequence finale: the glass card focuses in from blur after the line
  // has drawn and the network layers have started coming online. No-op when
  // boot is already finished (reduced motion, reload, deep link).
  useEffect(() => {
    const el = cardRef.current
    if (!el || REDUCED_MOTION || frame.boot >= 1) return
    let raf = 0
    const tick = () => {
      if (frame.boot >= 1) {
        el.style.opacity = ''
        el.style.filter = ''
        el.style.transform = ''
        return
      }
      const f = smooth(ramp(frame.boot, 0.55, 0.97))
      el.style.opacity = String(0.12 + 0.88 * f)
      el.style.filter = `blur(${((1 - f) * 14).toFixed(2)}px)`
      el.style.transform = `scale(${(0.965 + 0.035 * f).toFixed(4)})`
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div className="flex h-full items-center justify-center px-4 sm:px-6">
      {/* pointer-events-auto (the tab wrapper is none) so a long intro can be
          scrolled with the wheel instead of paging to the next tab; the
          network is deliberately non-interactive on this tab. */}
      <div
        ref={cardRef}
        className="glass pointer-events-auto flex w-full max-w-4xl flex-col items-center gap-7 rounded-[28px] p-7 sm:flex-row sm:gap-9 sm:p-10"
      >
        {/* Profile image — frosted frame, teal glow; a particle cloud draws
            over the slot in its own small canvas (falls back to the plain img
            for reduced motion / low quality / load errors). */}
        <div className="shrink-0 rounded-2xl border border-[rgba(0,150,180,0.5)] bg-[rgba(0,150,180,0.1)] p-1.5 shadow-[0_0_55px_rgba(0,150,180,0.28)] backdrop-blur-xl">
          <ParticlePortrait photo={profile.photo} alt={profile.name} />
        </div>

        <div className="min-w-0 text-center sm:text-left">
          <p className="font-mono text-[10px] uppercase tracking-[0.35em] text-teal-300/70">
            <ScrambleText text={KICKER} delay={60} ms={700} />
          </p>
          <h1 className="mt-2 text-balance break-words text-3xl font-bold tracking-tight text-zinc-50 sm:text-4xl">
            <ScrambleText text={profile.name} delay={320} ms={1000} />
          </h1>
          <p className="mt-1 break-words font-mono text-xs uppercase tracking-[0.22em] text-zinc-500">
            {profile.role}
          </p>

          <p
            data-scroll
            className="mt-4 max-h-[38vh] overflow-y-auto pr-1 text-pretty break-words text-sm leading-relaxed text-zinc-300 [scrollbar-width:thin] sm:text-[15px]"
          >
            {profile.intro}
          </p>

          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-600">
            {education.degree} · {education.period}
          </p>
        </div>
      </div>
    </div>
  )
}
