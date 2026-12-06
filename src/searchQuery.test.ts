import { describe, expect, it } from 'vitest'
import {
  clearSearchHistory,
  deleteFilterPreset,
  getSearchHistory,
  getSavedPresets,
  matchesAdvancedQuery,
  parseAdvancedQuery,
  pushSearchHistory,
  saveFilterPreset,
} from './searchQuery'
import { dayEvent } from './storage'
import type { Note } from './storage'
import { fold } from './search'

const mkNote = (id: string, overrides: Partial<Note> = {}): Note => ({
  id,
  text: 'Встреча по проекту #работа',
  event: dayEvent(2026, 12, 6),
  timeIsAuto: false,
  reviewedAt: 1,
  tagIds: ['работа'],
  createdAt: 1,
  updatedAt: 1,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
  ...overrides,
})

describe('расширенный синтаксис поиска', () => {
  it('разбирает тип, статус, тег, исключение и фразу', () => {
    const parsed = parseAdvancedQuery('тип:задача статус:открыто #работа -"личный звонок" отчёт')
    expect(parsed.kind).toBe('task')
    expect(parsed.done).toBe(false)
    expect(parsed.tags).toEqual(['работа'])
    expect(parsed.exclude).toEqual(['личный звонок'])
    expect(parsed.include).toEqual(['отчет'])
    expect(parsed.hasOperators).toBe(true)
  })

  it('фильтрует записи по операторам и минус-словам', () => {
    const n1 = mkNote('1', { kind: 'task', text: 'Подготовить отчёт #работа' })
    const n2 = mkNote('2', { kind: 'task', doneAt: 100, text: 'Отчёт закрыт #работа' })
    const n3 = mkNote('3', { kind: 'task', text: 'Отменить отчёт #работа' })
    const q = parseAdvancedQuery('тип:задача статус:открыто #работа -отменить отчет')
    expect(matchesAdvancedQuery(n1, fold(n1.text), q)).toBe(true)
    expect(matchesAdvancedQuery(n2, fold(n2.text), q)).toBe(false)
    expect(matchesAdvancedQuery(n3, fold(n3.text), q)).toBe(false)
  })
})

describe('история запросов и сохранённые подборки', () => {
  it('сохраняет уникальные запросы не более 8 и очищает историю', () => {
    clearSearchHistory()
    pushSearchHistory('первый')
    pushSearchHistory('второй')
    pushSearchHistory('первый')
    expect(getSearchHistory()).toEqual(['первый', 'второй'])
    clearSearchHistory()
    expect(getSearchHistory()).toEqual([])
  })

  it('сохраняет и удаляет пользовательскую подборку', () => {
    const saved = saveFilterPreset({
      label: 'Мои задачи',
      query: 'тип:задача',
      scope: 'tasks',
      unreviewed: false,
      unlinkedOnly: false,
      tag: null,
      sort: 'newest',
    })
    expect(saved.some((p) => p.label === 'Мои задачи')).toBe(true)
    const id = saved[0].id
    const afterDelete = deleteFilterPreset(id)
    expect(afterDelete.some((p) => p.id === id)).toBe(false)
    expect(getSavedPresets().some((p) => p.id === id)).toBe(false)
  })
})
