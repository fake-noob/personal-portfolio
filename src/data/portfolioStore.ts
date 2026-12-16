/**
 * The single source of truth for every piece of portfolio content plus the
 * neural-network graph definition.
 *
 * Everything the site shows — the profile, roles, projects, certifications,
 * the 55 skill nodes, the 22 course nodes and the 67 wiring edges — lives in
 * one `PortfolioState` object. It is hydrated from localStorage
 * (`ahzam_portfolio_state_v1`) and falls back to the seed below whenever that
 * stored value is missing, from another version, or corrupt.
 *
 * Reads
 *   getPortfolioData()            non-React snapshot (3D layer, ids)
 *   usePortfolioData()            React subscription (tabs, editors)
 *
 * Writes
 *   add/update/delete project · experience · certification
 *   addSkill · addCourse · updateWiring · setProfile
 *   resetPortfolioData · exportPortfolioJson · importPortfolioJson
 *
 * Every write produces a brand-new state object, persists it, and notifies
 * subscribers in one tick, so `useSyncExternalStore` never tears.
 *
 * Graph ids
 *   Skill / course ids are slugs of their names. Projects and experiences use
 *   their own stable ids (`pantrypal`, `edgefirm`, …); `networkLabel` is the
 *   label that appears on the corresponding node in the 3D network, and
 *   `GraphWiring` references ids only, so renaming a node never silently
 *   breaks an edge.
 */

import { useSyncExternalStore } from 'react'

/* ------------------------------------------------------------------ */
/* TYPES                                                               */
/* ------------------------------------------------------------------ */

export type PersonaId = 'aiml' | 'swe' | 'pm'

export interface Persona {
  id: PersonaId
  label: string
  shortLabel: string
  accent: string
  accentRgb: string
  headline: string
  typewriterPhrases: string[]
  bio: string
  focus: string[]
}

export interface Bullet {
  text: string
  /** Personas this bullet appears under; omit for "all" */
  personas?: PersonaId[]
}

export interface ProfileInfo {
  name: string
  role: string
  /** The introduction paragraph shown on tab 0 */
  intro: string
  location: string
  email: string
  phone: string
  linkedin: string
  github: string
  photo: string
  education: {
    school: string
    degree: string
    period: string
    coursework: string
  }
}

export interface ResumeFile {
  persona: PersonaId
  label: string
  file: string
}

/** A node in the "Core Skills & Tools" column. */
export interface SkillNode {
  id: string
  name: string
  /** Optional grouping for a skills grid ('ml' | 'fullstack' | 'tools' | …) */
  category?: string
  personas?: PersonaId[]
}

/** A node in the "Highlighted Coursework" column. */
export interface CourseNode {
  id: string
  name: string
  category?: string
}

/** A node in the "Applied Experiences" output column. */
export interface ExperienceItem {
  id: string
  title: string
  org: string
  location: string
  period: string
  highlight?: boolean
  bullets: Bullet[]
  /** Label on the network node — e.g. "EdgeFirm Intern" */
  networkLabel: string
}

/** A node in the "Projects & Deliverables" output column. */
export interface ProjectItem {
  id: string
  title: string
  subtitle: string
  description: string
  tech: string[]
  bullets: string[]
  github?: string
  live?: string
  span: 'large' | 'wide' | 'normal'
  /** Label on the network node — defaults to `title` */
  networkLabel?: string
  personas?: PersonaId[]
}

export interface CertificationItem {
  id: string
  title: string
  issuer: string
  /** Year or period, optional — rendered only when present */
  date?: string
  personas?: PersonaId[]
}

/** One prerequisite set for an output head (project or experience id). */
export interface WiringEntry {
  skills: string[]
  courses: string[]
  experiences: string[]
}

/**
 * The dependency graph: every output/experience id maps to the skill, course
 * and experience ids it draws on. This is what the reverse traversal walks.
 */
export type GraphWiring = Record<string, WiringEntry>

export interface PortfolioState {
  version: number
  profile: ProfileInfo
  resumeFiles: ResumeFile[]
  experiences: ExperienceItem[]
  projects: ProjectItem[]
  certifications: CertificationItem[]
  skills: SkillNode[]
  courses: CourseNode[]
  wiring: GraphWiring
}

/** Legacy aliases kept so existing consumers keep type-checking. */
export type ExperienceRole = ExperienceItem
export type Project = ProjectItem
export type Certification = CertificationItem

/* ------------------------------------------------------------------ */
/* STATIC METADATA                                                     */
/* ------------------------------------------------------------------ */

export const personas: Persona[] = [
  {
    id: 'aiml',
    label: 'AI / ML',
    shortLabel: 'AI/ML',
    accent: '#0096b4',
    accentRgb: '0, 150, 180',
    headline: 'AI/ML Engineer',
    typewriterPhrases: [
      'Deep Q-Networks.',
      'Hybrid RAG pipelines.',
      'Multi-agent systems.',
      'Gemini-powered apps.',
    ],
    bio: 'CS student at IBA Karachi building intelligent systems — from decentralized multi-agent path finding to retrieval-augmented forensic QA. I care about reward curves, eval frameworks and latency budgets.',
    focus: ['PyTorch & DQN', 'RAG / LangChain', 'Gemini API integrations'],
  },
  {
    id: 'swe',
    label: 'Software Engineering',
    shortLabel: 'SWE',
    accent: '#4577c9',
    accentRgb: '69, 119, 201',
    headline: 'Software Engineer',
    typewriterPhrases: [
      '40+ REST endpoints.',
      'OAuth 2.0 flows.',
      'Flutter + Next.js stacks.',
      'Production observability.',
    ],
    bio: 'Full-stack engineer shipping production software — I took over a live three-repo client stack mid-cycle at EdgeFirm, shipped OAuth 2.0 and Twilio alert fan-outs, and keep Crashlytics and CloudWatch honest.',
    focus: ['React / Node.js / PostgreSQL', 'Auth & API design', 'Cloud & observability'],
  },
  {
    id: 'pm',
    label: 'Product Management',
    shortLabel: 'PM',
    accent: '#a8946b',
    accentRgb: '168, 148, 107',
    headline: 'Product Manager',
    typewriterPhrases: [
      'user surveys → specs.',
      'Agile sprints led.',
      'client UAT cycles.',
      'prioritized roadmaps.',
    ],
    bio: 'Product-minded builder who turns user research into shipped software — I surveyed IBA students to scope AcademIQ, mapped end-to-end journeys for PantryPal, and drove a live client through UAT at EdgeFirm.',
    focus: ['Discovery & requirements', 'Agile leadership', 'Client-facing delivery'],
  },
]

export const defaultPersona: PersonaId = 'aiml'

/* ------------------------------------------------------------------ */
/* SEED — raw content                                                  */
/* ------------------------------------------------------------------ */

const SEED_PROFILE: ProfileInfo = {
  name: 'Muhammad Ahzam',
  role: 'Computer Science @ IBA Karachi',
  intro:
    "I'm a Computer Science student at IBA who thrives on building, leading, and thinking outside the box. I believe that no challenge is too complex if you have the drive to conquer it, and I actively seek out unfamiliar environments to push my limits. I'm open to working on anything, and I bring a 'part-time everything' mindset to life—when I'm not coding, you'll find me painting, playing football, teaching, attempting to sing, or running my photography page.",
  location: 'Karachi, Pakistan',
  email: 'muhammadahzam115@gmail.com',
  phone: '+92 331 3758455',
  linkedin: 'https://linkedin.com/in/mAhzam',
  github: 'https://github.com/fake-noob',
  photo: '/profile.webp',
  education: {
    school: 'Institute of Business Administration (IBA), Karachi',
    degree: 'BS in Computer Science',
    period: 'Expected 2027',
    coursework:
      'Machine Learning · NLP with Deep Learning · Statistical Inference · Data Structures & Algorithms · Database Systems · Cloud Computing · Operating Systems · Software Engineering',
  },
}

const SEED_RESUME_FILES: ResumeFile[] = [
  { persona: 'aiml', label: 'AI / ML Resume', file: '/resumes/resume_AIML.pdf' },
  { persona: 'swe', label: 'Software Engineering Resume', file: '/resumes/resume_SWE.pdf' },
  { persona: 'pm', label: 'Product Management Resume', file: '/resumes/resume_PM.pdf' },
]

const SEED_EXPERIENCES: ExperienceItem[] = [
  {
    id: 'edgefirm',
    title: 'AI-Integrated Mobile App Developer Intern',
    org: 'EdgeFirm',
    location: 'Remote',
    period: 'Jul – Aug 2026',
    highlight: true,
    networkLabel: 'EdgeFirm Intern',
    bullets: [
      {
        text: 'Took over the Weather Ways project mid-cycle and delivered its remaining three sprints on a live three-repository stack (Flutter/GetX, Node.js/Prisma, Next.js) through client User Acceptance Testing.',
      },
      {
        text: 'Integrated the Google Gemini API to turn real-time weather context into dynamic route optimizations, managing app state and latency so AI output became safe, navigable routes.',
      },
      {
        text: 'Implemented OAuth 2.0 identity-token validation and a Twilio SMS fan-out that dispatches high-severity emergency alerts (e.g. sudden road closures), with global administrative kill-switches.',
      },
      {
        text: 'Added AWS CloudWatch (backend) and Firebase Crashlytics (mobile) observability to catch silent failures and edge cases in production.',
      },
      {
        text: 'Rewrote coordinate-parsing logic to fix client-reported map rendering artifacts, so backend spatial data renders as smooth traffic-flow polylines on mobile.',
      },
    ],
  },
  {
    id: 'ibagrads',
    title: 'Math & Problem-Solving Instructor',
    org: 'IBAGrads (IBA & SAT entry-test prep institute)',
    location: 'Karachi',
    period: 'Jul 2024 – Apr 2026',
    highlight: true,
    networkLabel: 'IBAGrads Instructor',
    bullets: [
      {
        text: 'Taught ~70 students across four batches for the IBA and SAT entry test, plus 4 private O-level students — selected after ranking 1st in the IBA entry test.',
      },
      {
        text: 'Tailored instruction to each batch’s performance; students are now enrolled across IBA programs and universities abroad.',
      },
    ],
  },
  {
    id: 'enigma',
    title: 'Module Head — Enigma, IBA’s flagship event',
    org: 'IBA',
    location: 'Karachi',
    period: '2023 & 2024',
    networkLabel: 'Enigma Module Head',
    bullets: [
      {
        text: 'Selected as module head two years running; led a 20-person team running a module for 16 competing teams (144 participants).',
      },
    ],
  },
]

const SEED_PROJECTS: ProjectItem[] = [
  {
    id: 'mapf',
    title: 'Multi-Agent Path Finding',
    subtitle: 'Priority-Based Routing · solo project',
    description:
      'A decentralized path-finding engine for robots on a 25×35 hospital pharmacy grid with 1-tile storage aisles and 2–3 tile corridors, combining A* search with a Constraint Satisfaction framework. Moves and 90° turns each cost one time unit.',
    tech: ['Python', 'PyTorch', 'DQN', 'A*', 'CSP'],
    bullets: [
      'Resolved deadlocks with Priority Inheritance with Backtracking, enforcing yielding behavior in single-tile aisles.',
      'Trained a Deep Q-Network with curriculum learning, a 10,000-sample experience replay buffer and a custom reward balancing progress, collisions and time-based urgency.',
      'Achieved 100% success and a 1.0602 cost-efficiency ratio across six deterministic edge-case scenarios, eliminating livelock oscillations.',
    ],
    github: 'https://github.com/fake-noob',
    span: 'large',
    networkLabel: 'Multi-Agent Path Finding (MAPF)',
    personas: ['aiml', 'swe', 'pm'],
  },
  {
    id: 'pantrypal',
    title: 'PantryPal',
    subtitle: 'Meal Planning Platform · Lead Architect & Developer',
    description:
      'Full-stack pantry and recipe-discovery app with 40+ REST endpoints, JWT authentication, multi-filter search and multipart uploads. React UX requirements map directly onto PostgreSQL constraints via PL/pgSQL stored procedures for real-time pantry deductions and daily macro aggregation.',
    tech: ['React 19', 'Node.js', 'Express', 'PostgreSQL', 'Supabase', 'Multer'],
    bullets: [
      'Built a drag-and-drop weekly meal calendar and a real-time cooking countdown tracker.',
      'Mapped user journeys and specs for meal planning, inventory tracking, shopping-list PDFs, nutrition tracking and interactive cooking mode.',
    ],
    github: 'https://github.com/fake-noob',
    span: 'large',
    personas: ['aiml', 'swe', 'pm'],
  },
  {
    id: 'rag',
    title: 'Hybrid RAG System',
    subtitle: 'Forensic Science Queries · equal contributors',
    description:
      'A RAG pipeline answering questions on fingerprints, blood groups and dermatoglyphics strictly from a specialized PDF corpus — recursive chunking, a Qwen LLM via OpenRouter, and Pinecone semantic search fused with local BM25 via Reciprocal Rank Fusion.',
    tech: ['Python', 'LangChain', 'Pinecone', 'BM25', 'Sentence Transformers'],
    bullets: [
      'Designed a custom evaluation framework scoring faithfulness (word overlap) and relevancy (cosine similarity).',
      'Reduced response latency by 35% to 1.544 s while maintaining accuracy.',
    ],
    github: 'https://github.com/fake-noob',
    span: 'normal',
    personas: ['aiml', 'pm'],
  },
  {
    id: 'weatherways',
    title: 'Weather Ways',
    subtitle: 'AI-integrated navigation · client project at EdgeFirm',
    description:
      'Live three-repository client stack (Flutter/GetX, Node.js/Prisma, Next.js) delivering Gemini-powered, weather-aware route optimization with emergency SMS alerts — inherited mid-cycle and shipped through client UAT.',
    tech: ['Flutter', 'Next.js', 'Node.js', 'Prisma', 'Gemini API', 'Twilio'],
    bullets: [
      'Gemini API turns real-time weather into dynamic route optimizations with managed latency and safe, navigable output.',
      'Twilio SMS fan-out for road closures with global admin kill-switches; OAuth 2.0 identity-token validation.',
      'AWS CloudWatch + Firebase Crashlytics observability; rewrote coordinate-parsing for smooth traffic-flow polylines.',
    ],
    span: 'wide',
    personas: ['aiml', 'swe', 'pm'],
  },
  {
    id: 'academiq',
    title: 'AcademIQ',
    subtitle: 'Academic Collaboration Platform · Project Lead',
    description:
      'Academic resource platform scoped from a survey of IBA students, built by a four-person team through Agile sprints — coordinating UI design with database development and prioritizing the backlog.',
    tech: ['JavaScript', 'Node.js', 'SQL'],
    bullets: [
      'Turned survey findings into product requirements and led the team through Agile sprints.',
      'Built email/phone authentication, an interactive calendar module and structured resource hubs.',
    ],
    github: 'https://github.com/fake-noob',
    span: 'normal',
    personas: ['swe', 'pm'],
  },
  {
    id: 's4',
    title: 'S4 Galaxy Classifier',
    subtitle: 'Astrophysics classification · coursework-driven build',
    description:
      'A galaxy image classifier built in C++ and Python on a PyTorch model, with Verilog in the toolchain — grounded in the Computer Architecture & Assembly Language and Digital Logic & Circuit Design coursework.',
    tech: ['C++', 'Python', 'Verilog', 'PyTorch'],
    bullets: [
      'Bridges low-level hardware coursework and modern deep learning: the model pipeline runs in Python/PyTorch while the performance-critical path is implemented in C++.',
    ],
    span: 'normal',
    personas: ['aiml', 'swe'],
  },
]

const SEED_CERTIFICATIONS: CertificationItem[] = [
  { id: 'ai-for-professionals', title: 'AI for Professionals', issuer: 'LUMSX / ILMx', personas: ['aiml', 'swe', 'pm'] },
  { id: 'business-communication', title: 'Business Communication', issuer: 'ILMx', personas: ['pm'] },
  { id: 'supervised-learning-scikit-learn', title: 'Supervised Learning with scikit-learn', issuer: 'DataCamp', personas: ['aiml'] },
  { id: 'cluster-analysis-python', title: 'Cluster Analysis in Python', issuer: 'DataCamp', personas: ['aiml'] },
  { id: 'introduction-mlflow', title: 'Introduction to MLflow', issuer: 'DataCamp', personas: ['aiml', 'swe'] },
  { id: 'introduction-git', title: 'Introduction to Git', issuer: 'DataCamp', personas: ['swe'] },
]

/** The 55 nodes of the "Core Skills & Tools" column, in layout order. */
const SEED_SKILL_NAMES = [
  'Python', 'PyTorch', 'TensorFlow', 'scikit-learn', 'LangChain',
  'Sentence Transformers', 'Pinecone', 'BM25', 'DQN', 'RAG',
  'MLflow', 'Gemini API', 'NumPy', 'Pandas', 'JavaScript',
  'HTML/CSS', 'React', 'React Router', 'Vite', 'Tailwind',
  'Flutter', 'GetX', 'Node.js', 'Express', 'C++',
  'SQL', 'PostgreSQL (Supabase)', 'Prisma', 'REST APIs', 'JWT',
  'OAuth 2.0', 'AWS CloudWatch', 'Firebase', 'Twilio', 'Git/GitHub',
  'GitHub Actions', 'VS Code', 'Cursor', 'Claude Code', 'Windsurf',
  'MS Entra', 'MS Power Apps', 'MS Office', 'MS Excel (Pivot Tables)', 'Clickup',
  'Trello', 'Figma', 'Agile/Scrum', 'Standups', 'Sprint Planning',
  'Kaggle', 'Google Colabs', 'Verilog', 'Antigravity', 'Freebuff',
]

/** The 22 nodes of the "Highlighted Coursework" column, in layout order. */
const SEED_COURSE_NAMES = [
  'Statistics', 'Linear Algebra', 'Calculus', 'Discrete Math',
  'Numerical Analysis', 'Statistical Inference', 'OOP', 'DSA',
  'Computer Architecture and Assembly Language', 'Operating Systems',
  'Database Systems', 'Digital Logic and Circuit Design',
  'TOA (Theory of Automata)', 'Machine Learning', 'AI',
  'NLP with Deep Learning', 'Web-Based App Dev', 'Software Engineering',
  'Cloud Computing', 'Computer Networking', 'HCI',
  'Electricity Magnetism and Waves',
]

/**
 * Wiring authored by NAME for readability, converted to ids at seed time.
 * `PostgreSQL` is an alias for the canonical `PostgreSQL (Supabase)` node.
 * Counts must stay at 13 / 8 / 10 / 11 / 9 / 6 / 6 / 4 = 67 edges.
 */
const SEED_WIRING_NAMES: {
  source: string
  skills: string[]
  courses: string[]
  experiences: string[]
}[] = [
  {
    source: 'weatherways',
    skills: ['Flutter', 'Node.js', 'Prisma', 'Gemini API', 'AWS CloudWatch', 'Firebase', 'OAuth 2.0', 'Twilio', 'GitHub Actions'],
    courses: ['Software Engineering', 'Cloud Computing', 'Web-Based App Dev'],
    experiences: ['edgefirm'],
  },
  {
    source: 'mapf',
    skills: ['Python', 'PyTorch', 'DQN', 'Google Colabs'],
    courses: ['AI', 'DSA', 'OOP', 'Linear Algebra'],
    experiences: [],
  },
  {
    source: 'rag',
    skills: ['Python', 'LangChain', 'Pinecone', 'Sentence Transformers', 'BM25', 'RAG', 'Kaggle'],
    courses: ['NLP with Deep Learning', 'Machine Learning', 'Statistical Inference'],
    experiences: [],
  },
  {
    source: 'pantrypal',
    skills: ['React', 'Node.js', 'Express', 'PostgreSQL', 'REST APIs', 'JWT', 'Agile/Scrum', 'Windsurf'],
    courses: ['Database Systems', 'Web-Based App Dev', 'Software Engineering'],
    experiences: [],
  },
  {
    source: 'academiq',
    skills: ['JavaScript', 'Node.js', 'SQL', 'Agile/Scrum', 'Figma', 'Cursor'],
    courses: ['HCI', 'Software Engineering', 'Database Systems'],
    experiences: [],
  },
  {
    source: 's4',
    skills: ['C++', 'Python', 'Verilog', 'PyTorch'],
    courses: ['Computer Architecture and Assembly Language', 'Digital Logic and Circuit Design'],
    experiences: [],
  },
  {
    source: 'ibagrads',
    skills: ['MS Excel (Pivot Tables)', 'MS Office'],
    courses: ['Calculus', 'Statistics', 'Linear Algebra', 'Discrete Math'],
    experiences: [],
  },
  {
    source: 'enigma',
    skills: ['Trello', 'Standups', 'Sprint Planning', 'Agile/Scrum'],
    courses: [],
    experiences: [],
  },
]

const NODE_ALIASES: Record<string, string> = {
  PostgreSQL: 'PostgreSQL (Supabase)',
}

/* ------------------------------------------------------------------ */
/* SEED — id assignment                                                */
/* ------------------------------------------------------------------ */

/** Stable, human-readable slug used as a graph id. */
export function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, ' ')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || 'item'
}

function uniqueId(base: string, taken: Set<string>): string {
  let id = base
  let n = 2
  while (taken.has(id)) id = `${base}-${n++}`
  taken.add(id)
  return id
}

const skillIds = new Set<string>()
const SEED_SKILLS: SkillNode[] = SEED_SKILL_NAMES.map((name) => ({
  id: uniqueId(slugify(name), skillIds),
  name,
}))

const courseIds = new Set<string>()
const SEED_COURSES: CourseNode[] = SEED_COURSE_NAMES.map((name) => ({
  id: uniqueId(slugify(name), courseIds),
  name,
}))

const skillsByName = new Map(SEED_SKILLS.map((s) => [s.name, s.id]))
const coursesByName = new Map(SEED_COURSES.map((c) => [c.name, c.id]))
const experienceIds = new Set(SEED_EXPERIENCES.map((e) => e.id))
const projectIds = new Set(SEED_PROJECTS.map((p) => p.id))

function toId(names: string[], map: Map<string, string>, kind: string): string[] {
  const out: string[] = []
  for (const raw of names) {
    const name = NODE_ALIASES[raw] ?? raw
    const id = map.get(name)
    if (!id) {
      if (import.meta.env?.DEV) {
        console.warn(`[portfolioStore] unknown ${kind} "${raw}" in seed wiring — skipped`)
      }
      continue
    }
    out.push(id)
  }
  return out
}

function buildSeedWiring(): GraphWiring {
  const wiring: GraphWiring = {}
  for (const entry of SEED_WIRING_NAMES) {
    if (!projectIds.has(entry.source) && !experienceIds.has(entry.source)) continue
    wiring[entry.source] = {
      skills: toId(entry.skills, skillsByName, 'skill'),
      courses: toId(entry.courses, coursesByName, 'course'),
      experiences: entry.experiences.filter((id) => experienceIds.has(id)),
    }
  }
  return wiring
}

/* ------------------------------------------------------------------ */
/* PERSISTENCE CONTRACT                                                */
/* ------------------------------------------------------------------ */

export const STORAGE_KEY = 'ahzam_portfolio_state_v1'
export const STATE_VERSION = 1

/* ------------------------------------------------------------------ */
/* SEED STATE                                                          */
/* ------------------------------------------------------------------ */

function buildSeedState(): PortfolioState {
  return {
    version: STATE_VERSION,
    profile: { ...SEED_PROFILE, education: { ...SEED_PROFILE.education } },
    resumeFiles: SEED_RESUME_FILES.map((r) => ({ ...r })),
    experiences: SEED_EXPERIENCES.map((e) => ({ ...e, bullets: e.bullets.map((b) => ({ ...b })) })),
    projects: SEED_PROJECTS.map((p) => ({ ...p, tech: [...p.tech], bullets: [...p.bullets] })),
    certifications: SEED_CERTIFICATIONS.map((c) => ({ ...c })),
    skills: SEED_SKILLS.map((s) => ({ ...s })),
    courses: SEED_COURSES.map((c) => ({ ...c })),
    wiring: buildSeedWiring(),
  }
}

/** Immutable seed — never handed out directly; `reset` clones it. */
export const portfolioSeed: PortfolioState = buildSeedState()

/* ------------------------------------------------------------------ */
/* PERSISTENCE                                                         */
/* ------------------------------------------------------------------ */

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const str = (v: unknown, fallback: string): string => (typeof v === 'string' ? v : fallback)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

function hasStorage(): boolean {
  return typeof window !== 'undefined' && !!window.localStorage
}

/**
 * Rebuild a stored value into a valid PortfolioState. Tolerant by design: any
 * field that is missing or the wrong shape is replaced by the seed's value,
 * so a partially broken blob still yields a working site instead of a blank
 * page. Returns null only when the payload is not a portfolio state at all
 * (wrong version, not an object, no content arrays).
 */
export function sanitizePortfolio(raw: unknown): PortfolioState | null {
  if (!isRecord(raw)) return null
  if (Number(raw.version) !== STATE_VERSION) return null

  const seed = portfolioSeed
  const profileRaw = isRecord(raw.profile) ? raw.profile : {}
  const educationRaw = isRecord(profileRaw.education) ? profileRaw.education : {}

  const profile: ProfileInfo = {
    name: str(profileRaw.name, seed.profile.name),
    role: str(profileRaw.role, seed.profile.role),
    intro: str(profileRaw.intro, seed.profile.intro),
    location: str(profileRaw.location, seed.profile.location),
    email: str(profileRaw.email, seed.profile.email),
    phone: str(profileRaw.phone, seed.profile.phone),
    linkedin: str(profileRaw.linkedin, seed.profile.linkedin),
    github: str(profileRaw.github, seed.profile.github),
    photo: str(profileRaw.photo, seed.profile.photo),
    education: {
      school: str(educationRaw.school, seed.profile.education.school),
      degree: str(educationRaw.degree, seed.profile.education.degree),
      period: str(educationRaw.period, seed.profile.education.period),
      coursework: str(educationRaw.coursework, seed.profile.education.coursework),
    },
  }

  const experiences: ExperienceItem[] = arr(raw.experiences)
    .filter(isRecord)
    .map((e, i) => ({
      id: str(e.id, `experience-${i + 1}`),
      title: str(e.title, 'Untitled role'),
      org: str(e.org, ''),
      location: str(e.location, ''),
      period: str(e.period, ''),
      highlight: e.highlight === true,
      networkLabel: str(e.networkLabel, str(e.title, 'Untitled role')),
      bullets: arr(e.bullets)
        .map((b) =>
          typeof b === 'string'
            ? { text: b }
            : isRecord(b) && typeof b.text === 'string'
              ? { text: b.text, personas: Array.isArray(b.personas) ? (b.personas as PersonaId[]) : undefined }
              : null,
        )
        .filter((b): b is Bullet => b !== null),
    }))

  const projects: ProjectItem[] = arr(raw.projects)
    .filter(isRecord)
    .map((p, i) => {
      const span = p.span === 'large' || p.span === 'wide' ? p.span : 'normal'
      return {
        id: str(p.id, `project-${i + 1}`),
        title: str(p.title, 'Untitled project'),
        subtitle: str(p.subtitle, ''),
        description: str(p.description, ''),
        tech: arr(p.tech).filter((t): t is string => typeof t === 'string'),
        bullets: arr(p.bullets).filter((b): b is string => typeof b === 'string'),
        github: typeof p.github === 'string' ? p.github : undefined,
        live: typeof p.live === 'string' ? p.live : undefined,
        span,
        networkLabel: typeof p.networkLabel === 'string' ? p.networkLabel : undefined,
        personas: Array.isArray(p.personas) ? (p.personas as PersonaId[]) : undefined,
      }
    })

  const certifications: CertificationItem[] = arr(raw.certifications)
    .filter(isRecord)
    .map((c, i) => ({
      id: str(c.id, `certification-${i + 1}`),
      title: str(c.title, 'Untitled certification'),
      issuer: str(c.issuer, ''),
      date: typeof c.date === 'string' ? c.date : undefined,
      personas: Array.isArray(c.personas) ? (c.personas as PersonaId[]) : undefined,
    }))

  const skills: SkillNode[] = arr(raw.skills)
    .filter(isRecord)
    .map((s, i) => ({
      id: str(s.id, `skill-${i + 1}`),
      name: str(s.name, `Skill ${i + 1}`),
      category: typeof s.category === 'string' ? s.category : undefined,
      personas: Array.isArray(s.personas) ? (s.personas as PersonaId[]) : undefined,
    }))

  const courses: CourseNode[] = arr(raw.courses)
    .filter(isRecord)
    .map((c, i) => ({
      id: str(c.id, `course-${i + 1}`),
      name: str(c.name, `Course ${i + 1}`),
      category: typeof c.category === 'string' ? c.category : undefined,
    }))

  // A state with none of the three content collections is not usable.
  if (!experiences.length && !projects.length && !skills.length && !courses.length) return null

  const wiring: GraphWiring = {}
  if (isRecord(raw.wiring)) {
    for (const [source, entry] of Object.entries(raw.wiring)) {
      if (!isRecord(entry)) continue
      const ids = (v: unknown) => arr(v).filter((x): x is string => typeof x === 'string')
      wiring[source] = {
        skills: ids(entry.skills),
        courses: ids(entry.courses),
        experiences: ids(entry.experiences),
      }
    }
  }

  const resumeFiles: ResumeFile[] = arr(raw.resumeFiles)
    .filter(isRecord)
    .map((r) => ({
      persona: (str(r.persona, 'aiml') as PersonaId),
      label: str(r.label, 'Resume'),
      file: str(r.file, ''),
    }))

  return {
    version: STATE_VERSION,
    profile,
    resumeFiles: resumeFiles.length ? resumeFiles : seed.resumeFiles.map((r) => ({ ...r })),
    experiences,
    projects,
    certifications,
    skills,
    courses,
    wiring,
  }
}

function readStorage(): PortfolioState {
  if (!hasStorage()) return cloneSeed()
  try {
    const rawText = window.localStorage.getItem(STORAGE_KEY)
    if (!rawText) return cloneSeed()
    const parsed = sanitizePortfolio(JSON.parse(rawText))
    if (parsed) return parsed
    // Valid JSON, unusable shape: fall back to the seed and heal the blob so
    // the next load starts clean instead of re-failing forever.
    const seed = cloneSeed()
    writeStorage(seed)
    return seed
  } catch {
    // Corrupt JSON, disabled storage, quota — the seed always wins.
    const seed = cloneSeed()
    writeStorage(seed)
    return seed
  }
}

function writeStorage(state: PortfolioState): void {
  if (!hasStorage()) return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Quota exceeded / private mode: keep the in-memory state, skip persistence.
  }
}

function cloneSeed(): PortfolioState {
  return sanitizePortfolio(JSON.parse(JSON.stringify(portfolioSeed))) ?? buildSeedState()
}

/* ------------------------------------------------------------------ */
/* STORE CORE                                                          */
/* ------------------------------------------------------------------ */

type Listener = () => void

let state: PortfolioState | null = null
const listeners = new Set<Listener>()

/** Non-React read. Hydrates from localStorage on first access. */
export function getPortfolioData(): PortfolioState {
  if (!state) state = readStorage()
  return state
}

export function subscribePortfolio(listener: Listener): () => void {
  getPortfolioData() // ensure hydration before the first render reads it
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function commit(next: PortfolioState): void {
  // Defence in depth: every mutator also checks `guardWrite()` and returns
  // early, but no write may ever land while the owner gate is locked.
  if (!isOwnerUnlocked()) {
    warnBlocked('commit')
    return
  }
  state = next
  writeStorage(next)
  for (const listener of listeners) listener()
}

/** React binding — the component re-renders on every mutation. */
export function usePortfolioData(): PortfolioState {
  return useSyncExternalStore(subscribePortfolio, getPortfolioData, getPortfolioData)
}

/* ------------------------------------------------------------------ */
/* OWNER MODE                                                          */
/* ------------------------------------------------------------------ */

/**
 * A soft gate, not real authentication.
 *
 * The portfolio is a static site: nothing here can stop a determined visitor
 * from editing localStorage or re-running a mutation from the console. What
 * this does is keep the editing UI out of a casual visitor's way, require the
 * owner passphrase to open it, and expire that unlock when the tab closes.
 * Any future server-side capability (LLM ingestion, publishing) MUST be
 * authorised on the server — see docs/LLM-INGESTION.md.
 *
 * Configure with VITE_OWNER_PASS_HASH (hex SHA-256, `sha256:<hex>`, or a plain
 * string for local convenience). Empty = owner mode unavailable, which keeps
 * a misconfigured deploy read-only rather than open.
 */

export const OWNER_SESSION_KEY = 'ahzam_owner_session'
const OWNER_MAX_ATTEMPTS = 5
const OWNER_LOCKOUT_MS = 30_000

export const OWNER_LOCKED_MESSAGE = 'Owner mode is locked — unlock it from the studio trigger first.'

export interface OwnerState {
  /** true once the passphrase has been verified in this tab */
  unlocked: boolean
  /** false when VITE_OWNER_PASS_HASH is missing → editing is impossible */
  configured: boolean
  hint: string
}

let ownerReady = false
let ownerUnlocked = false
let ownerCache: OwnerState | null = null
let ownerAttempts = 0
let ownerLockedUntil = 0
const ownerListeners = new Set<Listener>()

function ownerHash(): string {
  return String(import.meta.env?.VITE_OWNER_PASS_HASH ?? '').trim()
}

function readOwnerSession(): boolean {
  if (typeof window === 'undefined' || !window.sessionStorage) return false
  try {
    return window.sessionStorage.getItem(OWNER_SESSION_KEY) === '1'
  } catch {
    return false
  }
}

function writeOwnerSession(unlocked: boolean): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return
  try {
    if (unlocked) window.sessionStorage.setItem(OWNER_SESSION_KEY, '1')
    else window.sessionStorage.removeItem(OWNER_SESSION_KEY)
  } catch {
    /* private mode: the in-memory flag still works for this page */
  }
}

function ensureOwner(): void {
  if (ownerReady) return
  ownerReady = true
  ownerUnlocked = readOwnerSession()
}

function notifyOwner(): void {
  ownerCache = null
  for (const listener of ownerListeners) listener()
}

/** Non-React snapshot (stable identity until the state actually changes). */
export function getOwnerState(): OwnerState {
  ensureOwner()
  if (!ownerCache) {
    ownerCache = {
      unlocked: ownerUnlocked,
      configured: ownerHash().length > 0,
      hint: String(import.meta.env?.VITE_OWNER_PASS_HINT ?? '').trim(),
    }
  }
  return ownerCache
}

export function subscribeOwner(listener: Listener): () => void {
  ownerListeners.add(listener)
  return () => {
    ownerListeners.delete(listener)
  }
}

export function useOwnerMode(): OwnerState {
  return useSyncExternalStore(subscribeOwner, getOwnerState, getOwnerState)
}

export function isOwnerUnlocked(): boolean {
  ensureOwner()
  return ownerUnlocked
}

function hex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function sha256Hex(value: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Web Crypto is unavailable in this browser.')
  const data = new TextEncoder().encode(value)
  return hex(await globalThis.crypto.subtle.digest('SHA-256', data))
}

export type VerifyOwnerResult = { ok: true } | { ok: false; error: string }

/**
 * Compare the typed passphrase with the configured value and, on success,
 * unlock the studio for this tab (sessionStorage, cleared when the tab closes).
 * Five wrong attempts trigger a 30 s cool-down.
 */
export async function verifyOwnerPassphrase(input: string): Promise<VerifyOwnerResult> {
  ensureOwner()
  const configured = ownerHash()
  if (!configured) {
    return {
      ok: false,
      error: 'Owner mode is not configured — set VITE_OWNER_PASS_HASH in .env and restart.',
    }
  }
  const now = Date.now()
  if (now < ownerLockedUntil) {
    const secs = Math.ceil((ownerLockedUntil - now) / 1000)
    return { ok: false, error: `Too many attempts — try again in ${secs}s.` }
  }
  const given = input.trim()
  if (!given) return { ok: false, error: 'Enter the owner passphrase.' }

  let matches = false
  try {
    if (/^(sha256:)?[a-f0-9]{64}$/i.test(configured)) {
      const expected = configured.replace(/^sha256:/i, '').toLowerCase()
      matches = (await sha256Hex(given)) === expected
    } else {
      // Plain-string config: local convenience only, never for a live deploy.
      matches = given === configured
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Verification failed.' }
  }

  if (!matches) {
    ownerAttempts += 1
    if (ownerAttempts >= OWNER_MAX_ATTEMPTS) {
      ownerAttempts = 0
      ownerLockedUntil = Date.now() + OWNER_LOCKOUT_MS
      return { ok: false, error: 'Too many attempts — locked for 30s.' }
    }
    return {
      ok: false,
      error: `Wrong passphrase (${OWNER_MAX_ATTEMPTS - ownerAttempts} attempt(s) left).`,
    }
  }

  ownerAttempts = 0
  ownerLockedUntil = 0
  ownerUnlocked = true
  writeOwnerSession(true)
  notifyOwner()
  return { ok: true }
}

/** Drop the unlock immediately (and forget it for this tab). */
export function lockOwner(): void {
  ensureOwner()
  if (!ownerUnlocked) return
  ownerUnlocked = false
  writeOwnerSession(false)
  notifyOwner()
}

/**
 * Guard for anything that writes — including future server calls (LLM
 * ingestion, publishing). Returns false and warns instead of throwing so a
 * stray UI path can never white-screen the portfolio.
 */
export function assertOwner(): boolean {
  if (isOwnerUnlocked()) return true
  warnBlocked('write')
  return false
}

function warnBlocked(action: string): void {
  if (import.meta.env?.DEV) {
    console.warn(
      `[portfolioStore] blocked ${action}: owner mode is locked. Unlock it from the lock button, then retry.`,
    )
  }
}

/** Early-return helper shared by every mutator. */
function guardWrite(action: string): boolean {
  if (isOwnerUnlocked()) return true
  warnBlocked(action)
  return false
}

/* ------------------------------------------------------------------ */
/* MUTATION HELPERS                                                    */
/* ------------------------------------------------------------------ */

function nextId(base: string, taken: Iterable<string>): string {
  const set = new Set(taken)
  let id = slugify(base)
  let n = 2
  while (set.has(id)) id = `${slugify(base)}-${n++}`
  return id
}

export function setProfile(patch: Partial<Omit<ProfileInfo, 'education'>> & {
  education?: Partial<ProfileInfo['education']>
}): void {
  if (!guardWrite('setProfile')) return
  const cur = getPortfolioData()
  commit({
    ...cur,
    profile: {
      ...cur.profile,
      ...patch,
      education: { ...cur.profile.education, ...(patch.education ?? {}) },
    },
  })
}

/* ---- experiences ---- */

export function addExperience(
  item: Omit<ExperienceItem, 'id' | 'networkLabel'> & Partial<Pick<ExperienceItem, 'id' | 'networkLabel'>>,
): ExperienceItem | null {
  if (!guardWrite('addExperience')) return null
  const cur = getPortfolioData()
  const id = item.id && !cur.experiences.some((e) => e.id === item.id)
    ? item.id
    : nextId(item.title || item.org || 'experience', cur.experiences.map((e) => e.id))
  const created: ExperienceItem = {
    ...item,
    id,
    networkLabel: item.networkLabel ?? item.title,
    bullets: item.bullets ?? [],
  }
  commit({ ...cur, experiences: [...cur.experiences, created] })
  return created
}

export function updateExperience(id: string, patch: Partial<Omit<ExperienceItem, 'id'>>): void {
  if (!guardWrite('updateExperience')) return
  const cur = getPortfolioData()
  commit({
    ...cur,
    experiences: cur.experiences.map((e) => (e.id === id ? { ...e, ...patch, id } : e)),
  })
}

export function deleteExperience(id: string): void {
  if (!guardWrite('deleteExperience')) return
  const cur = getPortfolioData()
  const wiring: GraphWiring = {}
  for (const [source, entry] of Object.entries(cur.wiring)) {
    if (source === id) continue
    wiring[source] = {
      ...entry,
      experiences: entry.experiences.filter((x) => x !== id),
    }
  }
  commit({
    ...cur,
    experiences: cur.experiences.filter((e) => e.id !== id),
    wiring,
  })
}

/* ---- projects ---- */

export function addProject(
  item: Omit<ProjectItem, 'id'> & Partial<Pick<ProjectItem, 'id'>>,
): ProjectItem | null {
  if (!guardWrite('addProject')) return null
  const cur = getPortfolioData()
  const id = item.id && !cur.projects.some((p) => p.id === item.id)
    ? item.id
    : nextId(item.title || 'project', cur.projects.map((p) => p.id))
  const created: ProjectItem = { ...item, id }
  commit({ ...cur, projects: [...cur.projects, created] })
  return created
}

export function updateProject(id: string, patch: Partial<Omit<ProjectItem, 'id'>>): void {
  if (!guardWrite('updateProject')) return
  const cur = getPortfolioData()
  commit({
    ...cur,
    projects: cur.projects.map((p) => (p.id === id ? { ...p, ...patch, id } : p)),
  })
}

export function deleteProject(id: string): void {
  if (!guardWrite('deleteProject')) return
  const cur = getPortfolioData()
  const wiring = { ...cur.wiring }
  delete wiring[id]
  commit({
    ...cur,
    projects: cur.projects.filter((p) => p.id !== id),
    wiring,
  })
}

/* ---- certifications ---- */

export function addCertification(
  item: Omit<CertificationItem, 'id'> & Partial<Pick<CertificationItem, 'id'>>,
): CertificationItem | null {
  if (!guardWrite('addCertification')) return null
  const cur = getPortfolioData()
  const id = item.id && !cur.certifications.some((c) => c.id === item.id)
    ? item.id
    : nextId(item.title || 'certification', cur.certifications.map((c) => c.id))
  const created: CertificationItem = { ...item, id }
  commit({ ...cur, certifications: [...cur.certifications, created] })
  return created
}

export function deleteCertification(id: string): void {
  if (!guardWrite('deleteCertification')) return
  const cur = getPortfolioData()
  commit({ ...cur, certifications: cur.certifications.filter((c) => c.id !== id) })
}

/* ---- graph nodes ---- */

export function addSkill(
  name: string,
  extra: Partial<Omit<SkillNode, 'id' | 'name'>> = {},
): SkillNode | null {
  if (!guardWrite('addSkill')) return null
  const trimmed = name.trim()
  if (!trimmed) return null
  const cur = getPortfolioData()
  const existing = cur.skills.find((s) => s.name.toLowerCase() === trimmed.toLowerCase())
  if (existing) return existing
  const created: SkillNode = {
    ...extra,
    id: nextId(trimmed, cur.skills.map((s) => s.id)),
    name: trimmed,
  }
  commit({ ...cur, skills: [...cur.skills, created] })
  return created
}

export function addCourse(
  name: string,
  extra: Partial<Omit<CourseNode, 'id' | 'name'>> = {},
): CourseNode | null {
  if (!guardWrite('addCourse')) return null
  const trimmed = name.trim()
  if (!trimmed) return null
  const cur = getPortfolioData()
  const existing = cur.courses.find((c) => c.name.toLowerCase() === trimmed.toLowerCase())
  if (existing) return existing
  const created: CourseNode = {
    ...extra,
    id: nextId(trimmed, cur.courses.map((c) => c.id)),
    name: trimmed,
  }
  commit({ ...cur, courses: [...cur.courses, created] })
  return created
}

/**
 * Replace (or clear, with an empty patch) the prerequisite ids of one output
 * head. Only the buckets present in `patch` are replaced.
 */
export function updateWiring(sourceId: string, patch: Partial<WiringEntry>): void {
  if (!guardWrite('updateWiring')) return
  const cur = getPortfolioData()
  const prev = cur.wiring[sourceId] ?? { skills: [], courses: [], experiences: [] }
  commit({
    ...cur,
    wiring: {
      ...cur.wiring,
      [sourceId]: {
        skills: patch.skills ? [...patch.skills] : [...prev.skills],
        courses: patch.courses ? [...patch.courses] : [...prev.courses],
        experiences: patch.experiences ? [...patch.experiences] : [...prev.experiences],
      },
    },
  })
}

/** Drop a wiring entry entirely. */
export function removeWiring(sourceId: string): void {
  if (!guardWrite('removeWiring')) return
  const cur = getPortfolioData()
  const wiring = { ...cur.wiring }
  delete wiring[sourceId]
  commit({ ...cur, wiring })
}

/* ---- whole-state operations ---- */

export function resetPortfolioData(): void {
  if (!guardWrite('resetPortfolioData')) return
  commit(cloneSeed())
}

export function exportPortfolioJson(pretty = true): string {
  return JSON.stringify(getPortfolioData(), null, pretty ? 2 : 0)
}

export type ImportResult =
  | { ok: true; state: PortfolioState }
  | { ok: false; error: string }

export function importPortfolioJson(json: string): ImportResult {
  if (!guardWrite('importPortfolioJson')) return { ok: false, error: OWNER_LOCKED_MESSAGE }
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return { ok: false, error: 'Not valid JSON.' }
  }
  const next = sanitizePortfolio(parsed)
  if (!next) {
    return {
      ok: false,
      error: `Expected a portfolio state with version ${STATE_VERSION} and portfolio content.`,
    }
  }
  commit(next)
  return { ok: true, state: next }
}

/** Roll the stored blob back to the seed without touching content in memory. */
export function clearStoredPortfolio(): void {
  if (!guardWrite('clearStoredPortfolio')) return
  if (!hasStorage()) return
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* DERIVED SELECTORS                                                   */
/* ------------------------------------------------------------------ */

/** project id → its network node label */
export function projectNodeLabels(src: PortfolioState): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of src.projects) out[p.id] = p.networkLabel ?? p.title
  return out
}

/** experience id → its network node label */
export function experienceNodeLabels(src: PortfolioState): Record<string, string> {
  const out: Record<string, string> = {}
  for (const e of src.experiences) out[e.id] = e.networkLabel
  return out
}

/** Flat wiring (source label → target labels), the shape the 3D layer walks. */
export function flatWiring(src: PortfolioState): Record<string, string[]> {
  const skill = new Map(src.skills.map((s) => [s.id, s.name]))
  const course = new Map(src.courses.map((c) => [c.id, c.name]))
  const projectLabels = projectNodeLabels(src)
  const experienceLabels = experienceNodeLabels(src)
  const out: Record<string, string[]> = {}
  for (const [sourceId, entry] of Object.entries(src.wiring)) {
    const label = projectLabels[sourceId] ?? experienceLabels[sourceId]
    if (!label) continue
    const targets = [
      ...entry.skills.map((id) => skill.get(id)),
      ...entry.courses.map((id) => course.get(id)),
      ...entry.experiences.map((id) => experienceLabels[id]),
    ].filter((t): t is string => !!t)
    if (targets.length) out[label] = targets
  }
  return out
}
