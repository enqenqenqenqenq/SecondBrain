import { describe, expect, it } from 'vitest'
import { applyTag, collectAllTags, extractTags, findTagTrigger, noteTags } from './tags'

describe('извлечение #тегов', () => {
  it('находит русские и латинские теги и приводит к нижнему регистру', () => {
    expect(extractTags('Созвон #Работа по #Project_2 и #работа')).toEqual(['работа', 'project_2'])
  })

  it('не путает #тег со ссылками и номерами', () => {
    expect(extractTags('Смотри https://example.com/#section и задачу #123')).toEqual([])
    expect(extractTags('#Старт (важно) «#идея»')).toEqual(['старт', 'идея'])
  })

  it('собирает и сортирует теги по частоте', () => {
    const summary = collectAllTags([
      { text: 'раз #идея #работа', tagIds: [] },
      { text: 'два #работа #здоровье', tagIds: ['test-data'] },
    ])
    expect(summary).toEqual([
      { tag: 'работа', count: 2 },
      { tag: 'здоровье', count: 1 },
      { tag: 'идея', count: 1 },
    ])
    expect(noteTags({ text: 'просто', tagIds: ['test-data', 'архив'] })).toEqual(['архив'])
  })
})

describe('автодополнение #тега', () => {
  it('определяет набираемый тег перед курсором', () => {
    expect(findTagTrigger('мысль #раб', 10)).toEqual({ start: 6, query: 'раб' })
    expect(findTagTrigger('мысль #', 7)).toEqual({ start: 6, query: '' })
    expect(findTagTrigger('https://a.ru/#x', 15)).toBeNull()
  })

  it('подставляет выбранный тег с пробелом', () => {
    const text = 'планы #ра'
    const trigger = findTagTrigger(text, text.length)!
    expect(applyTag(text, trigger, text.length, 'работа')).toEqual({
      text: 'планы #работа ',
      caret: 14,
    })
  })
})
