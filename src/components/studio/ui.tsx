import { useId, useState, type ReactNode } from 'react'
import { Check, Search } from 'lucide-react'

/**
 * Small, dependency-free form primitives for the studio drawer.
 * They only carry the dark glass/teal look; no layout decisions live here.
 */

const inputBase =
  'w-full rounded-lg border border-[rgba(0,150,180,0.28)] bg-black/45 px-3 py-2 font-mono text-[12px] text-zinc-100 placeholder:text-zinc-600 outline-none transition-colors focus:border-teal-300/70 focus:bg-black/60'

export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="font-mono text-[9.5px] uppercase tracking-[0.22em] text-teal-200/70">
          {label}
        </span>
        {hint && <span className="font-mono text-[9px] text-zinc-600">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

export function TextInput({
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
}) {
  return (
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={inputBase}
      spellCheck={false}
    />
  )
}

export function TextArea({
  value,
  onChange,
  placeholder,
  rows = 3,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  rows?: number
}) {
  return (
    <textarea
      value={value}
      rows={rows}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`${inputBase} resize-y leading-relaxed`}
      spellCheck={false}
    />
  )
}

export function Button({
  children,
  onClick,
  variant = 'ghost',
  disabled,
  type = 'button',
  title,
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'ghost' | 'danger'
  disabled?: boolean
  type?: 'button' | 'submit'
  title?: string
}) {
  const styles: Record<string, string> = {
    primary:
      'border-teal-300/60 bg-[rgba(0,150,180,0.32)] text-white hover:border-teal-200/80 hover:bg-[rgba(0,150,180,0.46)]',
    ghost:
      'border-white/12 bg-white/[0.04] text-zinc-300 hover:border-white/30 hover:text-white',
    danger:
      'border-rose-400/35 bg-rose-500/10 text-rose-200/90 hover:border-rose-300/60 hover:bg-rose-500/20',
  }
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.16em] transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${styles[variant]}`}
    >
      {children}
    </button>
  )
}

export interface Option {
  id: string
  label: string
}

/**
 * Searchable checkbox list. The list scrolls inside its own `data-scroll`
 * region so a wheel gesture over 55 skills never pages the underlying tab.
 */
export function CheckList({
  label,
  options,
  value,
  onChange,
  searchable = true,
  emptyLabel = 'nothing available',
}: {
  label: string
  options: Option[]
  value: string[]
  onChange: (next: string[]) => void
  searchable?: boolean
  emptyLabel?: string
}) {
  const [query, setQuery] = useState('')
  const listId = useId()
  const selected = new Set(value)
  const q = query.trim().toLowerCase()
  const visible = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options

  const toggle = (id: string) => {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onChange([...next])
  }

  return (
    <div className="rounded-xl border border-[rgba(0,150,180,0.18)] bg-black/25 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-teal-200/70">
          {label}
        </span>
        <span className="font-mono text-[9px] text-zinc-500">
          {value.length}/{options.length}
        </span>
      </div>

      {searchable && options.length > 8 && (
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-600" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="filter…"
            aria-label={`Filter ${label}`}
            className={`${inputBase} py-1 pl-7 text-[11px]`}
            spellCheck={false}
          />
        </div>
      )}

      <div
        data-scroll
        id={listId}
        className="mt-2 max-h-36 space-y-0.5 overflow-y-auto pr-1 [scrollbar-width:thin]"
      >
        {visible.length === 0 && (
          <p className="px-1 py-2 font-mono text-[10px] text-zinc-600">{emptyLabel}</p>
        )}
        {visible.map((o) => {
          const on = selected.has(o.id)
          return (
            <button
              key={o.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => toggle(o.id)}
              className={`flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[11.5px] transition-colors ${
                on ? 'bg-[rgba(0,150,180,0.18)] text-teal-50' : 'text-zinc-400 hover:bg-white/5'
              }`}
            >
              <span
                className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                  on ? 'border-teal-300/80 bg-teal-400/30' : 'border-white/20'
                }`}
              >
                {on && <Check className="h-2.5 w-2.5 text-teal-100" />}
              </span>
              <span className="min-w-0 truncate">{o.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Section heading inside the drawer body. */
export function SectionTitle({
  children,
  right,
}: {
  children: ReactNode
  right?: ReactNode
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="text-[15px] font-semibold tracking-tight text-zinc-100">{children}</h3>
      {right}
    </div>
  )
}
