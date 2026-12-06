import { liveQuery } from 'dexie'
import { bumpClock } from './clock'
import { db, getDeviceId } from './db'
import { advanceRepeatEvent, isValidEvent } from './fuzzyTime'
import { eventAt } from './time'
import { extractTags, USER_TAG_IGNORED } from '../tags'
import type {
  ChecklistItem,
  ListOptions,
  Note,
  NoteAttachment,
  NoteColor,
  NoteKind,
  NotePatch,
  NotePriority,
  RepeatRule,
} from './types'

function cleanText(text: string): string {
  const value = text.trim()
  if (!value) throw new Error('Текст записи не может быть пустым')
  return value
}

export interface CreateNoteOptions {
  title?: string
  kind?: NoteKind
  doneAt?: number | null
  checklist?: ChecklistItem[]
  repeat?: RepeatRule | null
  remindMinutes?: number | null
  pinned?: boolean
  priority?: NotePriority
  color?: NoteColor | null
  attachments?: NoteAttachment[]
  tagIds?: string[]
  markReviewed?: boolean
}

export async function createNote(
  text: string,
  event?: Note['event'],
  options?: CreateNoteOptions,
): Promise<Note> {
  const value = cleanText(text)
  if (event && !isValidEvent(event)) throw new Error('Некорректное время события')
  const now = Date.now()
  const deviceId = await getDeviceId()
  const title = options?.title?.trim()
  const kind = options?.kind && options.kind !== 'note' ? options.kind : undefined
  const checklist = options?.checklist?.filter((item) => item.text.trim() !== '')
  const attachments = options?.attachments?.filter((a) => Boolean(a.dataUrl))
  const note: Note = {
    id: crypto.randomUUID(),
    text: value,
    ...(title ? { title } : {}),
    ...(kind ? { kind } : {}),
    ...(options?.doneAt !== undefined && options.doneAt !== null ? { doneAt: options.doneAt } : {}),
    ...(checklist && checklist.length > 0
      ? { checklist: checklist.map((i) => ({ ...i, text: i.text.trim() })) }
      : {}),
    ...(attachments && attachments.length > 0 ? { attachments } : {}),
    ...(options?.repeat ? { repeat: options.repeat } : {}),
    ...(options?.remindMinutes !== undefined && options.remindMinutes !== null
      ? { remindMinutes: options.remindMinutes }
      : {}),
    ...(options?.pinned ? { pinned: true } : {}),
    ...(options?.priority && options.priority !== 'normal' ? { priority: options.priority } : {}),
    ...(options?.color ? { color: options.color } : {}),
    event: event ?? eventAt(new Date(now)),
    timeIsAuto: event === undefined,
    reviewedAt: options?.markReviewed ? now : null,
    tagIds: Array.from(new Set([...(options?.tagIds ?? []), ...extractTags(value)])),
    createdAt: now,
    updatedAt: now,
    rev: 1,
    clock: bumpClock(undefined, deviceId),
    deviceId,
    deletedAt: null,
  }
  await db.notes.add(note)
  return note
}

export async function getNote(id: string): Promise<Note | undefined> {
  const note = await db.notes.get(id)
  return note && note.deletedAt === null ? note : undefined
}

// Записи от новых к старым: по времени события, при равенстве по времени сохранения
export function listNotes({ limit, offset }: ListOptions = {}): Promise<Note[]> {
  let query = db.notes
    .orderBy('[event.from+createdAt]')
    .reverse()
    .filter((n) => n.deletedAt === null)
  if (offset) query = query.offset(offset)
  if (limit !== undefined) query = query.limit(limit)
  return query.toArray()
}

// Запись ещё не дополнена: людей, места и точное время к ней не добавляли
export const isUnreviewed = (note: Note): boolean => note.reviewedAt === null

export async function countNotes(): Promise<number> {
  return db.notes.filter((n) => n.deletedAt === null).count()
}

// change возвращает null, если менять нечего: правка тогда не записывается и номер не растёт
async function touch(
  id: string,
  change: (n: Note) => Partial<Note> | null,
): Promise<Note | undefined> {
  const deviceId = await getDeviceId()
  return db.transaction('rw', db.notes, async () => {
    const current = await db.notes.get(id)
    if (!current) return undefined
    const patch = change(current)
    if (!patch) return current
    const next: Note = {
      ...current,
      ...patch,
      updatedAt: Date.now(),
      rev: current.rev + 1,
      clock: bumpClock(current.clock, deviceId),
      deviceId,
    }
    await db.notes.put(next)
    return next
  })
}

export async function updateNote(id: string, patch: NotePatch): Promise<Note | undefined> {
  const text = patch.text === undefined ? undefined : cleanText(patch.text)
  if (patch.event && !isValidEvent(patch.event)) throw new Error('Некорректное время события')
  const existing = await getNote(id)
  if (!existing) return undefined
  // Пустое изменение не считается правкой: лишний номер правки только засорил бы синхронизацию
  if (Object.values(patch).every((value) => value === undefined)) return existing
  const trimmedTitle = patch.title === undefined ? undefined : patch.title.trim()
  const autoTags =
    text !== undefined && patch.tagIds === undefined
      ? [
          ...(existing.tagIds.includes(USER_TAG_IGNORED) ? [USER_TAG_IGNORED] : []),
          ...extractTags(text),
        ]
      : undefined
  return touch(id, () => ({
    ...(text !== undefined && { text }),
    ...(trimmedTitle !== undefined && { title: trimmedTitle || undefined }),
    ...(patch.kind !== undefined && { kind: patch.kind === 'note' ? undefined : patch.kind }),
    ...(patch.doneAt !== undefined && { doneAt: patch.doneAt }),
    ...(patch.repeat !== undefined && { repeat: patch.repeat }),
    ...(patch.remindMinutes !== undefined && { remindMinutes: patch.remindMinutes }),
    ...(patch.pinned !== undefined && { pinned: patch.pinned ? true : undefined }),
    ...(patch.priority !== undefined && {
      priority: patch.priority === 'normal' ? undefined : patch.priority,
    }),
    ...(patch.color !== undefined && { color: patch.color }),
    ...(patch.archivedAt !== undefined && { archivedAt: patch.archivedAt }),
    ...(patch.checklist !== undefined && {
      checklist: patch.checklist
        .filter((item) => item.text.trim() !== '')
        .map((item) => ({ ...item, text: item.text.trim() })),
    }),
    ...(patch.attachments !== undefined && {
      attachments: patch.attachments.length > 0 ? patch.attachments : undefined,
    }),
    ...(patch.event !== undefined && { event: patch.event, timeIsAuto: false }),
    ...(patch.tagIds !== undefined
      ? { tagIds: patch.tagIds }
      : autoTags
        ? { tagIds: autoTags }
        : {}),
    ...(patch.reviewedAt !== undefined && { reviewedAt: patch.reviewedAt }),
    ...(patch.conflictOf !== undefined && { conflictOf: patch.conflictOf }),
  }))
}

// Переключить статус выполнения задачи или договорённости в один тап (и создать повтор, если задан)
export async function toggleNoteDone(id: string): Promise<Note | undefined> {
  const deviceId = await getDeviceId()
  return db.transaction('rw', db.notes, async () => {
    const current = await db.notes.get(id)
    if (!current || current.deletedAt !== null) return undefined
    const markingDone = typeof current.doneAt !== 'number'
    const now = Date.now()
    const next: Note = {
      ...current,
      doneAt: markingDone ? now : null,
      updatedAt: now,
      rev: current.rev + 1,
      clock: bumpClock(current.clock, deviceId),
      deviceId,
    }
    await db.notes.put(next)
    if (markingDone && current.repeat) {
      const nextEvent = advanceRepeatEvent(current.event, current.repeat)
      // Если отметить, снять и снова отметить, повтор уже создан: второй копии не нужно
      const alreadySpawned = await db.notes
        .filter(
          (n) =>
            n.deletedAt === null &&
            n.id !== current.id &&
            n.repeat === current.repeat &&
            n.text === current.text &&
            n.event.from === nextEvent.from,
        )
        .first()
      if (alreadySpawned) return next
      const resetChecklist = current.checklist?.map((c) => ({ ...c, done: false }))
      const recurring: Note = {
        id: crypto.randomUUID(),
        text: current.text,
        ...(current.title ? { title: current.title } : {}),
        ...(current.kind ? { kind: current.kind } : {}),
        ...(resetChecklist && resetChecklist.length > 0 ? { checklist: resetChecklist } : {}),
        repeat: current.repeat,
        ...(current.remindMinutes !== undefined && current.remindMinutes !== null
          ? { remindMinutes: current.remindMinutes }
          : {}),
        ...(current.priority ? { priority: current.priority } : {}),
        ...(current.color ? { color: current.color } : {}),
        event: nextEvent,
        timeIsAuto: false,
        reviewedAt: current.reviewedAt !== null ? now : null,
        tagIds: current.tagIds,
        createdAt: now,
        updatedAt: now,
        rev: 1,
        clock: bumpClock(undefined, deviceId),
        deviceId,
        deletedAt: null,
      }
      await db.notes.add(recurring)
    }
    return next
  })
}

// Переключить отдельный пункт чек-листа внутри записи
export async function toggleChecklistItem(id: string, itemId: string): Promise<Note | undefined> {
  const note = await touch(id, (n) => {
    if (n.deletedAt !== null || !n.checklist || n.checklist.length === 0) return null
    let changed = false
    const next = n.checklist.map((item) => {
      if (item.id !== itemId) return item
      changed = true
      return { ...item, done: !item.done }
    })
    return changed ? { checklist: next } : null
  })
  return note && note.deletedAt === null ? note : undefined
}

// Отметка «дополнено»: запись уходит из неразобранных и остаётся в ленте. Повторная отметка ничего не меняет.
// Возвращает запись, а если её нет или она удалена, undefined.
export async function markReviewed(id: string): Promise<Note | undefined> {
  const note = await touch(id, (n) =>
    n.deletedAt !== null || n.reviewedAt !== null ? null : { reviewedAt: Date.now() },
  )
  return note && note.deletedAt === null ? note : undefined
}

// Снять отметку: запись снова неразобранная
export async function unmarkReviewed(id: string): Promise<Note | undefined> {
  const note = await touch(id, (n) =>
    n.deletedAt !== null || n.reviewedAt === null ? null : { reviewedAt: null },
  )
  return note && note.deletedAt === null ? note : undefined
}

// Мягкое удаление: запись остаётся в базе, чтобы другое устройство узнало об удалении
export async function deleteNote(id: string): Promise<boolean> {
  const existing = await getNote(id)
  if (!existing) return false
  await touch(id, () => ({ deletedAt: Date.now() }))
  return true
}

// Отмена удаления
export async function restoreNote(id: string): Promise<boolean> {
  const current = await db.notes.get(id)
  if (!current || current.deletedAt === null) return false
  await touch(id, () => ({ deletedAt: null }))
  return true
}

export const TRASH_RETENTION_DAYS = 30
const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 86_400_000

// Убрать запись в архив (скрыта из основной ленты и планов, но не удалена)
export async function archiveNote(id: string): Promise<Note | undefined> {
  const note = await touch(id, (n) =>
    n.deletedAt !== null || typeof n.archivedAt === 'number' ? null : { archivedAt: Date.now() },
  )
  return note && note.deletedAt === null ? note : undefined
}

// Вернуть запись из архива в основную ленту
export async function unarchiveNote(id: string): Promise<Note | undefined> {
  const note = await touch(id, (n) =>
    n.deletedAt !== null || typeof n.archivedAt !== 'number' ? null : { archivedAt: null },
  )
  return note && note.deletedAt === null ? note : undefined
}

// Удалённые записи за последние 30 дней для раздела «Корзина»
export async function listDeletedNotes(now: number = Date.now()): Promise<Note[]> {
  const deleted = await db.notes
    .filter((n) => n.deletedAt !== null && now - n.deletedAt <= TRASH_RETENTION_MS)
    .toArray()
  deleted.sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0))
  return deleted
}

export function watchDeletedNotes(
  onChange: (notes: Note[]) => void,
  onError?: (error: unknown) => void,
): () => void {
  const subscription = liveQuery(() => listDeletedNotes()).subscribe({
    next: onChange,
    error: onError,
  })
  return () => subscription.unsubscribe()
}

// Окончательное удаление одной записи из Корзины и её связей
export async function permanentlyDeleteNote(id: string): Promise<boolean> {
  return db.transaction('rw', db.notes, db.links, async () => {
    const current = await db.notes.get(id)
    if (!current || current.deletedAt === null) return false
    await db.notes.delete(id)
    const noteLinks = await db.links.where('[ownerType+ownerId]').equals(['note', id]).toArray()
    if (noteLinks.length > 0) await db.links.bulkDelete(noteLinks.map((l) => l.id))
    return true
  })
}

// Очистить всю Корзину (окончательно удалить все мягко удалённые записи и их связи)
export async function emptyTrash(): Promise<number> {
  return db.transaction('rw', db.notes, db.links, async () => {
    const deleted = await db.notes.filter((n) => n.deletedAt !== null).toArray()
    if (deleted.length === 0) return 0
    const ids = deleted.map((n) => n.id)
    const idSet = new Set(ids)
    await db.notes.bulkDelete(ids)
    const links = await db.links
      .filter((l) => l.ownerType === 'note' && idSet.has(l.ownerId))
      .toArray()
    if (links.length > 0) await db.links.bulkDelete(links.map((l) => l.id))
    return ids.length
  })
}

// Следит за записями: сообщает полный список сразу и после каждого изменения, в том числе из другой вкладки
export function watchNotes(
  onChange: (notes: Note[]) => void,
  onError?: (error: unknown) => void,
): () => void {
  const subscription = liveQuery(() => listNotes()).subscribe({ next: onChange, error: onError })
  return () => subscription.unsubscribe()
}

// Следит за одной записью: сообщает её сразу и после каждого изменения, пусто если записи нет или она удалена
export function watchNote(
  id: string,
  onChange: (note: Note | undefined) => void,
  onError?: (error: unknown) => void,
): () => void {
  const subscription = liveQuery(() => getNote(id)).subscribe({ next: onChange, error: onError })
  return () => subscription.unsubscribe()
}
