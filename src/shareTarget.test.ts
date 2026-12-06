import { describe, expect, it } from 'vitest'
import { extractSharedText, resolveShortcutDeepLink } from './shareTarget'

describe('приём ссылок, текста и Android-ярлыков', () => {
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

  it('распознаёт глубокие ссылки ярлыков и виджета Android', () => {
    expect(resolveShortcutDeepLink('app.secondbrain.notes://open?tab=entry')).toBe('#/')
    expect(resolveShortcutDeepLink('app.secondbrain.notes://open?tab=task')).toBe(
      '#/compose?kind=task',
    )
    expect(resolveShortcutDeepLink('app.secondbrain.notes://open?tab=review')).toBe('#/review')
    expect(resolveShortcutDeepLink('https://example.com/?tab=task')).toBeNull()
    expect(resolveShortcutDeepLink('not a url')).toBeNull()
  })
})
