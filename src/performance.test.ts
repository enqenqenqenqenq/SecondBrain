import { describe, expect, it } from 'vitest'
import { buildMonthGrid } from './calendarLogic'
import { findDuplicateCards, sortCards } from './cardAnalytics'
import { filterNotes, sortFeedNotes } from './feedFilters'
import { foldedFor, parseQuery } from './search'
import { NoteSearchIndex } from './searchIndex'
import { dayEvent } from './storage'
import type { Card, CardStats, Note } from './storage'

describe('нагрузочный тест: 10 000 записей и 500 карточек досье', () => {
  it('удерживает бюджет скорости ленты, поиска, календаря и аналитики досье', () => {
    const now = new Date(2026, 11, 6, 12, 0)
    const notes: Note[] = Array.from({ length: 10_000 }, (_, i) => ({
      id: `note-${i}`,
      text: `Синтетическая запись ${i} про работу, кофе с коллегой и планы недели`,
      kind: i % 4 === 0 ? 'task' : 'note',
      event: dayEvent(2026, (i % 12) + 1, (i % 28) + 1),
      timeIsAuto: false,
      reviewedAt: i % 3 === 0 ? null : 1000,
      tagIds: i % 5 === 0 ? ['работа'] : [],
      createdAt: 1_700_000_000_000 + i * 1000,
      updatedAt: 1_700_000_000_000 + i * 1000,
      rev: 1,
      deviceId: 'stress',
      deletedAt: null,
    }))

    const cards: Card[] = Array.from({ length: 500 }, (_, i) => ({
      id: `card-${i}`,
      kind: i % 5 === 0 ? 'place' : 'person',
      name: `Контакт ${i}`,
      aliases: [`К${i}`],
      description: 'Описание контакта',
      birthday: { month: (i % 12) + 1, day: (i % 28) + 1 },
      facts: [],
      address: i % 5 === 0 ? `Улица ${i}` : '',
      mergedInto: null,
      createdAt: 1_700_000_000_000 + i,
      updatedAt: 1_700_000_000_000 + i,
      rev: 1,
      deviceId: 'stress',
      deletedAt: null,
    }))

    const stats = new Map<string, CardStats>(
      cards.map((c, i) => {
        const ev = dayEvent(2026, (i % 12) + 1, (i % 28) + 1)
        return [c.id, { count: (i * 7) % 40, last: ev, withCount: 1, lastWith: ev }]
      }),
    )

    const t0 = performance.now()
    const index = new NoteSearchIndex()
    index.sync(notes)
    const words = parseQuery('коллегой')
    const cand = index.queryCandidates(words)!
    const filtered = filterNotes(
      notes.filter((n) => cand.has(n.id)),
      { words, unreviewed: false, period: null, linked: [], scope: 'all', now },
      (n) => foldedFor(n.id, n.rev, n.text),
    )
    const sorted = sortFeedNotes(filtered, 'newest')
    const monthGrid = buildMonthGrid(2026, 12, notes, cards, now, 'mon')
    const sortedCards = sortCards(cards, stats, 'freq')
    const dupes = findDuplicateCards(cards)
    const elapsed = performance.now() - t0

    expect(filtered.length).toBe(10_000)
    expect(sorted.length).toBe(10_000)
    expect([35, 42]).toContain(monthGrid.length)
    expect(sortedCards.length).toBe(500)
    expect(Array.isArray(dupes)).toBe(true)
    expect(elapsed).toBeLessThan(3000)
  })
})
