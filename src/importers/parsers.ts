import { dayEvent, minuteEvent } from '../storage'
import type { Birthday, ChecklistItem, EventTime, Fact, NoteKind } from '../storage'
import { extractTags } from '../tags'

export interface ImportedNoteDraft {
  title?: string
  text: string
  event?: EventTime
  tagIds: string[]
  checklist: ChecklistItem[]
  kind?: NoteKind
}

export interface ImportedContactDraft {
  kind: 'person'
  name: string
  aliases: string[]
  description: string
  birthday: Birthday | null
  address: string
  facts: Fact[]
}

function unquoteYaml(raw: string): string {
  const s = raw.trim()
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\')
  }
  return s
}

function parseIsoEvent(raw: string): EventTime | undefined {
  const s = unquoteYaml(raw).trim()
  const dt = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(s)
  if (dt) {
    return minuteEvent(Number(dt[1]), Number(dt[2]), Number(dt[3]), Number(dt[4]), Number(dt[5]))
  }
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (d) {
    return dayEvent(Number(d[1]), Number(d[2]), Number(d[3]))
  }
  return undefined
}

function parseYamlTags(value: string): string[] {
  const inner = value.trim().replace(/^\[/, '').replace(/\]$/, '')
  return inner
    .split(',')
    .map((t) => unquoteYaml(t).replace(/^#/, '').toLowerCase().trim())
    .filter(Boolean)
}

// Импорт заметок из Obsidian / Markdown с поддержкой YAML frontmatter, [[wikilinks]], чек-листов и #тегов
export function parseMarkdownFiles(
  files: { name: string; content: string }[],
): ImportedNoteDraft[] {
  const drafts: ImportedNoteDraft[] = []

  for (const file of files) {
    let raw = file.content.replace(/\r\n/g, '\n')
    let title: string | undefined
    let event: EventTime | undefined
    let kind: NoteKind | undefined
    const fmTags: string[] = []

    if (raw.startsWith('---\n')) {
      const end = raw.indexOf('\n---', 4)
      if (end !== -1) {
        const block = raw.slice(4, end)
        raw = raw.slice(end + 4).replace(/^\n+/, '')
        let inTagsList = false
        for (const line of block.split('\n')) {
          if (inTagsList && /^\s*-\s+(.+)$/.test(line)) {
            const m = /^\s*-\s+(.+)$/.exec(line)!
            const tag = unquoteYaml(m[1]).replace(/^#/, '').toLowerCase().trim()
            if (tag) fmTags.push(tag)
            continue
          }
          inTagsList = false
          const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
          if (!kv) continue
          const [, key, val] = kv
          const k = key.toLowerCase()
          if (k === 'title' && val.trim()) title = unquoteYaml(val)
          else if ((k === 'date' || k === 'created') && val.trim()) {
            event = parseIsoEvent(val) ?? event
          } else if (k === 'kind') {
            const v = unquoteYaml(val)
            if (v === 'event' || v === 'task' || v === 'agreement') kind = v
          } else if (k === 'tags') {
            if (val.trim()) fmTags.push(...parseYamlTags(val))
            else inTagsList = true
          }
        }
      }
    }

    const lines = raw.split('\n')
    if (!title && lines[0]?.startsWith('# ')) {
      title = lines[0].slice(2).trim()
      lines.shift()
    }

    const checklist: ChecklistItem[] = []
    const bodyLines: string[] = []
    for (const line of lines) {
      const chk = /^\s*[-*]\s+\[([ xX])\]\s+(.+)$/.exec(line)
      if (chk) {
        checklist.push({
          id: crypto.randomUUID(),
          done: chk[1].toLowerCase() === 'x',
          text: chk[2].trim(),
        })
      } else {
        bodyLines.push(line)
      }
    }

    const wikilinkClean = bodyLines
      .join('\n')
      .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .trim()

    const fallbackTitle = file.name.replace(/\.(md|markdown|txt)$/i, '').trim()
    const finalTitle = title || (wikilinkClean ? undefined : fallbackTitle)
    const text = wikilinkClean || finalTitle || ''
    if (!text.trim()) continue

    const tagIds = Array.from(new Set([...fmTags, ...extractTags(text)]))
    drafts.push({
      ...(finalTitle ? { title: finalTitle } : {}),
      text,
      ...(event ? { event } : {}),
      tagIds,
      checklist,
      ...(kind ? { kind } : {}),
    })
  }

  return drafts
}

type TelegramTextPart = string | { type?: string; text?: string }

function flattenTelegramText(value: unknown): string {
  if (typeof value === 'string') return value
  if (!Array.isArray(value)) return ''
  return (value as TelegramTextPart[])
    .map((part) =>
      typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : '',
    )
    .join('')
}

// Импорт сообщений из экспорта Telegram Desktop (result.json)
export function parseTelegramExport(jsonText: string): ImportedNoteDraft[] {
  const parsed = JSON.parse(jsonText) as {
    name?: string
    messages?: { type?: string; date?: string; from?: string; text?: unknown }[]
    chats?: {
      list?: {
        name?: string
        messages?: { type?: string; date?: string; from?: string; text?: unknown }[]
      }[]
    }
  }

  const chatBlocks = Array.isArray(parsed.chats?.list)
    ? parsed.chats!.list
    : Array.isArray(parsed.messages)
      ? [{ name: parsed.name, messages: parsed.messages }]
      : []

  const out: ImportedNoteDraft[] = []
  for (const chat of chatBlocks) {
    for (const msg of chat.messages ?? []) {
      if (msg.type && msg.type !== 'message') continue
      const body = flattenTelegramText(msg.text).trim()
      if (!body) continue
      const prefix = msg.from ? `${msg.from}: ` : ''
      const text = `${prefix}${body}`
      const event = msg.date ? parseIsoEvent(msg.date) : undefined
      out.push({
        ...(chat.name ? { title: chat.name } : {}),
        text,
        ...(event ? { event } : {}),
        tagIds: extractTags(text),
        checklist: [],
      })
    }
  }
  return out
}

function decodeQuotedPrintableUtf8(input: string): string {
  const softJoined = input.replace(/=\r?\n/g, '')
  const bytes: number[] = []
  for (let i = 0; i < softJoined.length; i++) {
    const ch = softJoined[i]
    if (ch === '=' && /^[0-9A-Fa-f]{2}$/.test(softJoined.slice(i + 1, i + 3))) {
      bytes.push(parseInt(softJoined.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      const encoded = new TextEncoder().encode(ch)
      for (const b of encoded) bytes.push(b)
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes))
}

function parseVcardBirthday(raw: string): Birthday | null {
  const clean = raw.trim()
  const full = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(clean)
  if (full) {
    const year = Number(full[1])
    const month = Number(full[2])
    const day = Number(full[3])
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day }
    }
  }
  const noYear = /^--(\d{2})-?(\d{2})$/.exec(clean)
  if (noYear) {
    const month = Number(noYear[1])
    const day = Number(noYear[2])
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { month, day }
    }
  }
  return null
}

// Разбирает файл контактов vCard (.vcf, RFC 2426 / 6350) в карточки людей для Досье
export function parseVcard(vcfText: string): ImportedContactDraft[] {
  // В vCard длинные строки складываются через перенос + пробел/таб (или '=' при Quoted-Printable)
  const unfolded = vcfText
    .replace(/\r\n/g, '\n')
    .replace(/=\n(?![A-Z0-9-]+[:;])/gi, '')
    .replace(/\n[ \t]/g, '')

  const cards: ImportedContactDraft[] = []
  const blocks = unfolded.split(/BEGIN:VCARD\n/i).slice(1)

  for (const block of blocks) {
    const endIdx = block.search(/END:VCARD/i)
    const body = endIdx >= 0 ? block.slice(0, endIdx) : block

    let fn = ''
    let nFallback = ''
    const aliases: string[] = []
    let birthday: Birthday | null = null
    let description = ''
    const facts: Fact[] = []

    for (const line of body.split('\n')) {
      const colon = line.indexOf(':')
      if (colon <= 0) continue
      const left = line.slice(0, colon)
      let value = line.slice(colon + 1).trim()
      if (!value) continue

      const parts = left.split(';')
      const prop = parts[0].replace(/^item\d+\./i, '').toUpperCase()
      const upperParams = parts.slice(1).map((p) => p.toUpperCase())
      if (upperParams.some((p) => p.includes('QUOTED-PRINTABLE'))) {
        value = decodeQuotedPrintableUtf8(value)
      }
      value = value.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';')

      if (prop === 'FN') fn = value
      else if (prop === 'N') {
        const [last, first, mid] = value.split(';')
        nFallback = [first, mid, last].filter(Boolean).join(' ').trim()
      } else if (prop === 'NICKNAME') {
        for (const a of value.split(',')) {
          const clean = a.trim()
          if (clean) aliases.push(clean)
        }
      } else if (prop === 'BDAY') {
        birthday = parseVcardBirthday(value) ?? birthday
      } else if (prop === 'TEL') {
        facts.push({ label: 'Телефон', value })
      } else if (prop === 'EMAIL') {
        facts.push({ label: 'Email', value })
      } else if (prop === 'ORG') {
        facts.push({ label: 'Организация', value: value.replace(/;+/g, ', ').replace(/, $/, '') })
      } else if (prop === 'TITLE') {
        facts.push({ label: 'Должность', value })
      } else if (prop === 'URL') {
        facts.push({ label: 'Ссылка', value })
      } else if (prop === 'ADR') {
        const addr = value
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean)
          .join(', ')
        if (addr) facts.push({ label: 'Адрес', value: addr })
      } else if (prop === 'NOTE' && !description) {
        description = value
      }
    }

    const name = (fn || nFallback).trim()
    if (!name) continue
    cards.push({
      kind: 'person',
      name,
      aliases,
      description,
      birthday,
      address: '',
      facts,
    })
  }

  return cards
}
