import { describe, expect, it } from 'vitest'
import { filterNotes } from './feedFilters'
import { fold, foldedFor, matches, parseQuery } from './search'
import { NoteSearchIndex } from './searchIndex'
import { dayEvent } from './storage'
import type { Note } from './storage'

function makeNote(i: number, text: string, rev = 1): Note {
  return {
    id: `n-${i}`,
    text,
    event: dayEvent(2026, (i % 12) + 1, (i % 28) + 1),
    timeIsAuto: false,
    reviewedAt: 1000,
    tagIds: [],
    createdAt: 1000 + i,
    updatedAt: 1000 + i,
    rev,
    deviceId: 'bench',
    deletedAt: null,
  }
}

describe('инвертированный индекс поиска (20 000 записей)', () => {
  it('инкрементально обновляется и не теряет совпадения с раскладкой EN/RU', () => {
    const notes: Note[] = [
      makeNote(1, 'Встреча с Анной в кофейне на Арбате'),
      makeNote(2, 'Купить молоко и овсяное печенье'),
      makeNote(3, 'Зёбра гуляет в зоопарке'),
    ]
    const index = new NoteSearchIndex()
    index.sync(notes)
    expect(index.size).toBe(3)

    for (const q of ['кофейне', 'rfat', 'rfat', 'зебра', 'молоко овсяное', 'арб']) {
      const words = parseQuery(q)
      const cand = index.queryCandidates(words)
      const indexedIds = (cand ? notes.filter((n) => cand.has(n.id)) : notes)
        .filter((n) => matches(fold(n.text), words))
        .map((n) => n.id)
      const linearIds = notes.filter((n) => matches(fold(n.text), words)).map((n) => n.id)
      expect(indexedIds).toEqual(linearIds)
    }

    // При правке записи индекс пересчитывает только её
    notes[0] = makeNote(1, 'Созвон по проекту в зуме', 2)
    index.sync(notes)
    expect(index.queryCandidates(['кофейне'])?.has('n-1')).toBe(false)
    expect(index.queryCandidates(['проекту'])?.has('n-1')).toBe(true)
  })

  it('быстро ищет по 20 000 записей', () => {
    const vocab = ['проект', 'встреча', 'учёба', 'книга', 'кофе', 'поездка', 'покупки', 'диплом']
    const notes: Note[] = Array.from({ length: 20_000 }, (_, i) =>
      makeNote(
        i,
        i === 19_500
          ? 'Редкая ключевая фраза альфа-тестирование в записке'
          : `${vocab[i % vocab.length]} заметка номер ${i} детали работы`,
      ),
    )

    const index = new NoteSearchIndex()
    index.sync(notes)

    const t0 = performance.now()
    const words = parseQuery('альфа-тестирование')
    const cand = index.queryCandidates(words)
    const pool = cand ? notes.filter((n) => cand.has(n.id)) : notes
    const found = filterNotes(pool, { words, unreviewed: false, period: null, linked: [] }, (n) =>
      foldedFor(n.id, n.rev, `${n.title ?? ''} ${n.text}`),
    )
    const elapsed = performance.now() - t0

    expect(found.map((n) => n.id)).toEqual(['n-19500'])
    expect(elapsed).toBeLessThan(1500)
  })
})
