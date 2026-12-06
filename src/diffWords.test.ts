import { describe, expect, it } from 'vitest'
import { combineConflictTexts, diffWords } from './diffWords'

describe('diffWords и склейка конфликта', () => {
  it('подсвечивает отличающиеся слова в обеих версиях', () => {
    const segs = diffWords('купить молоко и хлеб', 'купить кефир и хлеб')
    expect(segs.filter((s) => s.changed).map((s) => s.text.trim())).toEqual(['молоко'])
    expect(
      segs
        .filter((s) => !s.changed)
        .map((s) => s.text)
        .join(''),
    ).toContain('купить')
  })

  it('аккуратно объединяет два текста без дублей', () => {
    expect(combineConflictTexts('один', 'два')).toBe('один\n\n---\nдва')
    expect(combineConflictTexts('один', 'один')).toBe('один')
  })
})
