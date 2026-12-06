import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearNoteRevisions, getNoteRevisions, recordNoteRevision } from './noteHistory'

describe('история правок записи', () => {
  const store = new Map<string, string>()

  beforeEach(() => {
    store.clear()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('сохраняет версии, пропускает дубли и ограничивает глубину до 10', () => {
    recordNoteRevision('n1', { text: 'Версия 1', title: 'Заголовок', savedAt: 100 })
    recordNoteRevision('n1', { text: 'Версия 1', title: 'Заголовок', savedAt: 110 })
    expect(getNoteRevisions('n1')).toHaveLength(1)

    for (let i = 2; i <= 14; i++) {
      recordNoteRevision('n1', { text: `Версия ${i}`, savedAt: i * 100 })
    }
    const list = getNoteRevisions('n1')
    expect(list).toHaveLength(10)
    expect(list[0].text).toBe('Версия 14')
    expect(list.at(-1)?.text).toBe('Версия 5')

    clearNoteRevisions('n1')
    expect(getNoteRevisions('n1')).toEqual([])
  })

  it('переживает повреждённый JSON в localStorage', () => {
    localStorage.setItem('secondbrain:note-history:v1', '{broken')
    expect(getNoteRevisions('n1')).toEqual([])
    const saved = recordNoteRevision('n1', { text: 'Новая версия', savedAt: 500 })
    expect(saved).toHaveLength(1)
  })
})
