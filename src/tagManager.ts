import { listNotes, updateNote } from './storage'
import type { NoteColor } from './storage'
import { extractTags, isValidNewTag, noteTags } from './tags'
import { NOTE_COLOR_OPTIONS } from './textLinks'

const COLOR_KEY = 'secondbrain:tag-colors:v1'
const memStore = new Map<string, string>()

function readRaw(): string | null {
  try {
    const ls = globalThis.localStorage
    if (ls && typeof ls.getItem === 'function') return ls.getItem(COLOR_KEY)
  } catch {
    // игнорируем ошибки приватного режима
  }
  return memStore.get(COLOR_KEY) ?? null
}

function writeRaw(val: string): void {
  memStore.set(COLOR_KEY, val)
  try {
    const ls = globalThis.localStorage
    if (ls && typeof ls.setItem === 'function') ls.setItem(COLOR_KEY, val)
  } catch {
    // игнорируем ошибки квоты
  }
}

export function getTagColors(): Record<string, NoteColor> {
  const raw = readRaw()
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const validColors = new Set<NoteColor>(NOTE_COLOR_OPTIONS.map((o) => o.value))
    const out: Record<string, NoteColor> = {}
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && validColors.has(v as NoteColor)) {
        out[k.toLowerCase()] = v as NoteColor
      }
    }
    return out
  } catch {
    return {}
  }
}

export function setTagColor(tag: string, color: NoteColor | null): Record<string, NoteColor> {
  const key = tag.trim().replace(/^#+/, '').toLowerCase()
  const current = getTagColors()
  if (!key) return current
  if (color === null) delete current[key]
  else current[key] = color
  writeRaw(JSON.stringify(current))
  return { ...current }
}

export function tagColorHex(
  tag: string,
  colors: Record<string, NoteColor> = getTagColors(),
): string | null {
  const color = colors[tag.toLowerCase()]
  if (!color) return null
  return NOTE_COLOR_OPTIONS.find((o) => o.value === color)?.hex ?? null
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Заменяет #oldTag в тексте на #newTag (или удаляет тег, если newTag пустой)
export function renameTagInText(text: string, oldTag: string, newTag: string): string {
  const cleanOld = oldTag.trim().replace(/^#+/, '').toLowerCase()
  const cleanNew = newTag.trim().replace(/^#+/, '').toLowerCase()
  if (!cleanOld) return text
  const re = new RegExp(`(^|[\\s([{"'«])#${escapeRegExp(cleanOld)}(?![\\p{L}\\p{N}_-])`, 'giu')
  if (!cleanNew) {
    return text.replace(re, '$1').replace(/  +/g, ' ').trim()
  }
  return text.replace(re, `$1#${cleanNew}`)
}

// Переименование или слияние тега во всех живых записях
export async function renameOrMergeTag(oldTag: string, newTag: string): Promise<number> {
  const oldLower = oldTag.trim().replace(/^#+/, '').toLowerCase()
  const newLower = newTag.trim().replace(/^#+/, '').toLowerCase()
  if (!oldLower || !isValidNewTag(newLower) || oldLower === newLower) return 0

  const all = await listNotes()
  let updatedCount = 0
  for (const note of all) {
    if (!noteTags(note).includes(oldLower)) continue
    const nextText = renameTagInText(note.text, oldLower, newLower)
    const hadExplicit = note.tagIds.some((t) => t.toLowerCase() === oldLower)
    const cleanedExplicit = note.tagIds.filter((t) => t.toLowerCase() !== oldLower)
    const nextTagIds = Array.from(
      new Set([...cleanedExplicit, ...(hadExplicit ? [newLower] : []), ...extractTags(nextText)]),
    )
    await updateNote(note.id, {
      ...(nextText !== note.text ? { text: nextText } : {}),
      tagIds: nextTagIds,
    })
    updatedCount++
  }

  const colors = getTagColors()
  if (colors[oldLower]) {
    if (!colors[newLower]) setTagColor(newLower, colors[oldLower])
    setTagColor(oldLower, null)
  }
  return updatedCount
}

// Удаление тега из всех живых записей
export async function deleteTagEverywhere(tag: string): Promise<number> {
  const target = tag.trim().replace(/^#+/, '').toLowerCase()
  if (!target) return 0
  const all = await listNotes()
  let updatedCount = 0
  for (const note of all) {
    if (!noteTags(note).includes(target)) continue
    const nextText = renameTagInText(note.text, target, '') || note.text
    const cleanedExplicit = note.tagIds.filter((t) => t.toLowerCase() !== target)
    const nextTagIds = Array.from(new Set([...cleanedExplicit, ...extractTags(nextText)]))
    await updateNote(note.id, {
      ...(nextText !== note.text ? { text: nextText } : {}),
      tagIds: nextTagIds,
    })
    updatedCount++
  }
  setTagColor(target, null)
  return updatedCount
}
