import { useEffect, useState } from 'react'
import { REDUCED_MOTION } from '../three/sceneStore'

/**
 * Scramble-reveal text — a short decode effect for headings, kickers and
 * read-out names (never for long store paragraphs).
 *
 * Rules baked in:
 *  - same character count as the real text, using a monospace glyph set, so
 *    the reveal cannot shift layout;
 *  - runs ONCE per mount or `text` change (the effect only depends on the
 *    arguments, not on the animated output);
 *  - reduced-motion returns the real text immediately;
 *  - callers keep the real text on an `aria-label` and hide the scrambled
 *    glyphs from assistive tech (`aria-hidden`).
 */

const GLYPHS = '01<>/\\_—+=#'

function scrambleText(text: string, progress: number): string {
  const n = text.length
  const revealed = Math.floor(progress * n)
  let out = ''
  for (let i = 0; i < n; i++) {
    const ch = text[i]
    if (ch === ' ' || ch === '\n' || ch === '\t') {
      out += ch
    } else if (i < revealed) {
      out += ch
    } else {
      out += GLYPHS[(Math.random() * GLYPHS.length) | 0]
    }
  }
  return out
}

export function useScramble(text: string, delay = 0, ms = 900): string {
  const [out, setOut] = useState(() =>
    REDUCED_MOTION ? text : scrambleText(text, 0),
  )

  useEffect(() => {
    if (REDUCED_MOTION || ms <= 0) {
      setOut(text)
      return
    }
    let raf = 0
    const start = performance.now() + delay
    let lastPaint = -1
    const tick = (now: number) => {
      const t = now - start
      if (t < 0) {
        raf = requestAnimationFrame(tick)
        return
      }
      const p = Math.min(1, t / ms)
      if (p >= 1) {
        setOut(text)
        return
      }
      // ~30 fps glyph churn is plenty and keeps re-renders cheap
      if (lastPaint < 0 || now - lastPaint > 32) {
        lastPaint = now
        setOut(scrambleText(text, p))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [text, delay, ms])

  return out
}

/**
 * Scramble text that reserves the exact size of the real string.
 *
 * The real text sits invisible in flow (so proportional fonts such as Outfit
 * still define the box), while the scrambling copy is absolutely overlaid —
 * glyph width changes inside the reveal can never move surrounding layout.
 * The wrapper carries the real text as `aria-label`; both inner spans are
 * hidden from assistive tech.
 */
export function ScrambleText({
  text,
  delay = 0,
  ms = 900,
  className,
}: {
  text: string
  delay?: number
  ms?: number
  className?: string
}) {
  const out = useScramble(text, delay, ms)
  return (
    <span aria-label={text} className={`relative inline-block ${className ?? ''}`}>
      <span aria-hidden="true" className="invisible block whitespace-pre">
        {text}
      </span>
      <span aria-hidden="true" className="absolute inset-0 block break-words">
        {out}
      </span>
    </span>
  )
}
