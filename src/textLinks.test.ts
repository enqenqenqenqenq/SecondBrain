import { describe, expect, it } from 'vitest'
import { factHref, mapsHref, splitTextUrls } from './textLinks'

describe('splitTextUrls', () => {
  it('выделяет ссылки и не захватывает точку или скобку в конце', () => {
    expect(splitTextUrls('Смотри https://example.com/docs, ок?')).toEqual([
      { text: 'Смотри ' },
      { text: 'https://example.com/docs', href: 'https://example.com/docs' },
      { text: ', ок?' },
    ])
  })
})

describe('factHref и mapsHref', () => {
  it('определяет телефон, Telegram, email и веб-ссылки', () => {
    expect(factHref('Телефон', '+7 (999) 123-45-67')).toBe('tel:+79991234567')
    expect(factHref('Telegram', '@anna_dev')).toBe('https://t.me/anna_dev')
    expect(factHref('Почта', 'user@example.com')).toBe('mailto:user@example.com')
    expect(factHref('Сайт', 'https://secondbrain.app')).toBe('https://secondbrain.app')
    expect(factHref('Заметка', 'просто текст')).toBeNull()
  })

  it('строит ссылку на карты для адреса', () => {
    expect(mapsHref('ул. Пушкина, 12')).toContain('https://maps.google.com/?q=')
  })
})
