import type { CourseNode, SkillNode } from '../../data/portfolioStore'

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
  'js': 'JavaScript',
  'ts': 'TypeScript',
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
