import { describe, expect, it } from 'vitest'
import {
  approximateEventsForMonth,
  buildAgenda,
  buildMonthGrid,
  buildWeekGrid,
  buildYearHeatmap,
  heatLevel,
  parseDateKey,
  startOfIsoWeek,
  summarizeMonth,
  toDateKey,
} from './calendarLogic'
import { dayEvent, daySpanEvent, minuteEvent, monthEvent, seasonEvent } from './storage'
import type { Card, EventTime, Note } from './storage'

let counter = 0
const note = (text: string, event: EventTime, extra: Partial<Note> = {}): Note => ({
  id: `c${++counter}`,
  text,
  event,
  timeIsAuto: false,
  reviewedAt: null,
  tagIds: [],
  createdAt: counter,
  updatedAt: counter,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
  ...extra,
})

const person = (name: string, birthday: Card['birthday']): Card => ({
  id: `p${++counter}`,
  kind: 'person',
  name,
  aliases: [],
  description: '',
  birthday,
  facts: [],
  address: '',
  mergedInto: null,
  createdAt: counter,
  updatedAt: counter,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
})

const now = new Date(2026, 11, 6, 12, 0) // 6 дек 2026

describe('логика единого календаря', () => {
  it('проверяет toDateKey и parseDateKey', () => {
    expect(toDateKey(2026, 12, 6)).toBe('2026-12-06')
    expect(parseDateKey('2026-12-06')).toEqual({ year: 2026, month: 12, day: 6 })
    expect(parseDateKey('2026-02-30')).toBeNull()
    expect(parseDateKey('bad')).toBeNull()
  })

  it('строит сетку с понедельника с событиями, полосками, днями рождения и просрочкой', () => {
    const notes = [
      note('Просроченная задача', dayEvent(2026, 12, 4), { kind: 'task' }),
      note('Поездка', daySpanEvent(2026, 12, 10, 2026, 12, 12), { kind: 'event' }),
      note('В будущем', minuteEvent(2026, 12, 15, 18, 0), { kind: 'event' }),
    ]
    const cards = [person('Анна', { month: 12, day: 6, year: 1998 })]

    const grid = buildMonthGrid(2026, 12, notes, cards, now)
    // Декабрь 2026 начинается во вторник (30 ноя — Пн), 31 дек — Чт => 35 ячеек
    expect(grid).toHaveLength(35)
    expect(grid[0].key).toBe('2026-11-30')
    expect(grid[0].inMonth).toBe(false)

    const dec6 = grid.find((c) => c.key === '2026-12-06')!
    expect(dec6.isToday).toBe(true)
    expect(dec6.birthdays.map((b) => b.name)).toEqual(['Анна'])

    const dec4 = grid.find((c) => c.key === '2026-12-04')!
    expect(dec4.hasOverdue).toBe(true)

    const dec10 = grid.find((c) => c.key === '2026-12-10')!
    const dec11 = grid.find((c) => c.key === '2026-12-11')!
    const dec12 = grid.find((c) => c.key === '2026-12-12')!
    expect(dec10.spans[0]).toMatchObject({ isStart: true, isEnd: false })
    expect(dec11.spans[0]).toMatchObject({ isStart: false, isEnd: false })
    expect(dec12.spans[0]).toMatchObject({ isStart: false, isEnd: true })

    const dec15 = grid.find((c) => c.key === '2026-12-15')!
    expect(dec15.hasFuture).toBe(true)
  })

  it('учитывает день рождения 29 февраля на 28 февраля в невисокосном году', () => {
    const cards = [person('Макс', { month: 2, day: 29 })]
    const grid = buildMonthGrid(2026, 2, [], cards, new Date(2026, 1, 10))
    const feb28 = grid.find((c) => c.key === '2026-02-28')!
    expect(feb28.birthdays.map((b) => b.name)).toEqual(['Макс'])
  })

  it('отбирает приблизительные события месяца и формирует повестку вокруг «Сегодня»', () => {
    const notes = [
      note('Планы на декабрь', monthEvent(2026, 12)),
      note('Зима', seasonEvent(2027, 'winter')),
      note('Сегодняшний созвон', minuteEvent(2026, 12, 6, 14, 0), { kind: 'event' }),
      note('Завтрашнее дело', dayEvent(2026, 12, 7), { kind: 'task' }),
    ]
    const approx = approximateEventsForMonth(2026, 12, notes)
    expect(approx.map((n) => n.text)).toEqual(['Планы на декабрь', 'Зима'])

    const agenda = buildAgenda(notes, [], now, 2, 3)
    expect(agenda.map((d) => d.key)).toEqual(['2026-12-06', '2026-12-07'])
    expect(agenda[0].isToday).toBe(true)
  })

  it('считает тепловую нагрузку ячеек и сводку месяца', () => {
    expect(heatLevel(0)).toBe(0)
    expect(heatLevel(1)).toBe(1)
    expect(heatLevel(3)).toBe(2)
    expect(heatLevel(5)).toBe(3)

    const notes = [
      note('Событие', dayEvent(2026, 12, 10), { kind: 'event' }),
      note('Задача 1', dayEvent(2026, 12, 10), { kind: 'task', doneAt: 100 }),
      note('Задача 2', dayEvent(2026, 12, 12), { kind: 'task' }),
    ]
    const cards = [person('Анна', { month: 12, day: 6, year: 1998 })]
    const grid = buildMonthGrid(2026, 12, notes, cards, now)
    expect(summarizeMonth(grid, 2)).toEqual({
      totalNotes: 3,
      tasksDone: 1,
      tasksOpen: 1,
      birthdays: 1,
      busyDays: 3,
      approxCount: 2,
    })
  })

  it('строит недельную сетку с почасовой шкалой и годовую тепловую карту (без архива)', () => {
    const notes = [
      note('Весь день', dayEvent(2026, 12, 6), { kind: 'task' }),
      note('Обед', minuteEvent(2026, 12, 6, 13, 30), { kind: 'event' }),
      note('Архивное событие', minuteEvent(2026, 12, 6, 15, 0), {
        kind: 'event',
        archivedAt: 100,
      }),
    ]
    const cards = [person('Анна', { month: 12, day: 6 })]

    const monday = startOfIsoWeek(2026, 12, 6)
    expect(monday.getDate()).toBe(30) // 30 ноября 2026 — понедельник

    const week = buildWeekGrid(2026, 12, 6, notes, cards, now)
    expect(week).toHaveLength(7)
    const sunday = week[6]
    expect(sunday.key).toBe('2026-12-06')
    expect(sunday.allDay.map((n) => n.text)).toEqual(['Весь день'])
    expect(sunday.timed.map((t) => `${t.hour}:${t.minute} ${t.note.text}`)).toEqual(['13:30 Обед'])
    expect(sunday.birthdays.map((b) => b.name)).toEqual(['Анна'])

    const yearMap = buildYearHeatmap(2026, notes, cards, now)
    expect(yearMap).toHaveLength(12)
    const dec = yearMap[11]
    expect(dec.month).toBe(12)
    const day6 = dec.days.find((d) => d.day === 6)!
    expect(day6.count).toBe(3) // 2 активные записи + 1 ДР
    expect(day6.heat).toBe(2)
    expect(day6.isToday).toBe(true)

    const sunGrid = buildMonthGrid(2026, 12, [], [], now, 'sun')
    // 1 декабря 2026 — вторник, при начале с Вс: 29 ноя (Вс), 30 ноя (Пн), 1 дек (Вт)
    expect(sunGrid[0].key).toBe('2026-11-29')
    const sunWeek = buildWeekGrid(2026, 12, 6, [], [], now, 'sun')
    expect(sunWeek[0].key).toBe('2026-12-06')
    expect(sunWeek[0].weekdayIndex).toBe(6)
  })
})
