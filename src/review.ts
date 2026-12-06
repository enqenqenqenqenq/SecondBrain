import { overlaps } from './feedFilters'
import { isNoteDone, isTaskLike } from './planning'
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

export interface TaskCompletionStats {
  weekDone: number
  monthDone: number
  openTotal: number
}

const MS_PER_DAY = 86_400_000

// Статистика выполненных задач и договорённостей за 7 и 30 дней
export function completedTasksStats(notes: Note[], now: Date): TaskCompletionStats {
  const nowMs = now.getTime()
  const weekCutoff = nowMs - 7 * MS_PER_DAY
  const monthCutoff = nowMs - 30 * MS_PER_DAY
  let weekDone = 0
  let monthDone = 0
  let openTotal = 0
  for (const n of notes) {
    if (n.deletedAt !== null || !isTaskLike(n)) continue
    if (isNoteDone(n)) {
      const doneAt = n.doneAt!
      if (doneAt >= weekCutoff && doneAt <= nowMs) weekDone++
      if (doneAt >= monthCutoff && doneAt <= nowMs) monthDone++
    } else {
      openTotal++
    }
  }
  return { weekDone, monthDone, openTotal }
}

// Открытые задачи на сегодня (и просроченные) для вечернего переноса на завтра
export function unfinishedTodayTasks(notes: Note[], now: Date): Note[] {
  const today = dayEvent(now.getFullYear(), now.getMonth() + 1, now.getDate())
  return notes
    .filter(
      (n) =>
        n.deletedAt === null &&
        isTaskLike(n) &&
        !isNoteDone(n) &&
        n.event.from <= today.to &&
        (n.event.to <= today.to || overlaps(n.event, today)),
    )
    .sort((a, b) => a.event.from.localeCompare(b.event.from) || a.createdAt - b.createdAt)
}
