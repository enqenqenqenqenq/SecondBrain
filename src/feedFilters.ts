import { isTaskLike } from './planning'
import { matches } from './search'
import { matchesAdvancedQuery } from './searchQuery'
import type { ParsedSearchQuery } from './searchQuery'
import { formatMinute, isUnreviewed } from './storage'
import type { EventTime, Note } from './storage'
import { noteTags } from './tags'

export type FeedScope = 'all' | 'past' | 'future' | 'tasks' | 'archived'
export type FeedSort = 'newest' | 'oldest' | 'updated' | 'priority'
export type PeopleFilterMode = 'and' | 'or'

// Поиск, фильтры и скролл ленты помнятся, пока приложение открыто
export const feedSaved: {
  query: string
  scope: FeedScope
  sort: FeedSort
  unreviewed: boolean
  unlinkedOnly: boolean
  period: EventTime | null
  personIds: string[]
  personMode: PeopleFilterMode
  placeId: string | null
  tag: string | null
  scrollY: number
} = {
  query: '',
  scope: 'all',
  sort: 'newest',
  unreviewed: false,
  unlinkedOnly: false,
  period: null,
  personIds: [],
  personMode: 'and',
  placeId: null,
  tag: null,
  scrollY: 0,
}

export function openFeedWithTag(tag: string) {
  feedSaved.tag = tag.toLowerCase()
  feedSaved.scrollY = 0
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('secondbrain:feed-filter'))
    window.location.hash = '#/feed'
  }
}

export function openFeedWithCard(card: { id: string; kind: 'person' | 'place' }) {
  if (card.kind === 'person') feedSaved.personIds = [card.id]
  else feedSaved.placeId = card.id
  feedSaved.scrollY = 0
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('secondbrain:feed-filter'))
    window.location.hash = '#/feed'
  }
}

export interface FeedFilters {
  words: string[] // слова поиска, пусто значит без поиска
  advanced?: ParsedSearchQuery | null
  unreviewed: boolean // только неразобранные
  unlinkedOnly?: boolean // только записи без привязанных людей и мест
  linkedNoteIds?: ReadonlySet<string> | null
  period: EventTime | null // только записи, чьё время пересекается с периодом
  // Записи выбранных людей и мест: по набору номеров на каждую выбранную карточку. Запись должна быть в каждом.
  linked: ReadonlySet<string>[]
  peopleLinked?: ReadonlySet<string>[]
  peopleMode?: PeopleFilterMode
  tag?: string | null
  scope?: FeedScope
  now?: Date
}

// Периоды пересекаются, если один начался не позже конца другого и закончился не раньше его начала.
// Границы входят: запись ровно на стыке периода попадает в период. Строки времени одной длины,
// поэтому сравнивать их можно как текст.
export function overlaps(a: EventTime, b: EventTime): boolean {
  return a.from <= b.to && a.to >= b.from
}

export function hasFilters(filters: FeedFilters): boolean {
  return (
    filters.words.length > 0 ||
    Boolean(
      filters.advanced && (filters.advanced.hasOperators || filters.advanced.include.length > 0),
    ) ||
    filters.unreviewed ||
    Boolean(filters.unlinkedOnly) ||
    filters.period !== null ||
    filters.linked.length > 0 ||
    Boolean(filters.peopleLinked && filters.peopleLinked.length > 0) ||
    Boolean(filters.tag) ||
    (filters.scope !== undefined && filters.scope !== 'all')
  )
}

function matchesScope(note: Note, scope: FeedScope | undefined, nowStamp: string): boolean {
  const archived = typeof note.archivedAt === 'number'
  if (scope === 'archived') return archived
  if (archived) return false
  if (!scope || scope === 'all') return true
  if (scope === 'tasks') return isTaskLike(note)
  if (scope === 'future') return note.event.to > nowStamp
  return note.event.from <= nowStamp
}

// Фильтры работают вместе: запись должна подходить под каждый включённый. Дешёвые проверки идут
// первыми, поиск по тексту последним.
export function filterNotes(
  notes: Note[],
  filters: FeedFilters,
  foldedTextOf: (note: Note) => string,
): Note[] {
  if (!hasFilters(filters) && !notes.some((n) => typeof n.archivedAt === 'number')) return notes
  const {
    words,
    advanced,
    unreviewed,
    unlinkedOnly,
    linkedNoteIds,
    period,
    linked,
    peopleLinked,
    peopleMode,
    tag,
    scope,
    now,
  } = filters
  const nowStamp = formatMinute(now ?? new Date())
  return notes.filter(
    (note) =>
      (!unreviewed || isUnreviewed(note)) &&
      (!unlinkedOnly || !linkedNoteIds || !linkedNoteIds.has(note.id)) &&
      matchesScope(note, scope, nowStamp) &&
      (!tag || noteTags(note).includes(tag)) &&
      (!period || overlaps(note.event, period)) &&
      linked.every((ids) => ids.has(note.id)) &&
      (!peopleLinked ||
        peopleLinked.length === 0 ||
        (peopleMode === 'or'
          ? peopleLinked.some((ids) => ids.has(note.id))
          : peopleLinked.every((ids) => ids.has(note.id)))) &&
      (advanced
        ? matchesAdvancedQuery(note, foldedTextOf(note), advanced)
        : words.length === 0 || matches(foldedTextOf(note), words)),
  )
}

const PRIORITY_WEIGHT = { high: 3, normal: 2, low: 1 } as const

export function sortFeedNotes(notes: Note[], sort: FeedSort): Note[] {
  const compareBySort = (a: Note, b: Note): number => {
    if (sort === 'oldest') {
      return a.event.from.localeCompare(b.event.from) || a.createdAt - b.createdAt
    }
    if (sort === 'updated') {
      return b.updatedAt - a.updatedAt
    }
    if (sort === 'priority') {
      const pa = PRIORITY_WEIGHT[a.priority ?? 'normal']
      const pb = PRIORITY_WEIGHT[b.priority ?? 'normal']
      if (pa !== pb) return pb - pa
      const da = typeof a.doneAt === 'number' ? 1 : 0
      const db = typeof b.doneAt === 'number' ? 1 : 0
      if (da !== db) return da - db
      return a.event.from.localeCompare(b.event.from)
    }
    return 0
  }

  const hasPinned = notes.some((n) => n.pinned)
  if (sort === 'newest' && !hasPinned) return notes

  const copy = [...notes]
  copy.sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)
    if (pinDiff !== 0) return pinDiff
    return compareBySort(a, b)
  })
  return copy
}

export function onThisDayNotes(notes: Note[], now: Date): Note[] {
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  const suffix = `-${mm}-${dd}`
  const yearNow = now.getFullYear()
  return notes
    .filter((n) => {
      if (n.deletedAt !== null || typeof n.archivedAt === 'number') return false
      const m = /^(\d{4})-\d{2}-\d{2}/.exec(n.event.from)
      if (!m) return false
      const y = Number(m[1])
      return y < yearNow && n.event.from.slice(4, 10) === suffix
    })
    .sort((a, b) => b.event.from.localeCompare(a.event.from))
}

export function pickRandomNote(notes: Note[], rng = Math.random): Note | null {
  const live = notes.filter((n) => n.deletedAt === null && typeof n.archivedAt !== 'number')
  if (live.length === 0) return null
  return live[Math.floor(rng() * live.length)] ?? live[0]
}

export function summarizeSearchResults(notes: Note[]): {
  total: number
  tasks: number
  events: number
  minYear: number | null
  maxYear: number | null
} {
  let tasks = 0
  let events = 0
  let minYear: number | null = null
  let maxYear: number | null = null
  for (const note of notes) {
    if (isTaskLike(note)) tasks++
    if (note.kind === 'event') events++
    const y = Number(note.event.from.slice(0, 4))
    if (Number.isInteger(y) && y > 0) {
      minYear = minYear === null ? y : Math.min(minYear, y)
      maxYear = maxYear === null ? y : Math.max(maxYear, y)
    }
  }
  return { total: notes.length, tasks, events, minYear, maxYear }
}
