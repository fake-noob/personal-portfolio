/**
 * Compatibility layer over `portfolioStore.ts`.
 *
 * This module used to own the resume content. It no longer does: the store is
 * the single source of truth, persists edits to localStorage and re-renders
 * subscribers. The named exports below still resolve to the seeded content, so
 * anything that imports a static snapshot keeps working — but components that
 * should react to edits read `usePortfolioData()` instead.
 *
 * Types are re-exported unchanged so existing imports keep type-checking.
 */

import { defaultPersona, personas, portfolioSeed } from './portfolioStore'

export type {
  Bullet,
  Certification,
  ExperienceItem,
  ExperienceRole,
  Persona,
  PersonaId,
  ProfileInfo,
  Project,
  ProjectItem,
  ResumeFile,
  SkillNode,
  CourseNode,
} from './portfolioStore'

/* ---- static metadata ---- */

export { personas, defaultPersona }
export const resumeFiles = portfolioSeed.resumeFiles

/* ---- seeded snapshots (static — prefer `usePortfolioData()`) ---- */

/** Profile as seeded. Read the store for live values. */
export const profile = portfolioSeed.profile
/** Experiences as seeded. Read the store for live values. */
export const experience = portfolioSeed.experiences
/** Projects as seeded. Read the store for live values. */
export const projects = portfolioSeed.projects
/** Certifications as seeded. Read the store for live values. */
export const certifications = portfolioSeed.certifications

/* ---- helpers kept for older call sites ---- */

export function filterByPersona<T extends { personas?: import('./portfolioStore').PersonaId[] }>(
  items: T[],
  persona: import('./portfolioStore').PersonaId,
): T[] {
  return items.filter((item) => !item.personas || item.personas.includes(persona))
}

export function getPersona(id: import('./portfolioStore').PersonaId) {
  return personas.find((p) => p.id === id) ?? personas[0]
}
