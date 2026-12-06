import { formatBirthday } from '../noteFormat'
import { NOTE_KIND_LABELS } from '../planning'
import { describeEvent } from '../storage'
import type {
  Card,
  CardFeedEntry,
  CardOfNote,
  EventTime,
  Note,
  RelatedCard,
  RepeatRule,
} from '../storage'
import { noteTags } from '../tags'
import { buildZip } from './zip'
import type { ZipEntry } from './zip'

function slugify(value: string, fallback: string): string {
  const clean = value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return clean || fallback
}

function yamlStr(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

function noteDateKey(event: EventTime): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(event.from)
  return m ? m[1] : 'undated'
}

// Собирает ZIP-архив всей базы в формате Markdown с YAML-метаданными (для Obsidian и архивации)
export function exportMarkdownZipEntries(
  notes: Note[],
  cards: Card[],
  noteCards: ReadonlyMap<string, CardOfNote[]>,
  now = new Date(),
): ZipEntry[] {
  const liveNotes = notes.filter((n) => n.deletedAt === null)
  const liveCards = cards.filter((c) => c.deletedAt === null)

  const entries: ZipEntry[] = [
    {
      path: 'README.md',
      content:
        `# SecondBrain — экспорт в Markdown\n\n` +
        `Дата экспорта: ${now.toISOString()}\n` +
        `Записей: ${liveNotes.length}\n` +
        `Карточек досье: ${liveCards.length}\n`,
    },
  ]

  for (const note of liveNotes) {
    const cardsOf = noteCards.get(note.id) ?? []
    const people = cardsOf.filter((c) => c.card.kind === 'person').map((c) => c.card.name)
    const places = cardsOf.filter((c) => c.card.kind === 'place').map((c) => c.card.name)
    const tags = noteTags(note)
    const lines = [
      '---',
      `id: ${yamlStr(note.id)}`,
      ...(note.title ? [`title: ${yamlStr(note.title)}`] : []),
      `kind: ${yamlStr(note.kind ?? 'note')}`,
      `date: ${yamlStr(note.event.from)}`,
      `dateTo: ${yamlStr(note.event.to)}`,
      `done: ${typeof note.doneAt === 'number' ? 'true' : 'false'}`,
      ...(tags.length > 0 ? [`tags: [${tags.map(yamlStr).join(', ')}]`] : []),
      ...(people.length > 0 ? [`people: [${people.map(yamlStr).join(', ')}]`] : []),
      ...(places.length > 0 ? [`places: [${places.map(yamlStr).join(', ')}]`] : []),
      '---',
      '',
      ...(note.title ? [`# ${note.title}`, ''] : []),
      note.text,
    ]
    if (note.checklist && note.checklist.length > 0) {
      lines.push('', '## Чек-лист', '')
      for (const item of note.checklist) {
        lines.push(`- [${item.done ? 'x' : ' '}] ${item.text}`)
      }
    }
    const slug = slugify(note.title || note.text, 'note')
    const shortId = note.id.slice(0, 6)
    entries.push({
      path: `notes/${noteDateKey(note.event)}-${slug}-${shortId}.md`,
      content: `${lines.join('\n')}\n`,
    })
  }

  for (const card of liveCards) {
    const lines = [
      '---',
      `id: ${yamlStr(card.id)}`,
      `kind: ${yamlStr(card.kind)}`,
      `name: ${yamlStr(card.name)}`,
      ...(card.aliases.length > 0 ? [`aliases: [${card.aliases.map(yamlStr).join(', ')}]`] : []),
      ...(card.birthday ? [`birthday: ${yamlStr(formatBirthday(card.birthday))}`] : []),
      ...(card.address ? [`address: ${yamlStr(card.address)}`] : []),
      '---',
      '',
      `# ${card.name}`,
      '',
      ...(card.description ? [card.description, ''] : []),
    ]
    if (card.facts.length > 0) {
      lines.push('## Анкета', '')
      for (const fact of card.facts) {
        lines.push(`- **${fact.label}:** ${fact.value}`)
      }
      lines.push('')
    }
    const slug = slugify(card.name, card.kind)
    entries.push({
      path: `dossier/${card.kind}-${slug}-${card.id.slice(0, 6)}.md`,
      content: `${lines.join('\n')}\n`,
    })
  }

  return entries
}

export function exportMarkdownZip(
  notes: Note[],
  cards: Card[],
  noteCards: ReadonlyMap<string, CardOfNote[]>,
  now = new Date(),
): Uint8Array {
  return buildZip(exportMarkdownZipEntries(notes, cards, noteCards, now), now)
}

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

function icsUtcStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  )
}

function icsDateRange(event: EventTime): {
  isAllDay: boolean
  dtStart: string
  dtEnd?: string
} {
  const mFrom = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(event.from)
  const dFrom = /^(\d{4})-(\d{2})-(\d{2})/.exec(event.from)
  if (event.precision === 'minute' && mFrom) {
    const dtStart = `${mFrom[1]}${mFrom[2]}${mFrom[3]}T${mFrom[4]}${mFrom[5]}00`
    const startMs = new Date(
      Number(mFrom[1]),
      Number(mFrom[2]) - 1,
      Number(mFrom[3]),
      Number(mFrom[4]),
      Number(mFrom[5]),
    ).getTime()
    const endDate = new Date(startMs + 60 * 60_000)
    const pad = (n: number) => String(n).padStart(2, '0')
    const dtEnd = `${endDate.getFullYear()}${pad(endDate.getMonth() + 1)}${pad(endDate.getDate())}T${pad(endDate.getHours())}${pad(endDate.getMinutes())}00`
    return { isAllDay: false, dtStart, dtEnd }
  }
  const ymdStart = dFrom ? `${dFrom[1]}${dFrom[2]}${dFrom[3]}` : '19700101'
  const dTo = /^(\d{4})-(\d{2})-(\d{2})/.exec(event.to)
  if (dTo) {
    const endNext = new Date(Number(dTo[1]), Number(dTo[2]) - 1, Number(dTo[3]) + 1)
    const pad = (n: number) => String(n).padStart(2, '0')
    return {
      isAllDay: true,
      dtStart: ymdStart,
      dtEnd: `${endNext.getFullYear()}${pad(endNext.getMonth() + 1)}${pad(endNext.getDate())}`,
    }
  }
  return { isAllDay: true, dtStart: ymdStart }
}

const RRULE_FREQ: Record<RepeatRule, string> = {
  daily: 'DAILY',
  weekly: 'WEEKLY',
  monthly: 'MONTHLY',
  yearly: 'YEARLY',
}

// Экспортирует записи и задачи в стандартный календарь iCalendar (.ics)
export function exportIcsCalendar(notes: Note[], now = new Date()): string {
  const dtStamp = icsUtcStamp(now)
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SecondBrain//Personal Calendar//RU',
    'CALSCALE:GREGORIAN',
  ]

  for (const note of notes) {
    if (note.deletedAt !== null) continue
    const component = note.kind === 'task' ? 'VTODO' : 'VEVENT'
    const summaryRaw = note.title?.trim() || note.text.split(/\r?\n/)[0].slice(0, 70)
    const { isAllDay, dtStart, dtEnd } = icsDateRange(note.event)

    lines.push(`BEGIN:${component}`)
    lines.push(`UID:${note.id}@secondbrain.local`)
    lines.push(`DTSTAMP:${dtStamp}`)
    lines.push(isAllDay ? `DTSTART;VALUE=DATE:${dtStart}` : `DTSTART:${dtStart}`)
    if (dtEnd) {
      if (component === 'VEVENT') {
        lines.push(isAllDay ? `DTEND;VALUE=DATE:${dtEnd}` : `DTEND:${dtEnd}`)
      } else {
        lines.push(isAllDay ? `DUE;VALUE=DATE:${dtEnd}` : `DUE:${dtEnd}`)
      }
    }
    lines.push(`SUMMARY:${escapeIcs(summaryRaw)}`)
    lines.push(`DESCRIPTION:${escapeIcs(note.text)}`)
    if (note.repeat) {
      lines.push(`RRULE:FREQ=${RRULE_FREQ[note.repeat]}`)
    }
    if (component === 'VTODO') {
      lines.push(`STATUS:${typeof note.doneAt === 'number' ? 'COMPLETED' : 'NEEDS-ACTION'}`)
    }
    if (typeof note.remindMinutes === 'number') {
      const mins = Math.max(0, note.remindMinutes)
      lines.push('BEGIN:VALARM')
      lines.push('ACTION:DISPLAY')
      lines.push(`DESCRIPTION:${escapeIcs(summaryRaw)}`)
      lines.push(`TRIGGER:-PT${mins}M`)
      lines.push('END:VALARM')
    }
    lines.push(`END:${component}`)
  }

  lines.push('END:VCALENDAR')
  return `${lines.join('\r\n')}\r\n`
}

// Экспортирует досье одного человека или места в читаемый Markdown-файл
export function exportContactMarkdown(
  card: Card,
  feed: CardFeedEntry[],
  related: RelatedCard[],
  now: Date,
): string {
  const lines: string[] = [`# ${card.name} (${card.kind === 'person' ? 'Человек' : 'Место'})`, '']
  if (card.aliases.length > 0) lines.push(`**Псевдонимы:** ${card.aliases.join(', ')}`, '')
  if (card.birthday) lines.push(`**День рождения:** ${formatBirthday(card.birthday)}`, '')
  if (card.address) lines.push(`**Адрес:** ${card.address}`, '')
  if (card.description) lines.push(card.description, '')

  if (card.facts.length > 0) {
    lines.push('## Анкета', '')
    for (const fact of card.facts) {
      lines.push(`- **${fact.label}:** ${fact.value}`)
    }
    lines.push('')
  }

  if (related.length > 0) {
    lines.push('## Частые связи', '')
    for (const rel of related.slice(0, 10)) {
      lines.push(`- ${rel.card.name} (${rel.count})`)
    }
    lines.push('')
  }

  lines.push(`## Записи (${feed.length})`, '')
  if (feed.length === 0) {
    lines.push('_Записей пока нет._')
  } else {
    for (const entry of feed) {
      const kind =
        entry.note.kind && entry.note.kind !== 'note'
          ? `[${NOTE_KIND_LABELS[entry.note.kind]}] `
          : ''
      const heading = entry.note.title ? `${entry.note.title} — ` : ''
      lines.push(
        `### ${describeEvent(entry.note.event, now)} · ${kind}${heading}`.trim(),
        '',
        entry.note.text,
        '',
      )
    }
  }
  return `${lines.join('\n')}\n`
}

export type ReportPeriod = 'all' | '30d' | 'year'

export function filterReportNotes(
  notes: Note[],
  options: { period: ReportPeriod; cardNoteIds?: ReadonlySet<string> | null; now?: Date },
): Note[] {
  const now = options.now ?? new Date()
  const live = notes.filter((n) => n.deletedAt === null)
  const byCard = options.cardNoteIds ? live.filter((n) => options.cardNoteIds!.has(n.id)) : live
  if (options.period === 'all') return byCard

  const start =
    options.period === '30d'
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30)
      : new Date(now.getFullYear(), 0, 1)
  const pad = (n: number) => String(n).padStart(2, '0')
  const startKey = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}T00:00`
  return byCard.filter((n) => n.event.to >= startKey)
}
