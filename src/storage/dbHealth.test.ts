import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { diagnoseDatabase, repairDatabase, purgeOldTombstones } from './dbHealth'
import { dayEvent } from './fuzzyTime'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('диагностика и починка целостности БД', () => {
  it('находит и чинит битые связи, пустые имена карточек и некорректные даты', async () => {
    await db.cards.add({
      id: 'c-empty',
      kind: 'person',
      name: '   ',
      aliases: [],
      description: '',
      birthday: null,
      facts: [],
      address: '',
      mergedInto: null,
      createdAt: 1000,
      updatedAt: 1000,
      rev: 1,
      deviceId: 'd',
      deletedAt: null,
    })
    await db.notes.add({
      id: 'n-bad',
      text: 'Сломанная дата',
      event: { precision: 'day', from: 'bad', to: 'bad' },
      timeIsAuto: false,
      reviewedAt: null,
      tagIds: [],
      createdAt: 1000,
      updatedAt: 1000,
      rev: 1,
      deviceId: 'd',
      deletedAt: null,
    })
    await db.notes.add({
      id: 'n-ok',
      text: 'Нормальная',
      event: dayEvent(2026, 12, 6),
      timeIsAuto: false,
      reviewedAt: null,
      tagIds: [],
      createdAt: 1000,
      updatedAt: 1000,
      rev: 1,
      deviceId: 'd',
      deletedAt: null,
    })
    await db.links.add({
      id: 'l-orphan',
      ownerType: 'note',
      ownerId: 'missing-note',
      cardId: 'c-empty',
      role: null,
      createdAt: 1000,
      updatedAt: 1000,
      rev: 1,
      deviceId: 'd',
      deletedAt: null,
    })

    const before = await diagnoseDatabase()
    expect(before.orphanLinks).toBe(1)
    expect(before.invalidEvents).toBe(1)
    expect(before.emptyCardNames).toBe(1)
    expect(before.totalIssues).toBe(3)

    const repaired = await repairDatabase()
    expect(repaired.totalFixed).toBe(3)

    const after = await diagnoseDatabase()
    expect(after.totalIssues).toBe(0)
    expect((await db.cards.get('c-empty'))?.name).toBe('Без имени')
    expect((await db.links.get('l-orphan'))?.deletedAt).not.toBeNull()
  })

  it('удаляет только старые маркеры удаления (>90 дней) и сохраняет недавние и живые', async () => {
    const now = 200 * 24 * 60 * 60_000
    const oldDeletedAt = now - 100 * 24 * 60 * 60_000
    const recentDeletedAt = now - 10 * 24 * 60 * 60_000

    await db.notes.bulkAdd([
      {
        id: 'n-old-del',
        text: 'Старое удаление',
        event: dayEvent(2025, 1, 1),
        timeIsAuto: false,
        reviewedAt: null,
        tagIds: [],
        createdAt: 1000,
        updatedAt: oldDeletedAt,
        rev: 2,
        deviceId: 'd',
        deletedAt: oldDeletedAt,
      },
      {
        id: 'n-recent-del',
        text: 'Свежее удаление',
        event: dayEvent(2026, 11, 1),
        timeIsAuto: false,
        reviewedAt: null,
        tagIds: [],
        createdAt: 1000,
        updatedAt: recentDeletedAt,
        rev: 2,
        deviceId: 'd',
        deletedAt: recentDeletedAt,
      },
      {
        id: 'n-live',
        text: 'Живая',
        event: dayEvent(2026, 12, 1),
        timeIsAuto: false,
        reviewedAt: null,
        tagIds: [],
        createdAt: 1000,
        updatedAt: now,
        rev: 1,
        deviceId: 'd',
        deletedAt: null,
      },
    ])

    expect((await diagnoseDatabase(now)).oldTombstones).toBe(1)
    const purged = await purgeOldTombstones(now, 90)
    expect(purged.notes).toBe(1)
    expect(purged.total).toBe(1)
    expect(await db.notes.get('n-old-del')).toBeUndefined()
    expect(await db.notes.get('n-recent-del')).toBeDefined()
    expect(await db.notes.get('n-live')).toBeDefined()
  })
})
