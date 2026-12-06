import { overlaps } from './feedFilters'
import { fold } from './search'
import { isUnreviewed, monthEvent } from './storage'
import type { Card, CardFeedEntry, CardStats, EventTime, Note, RelatedCard } from './storage'

const MS_PER_DAY = 86_400_000
const SHORT_MONTHS = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
]
const byName = new Intl.Collator('ru').compare

// Сколько целых дней прошло с конца события event до полуночи now. Сегодня и будущее дают 0.
export function daysSinceEvent(event: EventTime, now: Date): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(event.to)
  if (!match) return null
  const [, y, m, d] = match.map(Number)
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const eventUtc = Date.UTC(y, m - 1, d)
  return Math.max(0, Math.round((todayUtc - eventUtc) / MS_PER_DAY))
}

export interface RecentTopic {
  id: string
  headline: string
  event: EventTime
}

export interface CardSummary {
  total: number
  withCount: number
  mentionedCount: number
  lastEvent: EventTime | null
  daysSinceLast: number | null
  firstEvent: EventTime | null
  daysSinceFirst: number | null
  lastPlace: RelatedCard | null
  recentTopics: RecentTopic[]
}

function topicHeadline(note: Note): string {
  if (note.title?.trim()) return note.title.trim()
  const firstLine = note.text.split(/\r?\n/)[0].trim()
  return firstLine.length > 90 ? `${firstLine.slice(0, 89)}…` : firstLine
}

// Сводка перед встречей: сколько записей, когда виделись, распределение ролей, последнее место и 3 последние темы.
export function buildCardSummary(
  feed: CardFeedEntry[],
  related: RelatedCard[],
  now: Date,
): CardSummary {
  let withCount = 0
  let mentionedCount = 0
  for (const entry of feed) {
    if (entry.role === 'with') withCount++
    else if (entry.role === 'mentioned') mentionedCount++
  }
  const lastEvent = feed[0]?.note.event ?? null
  const daysSinceLast = lastEvent ? daysSinceEvent(lastEvent, now) : null
  let firstEvent: EventTime | null = null
  for (const entry of feed) {
    if (!firstEvent || entry.note.event.from < firstEvent.from) {
      firstEvent = entry.note.event
    }
  }
  const daysSinceFirst = firstEvent ? daysSinceEvent(firstEvent, now) : null

  let lastPlace: RelatedCard | null = null
  for (const r of related) {
    if (r.card.kind !== 'place') continue
    if (!lastPlace || r.lastEvent.from > lastPlace.lastEvent.from) {
      lastPlace = r
    }
  }

  const recentTopics: RecentTopic[] = feed.slice(0, 3).map((entry) => ({
    id: entry.note.id,
    headline: topicHeadline(entry.note),
    event: entry.note.event,
  }))

  return {
    total: feed.length,
    withCount,
    mentionedCount,
    lastEvent,
    daysSinceLast,
    firstEvent,
    daysSinceFirst,
    lastPlace,
    recentTopics,
  }
}

export interface MonthBucket {
  year: number
  month: number
  label: string
  count: number
}

// Активность по последним месяцам (от старого к новому). Событие с неточной датой учитывается
// во всех месяцах, с которыми его период пересекается.
export function monthlyActivity(feed: CardFeedEntry[], now: Date, months = 6): MonthBucket[] {
  const result: MonthBucket[] = []
  const baseYear = now.getFullYear()
  const baseMonth = now.getMonth() // 0-11
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(baseYear, baseMonth - i, 1)
    const year = d.getFullYear()
    const month = d.getMonth() + 1
    const windowEvent = monthEvent(year, month)
    let count = 0
    for (const entry of feed) {
      if (overlaps(entry.note.event, windowEvent)) count++
    }
    result.push({
      year,
      month,
      label: SHORT_MONTHS[month - 1],
      count,
    })
  }
  return result
}

export interface StaleContact {
  card: Card
  days: number
  lastWith: EventTime
}

// Люди, с которыми было достаточно живых встреч, но давно не появлялось новых.
export function longTimeNoSee(
  cards: Card[],
  stats: Map<string, CardStats>,
  now: Date,
  minWith = 2,
  minDays = 30,
  limit = 5,
): StaleContact[] {
  const result: StaleContact[] = []
  for (const card of cards) {
    if (card.kind !== 'person') continue
    const s = stats.get(card.id)
    if (!s || s.withCount < minWith || !s.lastWith) continue
    const days = daysSinceEvent(s.lastWith, now)
    if (days !== null && days >= minDays) {
      result.push({ card, days, lastWith: s.lastWith })
    }
  }
  return result.sort((a, b) => b.days - a.days || byName(a.card.name, b.card.name)).slice(0, limit)
}

export type DossierSort = 'alpha' | 'freq' | 'recent' | 'stale'

export function sortCards(
  cards: Card[],
  stats: Map<string, CardStats> | null,
  mode: DossierSort,
): Card[] {
  const compareMode = (a: Card, b: Card): number => {
    if (mode === 'alpha' || !stats) {
      return byName(a.name, b.name)
    }
    if (mode === 'freq') {
      return (stats.get(b.id)?.count ?? 0) - (stats.get(a.id)?.count ?? 0) || byName(a.name, b.name)
    }
    if (mode === 'recent') {
      const af = stats.get(a.id)?.last?.from ?? ''
      const bf = stats.get(b.id)?.last?.from ?? ''
      if (af !== bf) return af < bf ? 1 : -1
      return byName(a.name, b.name)
    }
    // stale: сначала те, у кого были записи, но давно
    const af = stats.get(a.id)?.last?.from ?? null
    const bf = stats.get(b.id)?.last?.from ?? null
    if (af && bf) return af === bf ? byName(a.name, b.name) : af < bf ? -1 : 1
    if (af) return -1
    if (bf) return 1
    return byName(a.name, b.name)
  }

  return [...cards].sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)
    if (pinDiff !== 0) return pinDiff
    return compareMode(a, b)
  })
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
    } else {
      edits++
      if (edits > 1) return false
      if (a.length > b.length) i++
      else if (b.length > a.length) j++
      else {
        i++
        j++
      }
    }
  }
  if (i < a.length || j < b.length) edits++
  return edits <= 1
}

export interface CardDuplicate {
  a: Card
  b: Card
  reason: string
}

// Детерминированный поиск возможных дублей карточек по совпадению имени, псевдонима или опечатки в 1 букву
export function findDuplicateCards(cards: Card[]): CardDuplicate[] {
  const live = cards.filter((c) => c.deletedAt === null)
  const out: CardDuplicate[] = []
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i]
      const b = live[j]
      if (a.kind !== b.kind) continue
      const na = fold(a.name).trim()
      const nb = fold(b.name).trim()
      if (!na || !nb) continue
      if (na === nb) {
        out.push({ a, b, reason: 'Одинаковое имя' })
        continue
      }
      const aAliases = new Set(a.aliases.map((x) => fold(x).trim()).filter(Boolean))
      const bAliases = new Set(b.aliases.map((x) => fold(x).trim()).filter(Boolean))
      if (aAliases.has(nb) || bAliases.has(na)) {
        out.push({ a, b, reason: 'Совпадает с псевдонимом' })
        continue
      }
      if (na.length >= 4 && nb.length >= 4 && editDistanceAtMostOne(na, nb)) {
        out.push({ a, b, reason: 'Похожее написание' })
      }
    }
  }
  return out
}

export function cardInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

export function avatarHue(name: string): number {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  }
  return hash % 360
}

export interface DossierOverview {
  peopleCount: number
  placesCount: number
  totalLinks: number
  reviewedPercent: number
  topPeople: { card: Card; count: number }[]
  topPlaces: { card: Card; count: number }[]
}

// Общая сводка аналитики по всем людям, местам и связям без ИИ
export function dossierOverview(
  cards: Card[],
  stats: Map<string, CardStats>,
  notes: Note[],
): DossierOverview {
  const people = cards.filter((c) => c.kind === 'person')
  const places = cards.filter((c) => c.kind === 'place')
  let totalLinks = 0
  for (const s of stats.values()) totalLinks += s.count

  const aliveNotes = notes.filter((n) => n.deletedAt === null)
  const reviewedCount = aliveNotes.filter((n) => !isUnreviewed(n)).length
  const reviewedPercent =
    aliveNotes.length > 0 ? Math.round((reviewedCount / aliveNotes.length) * 100) : 0

  const topOf = (list: Card[]) =>
    list
      .map((card) => ({ card, count: stats.get(card.id)?.count ?? 0 }))
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count || byName(a.card.name, b.card.name))
      .slice(0, 5)

  return {
    peopleCount: people.length,
    placesCount: places.length,
    totalLinks,
    reviewedPercent,
    topPeople: topOf(people),
    topPlaces: topOf(places),
  }
}
