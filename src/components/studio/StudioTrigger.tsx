import { Lock, LockOpen, SlidersHorizontal } from 'lucide-react'

const pill =
  'pointer-events-auto absolute bottom-5 right-5 z-30 flex items-center gap-2 rounded-full border backdrop-blur-xl transition-all duration-300'

/**
 * The only entry point to the studio.
 *
 * Locked (the default for every visitor): just a small padlock that opens the
 * passphrase prompt — no editor, no form, nothing to click into.
 * Unlocked: the frosted “edit / add” pill, plus a second padlock to re-lock.
 * Never a nav bar.
 */
export default function StudioTrigger({
  locked,
  onOpen,
  onLock,
}: {
  locked: boolean
  /** locked → open the passphrase prompt; unlocked → open the studio */
  onOpen: () => void
  onLock?: () => void
}) {
  if (locked) {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label="Owner sign-in"
        title="Owner sign-in"
        className={`${pill} border-white/10 bg-white/[0.05] px-2.5 py-2 text-zinc-500 hover:border-[rgba(0,150,180,0.5)] hover:text-teal-200`}
      >
        <Lock className="h-3.5 w-3.5" />
      </button>
    )
  }

  return (
    <div className="absolute bottom-5 right-5 z-30 flex items-center gap-1.5">
      <button
        type="button"
        onClick={onLock}
        aria-label="Lock the studio"
        title="Lock the studio"
        className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2 py-2 text-zinc-500 backdrop-blur-xl transition-colors hover:border-rose-300/40 hover:text-rose-200"
      >
        <LockOpen className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={onOpen}
        aria-label="Open the portfolio studio"
        className="pointer-events-auto flex items-center gap-2 rounded-full border border-[rgba(0,150,180,0.35)] bg-[rgba(0,150,180,0.14)] px-3.5 py-2 font-mono text-[10px] uppercase tracking-[0.2em] text-teal-100/90 backdrop-blur-xl transition-all duration-300 hover:border-[rgba(0,150,180,0.7)] hover:bg-[rgba(0,150,180,0.26)] hover:text-white"
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
        edit / add
      </button>
    </div>
  )
}
