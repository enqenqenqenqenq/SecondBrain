import { overlaps } from './feedFilters'
import { isFutureNote, isNoteDone, isOverdueTask, isTaskLike } from './planning'
import type { WeekStart } from './preferences'
import { dayEvent, monthEvent } from './storage'
import type { Card, EventTime, Note } from './storage'
import { isLeapYear } from './storage/fuzzyTime'

const pad2 = (n: number) => String(n).padStart(2, '0')

export const toDateKey = (year: number, month: number, day: number): string =>
  `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`

export function parseDateKey(key: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!m) return null
  const [year, month, day] = m.slice(1).map(Number)
  try {
    dayEvent(year, month, day)
    return { year, month, day }
  } catch {
    return null
  }
}

export const calendarDateKey = (event: EventTime): string => event.from.slice(0, 10)

export const isExactForDay = (event: EventTime): boolean =>
  event.precision === 'minute' || event.precision === 'day' || event.precision === 'span'

export const isMultiDaySpan = (event: EventTime): boolean =>
  event.precision === 'span' && event.from.slice(0, 10) !== event.to.slice(0, 10)

export interface CalendarSpan {
  note: Note
  isStart: boolean
  isEnd: boolean
}

export interface CalendarDayCell {
  key: string
  year: number
  month: number
  day: number
  inMonth: boolean
  isToday: boolean
  notes: Note[]
  spans: CalendarSpan[]
  birthdays: Card[]
  hasOverdue: boolean
  hasFuture: boolean
  hasPast: boolean
}

export function matchesBirthdayOnDay(
  birthday: NonNullable<Card['birthday']>,
  year: number,
  month: number,
  day: number,
): boolean {
  if (birthday.month === month && birthday.day === day) return true
  if (
    birthday.month === 2 &&
    birthday.day === 29 &&
    !isLeapYear(year) &&
    month === 2 &&
    day === 28
  ) {
    return true
  }
  return false
}

function buildDayData(
  year: number,
  month: number,
  day: number,
  exactNotes: Note[],
  peopleWithBday: Card[],
  now: Date,
  todayKey: string,
) {
  const key = toDateKey(year, month, day)
  const dayEv = dayEvent(year, month, day)
  const dayNotes: Note[] = []
  const spans: CalendarSpan[] = []

  for (const note of exactNotes) {
    if (!overlaps(note.event, dayEv)) continue
    dayNotes.push(note)
    if (isMultiDaySpan(note.event)) {
      spans.push({
        note,
        isStart: note.event.from.slice(0, 10) === key,
        isEnd: note.event.to.slice(0, 10) === key,
      })
    }
  }

  dayNotes.sort((a, b) =>
    a.event.from === b.event.from
      ? a.createdAt - b.createdAt
      : a.event.from < b.event.from
        ? -1
        : 1,
  )

  const birthdays = peopleWithBday.filter(
    (c) => c.birthday !== null && matchesBirthdayOnDay(c.birthday, year, month, day),
  )

  let hasOverdue = false
  let hasFuture = false
  let hasPast = false
  for (const note of dayNotes) {
    if (isOverdueTask(note, now)) hasOverdue = true
    else if (!isNoteDone(note) && (isFutureNote(note, now) || key >= todayKey)) {
      if (key > todayKey || isFutureNote(note, now)) hasFuture = true
      else hasPast = true
    } else {
      hasPast = true
    }
  }

  return { key, dayNotes, spans, birthdays, hasOverdue, hasFuture, hasPast }
}

const isActiveForCalendar = (n: Note): boolean =>
  n.deletedAt === null && typeof n.archivedAt !== 'number'

// Построение сетки месяца (с учётом настройки первого дня недели) с событиями, полосками и днями рождения
export function buildMonthGrid(
  year: number,
  month: number,
  notes: Note[],
  cards: Card[],
  now: Date,
  weekStart: WeekStart = 'mon',
): CalendarDayCell[] {
  const firstOfMonth = new Date(year, month - 1, 1)
  const offsetDays = weekStart === 'sun' ? firstOfMonth.getDay() : (firstOfMonth.getDay() || 7) - 1
  const lastDay = new Date(year, month, 0).getDate()
  const totalCells = offsetDays + lastDay <= 35 ? 35 : 42

  const exactNotes = notes.filter((n) => isActiveForCalendar(n) && isExactForDay(n.event))
  const peopleWithBday = cards.filter(
    (c) => c.deletedAt === null && c.kind === 'person' && c.birthday !== null,
  )
  const todayKey = toDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate())

  const cells: CalendarDayCell[] = []
  for (let i = 0; i < totalCells; i++) {
    const date = new Date(year, month - 1, 1 - offsetDays + i)
    const cy = date.getFullYear()
    const cm = date.getMonth() + 1
    const cd = date.getDate()
    const data = buildDayData(cy, cm, cd, exactNotes, peopleWithBday, now, todayKey)
    cells.push({
      key: data.key,
      year: cy,
      month: cm,
      day: cd,
      inMonth: cy === year && cm === month,
      isToday: data.key === todayKey,
      notes: data.dayNotes,
      spans: data.spans,
      birthdays: data.birthdays,
      hasOverdue: data.hasOverdue,
      hasFuture: data.hasFuture,
      hasPast: data.hasPast,
    })
  }
  return cells
}

// Записи с приблизительной датой (месяц, сезон, год), относящиеся к выбранному месяцу
export function approximateEventsForMonth(year: number, month: number, notes: Note[]): Note[] {
  const target = monthEvent(year, month)
  return notes
    .filter((n) => isActiveForCalendar(n) && !isExactForDay(n.event) && overlaps(n.event, target))
    .sort((a, b) => a.createdAt - b.createdAt)
}

export interface AgendaDay {
  key: string
  year: number
  month: number
  day: number
  isToday: boolean
  notes: Note[]
  birthdays: Card[]
}

// Повестка вокруг «Сегодня» (по умолчанию -14 .. +30 дней)
export function buildAgenda(
  notes: Note[],
  cards: Card[],
  now: Date,
  pastDays = 14,
  futureDays = 30,
): AgendaDay[] {
  const exactNotes = notes.filter((n) => isActiveForCalendar(n) && isExactForDay(n.event))
  const peopleWithBday = cards.filter(
    (c) => c.deletedAt === null && c.kind === 'person' && c.birthday !== null,
  )
  const todayKey = toDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate())

  const days: AgendaDay[] = []
  for (let offset = -pastDays; offset <= futureDays; offset++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
    const y = date.getFullYear()
    const m = date.getMonth() + 1
    const d = date.getDate()
    const data = buildDayData(y, m, d, exactNotes, peopleWithBday, now, todayKey)
    const isToday = data.key === todayKey
    if (isToday || data.dayNotes.length > 0 || data.birthdays.length > 0) {
      days.push({
        key: data.key,
        year: y,
        month: m,
        day: d,
        isToday,
        notes: data.dayNotes,
        birthdays: data.birthdays,
      })
    }
  }
  return days
}

export function heatLevel(count: number): 0 | 1 | 2 | 3 {
  if (count <= 0) return 0
  if (count === 1) return 1
  if (count <= 3) return 2
  return 3
}

export interface MonthSummary {
  totalNotes: number
  tasksDone: number
  tasksOpen: number
  birthdays: number
  busyDays: number
  approxCount: number
}

// Сводка по текущему месяцу: уникальные записи, выполненные/открытые задачи, ДР и загруженные дни
export function summarizeMonth(grid: CalendarDayCell[], approxCount: number): MonthSummary {
  const seen = new Map<string, Note>()
  let birthdays = 0
  let busyDays = 0
  for (const cell of grid) {
    if (!cell.inMonth) continue
    if (cell.notes.length > 0 || cell.birthdays.length > 0) busyDays++
    birthdays += cell.birthdays.length
    for (const note of cell.notes) {
      if (!seen.has(note.id)) seen.set(note.id, note)
    }
  }
  let tasksDone = 0
  let tasksOpen = 0
  for (const note of seen.values()) {
    if (isTaskLike(note)) {
      if (isNoteDone(note)) tasksDone++
      else tasksOpen++
    }
  }
  return {
    totalNotes: seen.size,
    tasksDone,
    tasksOpen,
    birthdays,
    busyDays,
    approxCount,
  }
}

export interface CalendarWeekTimedItem {
  note: Note
  hour: number
  minute: number
}

export interface CalendarWeekDay {
  key: string
  year: number
  month: number
  day: number
  weekdayIndex: number
  isToday: boolean
  allDay: Note[]
  timed: CalendarWeekTimedItem[]
  birthdays: Card[]
}

export function startOfIsoWeek(
  year: number,
  month: number,
  day: number,
  weekStart: WeekStart = 'mon',
): Date {
  const date = new Date(year, month - 1, day)
  const offset = weekStart === 'sun' ? date.getDay() : (date.getDay() || 7) - 1
  return new Date(year, month - 1, day - offset)
}

function timedStartOnDay(note: Note, dayKey: string): { hour: number; minute: number } | null {
  if (note.event.precision === 'minute') {
    const [hh, mm] = note.event.from.slice(11, 16).split(':').map(Number)
    if (Number.isInteger(hh) && Number.isInteger(mm)) return { hour: hh, minute: mm }
  }
  if (
    note.event.precision === 'span' &&
    note.event.from.slice(0, 10) === dayKey &&
    note.event.to.slice(0, 10) === dayKey &&
    note.event.from.slice(11, 16) !== '00:00'
  ) {
    const [hh, mm] = note.event.from.slice(11, 16).split(':').map(Number)
    if (Number.isInteger(hh) && Number.isInteger(mm)) return { hour: hh, minute: mm }
  }
  return null
}

// Сетка недели (с Пн или с Вс) с разделением на «весь день» и почасовую шкалу
export function buildWeekGrid(
  anchorYear: number,
  anchorMonth: number,
  anchorDay: number,
  notes: Note[],
  cards: Card[],
  now: Date,
  weekStart: WeekStart = 'mon',
): CalendarWeekDay[] {
  const weekOrigin = startOfIsoWeek(anchorYear, anchorMonth, anchorDay, weekStart)
  const exactNotes = notes.filter((n) => isActiveForCalendar(n) && isExactForDay(n.event))
  const peopleWithBday = cards.filter(
    (c) => c.deletedAt === null && c.kind === 'person' && c.birthday !== null,
  )
  const todayKey = toDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate())

  const days: CalendarWeekDay[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekOrigin.getFullYear(), weekOrigin.getMonth(), weekOrigin.getDate() + i)
    const cy = d.getFullYear()
    const cm = d.getMonth() + 1
    const cd = d.getDate()
    const data = buildDayData(cy, cm, cd, exactNotes, peopleWithBday, now, todayKey)
    const allDay: Note[] = []
    const timed: CalendarWeekTimedItem[] = []
    for (const n of data.dayNotes) {
      const hm = timedStartOnDay(n, data.key)
      if (hm) timed.push({ note: n, ...hm })
      else allDay.push(n)
    }
    timed.sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute))
    days.push({
      key: data.key,
      year: cy,
      month: cm,
      day: cd,
      weekdayIndex: (d.getDay() + 6) % 7,
      isToday: data.key === todayKey,
      allDay,
      timed,
      birthdays: data.birthdays,
    })
  }
  return days
}

export interface YearMonthDay {
  key: string
  day: number
  count: number
  heat: 0 | 1 | 2 | 3
  isToday: boolean
}

export interface YearMonthSummary {
  month: number
  firstOffset: number
  days: YearMonthDay[]
  totalCount: number
}

// Тепловая карта активности по всем 12 месяцам года
export function buildYearHeatmap(
  year: number,
  notes: Note[],
  cards: Card[],
  now: Date,
  weekStart: WeekStart = 'mon',
): YearMonthSummary[] {
  const exactNotes = notes.filter((n) => isActiveForCalendar(n) && isExactForDay(n.event))
  const peopleWithBday = cards.filter(
    (c) => c.deletedAt === null && c.kind === 'person' && c.birthday !== null,
  )
  const todayKey = toDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate())

  const months: YearMonthSummary[] = []
  for (let month = 1; month <= 12; month++) {
    const firstDate = new Date(year, month - 1, 1)
    const firstOffset = weekStart === 'sun' ? firstDate.getDay() : (firstDate.getDay() || 7) - 1
    const lastDay = new Date(year, month, 0).getDate()
    const days: YearMonthDay[] = []
    let totalCount = 0
    for (let day = 1; day <= lastDay; day++) {
      const key = toDateKey(year, month, day)
      const dayEv = dayEvent(year, month, day)
      let count = 0
      for (const note of exactNotes) {
        if (overlaps(note.event, dayEv)) count++
      }
      for (const p of peopleWithBday) {
        if (p.birthday && matchesBirthdayOnDay(p.birthday, year, month, day)) count++
      }
      totalCount += count
      days.push({
        key,
        day,
        count,
        heat: heatLevel(count),
        isToday: key === todayKey,
      })
    }
    months.push({ month, firstOffset, days, totalCount })
  }
  return months
}
