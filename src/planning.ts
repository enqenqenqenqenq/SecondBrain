import { dayEvent, daySpanEvent, formatMinute, minuteEvent, spanEvent } from './storage'
import type { Card, EventTime, Note, NoteKind } from './storage'
import { isLeapYear } from './storage/fuzzyTime'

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
      if (note.deletedAt !== null || typeof note.archivedAt === 'number' || isNoteDone(note)) {
        return false
      }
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
    .filter(
      (note) =>
        note.deletedAt === null && typeof note.archivedAt !== 'number' && isOverdueTask(note, now),
    )
    .sort((a, b) =>
      a.event.from === b.event.from
        ? a.createdAt - b.createdAt
        : a.event.from < b.event.from
          ? -1
          : 1,
    )
}

export type PostponeTarget = 'today' | 'tomorrow' | 'weekend' | 'nextWeek'

const MS_PER_DAY = 86_400_000

// Перенос события или задачи на конкретный день с сохранением часов и длительности промежутка
export function moveEventToDay(
  event: EventTime,
  year: number,
  month: number,
  day: number,
): EventTime {
  if (event.precision === 'minute') {
    const [, time = '09:00'] = event.from.split('T')
    const [hh, mm] = time.split(':').map(Number)
    if (Number.isInteger(hh) && Number.isInteger(mm)) {
      return minuteEvent(year, month, day, hh, mm)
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
    const end = new Date(year, month - 1, day + spanDays)
    if (fTime === '00:00' && tTime === '23:59') {
      return daySpanEvent(year, month, day, end.getFullYear(), end.getMonth() + 1, end.getDate())
    }
    const [fhh, fmm] = fTime.split(':').map(Number)
    const [thh, tmm] = tTime.split(':').map(Number)
    return spanEvent(
      year,
      month,
      day,
      fhh,
      fmm,
      end.getFullYear(),
      end.getMonth() + 1,
      end.getDate(),
      thh,
      tmm,
    )
  }

  return dayEvent(year, month, day)
}

// Перенос события или задачи на сегодня, завтра, ближайшую субботу или +7 дней
export function postponeEvent(
  event: EventTime,
  target: PostponeTarget,
  now: Date = new Date(),
): EventTime {
  const shiftDays =
    target === 'today'
      ? 0
      : target === 'tomorrow'
        ? 1
        : target === 'weekend'
          ? (6 - now.getDay() + 7) % 7 || 7
          : 7
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + shiftDays)
  return moveEventToDay(event, start.getFullYear(), start.getMonth() + 1, start.getDate())
}

export interface MorningDigest {
  greeting: string
  todayEvents: Note[]
  todayTasks: Note[]
  overdue: Note[]
  birthdays: Card[]
  totalCount: number
}

function isExactDayPrecision(event: EventTime): boolean {
  return event.precision === 'minute' || event.precision === 'day' || event.precision === 'span'
}

function matchesBirthdayInline(
  birthday: NonNullable<Card['birthday']>,
  year: number,
  month: number,
  day: number,
): boolean {
  if (birthday.month === month && birthday.day === day) return true
  return (
    birthday.month === 2 && birthday.day === 29 && !isLeapYear(year) && month === 2 && day === 28
  )
}

// Утренний обзор: приветствие, дни рождения, открытые задачи на сегодня, события дня и просрочка
export function buildMorningDigest(
  notes: Note[],
  cards: Card[],
  now: Date = new Date(),
): MorningDigest {
  const hour = now.getHours()
  const greeting = hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер'
  const y = now.getFullYear()
  const m = now.getMonth() + 1
  const d = now.getDate()
  const todayEv = dayEvent(y, m, d)

  const overdue = overdueTasks(notes, now)
  const overdueIds = new Set(overdue.map((n) => n.id))

  const todayTasks: Note[] = []
  const todayEvents: Note[] = []
  for (const note of notes) {
    if (note.deletedAt !== null || typeof note.archivedAt === 'number') continue
    if (!isExactDayPrecision(note.event)) continue
    if (note.event.from > todayEv.to || note.event.to < todayEv.from) continue
    if (isTaskLike(note)) {
      if (!isNoteDone(note) && !overdueIds.has(note.id)) todayTasks.push(note)
    } else if (note.kind === 'event') {
      todayEvents.push(note)
    }
  }

  const byTime = (a: Note, b: Note) =>
    a.event.from === b.event.from ? a.createdAt - b.createdAt : a.event.from < b.event.from ? -1 : 1
  todayTasks.sort(byTime)
  todayEvents.sort(byTime)

  const birthdays = cards.filter(
    (c) =>
      c.deletedAt === null &&
      c.kind === 'person' &&
      c.birthday !== null &&
      matchesBirthdayInline(c.birthday, y, m, d),
  )

  return {
    greeting,
    todayEvents,
    todayTasks,
    overdue,
    birthdays,
    totalCount: birthdays.length + todayEvents.length + todayTasks.length + overdue.length,
  }
}
