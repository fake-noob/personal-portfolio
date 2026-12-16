/**
 * Source ingestion for the owner studio.
 *
 * Turns whatever the owner hands over — pasted notes, a .txt/.md file, or a PDF
 * — into one normalized blob of text plus metadata about where it came from,
 * ready to be sent to the (server-side) model on the next step.
 *
 * Nothing here talks to the network or to the store: extraction is pure, so it
 * can run in a test or a Worker as easily as in the drawer. The PDF library is
 * loaded lazily so a visitor who never opens the studio never downloads it.
 */

export type SourceKind = 'text' | 'pdf' | 'txt' | 'md'

export interface IngestSource {
  /** stable id for this submission, e.g. `pdf-resume-2026-12-07t10-31-02` */
  id: string
  kind: SourceKind
  /** original name, or a synthetic one for pasted text */
  filename: string
  /** normalized, whitespace-cleaned text */
  text: string
  charCount: number
  wordCount: number
  /** bytes read from disk, null for pasted text */
  bytes: number | null
  /** PDF page count, null for everything else */
  pageCount: number | null
  /** ISO timestamp of when the source was captured */
  createdAt: string
  /** true when the text was cut at MAX_CHARS */
  truncated: boolean
}

/** One model call should not carry a whole book; 60k chars ≈ 15k tokens. */
export const MAX_CHARS = 60_000

/** Upload guard, checked before we touch a PDF parser. */
export const MAX_BYTES = 8 * 1024 * 1024

export const ACCEPTED_EXTENSIONS = ['.pdf', '.txt', '.md'] as const

/* ------------------------------------------------------------------ */
/* NORMALIZATION                                                       */
/* ------------------------------------------------------------------ */

/** Lines that start a new block and must keep their own line break. */
// Kept as three separate patterns on purpose: folding them into one regex with
// a single /i flag turns `[A-Z]` into `[a-z]` too, which classifies every
// ordinary sentence as a heading and stops paragraphs from ever merging.
// Dashes count as bullets too: several résumé templates export "– " rather
// than "• ", and without them every bullet collapses into one long line.
const BLOCK_PREFIX = /^(?:#{1,6}\s|[-*•·‣▪◦–—]\s|\d{1,3}[.)]\s)/
const BLOCK_LABEL =
  /^(?:summary|skills?|experience|education|projects?|certifications?|awards?|contact|about)\b[^\n]{0,40}:?$/i
const BLOCK_HEADSHOT = /^[A-Z][A-Z0-9 &/,'’()+-]{3,}:?\s*$/

/**
 * Clean extracted text without destroying its structure.
 *
 *  - CRLF/CR → LF, tabs → spaces, non-breaking + zero-width chars removed;
 *  - PDF hyphenation (`inter-` + newline + `national`) is rejoined;
 *  - soft-wrapped lines inside a paragraph are merged, while bullets,
 *    numbered items, headings (`#`, ALL CAPS lines, "Skills:" style labels)
 *    keep their own line so section context survives;
 *  - runs of blank lines collapse to a single blank line (paragraph break).
 */
export function normalizeSourceText(raw: string): string {
  let text = raw
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\t/g, '    ')

  // Re-join words split by a PDF line break: "net-\nwork" → "network".
  text = text.replace(/([A-Za-z])-\n(?=[a-z])/g, '$1')

  const lines = text.split('\n')
  const out: string[] = []
  const clean = (block: string) => block.replace(/[ ]{2,}/g, ' ').trim()
  // A paragraph and (separately) the bullet currently being wrapped: a
  // continuation line belongs to whichever block is open.
  let paragraph = ''
  let bullet = ''

  const flush = () => {
    if (bullet.trim()) out.push(clean(bullet))
    bullet = ''
    if (paragraph.trim()) out.push(clean(paragraph))
    paragraph = ''
  }

  for (const rawLine of lines) {
    const line = rawLine.replace(/[ ]{2,}/g, ' ').trim()

    if (!line) {
      flush()
      if (out.length && out[out.length - 1] !== '') out.push('')
      continue
    }

    const isBullet = BLOCK_PREFIX.test(line)
    const isHeading = !isBullet && (BLOCK_LABEL.test(line) || BLOCK_HEADSHOT.test(line))
    if (isBullet) {
      flush()
      bullet = line
      continue
    }
    if (isHeading || line.length < 3) {
      flush()
      out.push(line)
      continue
    }

    if (bullet) bullet = `${bullet} ${line}`
    else paragraph = paragraph ? `${paragraph} ${line}` : line
  }
  flush()

  // Tidy: no leading/trailing blank lines, no doubles.
  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '')
    .trim()
}

const countWords = (text: string) => (text.match(/[A-Za-z0-9][A-Za-z0-9'’._+/-]*/g) ?? []).length

export function makeId(filename: string, kind: SourceKind): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').toLowerCase()
  const base = filename
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'source'
  return `${kind}-${base}-${stamp}`
}

interface BuildOptions {
  kind: SourceKind
  filename: string
  bytes?: number | null
  pageCount?: number | null
  raw: string
  createdAt?: string
}

/** Shared tail for every source: normalize, cap, count, stamp. */
export function buildSource({
  kind,
  filename,
  bytes = null,
  pageCount = null,
  raw,
  createdAt,
}: BuildOptions): IngestSource {
  const normalized = normalizeSourceText(raw)
  const truncated = normalized.length > MAX_CHARS
  const text = truncated ? normalized.slice(0, MAX_CHARS) : normalized
  return {
    id: makeId(filename, kind),
    kind,
    filename,
    text,
    charCount: text.length,
    wordCount: countWords(text),
    bytes,
    pageCount,
    createdAt: createdAt ?? new Date().toISOString(),
    truncated,
  }
}

/* ------------------------------------------------------------------ */
/* PDF                                                                 */
/* ------------------------------------------------------------------ */

type PdfModule = typeof import('pdfjs-dist')

let pdfjsPromise: Promise<PdfModule> | null = null

async function getPdfjs(): Promise<PdfModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      // The *legacy* build, not the modern one: pdf.js 5+ calls newer
      // TypedArray helpers (e.g. `Uint8Array.prototype.toHex`) that Electron
      // and older Safari do not ship, which fails with "toHex is not a
      // function". The legacy bundle carries its own polyfills.
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ]).then(([lib, worker]) => {
      const pdfjs = lib as unknown as PdfModule
      // Vite fingerprints the worker as an asset; this keeps parsing off the
      // main thread in dev and in the production build alike.
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default
      return pdfjs
    })
    pdfjsPromise.catch(() => {
      pdfjsPromise = null // let a transient load failure be retried
    })
  }
  return pdfjsPromise
}

export interface PdfExtraction {
  text: string
  pageCount: number
}

/**
 * Extract readable text from a PDF.
 *
 * Text items are reassembled line by line: pdf.js reports a `hasEOL` flag, and
 * gaps between items on the same line become a single space. Pages are
 * separated by a blank line so `normalizeSourceText` can keep page context
 * apart instead of mashing headings into the previous page's last sentence.
 */
export async function extractPdfText(
  data: ArrayBuffer | Uint8Array,
): Promise<PdfExtraction> {
  const pdfjs = await getPdfjs()
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  const doc = await pdfjs.getDocument({
    data: bytes,
    // We only need the text layer: no system font loading and no font faces.
    useSystemFonts: false,
    disableFontFace: true,
  }).promise

  const pages: string[] = []
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      let pageText = ''
      for (const item of content.items) {
        if (!('str' in item)) continue
        const str = item.str
        const lastChar = pageText.slice(-1)
        if (str && lastChar && !/\s/.test(lastChar) && !/^\s/.test(str)) pageText += ' '
        pageText += str
        if (item.hasEOL) pageText += '\n'
      }
      pages.push(pageText)
      page.cleanup()
    }
    return { text: pages.join('\n\n'), pageCount: doc.numPages }
  } finally {
    // pdf.js 6 moved teardown to the loading task; older builds expose
    // `destroy()` on the document itself. Best effort either way — a failure
    // here must never lose the text we just extracted.
    try {
      const task = (doc as unknown as { loadingTask?: { destroy?: () => Promise<void> } }).loadingTask
      if (typeof task?.destroy === 'function') await task.destroy()
      else if (typeof doc.cleanup === 'function') await doc.cleanup()
    } catch {
      /* ignore */
    }
  }
}

/* ------------------------------------------------------------------ */
/* ENTRY POINTS                                                        */
/* ------------------------------------------------------------------ */

export type IngestErrorCode = 'empty' | 'unsupported' | 'too-large' | 'pdf-failed' | 'read-failed'

export class IngestError extends Error {
  code: IngestErrorCode
  constructor(code: IngestErrorCode, message: string) {
    super(message)
    this.name = 'IngestError'
    this.code = code
  }
}

export function kindForFile(file: File): SourceKind | null {
  const name = file.name.toLowerCase()
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf'
  if (name.endsWith('.md') || name.endsWith('.markdown')) return 'md'
  if (name.endsWith('.txt') || file.type.startsWith('text/')) return 'txt'
  return null
}

/** Raw file → normalized source. Throws `IngestError` with a usable message. */
export async function readIngestSource(file: File): Promise<IngestSource> {
  const kind = kindForFile(file)
  if (!kind) {
    throw new IngestError(
      'unsupported',
      `Unsupported file "${file.name}" — use ${ACCEPTED_EXTENSIONS.join(', ')}.`,
    )
  }
  if (file.size > MAX_BYTES) {
    throw new IngestError(
      'too-large',
      `${file.name} is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is ${
        MAX_BYTES / 1024 / 1024
      } MB.`,
    )
  }
  if (file.size === 0) {
    throw new IngestError('empty', `${file.name} is empty.`)
  }

  if (kind === 'pdf') {
    let extraction: PdfExtraction
    try {
      extraction = await extractPdfText(await file.arrayBuffer())
    } catch (err) {
      throw new IngestError(
        'pdf-failed',
        `Could not read ${file.name}: ${err instanceof Error ? err.message : 'unknown PDF error'}`,
      )
    }
    const source = buildSource({
      kind,
      filename: file.name,
      bytes: file.size,
      pageCount: extraction.pageCount,
      raw: extraction.text,
    })
    if (!source.text) {
      throw new IngestError('empty', `${file.name} has no extractable text (scanned image?).`)
    }
    return source
  }

  let raw: string
  try {
    raw = await file.text()
  } catch (err) {
    throw new IngestError(
      'read-failed',
      `Could not read ${file.name}: ${err instanceof Error ? err.message : 'unknown read error'}`,
    )
  }
  const source = buildSource({ kind, filename: file.name, bytes: file.size, raw })
  if (!source.text) throw new IngestError('empty', `${file.name} has no readable text.`)
  return source
}

/** Pasted notes → normalized source. */
export function readPastedSource(text: string, filename = 'pasted-notes.txt'): IngestSource {
  const source = buildSource({ kind: 'text', filename, raw: text })
  if (!source.text) throw new IngestError('empty', 'Nothing to ingest — paste some text first.')
  return source
}

/** Short human summary for the UI: "resume.pdf · 3 pages · 12,340 chars". */
export function describeSource(src: IngestSource): string {
  const parts = [src.filename]
  if (src.pageCount) parts.push(`${src.pageCount} page${src.pageCount === 1 ? '' : 's'}`)
  parts.push(`${src.charCount.toLocaleString()} chars`)
  parts.push(`${src.wordCount.toLocaleString()} words`)
  if (src.bytes) parts.push(`${(src.bytes / 1024).toFixed(0)} KB`)
  return parts.join(' · ')
}

/** Timestamp for display, locale-stable enough for a meta line. */
export function sourceTimestamp(src: IngestSource): string {
  try {
    return new Date(src.createdAt).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return src.createdAt
  }
}
