import { isTaskLike } from './planning'
import { matches } from './search'
import { formatMinute, isUnreviewed } from './storage'
import type { EventTime, Note } from './storage'
import { noteTags } from './tags'

export type FeedScope = 'all' | 'past' | 'future' | 'tasks'

// Поиск, фильтры и скролл ленты помнятся, пока приложение открыто
export const feedSaved: {
  query: string
  scope: FeedScope
  unreviewed: boolean
  period: EventTime | null
  personId: string | null
  placeId: string | null
  tag: string | null
  scrollY: number
} = {
  query: '',
  scope: 'all',
  unreviewed: false,
  period: null,
  personId: null,
  placeId: null,
  tag: null,
  scrollY: 0,
}

export function openFeedWithTag(tag: string) {
  feedSaved.tag = tag.toLowerCase()
  feedSaved.scrollY = 0
  window.location.hash = '#/feed'
}

export interface FeedFilters {
  words: string[] // слова поиска, пусто значит без поиска
  unreviewed: boolean // только неразобранные
  period: EventTime | null // только записи, чьё время пересекается с периодом
  // Записи выбранных людей и мест: по набору номеров на каждую выбранную карточку. Запись должна быть в каждом.
  linked: ReadonlySet<string>[]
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
    filters.unreviewed ||
    filters.period !== null ||
    filters.linked.length > 0 ||
    Boolean(filters.tag) ||
    (filters.scope !== undefined && filters.scope !== 'all')
  )
}

function matchesScope(note: Note, scope: FeedScope | undefined, nowStamp: string): boolean {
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
  if (!hasFilters(filters)) return notes
  const { words, unreviewed, period, linked, tag, scope, now } = filters
  const nowStamp = formatMinute(now ?? new Date())
  return notes.filter(
    (note) =>
      (!unreviewed || isUnreviewed(note)) &&
      matchesScope(note, scope, nowStamp) &&
      (!tag || noteTags(note).includes(tag)) &&
      (!period || overlaps(note.event, period)) &&
      linked.every((ids) => ids.has(note.id)) &&
      (words.length === 0 || matches(foldedTextOf(note), words)),
  )
}
