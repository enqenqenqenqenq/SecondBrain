import { dayEvent, daySpanEvent, formatMinute, minuteEvent, spanEvent } from './storage'
import type { EventTime, Note, NoteKind } from './storage'

export const NOTE_KIND_LABELS: Record<NoteKind, string> = {
  note: 'Заметка',
  event: 'Событие',
  task: 'Задача',
  agreement: 'Договорённость',
}

export const noteKindOf = (note: Note): NoteKind => note.kind ?? 'note'

export const isTaskLike = (note: Note): boolean => note.kind === 'task' || note.kind === 'agreement'

export const isNoteDone = (note: Note): boolean => typeof note.doneAt === 'number'

export const isFutureNote = (note: Note, now: Date = new Date()): boolean =>
  note.event.from > formatMinute(now)

export const isOverdueTask = (note: Note, now: Date = new Date()): boolean =>
  isTaskLike(note) && !isNoteDone(note) && note.event.to < formatMinute(now)

// Предстоящие события, задачи, договорённости и будущие заметки на ближайшие N дней
export function upcomingNotes(notes: Note[], now: Date = new Date(), days = 7): Note[] {
  const nowStamp = formatMinute(now)
  const endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days)
  const endStamp = dayEvent(endDate.getFullYear(), endDate.getMonth() + 1, endDate.getDate()).to
  return notes
    .filter((note) => {
      if (isNoteDone(note)) return false
      if (note.event.to < nowStamp || note.event.from > endStamp) return false
      return note.event.from > nowStamp || note.kind === 'event' || isTaskLike(note)
    })
    .sort((a, b) =>
      a.event.from === b.event.from
        ? a.createdAt - b.createdAt
        : a.event.from < b.event.from
          ? -1
          : 1,
    )
}

export function overdueTasks(notes: Note[], now: Date = new Date()): Note[] {
  return notes
    .filter((note) => isOverdueTask(note, now))
    .sort((a, b) =>
      a.event.from === b.event.from
        ? a.createdAt - b.createdAt
        : a.event.from < b.event.from
          ? -1
          : 1,
    )
}

export type PostponeTarget = 'today' | 'tomorrow' | 'nextWeek'

const MS_PER_DAY = 86_400_000

// Перенос события или задачи на сегодня, завтра или +7 дней с сохранением часов и длительности промежутка
export function postponeEvent(
  event: EventTime,
  target: PostponeTarget,
  now: Date = new Date(),
): EventTime {
  const shiftDays = target === 'today' ? 0 : target === 'tomorrow' ? 1 : 7
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + shiftDays)
  const y = start.getFullYear()
  const m = start.getMonth() + 1
  const d = start.getDate()

  if (event.precision === 'minute') {
    const [, time = '09:00'] = event.from.split('T')
    const [hh, mm] = time.split(':').map(Number)
    if (Number.isInteger(hh) && Number.isInteger(mm)) {
      return minuteEvent(y, m, d, hh, mm)
    }
  }

  if (event.precision === 'span') {
    const [fDate, fTime = '00:00'] = event.from.split('T')
    const [tDate, tTime = '23:59'] = event.to.split('T')
    const [fy, fm, fd] = fDate.split('-').map(Number)
    const [ty, tm, td] = tDate.split('-').map(Number)
    const spanDays = Math.max(
      0,
      Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / MS_PER_DAY),
    )
    const end = new Date(y, m - 1, d + spanDays)
    if (fTime === '00:00' && tTime === '23:59') {
      return daySpanEvent(y, m, d, end.getFullYear(), end.getMonth() + 1, end.getDate())
    }
    const [fhh, fmm] = fTime.split(':').map(Number)
    const [thh, tmm] = tTime.split(':').map(Number)
    return spanEvent(
      y,
      m,
      d,
      fhh,
      fmm,
      end.getFullYear(),
      end.getMonth() + 1,
      end.getDate(),
      thh,
      tmm,
    )
  }

  return dayEvent(y, m, d)
}
