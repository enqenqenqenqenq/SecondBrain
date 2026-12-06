export interface NoteRevision {
  id: string
  text: string
  title?: string
  savedAt: number
}

const HISTORY_KEY = 'secondbrain:note-history:v1'
const MAX_REVISIONS_PER_NOTE = 10
const MAX_NOTE_KEYS = 200
const memFallback = new Map<string, string>()

type HistoryMap = Record<string, NoteRevision[]>

function readRaw(): string | null {
  try {
    const ls = globalThis.localStorage
    if (ls && typeof ls.getItem === 'function') return ls.getItem(HISTORY_KEY)
  } catch {
    // игнорируем ошибки приватного режима
  }
  return memFallback.get(HISTORY_KEY) ?? null
}

function writeRaw(value: string): void {
  memFallback.set(HISTORY_KEY, value)
  try {
    const ls = globalThis.localStorage
    if (ls && typeof ls.setItem === 'function') ls.setItem(HISTORY_KEY, value)
  } catch {
    // игнорируем ошибки квоты / приватного режима
  }
}

function loadMap(): HistoryMap {
  const raw = readRaw()
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: HistoryMap = {}
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(v)) continue
      const valid = v.filter(
        (item): item is NoteRevision =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as NoteRevision).id === 'string' &&
          typeof (item as NoteRevision).text === 'string' &&
          typeof (item as NoteRevision).savedAt === 'number',
      )
      if (valid.length > 0) out[k] = valid.slice(0, MAX_REVISIONS_PER_NOTE)
    }
    return out
  } catch {
    return {}
  }
}

function saveMap(map: HistoryMap): void {
  const entries = Object.entries(map)
  if (entries.length > MAX_NOTE_KEYS) {
    entries.sort((a, b) => (b[1][0]?.savedAt ?? 0) - (a[1][0]?.savedAt ?? 0))
    map = Object.fromEntries(entries.slice(0, MAX_NOTE_KEYS))
  }
  writeRaw(JSON.stringify(map))
}

export function getNoteRevisions(noteId: string): NoteRevision[] {
  return loadMap()[noteId] ?? []
}

// Сохраняет предыдущую версию текста перед правкой, если она отличается от последней записанной
export function recordNoteRevision(
  noteId: string,
  snapshot: { text: string; title?: string; savedAt?: number },
): NoteRevision[] {
  const text = snapshot.text.trim()
  if (!text) return getNoteRevisions(noteId)
  const title = snapshot.title?.trim() || undefined
  const map = loadMap()
  const existing = map[noteId] ?? []
  const latest = existing[0]
  if (latest && latest.text === text && (latest.title ?? undefined) === title) {
    return existing
  }
  const entry: NoteRevision = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    text,
    ...(title ? { title } : {}),
    savedAt: snapshot.savedAt ?? Date.now(),
  }
  const next = [entry, ...existing].slice(0, MAX_REVISIONS_PER_NOTE)
  map[noteId] = next
  saveMap(map)
  return next
}

export function clearNoteRevisions(noteId: string): void {
  const map = loadMap()
  if (!(noteId in map)) return
  delete map[noteId]
  saveMap(map)
}
