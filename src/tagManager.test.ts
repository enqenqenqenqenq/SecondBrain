import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNote, listNotes, updateNote } from './storage'
import { db } from './storage/db'
import {
  deleteTagEverywhere,
  getTagColors,
  renameOrMergeTag,
  renameTagInText,
  setTagColor,
  tagColorHex,
} from './tagManager'

describe('управление тегами: переименование, слияние, цвета', () => {
  const store = new Map<string, string>()

  beforeEach(async () => {
    store.clear()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    })
    await db.delete()
    await db.open()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('меняет и сбрасывает цвета тегов', () => {
    setTagColor('учёба', 'blue')
    expect(getTagColors()).toEqual({ учёба: 'blue' })
    expect(tagColorHex('учёба')).toBe('#3b6fd4')

    setTagColor('учёба', null)
    expect(getTagColors()).toEqual({})
    expect(tagColorHex('учёба')).toBeNull()
  })

  it('аккуратно заменяет и удаляет #тег в тексте не трогая похожие слова', () => {
    expect(renameTagInText('Встреча #работа и #работа_дом', 'работа', 'дела')).toBe(
      'Встреча #дела и #работа_дом',
    )
    expect(renameTagInText('Мысль #идея дня', 'идея', '')).toBe('Мысль дня')
  })

  it('переименовывает/объединяет теги по всей базе и переносит цвет', async () => {
    const n1 = await createNote('Сессия скоро #учеба')
    const n2 = await createNote('Без хэштега')
    await updateNote(n2.id, { tagIds: ['учеба'] })
    setTagColor('учеба', 'green')

    const count = await renameOrMergeTag('учеба', 'вуз')
    expect(count).toBe(2)

    const all = await listNotes()
    const u1 = all.find((n) => n.id === n1.id)!
    const u2 = all.find((n) => n.id === n2.id)!
    expect(u1.text).toBe('Сессия скоро #вуз')
    expect(u1.tagIds).toEqual(['вуз'])
    expect(u2.tagIds).toEqual(['вуз'])
    expect(getTagColors()).toEqual({ вуз: 'green' })

    const removed = await deleteTagEverywhere('вуз')
    expect(removed).toBe(2)
    expect((await listNotes()).every((n) => n.tagIds.length === 0)).toBe(true)
  })
})
