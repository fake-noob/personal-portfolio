import { useEffect, useRef } from 'react'
import { frame, ramp, smooth } from '../three/sceneStore'

/**
 * Boot sequence, DOM layer.
 *
 * A thin amber hairline draws across the screen first, then hands over to the
 * WebGL network (columns ramp in behind the glass — see NeuralNetwork) and
 * finally the intro glass card focuses in (IntroTab). Purely decorative:
 * pointer-events-none, aria-hidden, never blocks input, and skipped entirely
 * when frame.boot starts at 1 (reduced motion, reload within the session, or
 * a deep link to another tab).
 */
export default function BootSequence() {
  const wrap = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let raf = 0
    const tick = () => {
      const b = frame.boot
      const w = wrap.current
      const l = line.current
      if (!w || !l) return
      if (b >= 1) {
        w.style.display = 'none'
        return
      }
      w.style.display = 'flex'
      const draw = smooth(ramp(b, 0.04, 0.34))
      const fade = 1 - smooth(ramp(b, 0.42, 0.68))
      l.style.transform = `scaleX(${draw.toFixed(4)})`
      l.style.opacity = String((0.85 * fade).toFixed(3))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div
      ref={wrap}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 items-center justify-center"
      style={{ display: 'none' }}
    >
      <div
        ref={line}
        className="h-px w-[min(78vw,900px)] origin-left"
        style={{
          background:
            'linear-gradient(90deg, transparent, rgba(217,161,91,0.2) 8%, rgba(233,226,211,0.9) 50%, rgba(217,161,91,0.2) 92%, transparent)',
          transform: 'scaleX(0)',
          opacity: 0,
          boxShadow: '0 0 12px rgba(217,161,91,0.45)',
        }}
      />
    </div>
  )
}
