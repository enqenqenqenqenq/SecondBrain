import { bumpClock } from './clock'
import { db, getDeviceId } from './db'
import { isValidEvent } from './fuzzyTime'
import { eventAt } from './time'

export interface DbHealthReport {
  notesCount: number
  cardsCount: number
  linksCount: number
  orphanLinks: number
  duplicateLinks: number
  invalidEvents: number
  emptyCardNames: number
  oldTombstones: number
  totalIssues: number
}

export interface DbRepairResult {
  fixedOrphanLinks: number
  fixedDuplicateLinks: number
  fixedInvalidEvents: number
  fixedCardNames: number
  totalFixed: number
}

const NINETY_DAYS_MS = 90 * 24 * 60 * 60_000

// Проверяет согласованность локальной базы IndexedDB без изменений
export async function diagnoseDatabase(now = Date.now()): Promise<DbHealthReport> {
  const [notes, cards, links] = await Promise.all([
    db.notes.toArray(),
    db.cards.toArray(),
    db.links.toArray(),
  ])

  const liveNotes = new Set<string>()
  const liveCards = new Set<string>()
  let invalidEvents = 0
  let emptyCardNames = 0
  let oldTombstones = 0

  for (const n of notes) {
    if (n.deletedAt !== null) {
      if (now - n.deletedAt > NINETY_DAYS_MS) oldTombstones++
      continue
    }
    liveNotes.add(n.id)
    if (!isValidEvent(n.event)) invalidEvents++
  }

  for (const c of cards) {
    if (c.deletedAt !== null) {
      if (now - c.deletedAt > NINETY_DAYS_MS) oldTombstones++
      continue
    }
    liveCards.add(c.id)
    if (!c.name.trim()) emptyCardNames++
  }

  let orphanLinks = 0
  let duplicateLinks = 0
  const seenPairs = new Set<string>()

  for (const l of links) {
    if (l.deletedAt !== null) {
      if (now - l.deletedAt > NINETY_DAYS_MS) oldTombstones++
      continue
    }
    const ownerAlive = l.ownerType === 'note' ? liveNotes.has(l.ownerId) : liveCards.has(l.ownerId)
    if (!ownerAlive || !liveCards.has(l.cardId)) {
      orphanLinks++
      continue
    }
    const pairKey = `${l.ownerType}:${l.ownerId}:${l.cardId}`
    if (seenPairs.has(pairKey)) duplicateLinks++
    else seenPairs.add(pairKey)
  }

  const totalIssues = orphanLinks + duplicateLinks + invalidEvents + emptyCardNames
  return {
    notesCount: liveNotes.size,
    cardsCount: liveCards.size,
    linksCount: seenPairs.size + orphanLinks + duplicateLinks,
    orphanLinks,
    duplicateLinks,
    invalidEvents,
    emptyCardNames,
    oldTombstones,
    totalIssues,
  }
}

// Безопасно чинит найденные проблемы целостности с повышением ревизий для синхронизации
export async function repairDatabase(): Promise<DbRepairResult> {
  const deviceId = await getDeviceId()
  const now = Date.now()
  let fixedOrphanLinks = 0
  let fixedDuplicateLinks = 0
  let fixedInvalidEvents = 0
  let fixedCardNames = 0

  await db.transaction('rw', db.notes, db.cards, db.links, async () => {
    const [notes, cards, links] = await Promise.all([
      db.notes.toArray(),
      db.cards.toArray(),
      db.links.toArray(),
    ])

    const liveNotes = new Set<string>()
    const liveCards = new Set<string>()

    for (const n of notes) {
      if (n.deletedAt !== null) continue
      liveNotes.add(n.id)
      if (!isValidEvent(n.event)) {
        await db.notes.put({
          ...n,
          event: eventAt(new Date(n.createdAt || now)),
          updatedAt: now,
          rev: n.rev + 1,
          clock: bumpClock(n.clock, deviceId),
          deviceId,
        })
        fixedInvalidEvents++
      }
    }

    for (const c of cards) {
      if (c.deletedAt !== null) continue
      liveCards.add(c.id)
      if (!c.name.trim()) {
        await db.cards.put({
          ...c,
          name: 'Без имени',
          updatedAt: now,
          rev: c.rev + 1,
          clock: bumpClock(c.clock, deviceId),
          deviceId,
        })
        fixedCardNames++
      }
    }

    const seenPairs = new Set<string>()
    for (const l of links) {
      if (l.deletedAt !== null) continue
      const ownerAlive =
        l.ownerType === 'note' ? liveNotes.has(l.ownerId) : liveCards.has(l.ownerId)
      const pairKey = `${l.ownerType}:${l.ownerId}:${l.cardId}`
      if (!ownerAlive || !liveCards.has(l.cardId)) {
        await db.links.put({
          ...l,
          deletedAt: now,
          updatedAt: now,
          rev: l.rev + 1,
          clock: bumpClock(l.clock, deviceId),
          deviceId,
        })
        fixedOrphanLinks++
      } else if (seenPairs.has(pairKey)) {
        await db.links.put({
          ...l,
          deletedAt: now,
          updatedAt: now,
          rev: l.rev + 1,
          clock: bumpClock(l.clock, deviceId),
          deviceId,
        })
        fixedDuplicateLinks++
      } else {
        seenPairs.add(pairKey)
      }
    }
  })

  return {
    fixedOrphanLinks,
    fixedDuplicateLinks,
    fixedInvalidEvents,
    fixedCardNames,
    totalFixed: fixedOrphanLinks + fixedDuplicateLinks + fixedInvalidEvents + fixedCardNames,
  }
}

export interface TombstonePurgeResult {
  notes: number
  cards: number
  links: number
  total: number
}

// Физически удаляет устаревшие маркеры удаления (старше maxAgeDays), чтобы БД и снимки не пухли
export async function purgeOldTombstones(
  now = Date.now(),
  maxAgeDays = 90,
): Promise<TombstonePurgeResult> {
  const cutoff = now - maxAgeDays * 24 * 60 * 60_000
  let notesCount = 0
  let cardsCount = 0
  let linksCount = 0

  await db.transaction('rw', db.notes, db.cards, db.links, async () => {
    const [oldNotes, oldCards, oldLinks] = await Promise.all([
      db.notes.filter((n) => n.deletedAt !== null && n.deletedAt < cutoff).toArray(),
      db.cards.filter((c) => c.deletedAt !== null && c.deletedAt < cutoff).toArray(),
      db.links.filter((l) => l.deletedAt !== null && l.deletedAt < cutoff).toArray(),
    ])
    notesCount = oldNotes.length
    cardsCount = oldCards.length
    linksCount = oldLinks.length
    if (notesCount > 0) await db.notes.bulkDelete(oldNotes.map((n) => n.id))
    if (cardsCount > 0) await db.cards.bulkDelete(oldCards.map((c) => c.id))
    if (linksCount > 0) await db.links.bulkDelete(oldLinks.map((l) => l.id))
  })

  return {
    notes: notesCount,
    cards: cardsCount,
    links: linksCount,
    total: notesCount + cardsCount + linksCount,
  }
}
