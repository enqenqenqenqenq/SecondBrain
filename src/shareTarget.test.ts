import { describe, expect, it } from 'vitest'
import { extractSharedText } from './shareTarget'

describe('приём ссылок и текста через Share Target', () => {
  it('собирает заголовок, текст и ссылку без дублей', () => {
    expect(extractSharedText('?title=Статья&text=Почитать&url=https://example.com')).toBe(
      'Статья\nПочитать\nhttps://example.com',
    )
    expect(
      extractSharedText('?title=Статья&text=Почитать+https://example.com&url=https://example.com'),
    ).toBe('Статья\nПочитать https://example.com')
    expect(extractSharedText('')).toBeNull()
    expect(extractSharedText('?foo=bar')).toBeNull()
  })
})
