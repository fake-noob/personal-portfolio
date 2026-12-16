/**
 * Portfolio ingest agent.
 *
 * Turns one captured source (pasted notes, .txt/.md or PDF text) into a *staged
 * draft*: which section it belongs to, the items to add or update, any genuinely
 * new skills/courses, and the graph nodes that should light up for each item.
 *
 * Three rules shape this file:
 *
 * 1. **The browser never holds an API key.** The model call goes through a
 *    server route (`/api/ingest` by default, `VITE_INGEST_ENDPOINT` to override).
 *    In dev that route is the middleware in `vite.config.ts`; in production it
 *    must be a real function that verifies the owner server-side
 *    (docs/LLM-INGESTION.md).
 * 2. **The model proposes, it never writes.** Everything is validated and
 *    clamped here, then handed to the owner, who applies it explicitly via the
 *    store's guarded mutators.
 * 3. **Unknown ids cannot leak into the graph.** Wiring ids are filtered against
 *    the canonical sets built from the live state (plus any newly proposed
 *    skill/course), so `wires.ts` never sees an edge to a node that does not
 *    exist.
 */

import {
  addCertification,
  addCourse,
  addExperience,
  addProject,
  addSkill,
  getPortfolioData as readState,
  updateExperience,
  updateProject,
  updateWiring,
  type PortfolioState,
} from '../data/portfolioStore'
import type { IngestSource } from '../utils/ingestSource'

/* ------------------------------------------------------------------ */
/* CONFIG                                                             */
/* ------------------------------------------------------------------ */

export const DEFAULT_INGEST_ENDPOINT = '/api/ingest'

export function resolveIngestEndpoint(): string {
  const configured = String(import.meta.env?.VITE_INGEST_ENDPOINT ?? '').trim()
  return configured || DEFAULT_INGEST_ENDPOINT
}

/**
 * In dev the Vite middleware always exists; in a static deploy only an
 * explicitly configured endpoint can work, so we don't pretend otherwise.
 */
export function isIngestConfigured(): boolean {
  return Boolean(import.meta.env?.VITE_INGEST_ENDPOINT) || Boolean(import.meta.env?.DEV)
}

/* ------------------------------------------------------------------ */
/* LIMITS                                                             */
/* ------------------------------------------------------------------ */

export const LIMITS = {
  items: 12,
  title: 120,
  subtitle: 160,
  period: 60,
  location: 80,
  description: 2200,
  bullet: 600,
  bullets: 14,
  tech: 20,
  techItem: 40,
  newNodes: 15,
  nodeName: 60,
  wired: 80,
} as const

/* ------------------------------------------------------------------ */
/* TYPES                                                              */
/* ------------------------------------------------------------------ */

export type TargetSection =
  | 'experience'
  | 'projects'
  | 'certifications'
  | 'skills_courses'
  | 'mixed'

export interface DraftItemBase {
  /** canonical id when this updates an existing entry, otherwise null */
  id: string | null
  /** slug reference used to key the item's wiring in the draft */
  ref: string
  /** existing + proposed node ids that should light up for this item */
  wired: string[]
}

export interface DraftExperience extends DraftItemBase {
  kind: 'experience'
  title: string
  org: string
  period: string
  location: string
  highlight: boolean
  bullets: string[]
}

export interface DraftProject extends DraftItemBase {
  kind: 'project'
  title: string
  subtitle: string
  description: string
  bullets: string[]
  tech: string[]
  span: 'normal' | 'wide' | 'large'
  github?: string
}

export interface DraftCertification extends DraftItemBase {
  kind: 'certification'
  title: string
  issuer: string
  date?: string
}

export type DraftItem = DraftExperience | DraftProject | DraftCertification

export interface StagedDraft {
  targetSection: TargetSection
  /** the model's one-line read of what changed, shown to the owner */
  summary: string
  /** true when at least one item targets an existing id */
  updatesExisting: boolean
  items: DraftItem[]
  newSkills: string[]
  newCourses: string[]
  /** ids that were proposed as wiring but are not real nodes (dropped) */
  droppedWiringIds: string[]
  warnings: string[]
  model: string | null
  source: {
    filename: string
    kind: IngestSource['kind']
    charCount: number
    pageCount: number | null
    createdAt: string
  }
  createdAt: string
}

export interface CanonicalContext {
  skills: { id: string; name: string }[]
  courses: { id: string; name: string }[]
  experiences: { id: string; title: string; networkLabel: string }[]
  projects: { id: string; title: string; networkLabel?: string }[]
  certifications: { id: string; title: string; issuer: string }[]
}

export interface IngestRequestBody {
  mode: 'portfolio-ingest'
  source: {
    filename: string
    kind: IngestSource['kind']
    text: string
    charCount: number
    pageCount: number | null
    createdAt: string
  }
  context: CanonicalContext
  instructions: string
  schema: typeof INGEST_RESPONSE_SCHEMA
  schemaName: 'portfolio_ingest'
}

/* ------------------------------------------------------------------ */
/* PROMPT + JSON SCHEMA                                               */
/* ------------------------------------------------------------------ */

export const INGEST_INSTRUCTIONS = `You are wiring one document into an interactive portfolio whose 3D graph has four columns:
col 0 skills, col 1 coursework, col 2 experiences, col 3 projects.

Read the SOURCE and the EXISTING inventory. Decide what the document adds:
- If it clearly describes an existing experience/project (same employer, product or system),
  return that item with its existing id and only the new/changed fields filled in.
- Otherwise propose a brand-new item with id = null.
- Only add a skill or course when the document genuinely introduces a tool or course that is
  NOT in the inventory (match case-insensitively; "PostgreSQL" is the existing node
  "PostgreSQL (Supabase)"). Never restate existing inventory as new.
- wiredNodeIds must only contain ids from the inventory plus names you put in newSkillsToAdd /
  newCoursesToAdd. Choose the 2-8 nodes that best explain how this item was built: the tools it
  used, the coursework behind it, and (for a project) the role it was shipped in.
- Write concise recruiter-facing copy. Bullets are one sentence each, achievement-first, no
  invented metrics. Never invent employers, dates, technologies or numbers that the source
  does not support.
- If the document contains no usable portfolio content, return items: [] and explain why in
  summary.

Answer with JSON only, matching the provided schema.`

/**
 * JSON schema handed to the provider's structured-output mode. Kept in the same
 * shape the validator expects; the server forwards it verbatim.
 */
export const INGEST_RESPONSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['targetSection', 'summary', 'items', 'newSkillsToAdd', 'newCoursesToAdd'],
  properties: {
    targetSection: {
      type: 'string',
      enum: ['experience', 'projects', 'certifications', 'skills_courses', 'mixed'],
    },
    summary: { type: 'string' },
    newSkillsToAdd: { type: 'array', items: { type: 'string' } },
    newCoursesToAdd: { type: 'array', items: { type: 'string' } },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'title', 'wiredNodeIds'],
        properties: {
          kind: { type: 'string', enum: ['experience', 'project', 'certification'] },
          id: { type: ['string', 'null'] },
          title: { type: 'string' },
          subtitle: { type: 'string' },
          org: { type: 'string' },
          period: { type: 'string' },
          location: { type: 'string' },
          highlight: { type: 'boolean' },
          description: { type: 'string' },
          bullets: { type: 'array', items: { type: 'string' } },
          tech: { type: 'array', items: { type: 'string' } },
          span: { type: 'string', enum: ['normal', 'wide', 'large'] },
          github: { type: 'string' },
          issuer: { type: 'string' },
          date: { type: 'string' },
          wiredNodeIds: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
} as const

/* ------------------------------------------------------------------ */
/* CONTEXT                                                            */
/* ------------------------------------------------------------------ */

export function buildCanonicalContext(state: PortfolioState): CanonicalContext {
  return {
    skills: state.skills.map((s) => ({ id: s.id, name: s.name })),
    courses: state.courses.map((c) => ({ id: c.id, name: c.name })),
    experiences: state.experiences.map((e) => ({
      id: e.id,
      title: e.title,
      networkLabel: e.networkLabel,
    })),
    projects: state.projects.map((p) => ({
      id: p.id,
      title: p.title,
      ...(p.networkLabel ? { networkLabel: p.networkLabel } : {}),
    })),
    certifications: state.certifications.map((c) => ({
      id: c.id,
      title: c.title,
      issuer: c.issuer,
    })),
  }
}

export function buildIngestRequest(
  source: IngestSource,
  state: PortfolioState,
): IngestRequestBody {
  return {
    mode: 'portfolio-ingest',
    source: {
      filename: source.filename,
      kind: source.kind,
      text: source.text,
      charCount: source.charCount,
      pageCount: source.pageCount,
      createdAt: source.createdAt,
    },
    context: buildCanonicalContext(state),
    instructions: INGEST_INSTRUCTIONS,
    schema: INGEST_RESPONSE_SCHEMA,
    schemaName: 'portfolio_ingest',
  }
}

/* ------------------------------------------------------------------ */
/* TRANSPORT                                                          */
/* ------------------------------------------------------------------ */

export interface IngestTransportResult {
  /** the raw model JSON (already parsed if the provider returned JSON) */
  raw: unknown
  model?: string | null
}

export type IngestTransport = (body: IngestRequestBody) => Promise<IngestTransportResult>

export class IngestAgentError extends Error {
  code:
    | 'not-configured'
    | 'network'
    | 'unauthorised'
    | 'invalid-json'
    | 'schema'
    | 'empty-source'
  constructor(code: IngestAgentError['code'], message: string) {
    super(message)
    this.name = 'IngestAgentError'
    this.code = code
  }
}

/** Default transport: the server route (dev middleware or a real function). */
const fetchTransport: IngestTransport = async (body) => {
  const endpoint = resolveIngestEndpoint()
  let res: Response
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    })
  } catch {
    throw new IngestAgentError(
      'network',
      `Could not reach ${endpoint}. Is the ingest route running?`,
    )
  }

  if (res.status === 401 || res.status === 403) {
    throw new IngestAgentError('unauthorised', 'The ingest route rejected this session.')
  }
  if (res.status === 503) {
    throw new IngestAgentError(
      'not-configured',
      'The ingest route is running but has no model credentials (OPENAI_API_KEY is unset).',
    )
  }
  if (!res.ok) {
    let detail = ''
    try {
      const payload = (await res.json()) as { error?: string }
      detail = payload?.error ?? ''
    } catch {
      /* ignore */
    }
    throw new IngestAgentError(
      'network',
      `Ingest failed (${res.status})${detail ? `: ${detail}` : ''}.`,
    )
  }

  let payload: unknown
  try {
    payload = await res.json()
  } catch {
    throw new IngestAgentError('invalid-json', 'The ingest route returned something that is not JSON.')
  }

  const record = payload as { draft?: unknown; model?: string | null; error?: string }
  if (record && typeof record === 'object' && 'draft' in record) {
    return { raw: record.draft, model: record.model ?? null }
  }
  // A route may also answer with the model JSON directly.
  return { raw: payload, model: null }
}

/* ------------------------------------------------------------------ */
/* SANITIZING                                                         */
/* ------------------------------------------------------------------ */

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function str(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  return v.replace(/\s+/g, ' ').trim().slice(0, max)
}

function strArray(v: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return []
  const out: string[] = []
  for (const raw of v) {
    const value = str(raw, maxLen)
    if (value) out.push(value)
    if (out.length >= maxItems) break
  }
  return out
}

function uniq(values: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const value of values) {
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(value)
  }
  return out
}

const slugRef = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item'

export interface ValidationResult {
  ok: boolean
  draft?: StagedDraft
  error?: string
}

/**
 * Validate + clamp a model response. Anything wrong is either dropped (with a
 * warning) or makes the whole response invalid — never passed through.
 */
export function validateIngestResponse(
  raw: unknown,
  state: PortfolioState,
  source: IngestSource,
  meta: { model?: string | null } = {},
): ValidationResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'The model did not return a JSON object.' }
  }

  const allowedSections: TargetSection[] = [
    'experience',
    'projects',
    'certifications',
    'skills_courses',
    'mixed',
  ]
  const rawSection = typeof raw.targetSection === 'string' ? raw.targetSection : ''
  const targetSection = (allowedSections as string[]).includes(rawSection)
    ? (rawSection as TargetSection)
    : 'mixed'

  const warnings: string[] = []
  if (!(allowedSections as string[]).includes(rawSection)) {
    warnings.push(`Unknown target section “${rawSection}” — treated as mixed.`)
  }

  // Canonical id sets, plus proposed new names (case-insensitive).
  const experienceIds = new Set(state.experiences.map((e) => e.id))
  const knowLabel = new Set([
    ...state.experiences.map((e) => e.networkLabel),
    ...state.projects.map((p) => p.networkLabel ?? p.title),
  ])

  const newSkills = uniq(
    strArray(raw.newSkillsToAdd, LIMITS.newNodes, LIMITS.nodeName).filter(
      (name) =>
        !state.skills.some((s) => s.name.toLowerCase() === name.toLowerCase()) &&
        !knowLabel.has(name),
    ),
  )
  const newCourses = uniq(
    strArray(raw.newCoursesToAdd, LIMITS.newNodes, LIMITS.nodeName).filter(
      (name) => !state.courses.some((c) => c.name.toLowerCase() === name.toLowerCase()),
    ),
  )

  const items: DraftItem[] = []
  const droppedWiringIds: string[] = []
  const rawItems = Array.isArray(raw.items) ? raw.items : []
  if (!Array.isArray(raw.items)) warnings.push('No items array in the response.')

  for (const entry of rawItems.slice(0, LIMITS.items)) {
    if (!isRecord(entry)) {
      warnings.push('Dropped an item that was not an object.')
      continue
    }

    const rawKind = typeof entry.kind === 'string' ? entry.kind : ''
    const kind: DraftItem['kind'] | null =
      rawKind === 'experience' || rawKind === 'project' || rawKind === 'certification'
        ? rawKind
        : null
    if (!kind) {
      warnings.push(`Dropped an item with unknown kind “${rawKind}”.`)
      continue
    }

    const title = str(entry.title, LIMITS.title)
    if (!title) {
      warnings.push('Dropped an item without a title.')
      continue
    }

    // Wiring is validated against the canonical sets (new nodes are still
    // names at this point, so they are matched by name below).
    const rawWired = strArray(entry.wiredNodeIds, LIMITS.wired, 80)
    const wired: string[] = []
    for (const id of rawWired) {
      // Models often answer with the node's *label* ("Python") instead of its
      // slug id ("python"). Both are canonical enough to resolve; anything else
      // is dropped below.
      const lower = id.toLowerCase()
      const bySkill = state.skills.find(
        (s) => s.id === id || s.name.toLowerCase() === lower,
      )
      const byCourse = state.courses.find(
        (c) => c.id === id || c.name.toLowerCase() === lower,
      )
      const byExperience = state.experiences.find(
        (e) => e.id === id || e.networkLabel.toLowerCase() === id.toLowerCase(),
      )
      // A proposed new skill/course is referenced by name, not id.
      const byNewSkill = newSkills.find((n) => n.toLowerCase() === id.toLowerCase())
      const byNewCourse = newCourses.find((n) => n.toLowerCase() === id.toLowerCase())
      if (bySkill) wired.push(bySkill.id)
      else if (byCourse) wired.push(byCourse.id)
      else if (byExperience) wired.push(byExperience.id)
      else if (byNewSkill) wired.push(`new-skill:${byNewSkill}`)
      else if (byNewCourse) wired.push(`new-course:${byNewCourse}`)
      else if (experienceIds.has(id)) wired.push(id)
      else droppedWiringIds.push(id)
    }

    const baseWiring = [...new Set(wired)]

    if (kind === 'experience') {
      const existing =
        typeof entry.id === 'string'
          ? state.experiences.find((e) => e.id === entry.id) ?? null
          : state.experiences.find((e) => e.title.toLowerCase() === title.toLowerCase()) ?? null
      const bullets = strArray(entry.bullets, LIMITS.bullets, LIMITS.bullet)
      if (!bullets.length) {
        warnings.push(`Dropped experience “${title}”: no bullets.`)
        continue
      }
      items.push({
        kind,
        ref: existing?.id ?? slugRef(title),
        id: existing?.id ?? null,
        title,
        org: str(entry.org, LIMITS.subtitle),
        period: str(entry.period, LIMITS.period),
        location: str(entry.location, LIMITS.location),
        highlight: entry.highlight === true,
        bullets,
        wired: baseWiring,
      })
      continue
    }

    if (kind === 'project') {
      const existing =
        typeof entry.id === 'string'
          ? state.projects.find((p) => p.id === entry.id) ?? null
          : state.projects.find((p) => p.title.toLowerCase() === title.toLowerCase()) ?? null
      const description = str(entry.description, LIMITS.description)
      const bullets = strArray(entry.bullets, LIMITS.bullets, LIMITS.bullet)
      if (!description && !bullets.length) {
        warnings.push(`Dropped project “${title}”: no description or bullets.`)
        continue
      }
      const spanRaw = typeof entry.span === 'string' ? entry.span : ''
      const span: DraftProject['span'] =
        spanRaw === 'large' || spanRaw === 'wide' || spanRaw === 'normal' ? spanRaw : 'normal'
      const github = str(entry.github, 300)
      items.push({
        kind,
        ref: existing?.id ?? slugRef(title),
        id: existing?.id ?? null,
        title,
        subtitle: str(entry.subtitle, LIMITS.subtitle),
        description,
        bullets,
        tech: strArray(entry.tech, LIMITS.tech, LIMITS.techItem),
        span,
        ...(github ? { github } : {}),
        wired: baseWiring,
      })
      continue
    }

    // certification
    const existing =
      typeof entry.id === 'string'
        ? state.certifications.find((c) => c.id === entry.id) ?? null
        : state.certifications.find((c) => c.title.toLowerCase() === title.toLowerCase()) ?? null
    const issuer = str(entry.issuer, LIMITS.subtitle)
    if (!issuer) {
      warnings.push(`Dropped certification “${title}”: no issuer.`)
      continue
    }
    const date = str(entry.date, 40)
    items.push({
      kind,
      ref: existing?.id ?? slugRef(title),
      id: existing?.id ?? null,
      title,
      issuer,
      ...(date ? { date } : {}),
      wired: baseWiring,
    })
  }

  if (!items.length && !newSkills.length && !newCourses.length) {
    return {
      ok: false,
      error:
        warnings[0] ??
        'The model did not propose anything usable from this source. Try a more specific writeup.',
    }
  }

  const resolvedDropped = [...new Set(droppedWiringIds)]
  if (resolvedDropped.length) {
    warnings.push(
      `Dropped ${resolvedDropped.length} unknown wiring id(s): ${resolvedDropped
        .slice(0, 4)
        .join(', ')}${resolvedDropped.length > 4 ? '…' : ''}.`,
    )
  }

  const draft: StagedDraft = {
    targetSection,
    summary: str(raw.summary, 400),
    updatesExisting: items.some((item) => item.id !== null),
    items,
    newSkills,
    newCourses,
    droppedWiringIds: resolvedDropped,
    warnings,
    model: meta.model ?? null,
    source: {
      filename: source.filename,
      kind: source.kind,
      charCount: source.charCount,
      pageCount: source.pageCount,
      createdAt: source.createdAt,
    },
    createdAt: new Date().toISOString(),
  }
  return { ok: true, draft }
}

/* ------------------------------------------------------------------ */
/* OWNER EDITS                                                        */
/* ------------------------------------------------------------------ */

export interface EditSanitizeResult {
  ok: boolean
  draft?: StagedDraft
  error?: string
  warnings: string[]
}

/**
 * Re-clamp a draft the owner edited in the review card.
 *
 * The model output was already validated, but the owner can type freely in the
 * review UI — so every field is clamped again, empty items are dropped, and
 * wiring ids are re-filtered against the live graph plus this draft's own new
 * nodes. Nothing unknown can reach `wires.ts` through the editor either.
 */
export function sanitizeEditedDraft(
  draft: StagedDraft,
  state: PortfolioState,
): EditSanitizeResult {
  const warnings: string[] = []
  const skillIds = new Set(state.skills.map((s) => s.id))
  const courseIds = new Set(state.courses.map((c) => c.id))
  const experienceIds = new Set(state.experiences.map((e) => e.id))

  const newSkills = uniq(
    draft.newSkills
      .map((name) => str(name, LIMITS.nodeName))
      .filter(
        (name) =>
          !!name && !state.skills.some((s) => s.name.toLowerCase() === name.toLowerCase()),
      ),
  ).slice(0, LIMITS.newNodes)
  const newCourses = uniq(
    draft.newCourses
      .map((name) => str(name, LIMITS.nodeName))
      .filter(
        (name) =>
          !!name && !state.courses.some((c) => c.name.toLowerCase() === name.toLowerCase()),
      ),
  ).slice(0, LIMITS.newNodes)

  const pendingSkill = new Set(newSkills.map((n) => `new-skill:${n.toLowerCase()}`))
  const pendingCourse = new Set(newCourses.map((n) => `new-course:${n.toLowerCase()}`))

  const cleanWiring = (ids: string[]): string[] => {
    const out: string[] = []
    for (const id of ids) {
      const key = id.toLowerCase()
      if (
        skillIds.has(id) ||
        courseIds.has(id) ||
        experienceIds.has(id) ||
        pendingSkill.has(key) ||
        pendingCourse.has(key)
      ) {
        if (!out.includes(id)) out.push(id)
      }
    }
    return out
  }

  const items: DraftItem[] = []
  for (const item of draft.items.slice(0, LIMITS.items)) {
    const title = str(item.title, LIMITS.title)
    if (!title) {
      warnings.push('Dropped an item whose title you emptied.')
      continue
    }
    const wired = cleanWiring(item.wired)

    if (item.kind === 'experience') {
      const bullets = strArray(item.bullets, LIMITS.bullets, LIMITS.bullet)
      if (!bullets.length) {
        warnings.push(`Dropped “${title}”: an experience needs at least one bullet.`)
        continue
      }
      items.push({
        ...item,
        title,
        org: str(item.org, LIMITS.subtitle),
        period: str(item.period, LIMITS.period),
        location: str(item.location, LIMITS.location),
        bullets,
        wired,
      })
      continue
    }

    if (item.kind === 'project') {
      const description = str(item.description, LIMITS.description)
      const bullets = strArray(item.bullets, LIMITS.bullets, LIMITS.bullet)
      if (!description && !bullets.length) {
        warnings.push(`Dropped “${title}”: add a description or a bullet.`)
        continue
      }
      const github = str(item.github ?? '', 300)
      items.push({
        ...item,
        title,
        subtitle: str(item.subtitle, LIMITS.subtitle),
        description,
        bullets,
        tech: strArray(item.tech, LIMITS.tech, LIMITS.techItem),
        ...(github ? { github } : {}),
        wired,
      })
      continue
    }

    const issuer = str(item.issuer, LIMITS.subtitle)
    if (!issuer) {
      warnings.push(`Dropped “${title}”: a certification needs an issuer.`)
      continue
    }
    const date = str(item.date ?? '', 40)
    items.push({
      ...item,
      title,
      issuer,
      ...(date ? { date } : {}),
      wired,
    })
  }

  if (!items.length && !newSkills.length && !newCourses.length) {
    return {
      ok: false,
      error: 'Nothing left to apply — every item was emptied or dropped.',
      warnings,
    }
  }

  return {
    ok: true,
    warnings,
    draft: {
      ...draft,
      items,
      newSkills,
      newCourses,
      updatesExisting: items.some((item) => item.id !== null),
      warnings: [...draft.warnings, ...warnings],
    },
  }
}

/* ------------------------------------------------------------------ */
/* ENTRY POINT                                                        */
/* ------------------------------------------------------------------ */

export class IngestEmptySourceError extends Error {
  constructor() {
    super('Capture a source first — paste your notes or drop a PDF.')
    this.name = 'IngestEmptySourceError'
  }
}

/** Ask the model for a draft and validate it. Nothing is written to the store. */
export async function requestPortfolioDraft(
  source: IngestSource,
  state: PortfolioState,
  options: { transport?: IngestTransport } = {},
): Promise<StagedDraft> {
  if (!source.text.trim()) throw new IngestEmptySourceError()
  if (!options.transport && !isIngestConfigured()) {
    throw new IngestAgentError(
      'not-configured',
      'No ingest endpoint is configured. Set VITE_INGEST_ENDPOINT (see docs/LLM-INGESTION.md).',
    )
  }

  const transport = options.transport ?? fetchTransport
  const body = buildIngestRequest(source, state)
  const { raw, model } = await transport(body)

  const parsed = typeof raw === 'string' ? tryParse(raw) : raw
  if (parsed === undefined) {
    throw new IngestAgentError('invalid-json', 'The model returned text that is not valid JSON.')
  }

  const result = validateIngestResponse(parsed, state, source, { model })
  if (!result.ok || !result.draft) {
    throw new IngestAgentError('schema', result.error ?? 'The model response did not validate.')
  }
  return result.draft
}

function tryParse(text: string): unknown | undefined {
  try {
    return JSON.parse(text)
  } catch {
    // Tolerate a fenced block: ```json {…} ```
    const match = text.match(/```(?:json)?\s*([\s\S]*?)```/)
    if (match) {
      try {
        return JSON.parse(match[1])
      } catch {
        return undefined
      }
    }
    return undefined
  }
}

/* ------------------------------------------------------------------ */
/* APPLY                                                              */
/* ------------------------------------------------------------------ */

export interface ApplyResult {
  created: number
  updated: number
  skillsAdded: number
  coursesAdded: number
  wired: number
  errors: string[]
}

/**
 * Commit a staged draft through the guarded store mutators.
 *
 * New skills/courses are created first so wiring can point at their real ids;
 * `updateWiring` replaces the item's prerequisite set, which makes the edges
 * appear in the 3D graph on the next rebuild.
 */
export function applyDraft(draft: StagedDraft): ApplyResult {
  const result: ApplyResult = {
    created: 0,
    updated: 0,
    skillsAdded: 0,
    coursesAdded: 0,
    wired: 0,
    errors: [],
  }

  const skillIdByName = new Map<string, string>()
  for (const name of draft.newSkills) {
    const created = addSkill(name)
    if (created) {
      skillIdByName.set(name.toLowerCase(), created.id)
      result.skillsAdded += 1
    } else {
      result.errors.push(`Could not add skill “${name}” (owner gate locked?).`)
    }
  }
  const courseIdByName = new Map<string, string>()
  for (const name of draft.newCourses) {
    const created = addCourse(name)
    if (created) {
      courseIdByName.set(name.toLowerCase(), created.id)
      result.coursesAdded += 1
    } else {
      result.errors.push(`Could not add course “${name}” (owner gate locked?).`)
    }
  }

  for (const item of draft.items) {
    const wiredIds: string[] = []
    for (const id of item.wired) {
      if (id.startsWith('new-skill:')) {
        const resolved = skillIdByName.get(id.slice('new-skill:'.length).toLowerCase())
        if (resolved) wiredIds.push(resolved)
      } else if (id.startsWith('new-course:')) {
        const resolved = courseIdByName.get(id.slice('new-course:'.length).toLowerCase())
        if (resolved) wiredIds.push(resolved)
      } else {
        wiredIds.push(id)
      }
    }

    let id: string | null = item.id
    if (item.kind === 'experience') {
      if (id) {
        updateExperience(id, {
          title: item.title,
          org: item.org,
          period: item.period,
          location: item.location,
          highlight: item.highlight,
          networkLabel: item.title,
          bullets: item.bullets.map((text) => ({ text })),
        })
        result.updated += 1
      } else {
        const created = addExperience({
          title: item.title,
          org: item.org,
          period: item.period,
          location: item.location,
          highlight: item.highlight,
          networkLabel: item.title,
          bullets: item.bullets.map((text) => ({ text })),
        })
        id = created?.id ?? null
        if (id) result.created += 1
        else result.errors.push(`Could not add experience “${item.title}”.`)
      }
    } else if (item.kind === 'project') {
      if (id) {
        updateProject(id, {
          title: item.title,
          subtitle: item.subtitle,
          description: item.description,
          bullets: item.bullets,
          tech: item.tech,
          span: item.span,
          networkLabel: item.title,
          ...(item.github ? { github: item.github } : {}),
        })
        result.updated += 1
      } else {
        const created = addProject({
          title: item.title,
          subtitle: item.subtitle,
          description: item.description,
          bullets: item.bullets,
          tech: item.tech,
          span: item.span,
          networkLabel: item.title,
          ...(item.github ? { github: item.github } : {}),
        })
        id = created?.id ?? null
        if (id) result.created += 1
        else result.errors.push(`Could not add project “${item.title}”.`)
      }
    } else {
      if (id) {
        // Certifications have no update mutator in the store: replace is the
        // safe path, and only when the issuer/title actually changed.
        result.errors.push(`Certification “${item.title}” exists — edit it in the studio.`)
      } else {
        const created = addCertification({
          title: item.title,
          issuer: item.issuer,
          ...(item.date ? { date: item.date } : {}),
        })
        id = created?.id ?? null
        if (id) result.created += 1
        else result.errors.push(`Could not add certification “${item.title}”.`)
      }
    }

    if (!id) continue

    // Split the wiring into the three graph buckets; anything unknown is
    // ignored here because validation already filtered it.
    const state = buildWiringBuckets(wiredIds)
    if (state.skills.length || state.courses.length || state.experiences.length) {
      updateWiring(id, state)
      result.wired +=
        state.skills.length + state.courses.length + state.experiences.length
    }
  }

  return result
}

/**
 * The store keeps wiring as ids, so classification happens here against the
 * live state rather than by guessing from the id shape.
 */
function buildWiringBuckets(ids: string[]): {
  skills: string[]
  courses: string[]
  experiences: string[]
} {
  // Imported lazily to avoid a cycle at module init time.
  const state = currentState()
  const skillSet = new Set(state.skills.map((s) => s.id))
  const courseSet = new Set(state.courses.map((c) => c.id))
  const experienceSet = new Set(state.experiences.map((e) => e.id))
  const buckets = { skills: [] as string[], courses: [] as string[], experiences: [] as string[] }
  for (const id of ids) {
    if (skillSet.has(id)) buckets.skills.push(id)
    else if (courseSet.has(id)) buckets.courses.push(id)
    else if (experienceSet.has(id)) buckets.experiences.push(id)
  }
  return buckets
}

function currentState(): PortfolioState {
  return readState()
}
