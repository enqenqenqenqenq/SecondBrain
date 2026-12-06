import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { diagnoseDatabase, repairDatabase } from './dbHealth'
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
})
