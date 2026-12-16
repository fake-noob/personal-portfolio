import { useMemo, useState } from 'react'
import { Link2, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { getPortfolioData } from '../../data/portfolioStore'
import {
  sanitizeEditedDraft,
  type DraftItem,
  type StagedDraft,
} from '../../services/portfolioIngestAgent'
import { Button, CheckList, Field, SectionTitle, TextArea, TextInput, type Option } from './ui'

/**
 * Staged-draft review.
 *
 * Everything the model proposed is editable here — titles, descriptions,
 * bullets, tags and, most importantly, the neural-network links. Nothing is
 * written until the owner presses “approve & apply”, and the edits are
 * re-clamped through `sanitizeEditedDraft` on the way out so a hand-typed
 * wiring id can never point at a node that does not exist.
 *
 * The parent remounts this with `key={draft.createdAt}`, so a fresh draft always
 * starts from the model's version rather than the previous edits.
 */

const SECTION_LABEL: Record<StagedDraft['targetSection'], string> = {
  experience: 'Experiences',
  projects: 'Projects',
  certifications: 'Certifications',
  skills_courses: 'Skills & coursework',
  mixed: 'Mixed — several sections',
}

const KIND_LABEL: Record<DraftItem['kind'], string> = {
  experience: 'experience',
  project: 'project',
  certification: 'certification',
}

const linesToText = (lines: string[]) => lines.join('\n')
const textToLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

const listToText = (list: string[]) => list.join(', ')
const textToList = (text: string) =>
  text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)

export default function DraftReview({
  draft,
  skills,
  courses,
  experiences,
  onApply,
  onDiscard,
}: {
  draft: StagedDraft
  skills: Option[]
  courses: Option[]
  experiences: Option[]
  onApply: (draft: StagedDraft) => void
  onDiscard: () => void
}) {
  const [edited, setEdited] = useState<StagedDraft>(draft)
  const [error, setError] = useState<string | null>(null)
  const [openLinks, setOpenLinks] = useState<number | null>(null)

  const labels = useMemo(() => {
    const map = new Map<string, string>()
    for (const option of skills) map.set(option.id, option.label)
    for (const option of courses) map.set(option.id, option.label)
    for (const option of experiences) map.set(option.id, option.label)
    return map
  }, [skills, courses, experiences])

  const nodeLabel = (id: string) => {
    if (id.startsWith('new-skill:')) return `+ ${id.slice('new-skill:'.length)}`
    if (id.startsWith('new-course:')) return `+ ${id.slice('new-course:'.length)}`
    return labels.get(id) ?? id
  }

  const nodeOptions = useMemo<Option[]>(
    () => [
      ...skills.map((s) => ({ id: s.id, label: `skill · ${s.label}` })),
      ...courses.map((c) => ({ id: c.id, label: `course · ${c.label}` })),
      ...experiences.map((e) => ({ id: e.id, label: `role · ${e.label}` })),
      ...edited.newSkills.map((name) => ({ id: `new-skill:${name}`, label: `new skill · ${name}` })),
      ...edited.newCourses.map((name) => ({
        id: `new-course:${name}`,
        label: `new course · ${name}`,
      })),
    ],
    [skills, courses, experiences, edited.newSkills, edited.newCourses],
  )

  const patchItem = (index: number, patch: Partial<DraftItem>) => {
    setEdited((prev) => ({
      ...prev,
      items: prev.items.map((item, i) =>
        i === index ? ({ ...item, ...patch } as DraftItem) : item,
      ),
    }))
    setError(null)
  }

  const setWired = (index: number, wired: string[]) => patchItem(index, { wired })

  const dropNewNode = (kind: 'skill' | 'course', name: string) => {
    const prefix = kind === 'skill' ? 'new-skill:' : 'new-course:'
    const staleId = `${prefix}${name}`
    setEdited((prev) => ({
      ...prev,
      newSkills: kind === 'skill' ? prev.newSkills.filter((n) => n !== name) : prev.newSkills,
      newCourses: kind === 'course' ? prev.newCourses.filter((n) => n !== name) : prev.newCourses,
      items: prev.items.map((item) => ({
        ...item,
        wired: item.wired.filter((id) => id !== staleId),
      })),
    }))
    setError(null)
  }

  const apply = () => {
    const result = sanitizeEditedDraft(edited, getPortfolioData())
    if (!result.ok || !result.draft) {
      setError(result.error ?? 'This draft cannot be applied as edited.')
      return
    }
    setError(null)
    onApply(result.draft)
  }

  const created = edited.items.filter((item) => item.id === null).length
  const updated = edited.items.length - created
  const newNodes = edited.newSkills.length + edited.newCourses.length
  const edges = edited.items.reduce((sum, item) => sum + item.wired.length, 0)

  return (
    <div className="space-y-3 rounded-xl border border-teal-300/35 bg-[rgba(0,150,180,0.1)] p-3">
      <SectionTitle
        right={
          <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-teal-200/70">
            {edited.model ?? edited.source.kind}
          </span>
        }
      >
        Proposed changes
      </SectionTitle>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full border border-teal-300/50 bg-[rgba(0,150,180,0.22)] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-teal-50">
          {SECTION_LABEL[edited.targetSection]}
        </span>
        {edited.updatesExisting && (
          <span className="rounded-full border border-amber-300/40 bg-amber-400/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-amber-100/85">
            updates existing
          </span>
        )}
        <span className="font-mono text-[9px] text-zinc-500">
          {created} new · {updated} update · {newNodes} node(s) · {edges} edge(s)
        </span>
      </div>

      {edited.summary && (
        <p className="text-[12px] leading-relaxed text-zinc-300">{edited.summary}</p>
      )}

      <div className="space-y-2.5">
        {edited.items.map((item, index) => {
          const open = openLinks === index
          return (
            <div
              key={`${item.kind}-${item.ref}-${index}`}
              className="space-y-2.5 rounded-lg border border-white/10 bg-black/30 p-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="rounded border border-white/15 px-1 font-mono text-[8px] uppercase tracking-[0.12em] text-zinc-500">
                    {KIND_LABEL[item.kind]}
                  </span>
                  <span
                    className={`rounded px-1 font-mono text-[8px] uppercase tracking-[0.12em] ${
                      item.id
                        ? 'border border-amber-300/40 bg-amber-400/10 text-amber-100/85'
                        : 'border border-teal-300/45 bg-[rgba(0,150,180,0.2)] text-teal-100'
                    }`}
                  >
                    {item.id ? 'update' : 'create'}
                  </span>
                  {item.id && (
                    <span className="truncate font-mono text-[8.5px] text-zinc-600">
                      {item.id}
                    </span>
                  )}
                </div>
                <Button
                  onClick={() => setOpenLinks(open ? null : index)}
                  title="Choose the neural-network nodes this item lights up"
                >
                  <Link2 className="h-3 w-3" />
                  {open ? 'hide nodes' : `${item.wired.length} node(s)`}
                </Button>
              </div>

              <Field label="Title">
                <TextInput value={item.title} onChange={(v) => patchItem(index, { title: v })} />
              </Field>

              {item.kind === 'project' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Subtitle">
                      <TextInput
                        value={item.subtitle}
                        onChange={(v) => patchItem(index, { subtitle: v })}
                      />
                    </Field>
                    <Field label="Span" hint="grid weight">
                      <TextInput
                        value={item.span}
                        onChange={(v) =>
                          patchItem(index, {
                            span:
                              v === 'large' || v === 'wide' || v === 'normal' ? v : 'normal',
                          })
                        }
                      />
                    </Field>
                  </div>
                  <Field label="Description">
                    <TextArea
                      rows={3}
                      value={item.description}
                      onChange={(v) => patchItem(index, { description: v })}
                    />
                  </Field>
                  <Field label="Bullets" hint="one per line">
                    <TextArea
                      rows={3}
                      value={linesToText(item.bullets)}
                      onChange={(v) => patchItem(index, { bullets: textToLines(v) })}
                    />
                  </Field>
                  <Field label="Tags / tech" hint="comma separated">
                    <TextInput
                      value={listToText(item.tech)}
                      onChange={(v) => patchItem(index, { tech: textToList(v) })}
                    />
                  </Field>
                </>
              )}

              {item.kind === 'experience' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Organisation">
                      <TextInput value={item.org} onChange={(v) => patchItem(index, { org: v })} />
                    </Field>
                    <Field label="Period">
                      <TextInput
                        value={item.period}
                        onChange={(v) => patchItem(index, { period: v })}
                      />
                    </Field>
                  </div>
                  <Field label="Bullets" hint="one per line">
                    <TextArea
                      rows={4}
                      value={linesToText(item.bullets)}
                      onChange={(v) => patchItem(index, { bullets: textToLines(v) })}
                    />
                  </Field>
                </>
              )}

              {item.kind === 'certification' && (
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Issuer">
                    <TextInput
                      value={item.issuer}
                      onChange={(v) => patchItem(index, { issuer: v })}
                    />
                  </Field>
                  <Field label="Date">
                    <TextInput
                      value={item.date ?? ''}
                      onChange={(v) => patchItem(index, { date: v })}
                    />
                  </Field>
                </div>
              )}

              {/* selected links, always visible */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-teal-200/70">
                    network links
                  </span>
                  <span className="font-mono text-[9px] text-zinc-600">
                    {item.wired.length} node(s) · {item.wired.length} edge(s)
                  </span>
                </div>
                {item.wired.length === 0 ? (
                  <p className="font-mono text-[9.5px] text-zinc-600">
                    no links — this item will stand alone in the graph.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {item.wired.map((id) => (
                      <button
                        key={id}
                        type="button"
                        title="Remove this link"
                        onClick={() => setWired(index, item.wired.filter((w) => w !== id))}
                        className="group inline-flex items-center gap-1 rounded-full border border-teal-300/40 bg-[rgba(0,150,180,0.16)] px-1.5 py-0.5 font-mono text-[8.5px] text-teal-100 transition-colors hover:border-rose-300/50 hover:bg-rose-500/15 hover:text-rose-100"
                      >
                        {nodeLabel(id)}
                        <Trash2 className="h-2.5 w-2.5 opacity-40 group-hover:opacity-100" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {open && (
                <CheckList
                  label="light up these nodes"
                  options={nodeOptions}
                  value={item.wired}
                  onChange={(next) => setWired(index, next)}
                  emptyLabel="no nodes available"
                />
              )}
            </div>
          )
        })}
      </div>

      {(edited.newSkills.length > 0 || edited.newCourses.length > 0) && (
        <div className="space-y-1.5">
          <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-teal-200/70">
            new graph nodes
          </span>
          <div className="flex flex-wrap gap-1">
            {edited.newSkills.map((name) => (
              <button
                key={`s-${name}`}
                type="button"
                title="Do not add this skill"
                onClick={() => dropNewNode('skill', name)}
                className="inline-flex items-center gap-1 rounded-full border border-teal-300/45 bg-[rgba(0,150,180,0.18)] px-1.5 py-0.5 font-mono text-[8.5px] text-teal-100 hover:border-rose-300/50 hover:bg-rose-500/15"
              >
                <Plus className="h-2.5 w-2.5" /> skill · {name}
              </button>
            ))}
            {edited.newCourses.map((name) => (
              <button
                key={`c-${name}`}
                type="button"
                title="Do not add this course"
                onClick={() => dropNewNode('course', name)}
                className="inline-flex items-center gap-1 rounded-full border border-sky-300/40 bg-[rgba(69,119,201,0.16)] px-1.5 py-0.5 font-mono text-[8.5px] text-sky-100 hover:border-rose-300/50 hover:bg-rose-500/15"
              >
                <Plus className="h-2.5 w-2.5" /> course · {name}
              </button>
            ))}
          </div>
        </div>
      )}

      {edited.droppedWiringIds.length > 0 && (
        <p className="font-mono text-[9px] leading-relaxed text-zinc-600">
          {edited.droppedWiringIds.length} proposed id(s) were not real nodes and were dropped.
        </p>
      )}

      {edited.warnings.length > 0 && (
        <ul className="space-y-0.5">
          {edited.warnings.slice(0, 5).map((warning) => (
            <li key={warning} className="font-mono text-[9px] leading-relaxed text-amber-200/80">
              ⚠ {warning}
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p className="rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-1.5 font-mono text-[10px] leading-relaxed text-rose-200">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={apply}>
          <ShieldCheck className="h-3 w-3" /> approve &amp; apply
        </Button>
        <Button variant="danger" onClick={onDiscard}>
          discard
        </Button>
        <span className="font-mono text-[9px] leading-relaxed text-zinc-600">
          writes to localStorage, then rebuilds the tabs and the 3D graph on the same tick
        </span>
      </div>
    </div>
  )
}
