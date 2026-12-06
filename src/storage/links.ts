import { liveQuery } from 'dexie'
import { bumpClock } from './clock'
import { db, getDeviceId } from './db'
import { idFromKey } from './ids'
import type { Card, EventTime, Link, LinkRole, ListOptions, Note } from './types'

export interface CardOfNote {
  card: Card
  role: LinkRole | null
}

const isRole = (value: unknown): value is LinkRole => value === 'with' || value === 'mentioned'

// Связь записи с карточкой. Для пары запись и карточка живая связь одна: у неё id из хеша пары,
// поэтому повторное связывание обновляет её, а связь, созданная на двух устройствах, не дублируется.
// Роль не указана: у новой связи пусто, у существующей остаётся прежняя. Роль null сбрасывает её.
export async function linkNote(
  noteId: string,
  cardId: string,
  role?: LinkRole | null,
): Promise<Link> {
  if (role !== undefined && role !== null && !isRole(role))
    throw new Error('Неизвестная роль связи')
  const id = await idFromKey(`link:note:${noteId}:${cardId}`)
  const deviceId = await getDeviceId()
  return db.transaction('rw', db.notes, db.cards, db.links, async () => {
    const note = await db.notes.get(noteId)
    if (!note || note.deletedAt !== null) throw new Error('Запись не найдена')
    const card = await db.cards.get(cardId)
    if (!card || card.deletedAt !== null) throw new Error('Карточка не найдена')
    if (card.kind === 'place' && role) throw new Error('Роль бывает только у связи с человеком')

    const now = Date.now()
    const existing = await db.links.get(id)
    if (!existing) {
      const link: Link = {
        id,
        ownerType: 'note',
        ownerId: noteId,
        cardId,
        role: role ?? null,
        createdAt: now,
        updatedAt: now,
        rev: 1,
        clock: bumpClock(undefined, deviceId),
        deviceId,
        deletedAt: null,
      }
      await db.links.add(link)
      return link
    }
    const nextRole =
      role === undefined && existing.deletedAt === null ? existing.role : (role ?? null)
    if (existing.deletedAt === null && nextRole === existing.role) return existing
    const link: Link = {
      ...existing,
      role: nextRole,
      deletedAt: null,
      updatedAt: now,
      rev: existing.rev + 1,
      clock: bumpClock(existing.clock, deviceId),
      deviceId,
    }
    await db.links.put(link)
    return link
  })
}

// Убирает связь. Запись и карточка остаются
export async function unlinkNote(noteId: string, cardId: string): Promise<boolean> {
  const id = await idFromKey(`link:note:${noteId}:${cardId}`)
  const deviceId = await getDeviceId()
  return db.transaction('rw', db.links, async () => {
    const existing = await db.links.get(id)
    if (!existing || existing.deletedAt !== null) return false
    const at = Date.now()
    await db.links.put({
      ...existing,
      deletedAt: at,
      updatedAt: at,
      rev: existing.rev + 1,
      clock: bumpClock(existing.clock, deviceId),
      deviceId,
    })
    return true
  })
}

// Карточки записи в порядке связывания. Удалённые карточки не показываются
export async function listCardsOfNote(noteId: string): Promise<CardOfNote[]> {
  const links = (await db.links.where('[ownerType+ownerId]').equals(['note', noteId]).toArray())
    .filter((l) => l.deletedAt === null)
    .sort((a, b) => a.createdAt - b.createdAt)
  const cards = await db.cards.bulkGet(links.map((l) => l.cardId))
  const result: CardOfNote[] = []
  links.forEach((link, i) => {
    const card = cards[i]
    if (card && card.deletedAt === null) result.push({ card, role: link.role })
  })
  return result
}

export interface CardFeedEntry {
  note: Note
  role: LinkRole | null
}

// Лента карточки: все живые записи, связанные с ней, в порядке общей ленты (от новых к старым по времени
// события, при равенстве по времени сохранения). Роль берётся из связи.
export async function listCardFeed(cardId: string): Promise<CardFeedEntry[]> {
  const links = await db.links
    .where('cardId')
    .equals(cardId)
    .filter((l) => l.deletedAt === null && l.ownerType === 'note')
    .toArray()
  const found = await db.notes.bulkGet(links.map((l) => l.ownerId))
  const entries: CardFeedEntry[] = []
  links.forEach((link, i) => {
    const note = found[i]
    if (note && note.deletedAt === null) entries.push({ note, role: link.role })
  })
  return entries.sort((a, b) =>
    a.note.event.from === b.note.event.from
      ? b.note.createdAt - a.note.createdAt
      : a.note.event.from < b.note.event.from
        ? 1
        : -1,
  )
}

// Записи карточки в порядке ленты
export async function listNotesOfCard(
  cardId: string,
  { limit, offset }: ListOptions = {},
): Promise<Note[]> {
  const notes = (await listCardFeed(cardId)).map((e) => e.note)
  const start = offset ?? 0
  return notes.slice(start, limit === undefined ? undefined : start + limit)
}

export async function countNotesOfCard(cardId: string): Promise<number> {
  return (await listNotesOfCard(cardId)).length
}

export function watchCardsOfNote(
  noteId: string,
  onChange: (cards: CardOfNote[]) => void,
  onError?: (error: unknown) => void,
): () => void {
  const subscription = liveQuery(() => listCardsOfNote(noteId)).subscribe({
    next: onChange,
    error: onError,
  })
  return () => subscription.unsubscribe()
}

export function watchCardFeed(
  cardId: string,
  onChange: (feed: CardFeedEntry[]) => void,
  onError?: (error: unknown) => void,
): () => void {
  const subscription = liveQuery(() => listCardFeed(cardId)).subscribe({
    next: onChange,
    error: onError,
  })
  return () => subscription.unsubscribe()
}

export interface CardStats {
  count: number // сколько живых записей связано с карточкой
  last: EventTime | null // время самой свежей из них
  withCount: number // сколько записей с ролью «был со мной»
  lastWith: EventTime | null // время самой свежей записи с ролью «был со мной»
}

// Сколько записей у каждой карточки и когда была последняя. Для списка досье.
export async function cardStats(): Promise<Map<string, CardStats>> {
  const links = await db.links
    .filter((l) => l.deletedAt === null && l.ownerType === 'note')
    .toArray()
  const ids = [...new Set(links.map((l) => l.ownerId))]
  const notes = new Map<string, Note>()
  ;(await db.notes.bulkGet(ids)).forEach((n) => {
    if (n && n.deletedAt === null) notes.set(n.id, n)
  })
  const newer = (a: Note, b: Note) =>
    a.event.from === b.event.from ? a.createdAt > b.createdAt : a.event.from > b.event.from
  const best = new Map<string, Note>()
  const bestWith = new Map<string, Note>()
  const stats = new Map<string, CardStats>()
  for (const link of links) {
    const note = notes.get(link.ownerId)
    if (!note) continue
    const entry = stats.get(link.cardId) ?? { count: 0, last: null, withCount: 0, lastWith: null }
    entry.count++
    const current = best.get(link.cardId)
    if (!current || newer(note, current)) {
      best.set(link.cardId, note)
      entry.last = note.event
    }
    if (link.role === 'with') {
      entry.withCount++
      const currentWith = bestWith.get(link.cardId)
      if (!currentWith || newer(note, currentWith)) {
        bestWith.set(link.cardId, note)
        entry.lastWith = note.event
      }
    }
    stats.set(link.cardId, entry)
  }
  return stats
}

export interface RelatedCard {
  card: Card
  count: number // сколько общих живых записей с исходной карточкой
  lastEvent: EventTime // время самой свежей общей записи
}

const byName = new Intl.Collator('ru').compare

// Карточки людей и мест, которые встречаются в одних и тех же записях с cardId (без ИИ, по таблице связей)
export async function listRelatedCards(cardId: string): Promise<RelatedCard[]> {
  const ownLinks = await db.links
    .where('cardId')
    .equals(cardId)
    .filter((l) => l.deletedAt === null && l.ownerType === 'note')
    .toArray()
  if (ownLinks.length === 0) return []

  const noteIds = [...new Set(ownLinks.map((l) => l.ownerId))]
  const liveNotes = new Map<string, Note>()
  ;(await db.notes.bulkGet(noteIds)).forEach((n) => {
    if (n && n.deletedAt === null) liveNotes.set(n.id, n)
  })
  const liveNoteIds = [...liveNotes.keys()]
  if (liveNoteIds.length === 0) return []

  const siblingLinks = await db.links
    .where('[ownerType+ownerId]')
    .anyOf(liveNoteIds.map((nid) => ['note', nid]))
    .filter((l) => l.deletedAt === null && l.cardId !== cardId)
    .toArray()
  if (siblingLinks.length === 0) return []

  const grouped = new Map<string, { noteIds: Set<string>; lastNote: Note }>()
  const newer = (a: Note, b: Note) =>
    a.event.from === b.event.from ? a.createdAt > b.createdAt : a.event.from > b.event.from

  for (const link of siblingLinks) {
    const note = liveNotes.get(link.ownerId)
    if (!note) continue
    const bucket = grouped.get(link.cardId)
    if (!bucket) {
      grouped.set(link.cardId, { noteIds: new Set([note.id]), lastNote: note })
    } else {
      bucket.noteIds.add(note.id)
      if (newer(note, bucket.lastNote)) bucket.lastNote = note
    }
  }

  const otherIds = [...grouped.keys()]
  const otherCards = await db.cards.bulkGet(otherIds)
  const result: RelatedCard[] = []
  otherIds.forEach((otherId, i) => {
    const card = otherCards[i]
    const bucket = grouped.get(otherId)
    if (card && card.deletedAt === null && bucket) {
      result.push({ card, count: bucket.noteIds.size, lastEvent: bucket.lastNote.event })
    }
  })

  return result.sort((a, b) => b.count - a.count || byName(a.card.name, b.card.name))
}

export function watchRelatedCards(
  cardId: string,
  onChange: (cards: RelatedCard[]) => void,
  onError?: (error: unknown) => void,
): () => void {
  const subscription = liveQuery(() => listRelatedCards(cardId)).subscribe({
    next: onChange,
    error: onError,
  })
  return () => subscription.unsubscribe()
}

export function watchCardStats(
  onChange: (stats: Map<string, CardStats>) => void,
  onError?: (error: unknown) => void,
): () => void {
  const subscription = liveQuery(() => cardStats()).subscribe({ next: onChange, error: onError })
  return () => subscription.unsubscribe()
}

export function watchNotesOfCard(
  cardId: string,
  onChange: (notes: Note[]) => void,
  onError?: (error: unknown) => void,
): () => void {
  const subscription = liveQuery(() => listNotesOfCard(cardId)).subscribe({
    next: onChange,
    error: onError,
  })
  return () => subscription.unsubscribe()
}

// Все привязанные карточки для каждой живой записи. Для информативных строк ленты.
export async function listAllNoteCards(): Promise<Map<string, CardOfNote[]>> {
  const links = (
    await db.links.filter((l) => l.deletedAt === null && l.ownerType === 'note').toArray()
  ).sort((a, b) => a.createdAt - b.createdAt)
  const cardIds = [...new Set(links.map((l) => l.cardId))]
  const cards = new Map<string, Card>()
  ;(await db.cards.bulkGet(cardIds)).forEach((c) => {
    if (c && c.deletedAt === null) cards.set(c.id, c)
  })
  const result = new Map<string, CardOfNote[]>()
  for (const link of links) {
    const card = cards.get(link.cardId)
    if (!card) continue
    const list = result.get(link.ownerId)
    if (list) list.push({ card, role: link.role })
    else result.set(link.ownerId, [{ card, role: link.role }])
  }
  return result
}

export function watchAllNoteCards(
  onChange: (map: Map<string, CardOfNote[]>) => void,
  onError?: (error: unknown) => void,
): () => void {
  const subscription = liveQuery(() => listAllNoteCards()).subscribe({
    next: onChange,
    error: onError,
  })
  return () => subscription.unsubscribe()
}

export function watchAllNoteLinks(
  onChange: (links: Link[]) => void,
  onError?: (error: unknown) => void,
): () => void {
  const subscription = liveQuery(() =>
    db.links.filter((l) => l.deletedAt === null && l.ownerType === 'note').toArray(),
  ).subscribe({
    next: onChange,
    error: onError,
  })
  return () => subscription.unsubscribe()
}
