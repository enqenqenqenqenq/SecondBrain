import { fold } from './search'
import type { Note } from './storage'

export type FormatAction = 'bold' | 'italic' | 'bullet' | 'quote' | 'link' | 'noteLink'

// Применяет маркеры форматирования к выделенному фрагменту или вставляет шаблон в позицию курсора
export function applyTextFormat(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  action: FormatAction,
): { text: string; selectionStart: number; selectionEnd: number } {
  const start = Math.max(0, Math.min(selectionStart, text.length))
  const end = Math.max(start, Math.min(selectionEnd, text.length))
  const selected = text.slice(start, end)
  const before = text.slice(0, start)
  const after = text.slice(end)

  if (action === 'bold' || action === 'italic') {
    const marker = action === 'bold' ? '**' : '*'
    const placeholder = action === 'bold' ? 'жирный' : 'курсив'
    const inner = selected || placeholder
    const next = `${before}${marker}${inner}${marker}${after}`
    return {
      text: next,
      selectionStart: start + marker.length,
      selectionEnd: start + marker.length + inner.length,
    }
  }

  if (action === 'link') {
    const label = selected || 'текст ссылки'
    const inserted = `[${label}](https://)`
    const next = `${before}${inserted}${after}`
    const urlPos = before.length + label.length + 3 + 'https://'.length
    return {
      text: next,
      selectionStart: urlPos,
      selectionEnd: urlPos,
    }
  }

  if (action === 'noteLink') {
    const target = selected || 'Название записи'
    const next = `${before}[[${target}]]${after}`
    return {
      text: next,
      selectionStart: start + 2,
      selectionEnd: start + 2 + target.length,
    }
  }

  const prefix = action === 'bullet' ? '- ' : '> '
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const rawEnd = text.indexOf('\n', end)
  const lineEnd = rawEnd === -1 ? text.length : rawEnd
  const block = text.slice(lineStart, lineEnd)
  const lines = block.split('\n')
  const updated = lines
    .map((line) => (line.startsWith(prefix) ? line.slice(prefix.length) : `${prefix}${line}`))
    .join('\n')
  const next = `${text.slice(0, lineStart)}${updated}${text.slice(lineEnd)}`
  return {
    text: next,
    selectionStart: lineStart,
    selectionEnd: lineStart + updated.length,
  }
}

const WIKILINK_RE = /\[\[([^\]\n]+)\]\]/g

export function extractNoteLinks(text: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  WIKILINK_RE.lastIndex = 0
  let match = WIKILINK_RE.exec(text)
  while (match) {
    const target = match[1].trim()
    const key = fold(target)
    if (target && !seen.has(key)) {
      seen.add(key)
      out.push(target)
    }
    match = WIKILINK_RE.exec(text)
  }
  return out
}

export function resolveNoteLink(target: string, notes: Note[], excludeId?: string): Note | null {
  const needle = fold(target.trim())
  if (!needle) return null
  const candidates = notes.filter((n) => n.deletedAt === null && n.id !== excludeId)
  // Сначала точное совпадение заголовка или первой строки, затем вхождение в заголовок или текст
  for (const n of candidates) {
    if (n.title && fold(n.title.trim()) === needle) return n
  }
  for (const n of candidates) {
    const firstLine = n.text.split(/\r?\n/, 1)[0]?.trim() ?? ''
    if (fold(firstLine) === needle) return n
  }
  for (const n of candidates) {
    if (n.title && fold(n.title).includes(needle)) return n
  }
  for (const n of candidates) {
    if (fold(n.text).includes(needle)) return n
  }
  return null
}

export function findBacklinks(note: Note, allNotes: Note[]): Note[] {
  const out: Note[] = []
  for (const candidate of allNotes) {
    if (candidate.deletedAt !== null || candidate.id === note.id) continue
    const targets = extractNoteLinks(candidate.text)
    if (targets.some((t) => resolveNoteLink(t, [note])?.id === note.id)) {
      out.push(candidate)
    }
  }
  return out
}

export type InlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'url'; text: string; href: string }
  | { kind: 'mdLink'; text: string; href: string }
  | { kind: 'noteLink'; target: string }

const INLINE_RE =
  /(\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\[\[([^\]\n]+)\]\]|https?:\/\/[^\s<>"'`]+)/g

export function tokenizeInline(text: string): InlineToken[] {
  const out: InlineToken[] = []
  let cursor = 0
  INLINE_RE.lastIndex = 0
  let match = INLINE_RE.exec(text)
  while (match) {
    if (match.index > cursor) {
      out.push({ kind: 'text', text: text.slice(cursor, match.index) })
    }
    if (match[2] !== undefined) {
      out.push({ kind: 'bold', text: match[2] })
      cursor = match.index + match[0].length
    } else if (match[3] !== undefined) {
      out.push({ kind: 'italic', text: match[3] })
      cursor = match.index + match[0].length
    } else if (match[4] !== undefined && match[5] !== undefined) {
      out.push({ kind: 'mdLink', text: match[4], href: match[5] })
      cursor = match.index + match[0].length
    } else if (match[6] !== undefined) {
      out.push({ kind: 'noteLink', target: match[6].trim() })
      cursor = match.index + match[0].length
    } else {
      let raw = match[0]
      while (raw.length > 0 && /[.,;:!?)]/.test(raw.at(-1)!)) {
        raw = raw.slice(0, -1)
      }
      if (raw) out.push({ kind: 'url', text: raw, href: raw })
      cursor = match.index + raw.length
    }
    match = INLINE_RE.exec(text)
  }
  if (cursor < text.length) {
    out.push({ kind: 'text', text: text.slice(cursor) })
  }
  return out.length > 0 ? out : [{ kind: 'text', text }]
}

export type RichBlock =
  | { kind: 'paragraph'; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'list'; items: string[] }

// Разбивает текст записи на абзацы, цитаты (> ) и маркированные списки (- / * )
export function parseRichBlocks(text: string): RichBlock[] {
  const lines = text.split('\n')
  const blocks: RichBlock[] = []
  let listItems: string[] = []
  let quoteLines: string[] = []
  let paraLines: string[] = []

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ kind: 'list', items: listItems })
      listItems = []
    }
  }
  const flushQuote = () => {
    if (quoteLines.length > 0) {
      blocks.push({ kind: 'quote', text: quoteLines.join('\n') })
      quoteLines = []
    }
  }
  const flushPara = () => {
    if (paraLines.length > 0) {
      blocks.push({ kind: 'paragraph', text: paraLines.join('\n') })
      paraLines = []
    }
  }

  for (const line of lines) {
    const bulletMatch = /^\s*[-*]\s+(.+)$/.exec(line)
    if (bulletMatch) {
      flushQuote()
      flushPara()
      listItems.push(bulletMatch[1])
      continue
    }
    const quoteMatch = /^\s*>\s?(.*)$/.exec(line)
    if (quoteMatch && line.trimStart().startsWith('>')) {
      flushList()
      flushPara()
      quoteLines.push(quoteMatch[1])
      continue
    }
    if (line.trim() === '') {
      flushList()
      flushQuote()
      flushPara()
      continue
    }
    flushList()
    flushQuote()
    paraLines.push(line)
  }

  flushList()
  flushQuote()
  flushPara()
  return blocks
}
