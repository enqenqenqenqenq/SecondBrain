import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from './db'
import {
  countNotesOfCard,
  createCard,
  createNote,
  getCard,
  linkNote,
  listCards,
  listCardsOfNote,
  mergeCards,
} from './index'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('слияние дублей', () => {
  it('исходная карточка уходит, целевая остаётся одна', async () => {
    const first = await createCard({ kind: 'person', name: 'Маша' })
    const second = await createCard({ kind: 'person', name: 'Мария' })
    const kept = await mergeCards(second.id, first.id)

    expect(kept.id).toBe(first.id)
    expect(await getCard(second.id)).toBeUndefined()
    expect((await listCards()).map((c) => c.name)).toEqual(['Маша'])
    expect((await db.cards.get(second.id))?.mergedInto).toBe(first.id)
  })

  it('имя ушедшей карточки становится прозвищем', async () => {
    const first = await createCard({ kind: 'person', name: 'Маша', aliases: ['Маня'] })
    const second = await createCard({ kind: 'person', name: 'Мария', aliases: ['Маша', 'Маруся'] })
    const kept = await mergeCards(second.id, first.id)
    expect(kept.aliases).toEqual(['Маня', 'Мария', 'Маруся'])
  })

  it('пустые поля заполняются, заполненные не перезаписываются', async () => {
    const first = await createCard({ kind: 'person', name: 'Маша', description: '' })
    const second = await createCard({
      kind: 'person',
      name: 'Мария',
      description: 'Подруга с работы',
      birthday: { month: 3, day: 14 },
      facts: [{ label: 'Город', value: 'Тула' }],
    })
    const kept = await mergeCards(second.id, first.id)
    expect(kept.description).toBe('Подруга с работы')
    expect(kept.birthday).toEqual({ month: 3, day: 14 })
    expect(kept.facts).toEqual([{ label: 'Город', value: 'Тула' }])
  })

  it('заполненное описание целевой карточки остаётся', async () => {
    const first = await createCard({ kind: 'person', name: 'Маша', description: 'Соседка' })
    const second = await createCard({ kind: 'person', name: 'Мария', description: 'Подруга' })
    const kept = await mergeCards(second.id, first.id)
    expect(kept.description).toBe('Соседка')
  })

  it('анкета дополняется только новыми вопросами', async () => {
    const first = await createCard({
      kind: 'person',
      name: 'Маша',
      facts: [{ label: 'Город', value: 'Тула' }],
    })
    const second = await createCard({
      kind: 'person',
      name: 'Мария',
      facts: [
        { label: 'город', value: 'Москва' },
        { label: 'Работа', value: 'Дизайнер' },
      ],
    })
    const kept = await mergeCards(second.id, first.id)
    expect(kept.facts).toEqual([
      { label: 'Город', value: 'Тула' },
      { label: 'Работа', value: 'Дизайнер' },
    ])
  })

  it('записи переезжают на оставшуюся карточку', async () => {
    const first = await createCard({ kind: 'person', name: 'Маша' })
    const second = await createCard({ kind: 'person', name: 'Мария' })
    const note = await createNote('Пили кофе')
    await linkNote(note.id, second.id, 'with')

    await mergeCards(second.id, first.id)

    const linked = await listCardsOfNote(note.id)
    expect(linked.map((c) => c.card.id)).toEqual([first.id])
    expect(linked[0].role).toBe('with')
    expect(await countNotesOfCard(first.id)).toBe(1)
    expect(await countNotesOfCard(second.id)).toBe(0)
  })

  it('запись, связанная с обеими карточками, остаётся связанной один раз', async () => {
    const first = await createCard({ kind: 'person', name: 'Маша' })
    const second = await createCard({ kind: 'person', name: 'Мария' })
    const note = await createNote('Пили кофе')
    await linkNote(note.id, first.id, 'mentioned')
    await linkNote(note.id, second.id, 'with')

    await mergeCards(second.id, first.id)

    const linked = await listCardsOfNote(note.id)
    expect(linked).toHaveLength(1)
    // Роль остаётся та, что была у целевой карточки
    expect(linked[0].role).toBe('mentioned')
    expect(await db.links.filter((l) => l.deletedAt === null).count()).toBe(1)
  })

  it('место не сливается с человеком', async () => {
    const person = await createCard({ kind: 'person', name: 'Маша' })
    const place = await createCard({ kind: 'place', name: 'Кофейня' })
    await expect(mergeCards(place.id, person.id)).rejects.toThrow()
  })

  it('карточку нельзя слить с самой собой', async () => {
    const card = await createCard({ kind: 'person', name: 'Маша' })
    await expect(mergeCards(card.id, card.id)).rejects.toThrow()
  })

  it('уже слитая карточка вторым источником не годится', async () => {
    const a = await createCard({ kind: 'person', name: 'Аня' })
    const b = await createCard({ kind: 'person', name: 'Анна' })
    await mergeCards(b.id, a.id)
    await expect(mergeCards(b.id, a.id)).rejects.toThrow()
  })
})
