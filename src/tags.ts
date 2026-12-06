import type { Note } from './storage/types'

export const USER_TAG_IGNORED = 'test-data'

const TAG_RE = /(?:^|[\s([{"'«])#([\p{L}][\p{L}\p{N}_-]{0,31})/gu
const TRIGGER_RE = /(?:^|\s)#([\p{L}\p{N}_-]*)$/u
const VALID_TAG_START = /^\p{L}[\p{L}\p{N}_-]{0,31}$/u
const byName = new Intl.Collator('ru').compare

// Извлекает #теги из текста заметки (ссылки вроде https://site.ru/#anchor и числа вроде #123 не берутся)
export function extractTags(text: string): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  TAG_RE.lastIndex = 0
  let match = TAG_RE.exec(text)
  while (match) {
    const normalized = match[1].toLowerCase()
    if (normalized !== USER_TAG_IGNORED && !seen.has(normalized)) {
      seen.add(normalized)
      result.push(normalized)
    }
    match = TAG_RE.exec(text)
  }
  return result
}

// Итоговые пользовательские теги записи (из tagIds + текста, без служебной метки тестовых данных)
export function noteTags(note: Pick<Note, 'text' | 'tagIds'>): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of note.tagIds ?? []) {
    const tag = raw.toLowerCase()
    if (tag && tag !== USER_TAG_IGNORED && !seen.has(tag)) {
      seen.add(tag)
      result.push(tag)
    }
  }
  for (const tag of extractTags(note.text)) {
    if (!seen.has(tag)) {
      seen.add(tag)
      result.push(tag)
    }
  }
  return result
}

// Сводка всех тегов базы с количеством записей (от частых к редким)
export function collectAllTags(
  notes: Pick<Note, 'text' | 'tagIds'>[],
): { tag: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const note of notes) {
    for (const tag of noteTags(note)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || byName(a.tag, b.tag))
}

// Ищет набираемый #тег перед курсором для выпадающей подсказки
export function findTagTrigger(
  text: string,
  caret: number,
): { start: number; query: string } | null {
  const before = text.slice(0, caret)
  const match = TRIGGER_RE.exec(before)
  if (!match) return null
  const query = match[1] ?? ''
  const start = before.length - query.length - 1
  return { start, query }
}

export function isValidNewTag(query: string): boolean {
  const lower = query.toLowerCase()
  return lower !== USER_TAG_IGNORED && VALID_TAG_START.test(lower)
}

export function applyTag(
  text: string,
  trigger: { start: number; query: string },
  caret: number,
  tag: string,
): { text: string; caret: number } {
  const after = text.slice(caret)
  const needSpace = after === '' || !/^\s/.test(after)
  const inserted = `#${tag.toLowerCase()}${needSpace ? ' ' : ''}`
  return {
    text: `${text.slice(0, trigger.start)}${inserted}${after}`,
    caret: trigger.start + inserted.length,
  }
}
