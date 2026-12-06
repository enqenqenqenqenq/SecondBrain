import { describe, expect, it } from 'vitest'
import {
  isFutureNote,
  isNoteDone,
  isOverdueTask,
  isTaskLike,
  overdueTasks,
  postponeEvent,
  upcomingNotes,
} from './planning'
import { dayEvent, daySpanEvent, minuteEvent, spanEvent } from './storage'
import type { EventTime, Note } from './storage'

let counter = 0
const makeNote = (text: string, event: EventTime, extra: Partial<Note> = {}): Note => ({
  id: `p${++counter}`,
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

const now = new Date(2026, 11, 6, 12, 0) // 6 дек 2026, 12:00

describe('планирование и будущие задачи', () => {
  it('определяет задачи, договорённости, будущие и просроченные записи', () => {
    const tOverdue = makeNote('Оплатить счёт', dayEvent(2026, 12, 5), { kind: 'task' })
    const tDone = makeNote('Сделано вчера', dayEvent(2026, 12, 5), { kind: 'task', doneAt: 100 })
    const aFuture = makeNote('Созвон с Аней', minuteEvent(2026, 12, 7, 15, 0), {
      kind: 'agreement',
    })
    const nPast = makeNote('Было утро', minuteEvent(2026, 12, 6, 9, 0))

    expect(isTaskLike(tOverdue)).toBe(true)
    expect(isTaskLike(aFuture)).toBe(true)
    expect(isTaskLike(nPast)).toBe(false)

    expect(isOverdueTask(tOverdue, now)).toBe(true)
    expect(isOverdueTask(tDone, now)).toBe(false)
    expect(isFutureNote(aFuture, now)).toBe(true)
    expect(isFutureNote(nPast, now)).toBe(false)
    expect(isNoteDone(tDone)).toBe(true)
  })

  it('собирает просроченные и предстоящие на 7 дней по порядку', () => {
    const items = [
      makeNote('Через 10 дней', dayEvent(2026, 12, 16), { kind: 'task' }),
      makeNote('Завтра встреча', minuteEvent(2026, 12, 7, 10, 0), { kind: 'event' }),
      makeNote('Просрочка 2', dayEvent(2026, 12, 4), { kind: 'task' }),
      makeNote('Просрочка 1', dayEvent(2026, 12, 2), { kind: 'agreement' }),
      makeNote('Обычная утренняя', minuteEvent(2026, 12, 6, 8, 0)),
      makeNote('Сегодня вечером', minuteEvent(2026, 12, 6, 18, 0), { kind: 'task' }),
      makeNote('Выполненная сегодня', minuteEvent(2026, 12, 6, 19, 0), {
        kind: 'task',
        doneAt: 500,
      }),
    ]

    expect(overdueTasks(items, now).map((n) => n.text)).toEqual(['Просрочка 1', 'Просрочка 2'])
    expect(upcomingNotes(items, now, 7).map((n) => n.text)).toEqual([
      'Сегодня вечером',
      'Завтра встреча',
    ])
  })

  it('переносит событие на сегодня, завтра и через неделю с сохранением времени и длительности', () => {
    expect(postponeEvent(minuteEvent(2026, 12, 1, 14, 30), 'tomorrow', now)).toEqual(
      minuteEvent(2026, 12, 7, 14, 30),
    )
    expect(postponeEvent(dayEvent(2026, 12, 1), 'today', now)).toEqual(dayEvent(2026, 12, 6))
    expect(postponeEvent(daySpanEvent(2026, 12, 1, 2026, 12, 3), 'nextWeek', now)).toEqual(
      daySpanEvent(2026, 12, 13, 2026, 12, 15),
    )
    expect(
      postponeEvent(spanEvent(2026, 12, 1, 9, 0, 2026, 12, 1, 11, 30), 'tomorrow', now),
    ).toEqual(spanEvent(2026, 12, 7, 9, 0, 2026, 12, 7, 11, 30))
  })
})
