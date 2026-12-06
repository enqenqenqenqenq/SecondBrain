import { flipLayout, fold } from './search'
import type { Note } from './storage'

// Инкрементальный инвертированный триграммный индекс для мгновенного поиска по 20 000+ записей.
// Слова длиннее 2 символов сужают кандидатов через пересечение триграмм (с учётом раскладки EN/RU),
// не допуская ложноотрицательных пропусков.
export class NoteSearchIndex {
  private readonly docs = new Map<string, { rev: number; trigrams: Set<string> }>()
  private readonly postings = new Map<string, Set<string>>()

  private extractTrigrams(text: string): Set<string> {
    const out = new Set<string>()
    if (text.length < 3) return out
    for (let i = 0; i <= text.length - 3; i++) {
      out.add(text.slice(i, i + 3))
    }
    return out
  }

  private removeDoc(id: string): void {
    const prev = this.docs.get(id)
    if (!prev) return
    for (const tri of prev.trigrams) {
      const set = this.postings.get(tri)
      if (set) {
        set.delete(id)
        if (set.size === 0) this.postings.delete(tri)
      }
    }
    this.docs.delete(id)
  }

  sync(notes: readonly Note[]): void {
    const aliveIds = new Set<string>()
    for (const note of notes) {
      aliveIds.add(note.id)
      const cur = this.docs.get(note.id)
      if (cur && cur.rev === note.rev) continue
      if (cur) this.removeDoc(note.id)
      const folded = fold(`${note.title ?? ''} ${note.text}`)
      const trigrams = this.extractTrigrams(folded)
      this.docs.set(note.id, { rev: note.rev, trigrams })
      for (const tri of trigrams) {
        let set = this.postings.get(tri)
        if (!set) {
          set = new Set<string>()
          this.postings.set(tri, set)
        }
        set.add(note.id)
      }
    }
    for (const id of [...this.docs.keys()]) {
      if (!aliveIds.has(id)) this.removeDoc(id)
    }
  }

  private candidatesForVariant(variant: string): Set<string> | null {
    if (variant.length < 3) return null
    let best: Set<string> | null = null
    for (let i = 0; i <= variant.length - 3; i++) {
      const tri = variant.slice(i, i + 3)
      const post = this.postings.get(tri)
      if (!post || post.size === 0) return new Set()
      if (!best) {
        best = post
      } else if (best.size > post.size) {
        best = post
      }
    }
    if (!best) return null
    const out = new Set<string>()
    for (const id of best) {
      const doc = this.docs.get(id)
      if (!doc) continue
      let ok = true
      for (let i = 0; i <= variant.length - 3; i++) {
        if (!doc.trigrams.has(variant.slice(i, i + 3))) {
          ok = false
          break
        }
      }
      if (ok) out.add(id)
    }
    return out
  }

  // Возвращает множество candidate id или null, если нужны все записи (пустые или короткие < 3 слова)
  queryCandidates(words: readonly string[]): Set<string> | null {
    let result: Set<string> | null = null
    for (const raw of words) {
      const word = fold(raw)
      if (word.length < 3) continue
      const flipped = flipLayout(word)
      const primary = this.candidatesForVariant(word)
      if (!primary) continue

      let union: Set<string>
      if (flipped !== word && flipped.length >= 3) {
        const alt = this.candidatesForVariant(flipped)
        union = new Set(primary)
        if (alt) for (const id of alt) union.add(id)
      } else {
        union = primary
      }

      if (!result) {
        result = union
      } else {
        const next = new Set<string>()
        for (const id of result) if (union.has(id)) next.add(id)
        result = next
      }
      if (result.size === 0) return result
    }
    return result
  }

  get size(): number {
    return this.docs.size
  }
}
