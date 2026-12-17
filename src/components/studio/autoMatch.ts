import type { CourseNode, SkillNode, PortfolioState, WiringEntry } from '../../data/portfolioStore'

/**
 * "Auto-Match from Stack & Text": given whatever the user has typed into the
 * project/experience form, suggest which skill and course nodes it references.
 *
 * Kept deliberately dumb and predictable — it only ever *suggests*, and the
 * caller merges the result into the selection the user can still edit:
 *  - names of 1–3 word characters ("AI", "SQL", "C") match on word boundaries,
 *    so "maintain" never suggests AI;
 *  - longer names match as case-insensitive substrings;
 *  - a few common synonyms map onto the canonical node name.
 */
const ALIASES: Record<string, string> = {
  postgresql: 'PostgreSQL (Supabase)',
  supabase: 'PostgreSQL (Supabase)',
  'nodejs': 'Node.js',
  'node js': 'Node.js',
  'node': 'Node.js',
  'react 19': 'React',
  'reactjs': 'React',
  'js': 'JavaScript',
  'ts': 'TypeScript',
  'postgres': 'PostgreSQL (Supabase)',
  'aws': 'AWS CloudWatch',
  'amazon web services': 'AWS CloudWatch',
  'tailwind css': 'Tailwind',
  'scikit learn': 'scikit-learn',
  'next js': 'Next.js',
  'nextjs': 'Next.js',
}

function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function includesName(haystack: string, name: string): boolean {
  const needle = name.toLowerCase()
  if (!needle) return false
  if (/^[a-z0-9]{1,3}$/.test(needle)) {
    return new RegExp(`\\b${escapeRe(needle)}\\b`, 'i').test(haystack)
  }
  return haystack.includes(needle)
}

export interface AutoMatchResult {
  skills: string[]
  courses: string[]
}

export function autoMatch(
  text: string,
  skills: SkillNode[],
  courses: CourseNode[],
): AutoMatchResult {
  const haystack = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `

  const matchedSkills = new Set<string>()
  for (const skill of skills) {
    if (includesName(haystack, skill.name)) matchedSkills.add(skill.id)
  }

  const matchedCourses = new Set<string>()
  for (const course of courses) {
    if (includesName(haystack, course.name)) matchedCourses.add(course.id)
  }

  // Aliases: only fire when the canonical node actually exists.
  for (const [alias, canonical] of Object.entries(ALIASES)) {
    if (!includesName(haystack, alias)) continue
    const skill = skills.find((s) => s.name === canonical)
    if (skill) matchedSkills.add(skill.id)
    const course = courses.find((c) => c.name === canonical)
    if (course) matchedCourses.add(course.id)
  }

  return {
    skills: [...matchedSkills],
    courses: [...matchedCourses],
  }
}

/* ------------------------------------------------------------------ */
/* Recruiter mode — job-description matching (pure client-side)        */
/* ------------------------------------------------------------------ */

export interface JobMatchItem {
  id: string
  name: string
  kind: 'skill' | 'course'
  /** times the JD mentioned this item (name + aliases) */
  mentions: number
}

export interface RankedFit {
  id: string
  kind: 'project' | 'experience'
  title: string
  subtitle: string
  matched: JobMatchItem[]
  missing: JobMatchItem[]
  matchedCount: number
  total: number
  ratio: number
}

export interface JobMatchResult {
  skills: JobMatchItem[]
  courses: JobMatchItem[]
  ranked: RankedFit[]
}

function countMentions(haystack: string, term: string): number {
  const needle = term.toLowerCase().trim()
  if (!needle) return 0
  if (/^[a-z0-9]{1,3}$/.test(needle)) {
    const re = new RegExp(`\\b${escapeRe(needle)}\\b`, 'gi')
    const found = haystack.match(re)
    return found ? found.length : 0
  }
  let count = 0
  let idx = haystack.indexOf(needle)
  while (idx !== -1) {
    count++
    idx = haystack.indexOf(needle, idx + needle.length)
  }
  return count
}

/**
 * Rank projects and roles against a pasted job description.
 *
 * 1. Score skills and courses by mentions (canonical name + the alias table).
 * 2. For each project and each role, collect its wired skills/courses
 *    (roles also inherit the prerequisites of projects wired through them).
 * 3. Rank by how many of those prerequisites the job description mentions;
 *    matched and missing items are both returned for the read-out.
 *
 * Purely local: the text never leaves the page.
 */
export function matchJobDescription(text: string, state: PortfolioState): JobMatchResult {
  const haystack = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `

  const aliasEntries = Object.entries(ALIASES)
  const skillMentions = new Map<string, number>()
  for (const skill of state.skills) {
    let m = countMentions(haystack, skill.name)
    for (const [alias, canonical] of aliasEntries) {
      if (canonical === skill.name) m += countMentions(haystack, alias)
    }
    if (m > 0) skillMentions.set(skill.id, m)
  }
  const courseMentions = new Map<string, number>()
  for (const course of state.courses) {
    let m = countMentions(haystack, course.name)
    for (const [alias, canonical] of aliasEntries) {
      if (canonical === course.name) m += countMentions(haystack, alias)
    }
    if (m > 0) courseMentions.set(course.id, m)
  }

  const skills: JobMatchItem[] = state.skills
    .filter((s) => skillMentions.has(s.id))
    .map((s) => ({ id: s.id, name: s.name, kind: 'skill' as const, mentions: skillMentions.get(s.id) ?? 0 }))
    .sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name))
  const courses: JobMatchItem[] = state.courses
    .filter((c) => courseMentions.has(c.id))
    .map((c) => ({ id: c.id, name: c.name, kind: 'course' as const, mentions: courseMentions.get(c.id) ?? 0 }))
    .sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name))

  const matchedNames = new Set<string>([...skills.map((s) => s.name), ...courses.map((c) => c.name)])
  const itemByName = new Map<string, JobMatchItem>()
  for (const item of [...skills, ...courses]) itemByName.set(item.name, item)

  const skillName = new Map(state.skills.map((s) => [s.id, s.name]))
  const courseName = new Map(state.courses.map((c) => [c.id, c.name]))

  const knowledgeFor = (id: string, isRole: boolean): JobMatchItem[] => {
    const seen = new Map<string, JobMatchItem>()
    const addEntry = (entry: WiringEntry | undefined) => {
      if (!entry) return
      for (const sid of entry.skills) {
        const name = skillName.get(sid)
        if (!name || seen.has(name)) continue
        const known = itemByName.get(name)
        seen.set(name, known ?? { id: sid, name, kind: 'skill', mentions: 0 })
      }
      for (const cid of entry.courses) {
        const name = courseName.get(cid)
        if (!name || seen.has(name)) continue
        const known = itemByName.get(name)
        seen.set(name, known ?? { id: cid, name, kind: 'course', mentions: 0 })
      }
    }
    addEntry(state.wiring[id])
    if (isRole) {
      for (const entry of Object.values(state.wiring)) {
        if (entry.experiences.includes(id)) addEntry(entry)
      }
    }
    return [...seen.values()]
  }

  const ranked: RankedFit[] = []
  for (const p of state.projects) {
    const all = knowledgeFor(p.id, false)
    const matched = all.filter((k) => matchedNames.has(k.name))
    const missing = all.filter((k) => !matchedNames.has(k.name))
    ranked.push({
      id: p.id,
      kind: 'project',
      title: p.title,
      subtitle: p.subtitle,
      matched,
      missing,
      matchedCount: matched.length,
      total: all.length,
      ratio: all.length ? matched.length / all.length : 0,
    })
  }
  for (const e of state.experiences) {
    const all = knowledgeFor(e.id, true)
    const matched = all.filter((k) => matchedNames.has(k.name))
    const missing = all.filter((k) => !matchedNames.has(k.name))
    ranked.push({
      id: e.id,
      kind: 'experience',
      title: e.title,
      subtitle: e.org || e.networkLabel,
      matched,
      missing,
      matchedCount: matched.length,
      total: all.length,
      ratio: all.length ? matched.length / all.length : 0,
    })
  }
  ranked.sort(
    (a, b) =>
      b.matchedCount - a.matchedCount ||
      b.ratio - a.ratio ||
      a.title.localeCompare(b.title),
  )

  return { skills, courses, ranked }
}
