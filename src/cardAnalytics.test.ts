import { describe, expect, it } from 'vitest'
import {
  avatarHue,
  buildCardSummary,
  cardInitials,
  compareActivityPeriods,
  daysSinceEvent,
  dossierOverview,
  findDuplicateCards,
  findJointNotes,
  groupBirthdaysByMonth,
  longTimeNoSee,
  monthlyActivity,
  placeVisitAnalytics,
  sortCards,
} from './cardAnalytics'
import { dayEvent, monthEvent, seasonEvent } from './storage'
import type { Card, CardFeedEntry, CardOfNote, CardStats, Note, RelatedCard } from './storage'

const mkCard = (id: string, name: string, kind: 'person' | 'place' = 'person'): Card => ({
  id,
  kind,
  name,
  aliases: [],
  description: '',
  birthday: null,
  facts: [],
  address: '',
  mergedInto: null,
  createdAt: 1,
  updatedAt: 1,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
})

const mkNote = (id: string, event: Note['event']): Note => ({
  id,
  text: id,
  event,
  timeIsAuto: false,
  reviewedAt: 1,
  tagIds: [],
  createdAt: 1,
  updatedAt: 1,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
})

describe('daysSinceEvent', () => {
  const now = new Date(2026, 11, 6, 15, 0) // 6 дек 2026

  it('считает разницу в днях до полуночи now и не даёт отрицательных чисел', () => {
    expect(daysSinceEvent(dayEvent(2026, 12, 6), now)).toBe(0)
    expect(daysSinceEvent(dayEvent(2026, 12, 1), now)).toBe(5)
    expect(daysSinceEvent(dayEvent(2026, 12, 20), now)).toBe(0)
    expect(daysSinceEvent({ precision: 'day', from: 'bad', to: 'bad' }, now)).toBeNull()
  })
})

describe('buildCardSummary', () => {
  const now = new Date(2026, 11, 6, 15, 0)

  it('собирает роли, давность и самое свежее место встречи', () => {
    const feed: CardFeedEntry[] = [
      { note: mkNote('n1', dayEvent(2026, 11, 1)), role: 'with' },
      { note: mkNote('n2', dayEvent(2026, 10, 1)), role: 'mentioned' },
      { note: mkNote('n3', dayEvent(2026, 9, 1)), role: 'with' },
    ]
    const oldCafe = mkCard('p1', 'Старое кафе', 'place')
    const newPark = mkCard('p2', 'Парк', 'place')
    const friend = mkCard('u2', 'Борис', 'person')
    const related: RelatedCard[] = [
      { card: friend, count: 3, lastEvent: dayEvent(2026, 11, 15) },
      { card: oldCafe, count: 2, lastEvent: dayEvent(2026, 9, 1) },
      { card: newPark, count: 1, lastEvent: dayEvent(2026, 11, 1) },
    ]

    const summary = buildCardSummary(feed, related, now)
    expect(summary.total).toBe(3)
    expect(summary.withCount).toBe(2)
    expect(summary.mentionedCount).toBe(1)
    expect(summary.daysSinceLast).toBe(35)
    expect(summary.lastPlace?.card.id).toBe('p2')
    expect(summary.firstEvent?.from).toBe('2026-09-01T00:00')
    expect(summary.daysSinceFirst).toBe(96)
    expect(summary.recentTopics.map((t) => t.id)).toEqual(['n1', 'n2', 'n3'])
  })

  it('в последних темах отдаёт не больше 3 записей и предпочитает заголовок', () => {
    const feed: CardFeedEntry[] = [
      { note: { ...mkNote('a1', dayEvent(2026, 12, 5)), title: 'Созвон по API' }, role: 'with' },
      { note: mkNote('a2', dayEvent(2026, 12, 4)), role: 'with' },
      { note: mkNote('a3', dayEvent(2026, 12, 3)), role: 'with' },
      { note: mkNote('a4', dayEvent(2026, 12, 2)), role: 'with' },
    ]
    const summary = buildCardSummary(feed, [], now)
    expect(summary.recentTopics).toHaveLength(3)
    expect(summary.recentTopics[0].headline).toBe('Созвон по API')
    expect(summary.recentTopics.map((t) => t.id)).toEqual(['a1', 'a2', 'a3'])
  })

  it('корректно работает на пустой ленте', () => {
    const summary = buildCardSummary([], [], now)
    expect(summary).toEqual({
      total: 0,
      withCount: 0,
      mentionedCount: 0,
      lastEvent: null,
      daysSinceLast: null,
      firstEvent: null,
      daysSinceFirst: null,
      lastPlace: null,
      recentTopics: [],
    })
  })
})

describe('monthlyActivity', () => {
  it('строит бакеты за последние 6 месяцев в хронологическом порядке', () => {
    const now = new Date(2026, 11, 6) // дек 2026 -> июл..дек
    const feed: CardFeedEntry[] = [
      { note: mkNote('1', dayEvent(2026, 12, 2)), role: 'with' },
      { note: mkNote('2', dayEvent(2026, 12, 5)), role: 'with' },
      { note: mkNote('3', monthEvent(2026, 10)), role: null },
      { note: mkNote('4', dayEvent(2026, 1, 15)), role: 'with' }, // вне окна 6 мес
    ]
    const buckets = monthlyActivity(feed, now, 6)
    expect(buckets.map((b) => [b.label, b.count])).toEqual([
      ['июл', 0],
      ['авг', 0],
      ['сен', 0],
      ['окт', 1],
      ['ноя', 0],
      ['дек', 2],
    ])
  })
})

describe('longTimeNoSee', () => {
  const now = new Date(2026, 11, 6)

  it('выбирает только людей с ≥2 встречами и паузой от 30 дней, игнорируя места и упоминания', () => {
    const anna = mkCard('1', 'Анна')
    const boris = mkCard('2', 'Борис')
    const vera = mkCard('3', 'Вера')
    const cafe = mkCard('4', 'Кафе', 'place')

    const stats = new Map<string, CardStats>([
      [
        anna.id,
        {
          count: 3,
          last: dayEvent(2026, 10, 1),
          withCount: 3,
          lastWith: dayEvent(2026, 10, 1), // 66 дн
        },
      ],
      [
        boris.id,
        {
          count: 5,
          last: dayEvent(2026, 12, 1),
          withCount: 1, // мало встреч «был со мной»
          lastWith: dayEvent(2026, 8, 1),
        },
      ],
      [
        vera.id,
        {
          count: 4,
          last: dayEvent(2026, 11, 25),
          withCount: 4,
          lastWith: dayEvent(2026, 11, 25), // всего 11 дн
        },
      ],
      [
        cafe.id,
        {
          count: 4,
          last: dayEvent(2026, 9, 1),
          withCount: 4,
          lastWith: dayEvent(2026, 9, 1),
        },
      ],
    ])

    const stale = longTimeNoSee([anna, boris, vera, cafe], stats, now)
    expect(stale.map((s) => [s.card.name, s.days])).toEqual([['Анна', 66]])
  })
})

describe('sortCards и аватары', () => {
  it('сортирует по алфавиту, частоте, недавним и давним', () => {
    const a = mkCard('a', 'Алиса')
    const b = mkCard('b', 'Борис')
    const v = mkCard('v', 'Вера')
    const stats = new Map<string, CardStats>([
      [a.id, { count: 1, last: dayEvent(2026, 10, 1), withCount: 1, lastWith: null }],
      [b.id, { count: 5, last: dayEvent(2026, 11, 1), withCount: 5, lastWith: null }],
    ])

    expect(sortCards([v, b, a], stats, 'alpha').map((c) => c.name)).toEqual([
      'Алиса',
      'Борис',
      'Вера',
    ])
    expect(sortCards([a, b, v], stats, 'freq').map((c) => c.name)).toEqual([
      'Борис',
      'Алиса',
      'Вера',
    ])
    expect(sortCards([a, b, v], stats, 'recent').map((c) => c.name)).toEqual([
      'Борис',
      'Алиса',
      'Вера',
    ])
    expect(sortCards([v, b, a], stats, 'stale').map((c) => c.name)).toEqual([
      'Алиса',
      'Борис',
      'Вера',
    ])
  })

  it('вычисляет инициалы и стабильный оттенок аватара', () => {
    expect(cardInitials('Анна')).toBe('АН')
    expect(cardInitials('Анна Петрова')).toBe('АП')
    expect(cardInitials('   ')).toBe('?')
    const h1 = avatarHue('Анна')
    const h2 = avatarHue('Анна')
    expect(h1).toBe(h2)
    expect(h1).toBeGreaterThanOrEqual(0)
    expect(h1).toBeLessThan(360)
  })

  it('считает общую сводку аналитики по людям, местам и проценту разбора', () => {
    const a = mkCard('a', 'Алиса', 'person')
    const p = mkCard('p', 'Кафе', 'place')
    const stats = new Map<string, CardStats>([
      [a.id, { count: 4, last: dayEvent(2026, 11, 1), withCount: 2, lastWith: null }],
      [p.id, { count: 2, last: dayEvent(2026, 11, 2), withCount: 0, lastWith: null }],
    ])
    const notes: Note[] = [
      mkNote('1', dayEvent(2026, 11, 1)),
      { ...mkNote('2', dayEvent(2026, 11, 2)), reviewedAt: null },
    ]
    const overview = dossierOverview([a, p], stats, notes)
    expect(overview.peopleCount).toBe(1)
    expect(overview.placesCount).toBe(1)
    expect(overview.totalLinks).toBe(6)
    expect(overview.reviewedPercent).toBe(50)
    expect(overview.topPeople[0].card.id).toBe('a')
    expect(overview.topPlaces[0].card.id).toBe('p')
  })

  it('поднимает избранные карточки вверх и находит возможные дубли', () => {
    const p1 = { ...mkCard('1', 'Иван', 'person'), aliases: ['Ваня'] }
    const p2 = { ...mkCard('2', 'Иван', 'person'), pinned: true }
    const p3 = mkCard('3', 'Ваня', 'person')
    const p4 = mkCard('4', 'Анна', 'person')
    const p5 = mkCard('5', 'Аняа', 'person')

    expect(sortCards([p1, p2], null, 'alpha').map((c) => c.id)).toEqual(['2', '1'])
    const dupes = findDuplicateCards([p1, p2, p3, p4, p5])
    expect(dupes.map((d) => d.reason)).toEqual([
      'Одинаковое имя',
      'Совпадает с псевдонимом',
      'Похожее написание',
    ])
  })

  it('учитывает индивидуальный порог контакта, группирует ДР и считает периоды/сезоны/совместные', () => {
    const now = new Date(2026, 11, 6, 15, 0)
    const anna = {
      ...mkCard('a', 'Анна', 'person'),
      birthday: { month: 3, day: 15 },
      contactGoalDays: 7,
    }
    const boris = { ...mkCard('b', 'Борис', 'person'), birthday: { month: 3, day: 2 } }
    const cafe = mkCard('c', 'Кофемания', 'place')

    const stats = new Map<string, CardStats>([
      [
        anna.id,
        {
          count: 1,
          last: dayEvent(2026, 11, 20),
          withCount: 1,
          lastWith: dayEvent(2026, 11, 20),
        },
      ],
    ])
    const stale = longTimeNoSee([anna], stats, now)
    expect(stale).toHaveLength(1)
    expect(stale[0].goalDays).toBe(7)

    const bdays = groupBirthdaysByMonth([anna, boris, cafe])
    expect(bdays).toHaveLength(1)
    expect(bdays[0].items.map((i) => i.card.name)).toEqual(['Борис', 'Анна'])

    const n1 = mkNote('n1', dayEvent(2026, 12, 1))
    const n2 = mkNote('n2', dayEvent(2026, 11, 10))
    const n3 = mkNote('n3', seasonEvent(2026, 'summer'))
    const cmp = compareActivityPeriods([n1, n2, n3], now, 'month')
    expect(cmp.currentCount).toBe(1)
    expect(cmp.previousCount).toBe(1)
    expect(cmp.delta).toBe(0)

    const linkMap = new Map<string, CardOfNote[]>([
      [
        n1.id,
        [
          { card: anna, role: 'with' },
          { card: boris, role: 'with' },
        ],
      ],
      [n3.id, [{ card: cafe, role: null }]],
    ])
    expect(findJointNotes(anna.id, boris.id, [n1, n2, n3], linkMap).map((n) => n.id)).toEqual([
      'n1',
    ])

    const placeStats = placeVisitAnalytics([cafe], linkMap, [n1, n3])
    const summer = placeStats.bySeason.find((s) => s.season === 'summer')!
    expect(summer.total).toBe(3)
    expect(summer.topPlaces[0].card.name).toBe('Кофемания')
  })
})
