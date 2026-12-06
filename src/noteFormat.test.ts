import { describe, expect, it } from 'vitest'
import { dateGroupLabel, formatBirthday } from './noteFormat'
import { dayEvent, monthEvent, yearEvent } from './storage'

describe('день рождения словами', () => {
  it('с годом и без года', () => {
    expect(formatBirthday({ month: 3, day: 14, year: 1990 })).toBe('14 марта 1990')
    expect(formatBirthday({ month: 3, day: 14 })).toBe('14 марта')
    expect(formatBirthday({ month: 3, day: 14, year: undefined })).toBe('14 марта')
  })

  it('все месяцы и граничные дни', () => {
    expect(formatBirthday({ month: 1, day: 1 })).toBe('1 января')
    expect(formatBirthday({ month: 2, day: 29 })).toBe('29 февраля')
    expect(formatBirthday({ month: 12, day: 31, year: 2000 })).toBe('31 декабря 2000')
  })
})

describe('группировка дат в ленте', () => {
  const now = new Date(2026, 11, 6, 12, 0) // 6 дек 2026

  it('различает сегодня, вчера, неделю, месяц и прошлый год', () => {
    expect(dateGroupLabel(dayEvent(2026, 12, 6), now)).toBe('Сегодня')
    expect(dateGroupLabel(dayEvent(2026, 12, 5), now)).toBe('Вчера')
    expect(dateGroupLabel(dayEvent(2026, 12, 2), now)).toBe('На этой неделе')
    expect(dateGroupLabel(dayEvent(2026, 10, 15), now)).toBe('Октябрь 2026')
    expect(dateGroupLabel(monthEvent(2026, 8), now)).toBe('Август 2026')
    expect(dateGroupLabel(dayEvent(2025, 11, 1), now)).toBe('2025')
    expect(dateGroupLabel(yearEvent(2024), now)).toBe('2024')
  })

  it('группирует будущие даты: завтра, послезавтра, ближайшая неделя, следующий год', () => {
    expect(dateGroupLabel(dayEvent(2026, 12, 7), now)).toBe('Завтра')
    expect(dateGroupLabel(dayEvent(2026, 12, 8), now)).toBe('Послезавтра')
    expect(dateGroupLabel(dayEvent(2026, 12, 11), now)).toBe('На ближайшей неделе')
    expect(dateGroupLabel(dayEvent(2026, 12, 20), now)).toBe('Декабрь 2026')
    expect(dateGroupLabel(dayEvent(2027, 1, 15), now)).toBe('2027')
  })
})
