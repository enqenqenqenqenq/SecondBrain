import type { Note, RepeatRule } from './storage'

export const REPEAT_LABELS: Record<RepeatRule, string> = {
  daily: 'Каждый день',
  weekly: 'Каждую неделю',
  monthly: 'Каждый месяц',
  yearly: 'Каждый год',
}

export const REMIND_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'Без напоминания' },
  { value: 0, label: 'В момент события' },
  { value: 15, label: 'За 15 минут' },
  { value: 60, label: 'За 1 час' },
  { value: 1440, label: 'За 1 день' },
]

function eventStartMs(note: Note): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(note.event.from)
  if (!m) return null
  const [y, mo, d, hh, mm] = m.slice(1).map(Number)
  return new Date(y, mo - 1, d, hh, mm, 0, 0).getTime()
}

// Время срабатывания напоминания в мс. Для открытых договорённостей напоминание срабатывает
// минимум за 24 часа автоматически, даже если время отдельно не выбиралось.
export function reminderTriggerMs(note: Note): number | null {
  if (note.deletedAt !== null || typeof note.doneAt === 'number') return null
  // Заметка в архиве больше не напоминает о себе
  if (typeof note.archivedAt === 'number') return null
  const start = eventStartMs(note)
  if (start === null) return null
  if (typeof note.remindMinutes === 'number') {
    return start - note.remindMinutes * 60_000
  }
  if (note.kind === 'agreement') {
    return start - 1440 * 60_000
  }
  return null
}

// Напоминания, которые уже пора показать и которые ещё не отложены
export function dueReminders(
  notes: Note[],
  now: Date = new Date(),
  snoozed: Record<string, number> = {},
): Note[] {
  const nowMs = now.getTime()
  return notes
    .filter((note) => {
      const trigger = reminderTriggerMs(note)
      if (trigger === null || trigger > nowMs) return false
      const snoozeUntil = snoozed[note.id]
      if (typeof snoozeUntil === 'number' && snoozeUntil > nowMs) return false
      return true
    })
    .sort((a, b) => (a.event.from < b.event.from ? -1 : a.event.from > b.event.from ? 1 : 0))
}
