import { describe, expect, it } from 'vitest'
import { dayEvent, minuteEvent } from '../storage'
import type { Card, CardFeedEntry, CardOfNote, Note, RelatedCard } from '../storage'
import {
  exportContactMarkdown,
  exportIcsCalendar,
  exportMarkdownZip,
  exportMarkdownZipEntries,
  filterReportNotes,
} from './formats'

const baseNote = (id: string, overrides: Partial<Note> = {}): Note => ({
  id,
  text: 'Встреча #работа',
  event: dayEvent(2026, 12, 6),
  timeIsAuto: false,
  reviewedAt: 1,
  tagIds: ['работа'],
  createdAt: 1,
  updatedAt: 1,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
  ...overrides,
})

const card: Card = {
  id: 'c1',
  kind: 'person',
  name: 'Анна Смирнова',
  aliases: ['Аня'],
  description: 'Коллега',
  birthday: { month: 5, day: 12, year: 1995 },
  facts: [{ label: 'Telegram', value: '@anna' }],
  address: 'Москва',
  mergedInto: null,
  createdAt: 1,
  updatedAt: 1,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
}

describe('экспорт Markdown ZIP', () => {
  it('формирует README, заметки с frontmatter и карточки досье', () => {
    const notes = [
      baseNote('note-1', {
        title: 'Синхронизация',
        checklist: [{ id: '1', text: 'Проверить тесты', done: true }],
      }),
    ]
    const map = new Map<string, CardOfNote[]>([['note-1', [{ card, role: 'with' }]]])
    const entries = exportMarkdownZipEntries(notes, [card], map, new Date('2026-12-06T12:00:00Z'))
    expect(entries.map((e) => e.path)).toEqual([
      'README.md',
      expect.stringMatching(/^notes\/2026-12-06-.*-note-1\.md$/),
      expect.stringMatching(/^dossier\/person-.*-c1\.md$/),
    ])
    const noteMd = String(entries[1].content)
    expect(noteMd).toContain('title: "Синхронизация"')
    expect(noteMd).toContain('people: ["Анна Смирнова"]')
    expect(noteMd).toContain('- [x] Проверить тесты')

    const zip = exportMarkdownZip(notes, [card], map)
    expect(zip[0]).toBe(0x50)
    expect(zip[1]).toBe(0x4b)
  })
})

describe('экспорт iCalendar .ics', () => {
  it('генерирует VEVENT, VTODO, RRULE и VALARM с экранированием', () => {
    const ics = exportIcsCalendar(
      [
        baseNote('ev1', {
          kind: 'event',
          title: 'Созвон, важный; тест',
          event: minuteEvent(2026, 12, 10, 14, 30),
          repeat: 'weekly',
          remindMinutes: 15,
        }),
        baseNote('tk1', {
          kind: 'task',
          text: 'Купить молоко',
          doneAt: 1000,
        }),
      ],
      new Date('2026-12-06T10:00:00Z'),
    )
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('BEGIN:VEVENT')
    expect(ics).toContain('DTSTART:20261210T143000')
    expect(ics).toContain('SUMMARY:Созвон\\, важный\\; тест')
    expect(ics).toContain('RRULE:FREQ=WEEKLY')
    expect(ics).toContain('BEGIN:VALARM')
    expect(ics).toContain('TRIGGER:-PT15M')
    expect(ics).toContain('BEGIN:VTODO')
    expect(ics).toContain('STATUS:COMPLETED')
  })
})

describe('экспорт одного контакта и фильтр PDF-отчёта', () => {
  it('собирает досье контакта в Markdown', () => {
    const feed: CardFeedEntry[] = [{ note: baseNote('n1'), role: 'with' }]
    const related: RelatedCard[] = [
      {
        card: { ...card, id: 'p2', kind: 'place', name: 'Офис' },
        count: 2,
        lastEvent: dayEvent(2026, 12, 1),
      },
    ]
    const md = exportContactMarkdown(card, feed, related, new Date(2026, 11, 6))
    expect(md).toContain('# Анна Смирнова (Человек)')
    expect(md).toContain('- **Telegram:** @anna')
    expect(md).toContain('Офис (2)')
    expect(md).toContain('Встреча #работа')
  })

  it('фильтрует отчёт по периоду и карточке', () => {
    const notes = [
      baseNote('recent', { event: dayEvent(2026, 12, 1) }),
      baseNote('old', { event: dayEvent(2025, 1, 10) }),
    ]
    const filtered = filterReportNotes(notes, {
      period: '30d',
      cardNoteIds: new Set(['recent', 'old']),
      now: new Date(2026, 11, 6),
    })
    expect(filtered.map((n) => n.id)).toEqual(['recent'])
  })
})
