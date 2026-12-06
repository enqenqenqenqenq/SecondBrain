import { overlaps } from './feedFilters'
import { dayEvent, isUnreviewed } from './storage'
import type { Note } from './storage'

// Итоги дня: что записано за сегодня и что из этого ещё не разобрано. Считается по тем же
// правилам, что и лента, поэтому запись, попавшая в сегодняшний день, видна и здесь.

export interface DayReview {
  today: Note[]
  unreviewed: Note[]
  total: number // сколько записей вообще, чтобы отличить пустой день от пустой базы
}

export function dayReview(notes: Note[], now: Date): DayReview {
  const day = dayEvent(now.getFullYear(), now.getMonth() + 1, now.getDate())
  const alive = notes.filter((note) => note.deletedAt === null)
  const today = alive
    .filter((note) => overlaps(note.event, day))
    // Свежие сверху: разбирать удобнее с последней записи
    .sort((a, b) => b.event.from.localeCompare(a.event.from) || b.createdAt - a.createdAt)
  return { today, unreviewed: today.filter(isUnreviewed), total: alive.length }
}

// Все неразобранные записи (включая прошлые дни), начиная с самой старой
export function allUnreviewedNotes(notes: Note[]): Note[] {
  return notes
    .filter((note) => note.deletedAt === null && isUnreviewed(note))
    .sort((a, b) => a.event.from.localeCompare(b.event.from) || a.createdAt - b.createdAt)
}
