import { describe, expect, it } from 'vitest'
import { nextBirthday, upcomingBirthdays } from './birthdays'
import type { Card } from './storage'

let counter = 0
const person = (name: string, birthday: Card['birthday']): Card => ({
  id: `c${++counter}`,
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

// 20 ноября 2026
const now = new Date(2026, 10, 20, 15, 0)

describe('следующий день рождения', () => {
  it('сегодняшний день рождения даёт ноль дней', () => {
    expect(nextBirthday({ month: 11, day: 20 }, now)).toMatchObject({ inDays: 0 })
  })

  it('завтрашний даёт один день', () => {
    expect(nextBirthday({ month: 11, day: 21 }, now)).toMatchObject({ inDays: 1 })
  })

  it('прошедшая дата переносится на следующий год', () => {
    const next = nextBirthday({ month: 11, day: 19 }, now)
    expect(next?.inDays).toBe(364)
    expect(next?.date.getFullYear()).toBe(2027)
  })

  it('переход через новый год', () => {
    const december = new Date(2026, 11, 30, 10, 0)
    const next = nextBirthday({ month: 1, day: 2 }, december)
    expect(next?.inDays).toBe(3)
    expect(next?.date.getFullYear()).toBe(2027)
  })

  it('возраст считается по году рождения', () => {
    expect(nextBirthday({ month: 11, day: 21, year: 1990 }, now)?.turns).toBe(36)
    expect(nextBirthday({ month: 11, day: 21 }, now)?.turns).toBeNull()
  })

  it('29 февраля в невисокосный год празднуется 28 февраля', () => {
    const next = nextBirthday({ month: 2, day: 29 }, new Date(2026, 0, 15))
    expect(next?.date.getMonth()).toBe(1)
    expect(next?.date.getDate()).toBe(28)
  })

  it('29 февраля в високосный год остаётся 29-м', () => {
    const next = nextBirthday({ month: 2, day: 29 }, new Date(2028, 0, 15))
    expect(next?.date.getDate()).toBe(29)
  })
})

describe('ближайшие дни рождения', () => {
  it('в окно попадают только близкие даты, сначала самые близкие', () => {
    const cards = [
      person('Аня', { month: 11, day: 25 }),
      person('Борис', { month: 11, day: 21 }),
      person('Вера', { month: 12, day: 25 }),
    ]
    const soon = upcomingBirthdays(cards, now, 30)
    expect(soon.map((s) => s.card.name)).toEqual(['Борис', 'Аня'])
  })

  it('карточки без дня рождения и места не попадают', () => {
    const place = { ...person('Кофейня', null), kind: 'place' as const }
    const soon = upcomingBirthdays([person('Аня', null), place], now, 30)
    expect(soon).toEqual([])
  })

  it('при одинаковой близости сортировка по имени', () => {
    const cards = [person('Яна', { month: 11, day: 22 }), person('Аня', { month: 11, day: 22 })]
    expect(upcomingBirthdays(cards, now, 30).map((s) => s.card.name)).toEqual(['Аня', 'Яна'])
  })
})
