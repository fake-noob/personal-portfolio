import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { KeyRound, Loader2, LockKeyhole, X } from 'lucide-react'
import { useOwnerMode, verifyOwnerPassphrase } from '../../data/portfolioStore'

/**
 * The only way into the studio: a small passphrase prompt.
 *
 * Nothing about the editor is rendered behind it — the drawer and the “edit /
 * add” trigger do not exist until `verifyOwnerPassphrase()` succeeds, and that
 * success lives in sessionStorage so it dies with the tab.
 *
 * This is a deterrent on a static site, not real authentication: the digest is
 * public in the bundle. Any capability that costs money or writes to a shared
 * store has to be authorised server-side (see docs/LLM-INGESTION.md).
 */
export default function OwnerGate({
  open,
  onClose,
  onUnlocked,
}: {
  open: boolean
  onClose: () => void
  onUnlocked?: () => void
}) {
  const owner = useOwnerMode()
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) {
      setValue('')
      setError(null)
      setBusy(false)
      return
    }
    const t = window.setTimeout(() => inputRef.current?.focus(), 80)
    return () => window.clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const submit = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    const result = await verifyOwnerPassphrase(value)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      inputRef.current?.select()
      return
    }
    setValue('')
    onUnlocked?.()
    onClose()
  }

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center px-4">
      <button
        type="button"
        aria-label="Close owner sign-in"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/70 backdrop-blur-[3px]"
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Owner sign-in"
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-sm rounded-[22px] border border-[rgba(0,150,180,0.3)] bg-[#03070d]/95 p-6 shadow-[0_30px_90px_rgba(0,0,0,0.7)] backdrop-blur-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close owner sign-in"
          className="absolute right-3 top-3 rounded-full border border-white/10 p-1.5 text-zinc-500 transition-colors hover:border-white/30 hover:text-white"
        >
          <X className="h-3 w-3" />
        </button>

        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[rgba(0,150,180,0.35)] bg-[rgba(0,150,180,0.14)]">
            <LockKeyhole className="h-4 w-4 text-teal-200" />
          </span>
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.3em] text-teal-300/70">
              Owner mode
            </p>
            <h2 className="text-[15px] font-semibold tracking-tight text-zinc-50">
              Unlock the studio
            </h2>
          </div>
        </div>

        <p className="mt-3 text-[11.5px] leading-relaxed text-zinc-500">
          Visitors see the read-only portfolio. Editing, importing and resetting
          stay locked until you enter the owner passphrase.
        </p>

        {!owner.configured ? (
          <p className="mt-4 rounded-lg border border-rose-400/35 bg-rose-500/10 px-3 py-2 font-mono text-[10px] leading-relaxed text-rose-200">
            Owner mode is not configured. Add <span className="text-white">VITE_OWNER_PASS_HASH</span> to
            <span className="text-white"> .env</span> (SHA-256 hex of your passphrase) and restart the dev
            server.
          </p>
        ) : (
          <form
            className="mt-4"
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <label className="block">
              <span className="mb-1.5 block font-mono text-[9.5px] uppercase tracking-[0.22em] text-teal-200/70">
                Passphrase
              </span>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-600" />
                <input
                  ref={inputRef}
                  type="password"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  spellCheck={false}
                  className="w-full rounded-lg border border-[rgba(0,150,180,0.28)] bg-black/50 py-2 pl-8 pr-3 font-mono text-[12px] text-zinc-100 placeholder:text-zinc-700 outline-none transition-colors focus:border-teal-300/70"
                />
              </div>
            </label>

            {error && (
              <p className="mt-2 font-mono text-[10px] leading-relaxed text-rose-300">{error}</p>
            )}

            <button
              type="submit"
              disabled={busy || !value.trim()}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-teal-300/60 bg-[rgba(0,150,180,0.3)] px-3 py-2 font-mono text-[10.5px] uppercase tracking-[0.2em] text-white transition-colors hover:bg-[rgba(0,150,180,0.46)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <LockKeyhole className="h-3 w-3" />}
              unlock
            </button>

            <p className="mt-3 font-mono text-[9px] leading-relaxed text-zinc-600">
              {owner.hint || 'Held for this tab only — closing it locks the studio again.'}
            </p>
          </form>
        )}
      </motion.div>
    </div>
  )
}
