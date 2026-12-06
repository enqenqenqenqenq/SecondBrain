import { describe, expect, it } from 'vitest'
import { allUnreviewedNotes, dayReview } from './review'
import { dayEvent, minuteEvent, monthEvent } from './storage'
import type { EventTime, Note } from './storage'

let counter = 0
const note = (event: EventTime, reviewed = false): Note => ({
  id: `n${++counter}`,
  text: `Запись ${counter}`,
  event,
  timeIsAuto: false,
  reviewedAt: reviewed ? 1 : null,
  tagIds: [],
  createdAt: counter,
  updatedAt: counter,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
})

const now = new Date(2026, 10, 20, 20, 0)

describe('итоги дня', () => {
  it('берёт только записи сегодняшнего дня', () => {
    const today = note(dayEvent(2026, 11, 20))
    const yesterday = note(dayEvent(2026, 11, 19))
    const review = dayReview([today, yesterday], now)
    expect(review.today).toEqual([today])
  })

  it('запись с точным временем попадёт в свой день', () => {
    const morning = note(minuteEvent(2026, 11, 20, 9, 30))
    expect(dayReview([morning], now).today).toEqual([morning])
  })

  it('месяц целиком пересекается с любым своим днём', () => {
    const whole = note(monthEvent(2026, 11))
    expect(dayReview([whole], now).today).toEqual([whole])
  })

  it('неразобранные считаются отдельно', () => {
    const first = note(dayEvent(2026, 11, 20))
    const second = note(dayEvent(2026, 11, 20), true)
    const review = dayReview([first, second], now)
    expect(review.today).toHaveLength(2)
    expect(review.unreviewed).toEqual([first])
  })

  it('свежие записи идут первыми', () => {
    const early = note(minuteEvent(2026, 11, 20, 8, 0))
    const late = note(minuteEvent(2026, 11, 20, 21, 0))
    expect(dayReview([early, late], now).today.map((n) => n.event.from)).toEqual([
      late.event.from,
      early.event.from,
    ])
  })

  it('пустой день отличается от пустой базы', () => {
    const yesterday = note(dayEvent(2026, 11, 19))
    const review = dayReview([yesterday], now)
    expect(review.today).toEqual([])
    expect(review.total).toBe(1)
    expect(dayReview([], now).total).toBe(0)
  })

  it('собирает все неразобранные записи по всем дням от старых к новым', () => {
    const old = note(dayEvent(2026, 11, 10))
    const done = note(dayEvent(2026, 11, 15), true)
    const fresh = note(dayEvent(2026, 11, 20))
    expect(allUnreviewedNotes([fresh, done, old]).map((n) => n.id)).toEqual([old.id, fresh.id])
  })
})
