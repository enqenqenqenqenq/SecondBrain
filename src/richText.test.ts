import { describe, expect, it } from 'vitest'
import {
  applyTextFormat,
  extractNoteLinks,
  findBacklinks,
  parseRichBlocks,
  resolveNoteLink,
  tokenizeInline,
} from './richText'
import { eventAt } from './storage'
import type { Note } from './storage'

let counter = 0
const mkNote = (id: string, text: string, title?: string): Note => ({
  id,
  text,
  ...(title ? { title } : {}),
  event: eventAt(new Date(2026, 11, 6, 10, 0)),
  timeIsAuto: false,
  reviewedAt: null,
  tagIds: [],
  createdAt: ++counter,
  updatedAt: counter,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
})

describe('форматирование текста и [[ссылки]] между записями', () => {
  it('оборачивает выделение для bold/italic/link/noteLink и добавляет префиксы строк', () => {
    expect(applyTextFormat('Привет мир', 7, 10, 'bold')).toEqual({
      text: 'Привет **мир**',
      selectionStart: 9,
      selectionEnd: 12,
    })
    expect(applyTextFormat('Привет мир', 0, 6, 'italic').text).toBe('*Привет* мир')
    expect(applyTextFormat('План дня', 0, 8, 'bullet').text).toBe('- План дня')
    expect(applyTextFormat('- План дня', 0, 10, 'bullet').text).toBe('План дня')
    expect(applyTextFormat('Цитата', 0, 6, 'quote').text).toBe('> Цитата')
    expect(applyTextFormat('Сайт', 0, 4, 'link').text).toBe('[Сайт](https://)')
    expect(applyTextFormat('Отпуск', 0, 6, 'noteLink').text).toBe('[[Отпуск]]')
  })

  it('разбирает блоки абзацев, списков и цитат', () => {
    const blocks = parseRichBlocks('Введение\n\n> Важная мысль\n\n- Шаг 1\n- Шаг 2')
    expect(blocks).toEqual([
      { kind: 'paragraph', text: 'Введение' },
      { kind: 'quote', text: 'Важная мысль' },
      { kind: 'list', items: ['Шаг 1', 'Шаг 2'] },
    ])
  })

  it('токенизирует жирный, курсив, ссылки и [[заметки]]', () => {
    const tokens = tokenizeInline(
      'Смотри **отчёт** и *идеи* на [сайте](https://example.com) + [[Поездка]] https://ya.ru.',
    )
    expect(tokens).toEqual([
      { kind: 'text', text: 'Смотри ' },
      { kind: 'bold', text: 'отчёт' },
      { kind: 'text', text: ' и ' },
      { kind: 'italic', text: 'идеи' },
      { kind: 'text', text: ' на ' },
      { kind: 'mdLink', text: 'сайте', href: 'https://example.com' },
      { kind: 'text', text: ' + ' },
      { kind: 'noteLink', target: 'Поездка' },
      { kind: 'text', text: ' ' },
      { kind: 'url', text: 'https://ya.ru', href: 'https://ya.ru' },
      { kind: 'text', text: '.' },
    ])
  })

  it('извлекает, разрешает [[заметки]] и находит обратные ссылки', () => {
    const target = mkNote('n1', 'Билеты и отель', 'Поездка в Сочи')
    const referrer = mkNote('n2', 'Собрать чемодан для [[поездка в сочи]] и [[Несуществующая]]')
    const unrelated = mkNote('n3', 'Просто заметка')
    const all = [target, referrer, unrelated]

    expect(extractNoteLinks(referrer.text)).toEqual(['поездка в сочи', 'Несуществующая'])
    expect(resolveNoteLink('поездка в сочи', all, referrer.id)?.id).toBe('n1')
    expect(resolveNoteLink('Билеты и отель', all, target.id)).toBeNull()
    expect(resolveNoteLink('Несуществующая', all, referrer.id)).toBeNull()
    expect(findBacklinks(target, all).map((n) => n.id)).toEqual(['n2'])
  })
})
