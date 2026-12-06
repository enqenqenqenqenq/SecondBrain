import type { FeedScope, FeedSort } from './feedFilters'
import { isNoteDone } from './planning'
import { fold, matches } from './search'
import type { Note, NoteKind } from './storage'
import { noteTags } from './tags'

export interface ParsedSearchQuery {
  include: string[]
  exclude: string[]
  tags: string[]
  kind: NoteKind | null
  done: boolean | null
  hasOperators: boolean
}

export interface SavedFilterPreset {
  id: string
  label: string
  query: string
  scope: FeedScope
  unreviewed: boolean
  unlinkedOnly: boolean
  tag: string | null
  sort: FeedSort
  builtin?: boolean
}

const HISTORY_KEY = 'secondbrain.searchHistory'
const PRESETS_KEY = 'secondbrain.savedFilters'
const MAX_HISTORY = 8
const memStore = new Map<string, string>()

function readStorage(key: string): string | null {
  try {
    const ls = globalThis.localStorage
    if (ls && typeof ls.getItem === 'function') return ls.getItem(key)
  } catch {
    // игнорируем ошибки приватного режима
  }
  return memStore.get(key) ?? null
}

function writeStorage(key: string, value: string | null): void {
  if (value === null) memStore.delete(key)
  else memStore.set(key, value)
  try {
    const ls = globalThis.localStorage
    if (ls && typeof ls.setItem === 'function') {
      if (value === null) ls.removeItem(key)
      else ls.setItem(key, value)
    }
  } catch {
    // игнорируем ошибки приватного режима
  }
}

function tokenizeQuery(raw: string): string[] {
  const tokens: string[] = []
  let i = 0
  while (i < raw.length) {
    while (i < raw.length && /\s/.test(raw[i])) i++
    if (i >= raw.length) break
    if (raw[i] === '-' && raw[i + 1] === '"') {
      const close = raw.indexOf('"', i + 2)
      if (close !== -1) {
        tokens.push(`-${raw.slice(i + 2, close)}`)
        i = close + 1
        continue
      }
    }
    if (raw[i] === '"') {
      const close = raw.indexOf('"', i + 1)
      if (close !== -1) {
        tokens.push(raw.slice(i + 1, close))
        i = close + 1
        continue
      }
    }
    let end = i
    while (end < raw.length && !/\s/.test(raw[end])) end++
    tokens.push(raw.slice(i, end))
    i = end
  }
  return tokens.filter(Boolean)
}

function parseKindToken(val: string): NoteKind | null {
  if (val === 'задача' || val === 'task' || val === 'задачи') return 'task'
  if (val === 'событие' || val === 'event' || val === 'события') return 'event'
  if (
    val === 'договор' ||
    val === 'договоренность' ||
    val === 'договорённость' ||
    val === 'agreement'
  ) {
    return 'agreement'
  }
  if (val === 'заметка' || val === 'note') return 'note'
  return null
}

// Разбирает расширенный поиск в Ленте: -слово, #тег, тип:задача, статус:готово, "точная фраза"
export function parseAdvancedQuery(raw: string): ParsedSearchQuery {
  const include: string[] = []
  const exclude: string[] = []
  const tags: string[] = []
  let kind: NoteKind | null = null
  let done: boolean | null = null
  let hasOperators = false

  for (const token of tokenizeQuery(raw)) {
    const foldedToken = fold(token.trim())
    if (!foldedToken) continue

    if (foldedToken.startsWith('тип:') || foldedToken.startsWith('type:')) {
      const val = foldedToken.slice(foldedToken.indexOf(':') + 1)
      const parsedKind = parseKindToken(val)
      if (parsedKind) {
        kind = parsedKind
        hasOperators = true
        continue
      }
    }

    if (foldedToken.startsWith('статус:') || foldedToken.startsWith('status:')) {
      const val = foldedToken.slice(foldedToken.indexOf(':') + 1)
      if (val === 'готово' || val === 'выполнено' || val === 'done') {
        done = true
        hasOperators = true
        continue
      }
      if (val === 'открыто' || val === 'активно' || val === 'open') {
        done = false
        hasOperators = true
        continue
      }
    }

    if (foldedToken.startsWith('#') && foldedToken.length > 1) {
      tags.push(token.slice(1).toLowerCase())
      hasOperators = true
      continue
    }

    if (foldedToken.startsWith('-') && foldedToken.length > 1) {
      exclude.push(foldedToken.slice(1))
      hasOperators = true
      continue
    }

    include.push(foldedToken)
  }

  return { include, exclude, tags, kind, done, hasOperators }
}

export function matchesAdvancedQuery(
  note: Note,
  foldedText: string,
  parsed: ParsedSearchQuery,
): boolean {
  if (parsed.kind !== null && (note.kind ?? 'note') !== parsed.kind) return false
  if (parsed.done !== null && isNoteDone(note) !== parsed.done) return false
  if (parsed.tags.length > 0) {
    const tags = noteTags(note)
    if (!parsed.tags.every((t) => tags.includes(t))) return false
  }
  if (parsed.include.length > 0 && !matches(foldedText, parsed.include)) return false
  if (parsed.exclude.length > 0 && parsed.exclude.some((ex) => matches(foldedText, [ex]))) {
    return false
  }
  return true
}

export function getSearchHistory(): string[] {
  const raw = readStorage(HISTORY_KEY)
  if (!raw) return []
  try {
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function pushSearchHistory(query: string): string[] {
  const clean = query.trim()
  const prev = getSearchHistory()
  if (!clean) return prev
  const next = [clean, ...prev.filter((item) => item !== clean)].slice(0, MAX_HISTORY)
  writeStorage(HISTORY_KEY, JSON.stringify(next))
  return next
}

export function clearSearchHistory(): void {
  writeStorage(HISTORY_KEY, null)
}

export const BUILTIN_PRESETS: SavedFilterPreset[] = [
  {
    id: 'builtin:open-tasks',
    label: 'Открытые задачи',
    query: 'статус:открыто',
    scope: 'tasks',
    unreviewed: false,
    unlinkedOnly: false,
    tag: null,
    sort: 'newest',
    builtin: true,
  },
  {
    id: 'builtin:agreements',
    label: 'Договорённости',
    query: 'тип:договор',
    scope: 'all',
    unreviewed: false,
    unlinkedOnly: false,
    tag: null,
    sort: 'newest',
    builtin: true,
  },
  {
    id: 'builtin:unlinked',
    label: 'Без людей и мест',
    query: '',
    scope: 'all',
    unreviewed: false,
    unlinkedOnly: true,
    tag: null,
    sort: 'newest',
    builtin: true,
  },
]

export function getSavedPresets(): SavedFilterPreset[] {
  const raw = readStorage(PRESETS_KEY)
  if (!raw) return []
  try {
    const arr = JSON.parse(raw)
    return Array.isArray(arr)
      ? arr.filter((x): x is SavedFilterPreset =>
          Boolean(x && typeof x.id === 'string' && typeof x.label === 'string'),
        )
      : []
  } catch {
    return []
  }
}

export function saveFilterPreset(preset: Omit<SavedFilterPreset, 'id'>): SavedFilterPreset[] {
  const created: SavedFilterPreset = { ...preset, id: crypto.randomUUID(), builtin: false }
  const next = [created, ...getSavedPresets()].slice(0, 12)
  writeStorage(PRESETS_KEY, JSON.stringify(next))
  return next
}

export function deleteFilterPreset(id: string): SavedFilterPreset[] {
  const next = getSavedPresets().filter((p) => p.id !== id)
  writeStorage(PRESETS_KEY, JSON.stringify(next))
  return next
}
