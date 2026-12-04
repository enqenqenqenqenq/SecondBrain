import { describe, expect, it } from 'vitest'
import { dayEvent, minuteEvent, seasonEvent } from './storage'
import type { Card } from './storage'
import { suggestCards, suggestTime } from './suggest'

let counter = 0
const person = (name: string, aliases: string[] = []): Card => ({
  id: `c${++counter}`,
  kind: 'person',
  name,
  aliases,
  description: '',
  birthday: null,
  facts: [],
  address: '',
  mergedInto: null,
  createdAt: counter,
  updatedAt: counter,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
})
const place = (name: string): Card => ({ ...person(name), kind: 'place' })

const none: ReadonlySet<string> = new Set()
const now = new Date(2026, 10, 20, 15, 0)

describe('подсказки людей и мест', () => {
  it('находит человека по имени и месту по названию', () => {
    const anna = person('Анна')
    const cafe = place('Кофейня')
    const found = suggestCards('Анна и Кофейня, пили кофе', [anna, cafe], none)
    expect(found.map((s) => s.card.name)).toEqual(['Анна', 'Кофейня'])
  })

  it('у человека роль «упомянут», у места роли нет', () => {
    const found = suggestCards('Анна и Кофейня', [person('Анна'), place('Кофейня')], none)
    expect(found.map((s) => s.role)).toEqual(['mentioned', null])
  })

  it('находит по прозвищу', () => {
    const card = person('Анна', ['Нюра'])
    expect(suggestCards('Нюра звонила', [card], none).map((s) => s.card.id)).toEqual([card.id])
  })

  it('ищет целым словом, а не куском', () => {
    const card = person('Аня')
    expect(suggestCards('Ананас и Аня', [card], none)).toHaveLength(1)
    expect(suggestCards('Ананасы', [card], none)).toEqual([])
  })

  it('не учитывает регистр и «ё»', () => {
    const card = person('Пётр')
    expect(suggestCards('петр приехал', [card], none)).toHaveLength(1)
  })

  it('уже привязанные карточки не предлагаются', () => {
    const card = person('Анна')
    expect(suggestCards('Анна звонила', [card], new Set([card.id]))).toEqual([])
  })

  it('сначала те, кто упомянут раньше', () => {
    const anna = person('Анна')
    const boris = person('Борис')
    const found = suggestCards('Борис и Анна', [anna, boris], none)
    expect(found.map((s) => s.card.name)).toEqual(['Борис', 'Анна'])
  })

  it('пустой текст и пустой каталог ничего не дают', () => {
    expect(suggestCards('', [person('Анна')], none)).toEqual([])
    expect(suggestCards('Анна звонила', [], none)).toEqual([])
  })
})

describe('подсказка времени', () => {
  it('предлагает время из текста, если оно другое', () => {
    expect(suggestTime('вчера в 14:30', minuteEvent(2026, 11, 20, 15, 0), now)).toEqual(
      minuteEvent(2026, 11, 19, 14, 30),
    )
  })

  it('то же самое время не предлагает', () => {
    const current = dayEvent(2026, 11, 19)
    expect(suggestTime('вчера', current, now)).toBeNull()
  })

  it('без времени в тексте ничего не предлагает', () => {
    expect(suggestTime('Пили кофе', dayEvent(2026, 11, 19), now)).toBeNull()
  })

  it('понимает сезон', () => {
    expect(suggestTime('прошлым летом', dayEvent(2026, 11, 20), now)).toEqual(
      seasonEvent(2025, 'summer'),
    )
  })
})
