import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Braces,
  ClipboardPaste,
  Download,
  FileUp,
  GitBranch,
  GraduationCap,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react'
import {
  addCertification,
  addCourse,
  addExperience,
  addProject,
  addSkill,
  deleteCertification,
  deleteExperience,
  deleteProject,
  exportPortfolioJson,
  importPortfolioJson,
  resetPortfolioData,
  updateExperience,
  updateProject,
  updateWiring,
  usePortfolioData,
  type ProjectItem,
} from '../../data/portfolioStore'
import { autoMatch } from './autoMatch'
import { Button, CheckList, Field, SectionTitle, TextArea, TextInput } from './ui'
import DraftReview from './DraftReview'
import {
  IngestAgentError,
  applyDraft,
  requestPortfolioDraft,
  type StagedDraft,
} from '../../services/portfolioIngestAgent'
import {
  ACCEPTED_EXTENSIONS,
  IngestError,
  MAX_BYTES,
  describeSource,
  readIngestSource,
  readPastedSource,
  sourceTimestamp,
  type IngestSource,
} from '../../utils/ingestSource'

/**
 * The studio drawer.
 *
 * A non-intrusive slide-over that writes straight to the portfolio store:
 * saving a project/experience also writes its prerequisite wiring, so the item
 * appears in its tab and — because the 3D graph rebuilds on a structural
 * signature change — as a new node with glowing edges, without a reload.
 *
 * It never touches the tab shell: no nav bar, no page scrolling, and the app's
 * arrow-key / wheel navigation is suspended while the drawer is open.
 */

type Section = 'projects' | 'experiences' | 'certifications' | 'nodes' | 'ingest' | 'backup'

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'projects', label: 'Projects' },
  { id: 'experiences', label: 'Experiences' },
  { id: 'certifications', label: 'Certifications' },
  { id: 'nodes', label: 'Skills & Courses' },
  { id: 'ingest', label: 'Ingest source' },
  { id: 'backup', label: 'Wiring / Backup' },
]

const lines = (v: string) =>
  v
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

const list = (v: string) =>
  v
    .split(',')
    .map((l) => l.trim())
    .filter(Boolean)

const slug = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item'

interface ProjectForm {
  id: string | null
  title: string
  subtitle: string
  description: string
  bullets: string
  tech: string
  span: ProjectItem['span']
  github: string
  wSkills: string[]
  wCourses: string[]
  wExperiences: string[]
}

const emptyProject = (): ProjectForm => ({
  id: null,
  title: '',
  subtitle: '',
  description: '',
  bullets: '',
  tech: '',
  span: 'normal',
  github: '',
  wSkills: [],
  wCourses: [],
  wExperiences: [],
})

interface ExperienceForm {
  id: string | null
  title: string
  org: string
  period: string
  location: string
  highlight: boolean
  bullets: string
  wSkills: string[]
  wCourses: string[]
  wExperiences: string[]
}

const emptyExperience = (): ExperienceForm => ({
  id: null,
  title: '',
  org: '',
  period: '',
  location: '',
  highlight: false,
  bullets: '',
  wSkills: [],
  wCourses: [],
  wExperiences: [],
})

const panelInput =
  'w-full appearance-none rounded-lg border border-[rgba(0,150,180,0.28)] bg-black/45 px-3 py-2 font-mono text-[12px] text-zinc-100 outline-none focus:border-teal-300/70'

export default function PortfolioManagerDrawer({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const data = usePortfolioData()
  const { projects, experiences, certifications, skills, courses, wiring } = data

  const [section, setSection] = useState<Section>('projects')
  const [flash, setFlash] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [project, setProject] = useState<ProjectForm>(emptyProject)
  const [experience, setExperience] = useState<ExperienceForm>(emptyExperience)
  const [certTitle, setCertTitle] = useState('')
  const [certIssuer, setCertIssuer] = useState('')
  const [certDate, setCertDate] = useState('')
  const [skillName, setSkillName] = useState('')
  const [courseName, setCourseName] = useState('')
  const [wiringSource, setWiringSource] = useState<string>('')
  const [wiringDraft, setWiringDraft] = useState<{
    skills: string[]
    courses: string[]
    experiences: string[]
  }>({ skills: [], courses: [], experiences: [] })
  const [importText, setImportText] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)
  const [sourceText, setSourceText] = useState('')
  const [source, setSource] = useState<IngestSource | null>(null)
  const [sourceError, setSourceError] = useState<string | null>(null)
  const [sourceBusy, setSourceBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [draft, setDraft] = useState<StagedDraft | null>(null)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [draftBusy, setDraftBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const sourceFileRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  const skillOptions = useMemo(() => skills.map((s) => ({ id: s.id, label: s.name })), [skills])
  const courseOptions = useMemo(
    () => courses.map((c) => ({ id: c.id, label: c.name })),
    [courses],
  )
  const headOptions = useMemo(
    () => [
      ...projects.map((p) => ({ id: p.id, label: `Project · ${p.title}` })),
      ...experiences.map((e) => ({ id: e.id, label: `Experience · ${e.title}` })),
    ],
    [projects, experiences],
  )
  const experienceOptions = useMemo(
    () => experiences.map((e) => ({ id: e.id, label: e.title })),
    [experiences],
  )

  useEffect(() => {
    if (!flash) return
    const t = window.setTimeout(() => setFlash(null), 4200)
    return () => window.clearTimeout(t)
  }, [flash])

  // Reset the scroll position when the drawer opens or the section changes.
  useEffect(() => {
    if (open) bodyRef.current?.scrollTo({ top: 0 })
  }, [open, section])

  // Seed the standalone wiring editor from the selected head.
  useEffect(() => {
    if (section !== 'backup') return
    const source = wiringSource || projects[0]?.id || experiences[0]?.id || ''
    if (source !== wiringSource) {
      setWiringSource(source)
      return
    }
    const entry = wiring[source]
    setWiringDraft({
      skills: entry?.skills ?? [],
      courses: entry?.courses ?? [],
      experiences: entry?.experiences ?? [],
    })
  }, [section, wiringSource, wiring, projects, experiences])

  if (!open) return null

  const loadProject = (p: (typeof projects)[number]) => {
    const entry = wiring[p.id]
    setProject({
      id: p.id,
      title: p.title,
      subtitle: p.subtitle,
      description: p.description,
      bullets: p.bullets.join('\n'),
      tech: p.tech.join(', '),
      span: p.span,
      github: p.github ?? '',
      wSkills: entry?.skills ?? [],
      wCourses: entry?.courses ?? [],
      wExperiences: entry?.experiences ?? [],
    })
    setFlash({ kind: 'ok', text: `Editing “${p.title}”` })
  }

  const loadExperience = (e: (typeof experiences)[number]) => {
    const entry = wiring[e.id]
    setExperience({
      id: e.id,
      title: e.title,
      org: e.org,
      period: e.period,
      location: e.location,
      highlight: !!e.highlight,
      bullets: e.bullets.map((b) => b.text).join('\n'),
      wSkills: entry?.skills ?? [],
      wCourses: entry?.courses ?? [],
      wExperiences: entry?.experiences ?? [],
    })
    setFlash({ kind: 'ok', text: `Editing “${e.title}”` })
  }

  /* ---- save: project ---- */

  const saveProject = () => {
    const title = project.title.trim()
    if (!title) {
      setFlash({ kind: 'err', text: 'A project needs a title.' })
      return
    }
    const payload = {
      title,
      subtitle: project.subtitle.trim(),
      description: project.description.trim(),
      bullets: lines(project.bullets),
      tech: list(project.tech),
      span: project.span,
      github: project.github.trim() || undefined,
      networkLabel: title,
    }
    const id = project.id ?? slug(title)
    if (project.id) updateProject(project.id, payload)
    else addProject({ ...payload, id })
    updateWiring(id, {
      skills: project.wSkills,
      courses: project.wCourses,
      experiences: project.wExperiences,
    })
    setProject(emptyProject())
    setFlash({
      kind: 'ok',
      text: `Saved “${title}” — it is on tab 03 and in the network now.`,
    })
  }

  /* ---- save: experience ---- */

  const saveExperience = () => {
    const title = experience.title.trim()
    if (!title) {
      setFlash({ kind: 'err', text: 'An experience needs a role title.' })
      return
    }
    const payload = {
      title,
      org: experience.org.trim(),
      period: experience.period.trim(),
      location: experience.location.trim(),
      highlight: experience.highlight,
      networkLabel: title,
      bullets: lines(experience.bullets).map((text) => ({ text })),
    }
    const id = experience.id ?? slug(title)
    if (experience.id) updateExperience(experience.id, payload)
    else addExperience({ ...payload, id })
    updateWiring(id, {
      skills: experience.wSkills,
      courses: experience.wCourses,
      experiences: experience.wExperiences,
    })
    setExperience(emptyExperience())
    setFlash({
      kind: 'ok',
      text: `Saved “${title}” — it is on tab 02 and in the network now.`,
    })
  }

  const autoMatchProject = () => {
    const text = [
      project.title,
      project.subtitle,
      project.description,
      project.bullets,
      project.tech,
    ].join(' ')
    const found = autoMatch(text, skills, courses)
    setProject((p) => ({
      ...p,
      wSkills: [...new Set([...p.wSkills, ...found.skills])],
      wCourses: [...new Set([...p.wCourses, ...found.courses])],
    }))
    setFlash({
      kind: 'ok',
      text: `Auto-match suggested ${found.skills.length} skill(s) and ${found.courses.length} course(s).`,
    })
  }

  const autoMatchExperience = () => {
    const text = [experience.title, experience.org, experience.bullets].join(' ')
    const found = autoMatch(text, skills, courses)
    setExperience((p) => ({
      ...p,
      wSkills: [...new Set([...p.wSkills, ...found.skills])],
      wCourses: [...new Set([...p.wCourses, ...found.courses])],
    }))
    setFlash({
      kind: 'ok',
      text: `Auto-match suggested ${found.skills.length} skill(s) and ${found.courses.length} course(s).`,
    })
  }

  /* ---- backup ---- */

  const doExport = () => {
    const json = exportPortfolioJson()
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `portfolio-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setFlash({ kind: 'ok', text: 'Exported portfolio JSON.' })
  }

  const doImport = (json: string) => {
    const result = importPortfolioJson(json)
    if (!result.ok) {
      setFlash({ kind: 'err', text: result.error })
      return
    }
    setImportText('')
    setProject(emptyProject())
    setExperience(emptyExperience())
    setFlash({ kind: 'ok', text: 'Imported — tabs and the network both updated.' })
  }

  /* ---- ingest source ---- */

  const takeFile = async (file: File | undefined | null) => {
    if (!file || sourceBusy) return
    setSourceBusy(true)
    setSourceError(null)
    try {
      const next = await readIngestSource(file)
      setSource(next)
      setFlash({ kind: 'ok', text: `Read “${next.filename}” — ${describeSource(next)}` })
    } catch (err) {
      setSource(null)
      setSourceError(err instanceof IngestError ? err.message : 'Could not read that file.')
    } finally {
      setSourceBusy(false)
    }
  }

  const takePasted = () => {
    setSourceError(null)
    try {
      const next = readPastedSource(sourceText)
      setSource(next)
      setFlash({ kind: 'ok', text: `Captured pasted notes — ${describeSource(next)}` })
    } catch (err) {
      setSource(null)
      setSourceError(err instanceof IngestError ? err.message : 'Nothing to ingest.')
    }
  }

  /* ---- LLM draft ---- */

  const propose = async () => {
    if (!source || draftBusy) return
    setDraftBusy(true)
    setDraftError(null)
    try {
      const staged = await requestPortfolioDraft(source, data)
      setDraft(staged)
      setFlash({
        kind: 'ok',
        text: `Draft ready — ${staged.items.length} item(s) staged for review.`,
      })
    } catch (err) {
      setDraft(null)
      setDraftError(
        err instanceof IngestAgentError || err instanceof Error
          ? err.message
          : 'The ingest request failed.',
      )
    } finally {
      setDraftBusy(false)
    }
  }

  const commitDraft = (next: StagedDraft) => {
    const result = applyDraft(next)
    setDraft(null)
    const parts = [
      result.created ? `${result.created} created` : '',
      result.updated ? `${result.updated} updated` : '',
      result.skillsAdded ? `${result.skillsAdded} skill(s)` : '',
      result.coursesAdded ? `${result.coursesAdded} course(s)` : '',
      result.wired ? `${result.wired} edge(s) wired` : '',
    ].filter(Boolean)
    setFlash({
      kind: result.errors.length ? 'err' : 'ok',
      text: result.errors.length
        ? result.errors[0]
        : `Applied — ${parts.join(' · ')}. The network was rebuilt.`,
    })
  }

  const doReset = () => {
    if (!confirmReset) {
      setConfirmReset(true)
      window.setTimeout(() => setConfirmReset(false), 4000)
      return
    }
    resetPortfolioData()
    setConfirmReset(false)
    setProject(emptyProject())
    setExperience(emptyExperience())
    setFlash({ kind: 'ok', text: 'Reset to the seeded portfolio.' })
  }

  const resolveEndpointLabel = () =>
    String(import.meta.env?.VITE_INGEST_ENDPOINT ?? '').trim() || '/api/ingest'

  const edgeCount =
    wiringDraft.skills.length +
    wiringDraft.courses.length +
    wiringDraft.experiences.length

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex justify-end">
      {/* Backdrop — click to dismiss, but never blocks the canvas while closed */}
      <motion.button
        type="button"
        aria-label="Close studio"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="absolute inset-0 cursor-default bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <motion.aside
        role="dialog"
        aria-modal="true"
        aria-label="Portfolio studio"
        initial={{ x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex h-full w-full max-w-[560px] flex-col border-l border-[rgba(0,150,180,0.28)] bg-[#03070d]/95 shadow-[-30px_0_90px_rgba(0,0,0,0.7)] backdrop-blur-2xl"
      >
        {/* header */}
        <header className="shrink-0 border-b border-white/10 px-5 pb-3 pt-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[9px] uppercase tracking-[0.32em] text-teal-300/70">
                Studio
              </p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight text-zinc-50">
                Manage content
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close studio"
              className="rounded-full border border-white/12 p-1.5 text-zinc-400 transition-colors hover:border-white/30 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <nav className="mt-3 flex flex-wrap gap-1.5">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                aria-current={section === s.id}
                className={`rounded-full border px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.16em] transition-colors ${
                  section === s.id
                    ? 'border-teal-300/60 bg-[rgba(0,150,180,0.28)] text-white'
                    : 'border-white/10 text-zinc-500 hover:border-white/25 hover:text-zinc-300'
                }`}
              >
                {s.label}
              </button>
            ))}
          </nav>

          {flash && (
            <p
              className={`mt-3 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] leading-relaxed ${
                flash.kind === 'ok'
                  ? 'border-teal-300/30 bg-[rgba(0,150,180,0.12)] text-teal-100'
                  : 'border-rose-400/35 bg-rose-500/10 text-rose-200'
              }`}
            >
              {flash.text}
            </p>
          )}
        </header>

        {/* body */}
        <div
          ref={bodyRef}
          data-scroll
          className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4 [scrollbar-width:thin]"
        >
          {/* ---------------------------------------------------------- */}
          {section === 'projects' && (
            <>
              <div>
                <SectionTitle
                  right={
                    <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-zinc-600">
                      {projects.length} live
                    </span>
                  }
                >
                  Projects
                </SectionTitle>
                <ul className="space-y-1">
                  {projects.map((p) => (
                    <li
                      key={p.id}
                      className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${
                        project.id === p.id ? 'bg-[rgba(0,150,180,0.16)]' : 'hover:bg-white/5'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate text-[12px] text-zinc-300">
                        {p.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => loadProject(p)}
                        aria-label={`Edit ${p.title}`}
                        className="rounded p-1 text-zinc-500 hover:text-teal-200"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteProject(p.id)
                          if (project.id === p.id) setProject(emptyProject())
                          setFlash({ kind: 'ok', text: `Deleted “${p.title}”.` })
                        }}
                        aria-label={`Delete ${p.title}`}
                        className="rounded p-1 text-zinc-500 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                  {projects.length === 0 && (
                    <li className="px-2 py-2 font-mono text-[10px] text-zinc-600">
                      No projects yet — add the first one below.
                    </li>
                  )}
                </ul>
              </div>

              <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                <SectionTitle
                  right={
                    project.id ? (
                      <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-teal-200/70">
                        editing · {project.id}
                      </span>
                    ) : (
                      <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-zinc-600">
                        new
                      </span>
                    )
                  }
                >
                  {project.id ? 'Edit project' : 'Add a project'}
                </SectionTitle>

                <Field label="Title">
                  <TextInput
                    value={project.title}
                    onChange={(title) => setProject((p) => ({ ...p, title }))}
                    placeholder="PantryPal"
                  />
                </Field>
                <Field label="Subtitle / tagline">
                  <TextInput
                    value={project.subtitle}
                    onChange={(subtitle) => setProject((p) => ({ ...p, subtitle }))}
                    placeholder="Meal planning platform · lead architect"
                  />
                </Field>
                <Field label="Short summary">
                  <TextArea
                    rows={2}
                    value={project.description}
                    onChange={(description) => setProject((p) => ({ ...p, description }))}
                    placeholder="One paragraph a recruiter can skim."
                  />
                </Field>
                <Field label="Build notes" hint="one bullet per line">
                  <TextArea
                    rows={4}
                    value={project.bullets}
                    onChange={(bullets) => setProject((p) => ({ ...p, bullets }))}
                    placeholder={'40+ REST endpoints\nJWT auth\n…'}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Tech / tools" hint="comma separated">
                    <TextInput
                      value={project.tech}
                      onChange={(tech) => setProject((p) => ({ ...p, tech }))}
                      placeholder="React, Node.js, PostgreSQL"
                    />
                  </Field>
                  <Field label="Tile span">
                    <select
                      value={project.span}
                      onChange={(e) =>
                        setProject((p) => ({ ...p, span: e.target.value as ProjectItem['span'] }))
                      }
                      className={panelInput}
                    >
                      <option value="normal">normal</option>
                      <option value="wide">wide</option>
                      <option value="large">large</option>
                    </select>
                  </Field>
                </div>
                <Field label="Repository URL" hint="optional">
                  <TextInput
                    value={project.github}
                    onChange={(github) => setProject((p) => ({ ...p, github }))}
                    placeholder="https://github.com/…"
                  />
                </Field>

                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                  <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-zinc-500">
                    Prerequisites
                  </span>
                  <Button onClick={autoMatchProject} title="Suggest nodes from the text above">
                    <Sparkles className="h-3 w-3" /> auto-match
                  </Button>
                </div>
                <CheckList
                  label="Skills"
                  options={skillOptions}
                  value={project.wSkills}
                  onChange={(wSkills) => setProject((p) => ({ ...p, wSkills }))}
                />
                <CheckList
                  label="Courses"
                  options={courseOptions}
                  value={project.wCourses}
                  onChange={(wCourses) => setProject((p) => ({ ...p, wCourses }))}
                />
                <CheckList
                  label="Experiences"
                  options={experienceOptions}
                  value={project.wExperiences}
                  onChange={(wExperiences) => setProject((p) => ({ ...p, wExperiences }))}
                  emptyLabel="no experiences to link"
                />

                <div className="flex items-center gap-2 pt-1">
                  <Button variant="primary" onClick={saveProject}>
                    <Plus className="h-3 w-3" /> {project.id ? 'save changes' : 'add project'}
                  </Button>
                  {project.id && (
                    <Button onClick={() => setProject(emptyProject())}>cancel</Button>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ---------------------------------------------------------- */}
          {section === 'experiences' && (
            <>
              <div>
                <SectionTitle
                  right={
                    <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-zinc-600">
                      {experiences.length} live
                    </span>
                  }
                >
                  Experiences
                </SectionTitle>
                <ul className="space-y-1">
                  {experiences.map((e) => (
                    <li
                      key={e.id}
                      className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${
                        experience.id === e.id ? 'bg-[rgba(0,150,180,0.16)]' : 'hover:bg-white/5'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate text-[12px] text-zinc-300">
                        {e.title}
                        <span className="text-zinc-600"> · {e.org}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => loadExperience(e)}
                        aria-label={`Edit ${e.title}`}
                        className="rounded p-1 text-zinc-500 hover:text-teal-200"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteExperience(e.id)
                          if (experience.id === e.id) setExperience(emptyExperience())
                          setFlash({ kind: 'ok', text: `Deleted “${e.title}”.` })
                        }}
                        aria-label={`Delete ${e.title}`}
                        className="rounded p-1 text-zinc-500 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                  {experiences.length === 0 && (
                    <li className="px-2 py-2 font-mono text-[10px] text-zinc-600">
                      No experiences yet — add the first one below.
                    </li>
                  )}
                </ul>
              </div>

              <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                <SectionTitle
                  right={
                    <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-zinc-600">
                      {experience.id ? `editing · ${experience.id}` : 'new'}
                    </span>
                  }
                >
                  {experience.id ? 'Edit experience' : 'Add an experience'}
                </SectionTitle>

                <Field label="Role / title">
                  <TextInput
                    value={experience.title}
                    onChange={(title) => setExperience((p) => ({ ...p, title }))}
                    placeholder="AI-Integrated Mobile App Developer Intern"
                  />
                </Field>
                <Field label="Org">
                  <TextInput
                    value={experience.org}
                    onChange={(org) => setExperience((p) => ({ ...p, org }))}
                    placeholder="EdgeFirm"
                  />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Period">
                    <TextInput
                      value={experience.period}
                      onChange={(period) => setExperience((p) => ({ ...p, period }))}
                      placeholder="Jul – Aug 2026"
                    />
                  </Field>
                  <Field label="Location">
                    <TextInput
                      value={experience.location}
                      onChange={(location) => setExperience((p) => ({ ...p, location }))}
                      placeholder="Remote"
                    />
                  </Field>
                </div>
                <Field label="Bullets" hint="one per line">
                  <TextArea
                    rows={5}
                    value={experience.bullets}
                    onChange={(bullets) => setExperience((p) => ({ ...p, bullets }))}
                    placeholder={'Shipped …\nReduced …'}
                  />
                </Field>
                <label className="flex items-center gap-2 text-[11.5px] text-zinc-400">
                  <input
                    type="checkbox"
                    checked={experience.highlight}
                    onChange={(e) =>
                      setExperience((p) => ({ ...p, highlight: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 accent-teal-400"
                  />
                  show the “highlight” badge on the debrief card
                </label>

                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                  <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-zinc-500">
                    Prerequisites
                  </span>
                  <Button onClick={autoMatchExperience}>
                    <Sparkles className="h-3 w-3" /> auto-match
                  </Button>
                </div>
                <CheckList
                  label="Skills"
                  options={skillOptions}
                  value={experience.wSkills}
                  onChange={(wSkills) => setExperience((p) => ({ ...p, wSkills }))}
                />
                <CheckList
                  label="Courses"
                  options={courseOptions}
                  value={experience.wCourses}
                  onChange={(wCourses) => setExperience((p) => ({ ...p, wCourses }))}
                />
                <CheckList
                  label="Linked experiences"
                  options={experienceOptions}
                  value={experience.wExperiences}
                  onChange={(wExperiences) => setExperience((p) => ({ ...p, wExperiences }))}
                  emptyLabel="no experiences to link"
                />

                <div className="flex items-center gap-2 pt-1">
                  <Button variant="primary" onClick={saveExperience}>
                    <Plus className="h-3 w-3" />{' '}
                    {experience.id ? 'save changes' : 'add experience'}
                  </Button>
                  {experience.id && (
                    <Button onClick={() => setExperience(emptyExperience())}>cancel</Button>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ---------------------------------------------------------- */}
          {section === 'certifications' && (
            <>
              <div>
                <SectionTitle
                  right={
                    <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-zinc-600">
                      {certifications.length} lit
                    </span>
                  }
                >
                  Certifications
                </SectionTitle>
                <ul className="space-y-1">
                  {certifications.map((c) => (
                    <li
                      key={c.id}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white/5"
                    >
                      <GraduationCap className="h-3.5 w-3.5 shrink-0 text-teal-300/70" />
                      <span className="min-w-0 flex-1 truncate text-[12px] text-zinc-300">
                        {c.title}
                        <span className="text-zinc-600"> · {c.issuer}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          deleteCertification(c.id)
                          setFlash({ kind: 'ok', text: `Deleted “${c.title}”.` })
                        }}
                        aria-label={`Delete ${c.title}`}
                        className="rounded p-1 text-zinc-500 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                <SectionTitle>Add a certification</SectionTitle>
                <Field label="Title">
                  <TextInput value={certTitle} onChange={setCertTitle} placeholder="Introduction to MLflow" />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Issuer">
                    <TextInput value={certIssuer} onChange={setCertIssuer} placeholder="DataCamp" />
                  </Field>
                  <Field label="Date" hint="optional">
                    <TextInput value={certDate} onChange={setCertDate} placeholder="2025" />
                  </Field>
                </div>
                <Button
                  variant="primary"
                  disabled={!certTitle.trim() || !certIssuer.trim()}
                  onClick={() => {
                    addCertification({
                      title: certTitle.trim(),
                      issuer: certIssuer.trim(),
                      ...(certDate.trim() ? { date: certDate.trim() } : {}),
                    })
                    setCertTitle('')
                    setCertIssuer('')
                    setCertDate('')
                    setFlash({ kind: 'ok', text: 'Certification added to the shelf.' })
                  }}
                >
                  <Plus className="h-3 w-3" /> add certification
                </Button>
              </div>
            </>
          )}

          {/* ---------------------------------------------------------- */}
          {section === 'nodes' && (
            <>
              <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                <SectionTitle right={<span className="font-mono text-[9px] text-zinc-600">{skills.length} nodes</span>}>
                  Add a skill
                </SectionTitle>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Field label="Skill / tool">
                      <TextInput
                        value={skillName}
                        onChange={setSkillName}
                        placeholder="Rust"
                      />
                    </Field>
                  </div>
                  <Button
                    variant="primary"
                    disabled={!skillName.trim()}
                    onClick={() => {
                      const created = addSkill(skillName)
                      setSkillName('')
                      setFlash({
                        kind: created ? 'ok' : 'err',
                        text: created ? `Added “${created.name}” to the skills column.` : 'Skill name was empty.',
                      })
                    }}
                  >
                    <Wrench className="h-3 w-3" /> add
                  </Button>
                </div>
                <div data-scroll className="max-h-40 overflow-y-auto pr-1 [scrollbar-width:thin]">
                  <div className="flex flex-wrap gap-1">
                    {skills.map((s) => (
                      <span
                        key={s.id}
                        className="rounded-full border border-[rgba(0,150,180,0.25)] bg-[rgba(0,150,180,0.08)] px-1.5 py-0.5 font-mono text-[9px] text-teal-100/80"
                      >
                        {s.name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                <SectionTitle right={<span className="font-mono text-[9px] text-zinc-600">{courses.length} nodes</span>}>
                  Add coursework
                </SectionTitle>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Field label="Course">
                      <TextInput
                        value={courseName}
                        onChange={setCourseName}
                        placeholder="Distributed Systems"
                      />
                    </Field>
                  </div>
                  <Button
                    variant="primary"
                    disabled={!courseName.trim()}
                    onClick={() => {
                      const created = addCourse(courseName)
                      setCourseName('')
                      setFlash({
                        kind: created ? 'ok' : 'err',
                        text: created ? `Added “${created.name}” to the coursework column.` : 'Course name was empty.',
                      })
                    }}
                  >
                    <Plus className="h-3 w-3" /> add
                  </Button>
                </div>
                <div data-scroll className="max-h-40 overflow-y-auto pr-1 [scrollbar-width:thin]">
                  <div className="flex flex-wrap gap-1">
                    {courses.map((c) => (
                      <span
                        key={c.id}
                        className="rounded-full border border-[rgba(69,119,201,0.35)] bg-[rgba(69,119,201,0.12)] px-1.5 py-0.5 font-mono text-[9px] text-sky-100/80"
                      >
                        {c.name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <p className="font-mono text-[9.5px] leading-relaxed text-zinc-600">
                Skills and courses are graph nodes — a new one appears in the network immediately,
                connected once something in Wiring points at it.
              </p>
            </>
          )}

          {/* ---------------------------------------------------------- */}
          {section === 'ingest' && (
            <>
              <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                <SectionTitle
                  right={
                    <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-zinc-600">
                      {ACCEPTED_EXTENSIONS.join(' · ')}
                    </span>
                  }
                >
                  Add a source
                </SectionTitle>

                <Field label="Raw notes / writeup" hint="pasted text">
                  <TextArea
                    rows={6}
                    value={sourceText}
                    onChange={setSourceText}
                    placeholder={'Paste a job description, a project writeup, or bullet notes…'}
                  />
                </Field>

                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="primary" disabled={!sourceText.trim()} onClick={takePasted}>
                    <ClipboardPaste className="h-3 w-3" /> use pasted text
                  </Button>
                  <Button onClick={() => sourceFileRef.current?.click()}>
                    <FileUp className="h-3 w-3" /> choose file
                  </Button>
                  <input
                    ref={sourceFileRef}
                    type="file"
                    accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      void takeFile(file)
                    }}
                  />
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault()
                    setDragging(false)
                    void takeFile(e.dataTransfer.files?.[0])
                  }}
                  className={`rounded-lg border border-dashed px-3 py-4 text-center transition-colors ${
                    dragging
                      ? 'border-teal-300/70 bg-[rgba(0,150,180,0.14)]'
                      : 'border-white/12 bg-black/20'
                  }`}
                >
                  <p className="font-mono text-[10px] leading-relaxed text-zinc-500">
                    {sourceBusy
                      ? 'extracting text…'
                      : `drop a ${ACCEPTED_EXTENSIONS.join(' / ')} file here (max ${MAX_BYTES / 1024 / 1024} MB)`}
                  </p>
                </div>

                {sourceError && (
                  <p className="rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-1.5 font-mono text-[10px] leading-relaxed text-rose-200">
                    {sourceError}
                  </p>
                )}

                <p className="font-mono text-[9.5px] leading-relaxed text-zinc-600">
                  Extraction runs in this tab: PDFs are parsed by pdf.js (loaded on demand) and
                  whitespace, hyphenation and page breaks are normalized before anything is sent
                  anywhere.
                </p>
              </div>

              {source && (
                <div className="space-y-3 rounded-xl border border-[rgba(0,150,180,0.25)] bg-[rgba(0,150,180,0.07)] p-3">
                  <SectionTitle
                    right={<Button onClick={() => setSource(null)}>clear</Button>}
                  >
                    Captured source
                  </SectionTitle>

                  <dl className="grid grid-cols-3 gap-2">
                    {[
                      ['file', source.filename],
                      ['kind', source.kind],
                      ['pages', source.pageCount ? String(source.pageCount) : '—'],
                      ['chars', source.charCount.toLocaleString()],
                      ['words', source.wordCount.toLocaleString()],
                      ['size', source.bytes ? `${(source.bytes / 1024).toFixed(0)} KB` : '—'],
                    ].map(([k, v]) => (
                      <div key={k} className="min-w-0">
                        <dt className="font-mono text-[8.5px] uppercase tracking-[0.18em] text-zinc-600">
                          {k}
                        </dt>
                        <dd className="mt-0.5 truncate font-mono text-[10.5px] text-teal-100/85" title={v}>
                          {v}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-zinc-500">
                    captured {sourceTimestamp(source)}
                    {source.truncated && ' · truncated at 60,000 chars'}
                  </p>

                  <pre
                    data-scroll
                    className="max-h-52 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-white/10 bg-black/40 p-2.5 font-mono text-[10.5px] leading-relaxed text-zinc-400 [scrollbar-width:thin]"
                  >
                    {source.text.slice(0, 1400)}
                    {source.text.length > 1400 ? '\n…' : ''}
                  </pre>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="primary" disabled={draftBusy} onClick={() => void propose()}>
                      <Sparkles className="h-3 w-3" />
                      {draftBusy ? 'mapping with the model…' : 'parse & map with LLM'}
                    </Button>
                    <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-zinc-600">
                      via {resolveEndpointLabel()}
                    </span>
                  </div>

                  {draftError && (
                    <p className="rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-1.5 font-mono text-[10px] leading-relaxed text-rose-200">
                      {draftError}
                    </p>
                  )}

                  <p className="font-mono text-[9px] leading-relaxed text-zinc-600">
                    The model only *proposes*: everything below is validated against the live
                    inventory, clamped, and staged until you apply it.
                  </p>
                </div>
              )}

              {draft && (
                <DraftReview
                  key={draft.createdAt}
                  draft={draft}
                  skills={skillOptions}
                  courses={courseOptions}
                  experiences={experienceOptions}
                  onApply={commitDraft}
                  onDiscard={() => setDraft(null)}
                />
              )}
            </>
          )}

          {/* ---------------------------------------------------------- */}
          {section === 'backup' && (
            <>
              <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                <SectionTitle
                  right={
                    <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-zinc-600">
                      {edgeCount} edges
                    </span>
                  }
                >
                  Graph wiring
                </SectionTitle>

                <Field label="Output head">
                  <select
                    value={wiringSource}
                    onChange={(e) => setWiringSource(e.target.value)}
                    className={panelInput}
                  >
                    {headOptions.length === 0 && <option value="">no heads yet</option>}
                    {headOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </Field>

                <CheckList
                  label="Skills"
                  options={skillOptions}
                  value={wiringDraft.skills}
                  onChange={(next) => setWiringDraft((w) => ({ ...w, skills: next }))}
                />
                <CheckList
                  label="Courses"
                  options={courseOptions}
                  value={wiringDraft.courses}
                  onChange={(next) => setWiringDraft((w) => ({ ...w, courses: next }))}
                />
                <CheckList
                  label="Experiences"
                  options={experienceOptions}
                  value={wiringDraft.experiences}
                  onChange={(next) => setWiringDraft((w) => ({ ...w, experiences: next }))}
                  emptyLabel="no experiences to link"
                />

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    variant="primary"
                    disabled={!wiringSource}
                    onClick={() => {
                      updateWiring(wiringSource, wiringDraft)
                      setFlash({
                        kind: 'ok',
                        text: `Wired ${edgeCount} edge(s) — the network re-lit.`,
                      })
                    }}
                  >
                    <GitBranch className="h-3 w-3" /> save wiring
                  </Button>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                <SectionTitle>Backup</SectionTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={doExport}>
                    <Download className="h-3 w-3" /> export JSON
                  </Button>
                  <Button onClick={() => fileRef.current?.click()}>
                    <Upload className="h-3 w-3" /> import file
                  </Button>
                  <Button variant="danger" onClick={doReset}>
                    <RotateCcw className="h-3 w-3" /> {confirmReset ? 'click again to reset' : 'reset to default'}
                  </Button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (!file) return
                      doImport(await file.text())
                    }}
                  />
                </div>

                <Field label="Paste JSON" hint="export → paste → import">
                  <TextArea
                    rows={6}
                    value={importText}
                    onChange={setImportText}
                    placeholder='{ "version": 1, "profile": … }'
                  />
                </Field>
                <Button
                  variant="primary"
                  disabled={!importText.trim()}
                  onClick={() => doImport(importText)}
                >
                  <Braces className="h-3 w-3" /> import pasted JSON
                </Button>

                <p className="font-mono text-[9.5px] leading-relaxed text-zinc-600">
                  Saved to <span className="text-teal-200/70">localStorage['ahzam_portfolio_state_v1']</span>.
                  An import replaces everything, including the graph wiring; reset restores the
                  seeded portfolio.
                </p>
              </div>
            </>
          )}
        </div>
      </motion.aside>
    </div>
  )
}
