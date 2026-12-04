import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from './db'
import { createCard, createNote, deleteAllData, linkNote } from './index'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('удаление всех данных', () => {
  it('очищает записи, карточки, связи и настройки', async () => {
    const note = await createNote('Пили кофе')
    const card = await createCard({ kind: 'person', name: 'Маша' })
    await linkNote(note.id, card.id, 'with')
    await db.settings.put({ key: 'syncConfig', value: { on: true } })
    await db.settings.put({ key: 'syncKey', value: 'key' })
    await db.syncState.put({ key: `note:${note.id}`, syncedRev: 1 })

    await deleteAllData()

    expect(await db.notes.count()).toBe(0)
    expect(await db.cards.count()).toBe(0)
    expect(await db.links.count()).toBe(0)
    expect(await db.syncState.count()).toBe(0)
    expect(await db.settings.get('syncConfig')).toBeUndefined()
    expect(await db.settings.get('syncKey')).toBeUndefined()
  })

  it('идентификатор устройства остаётся', async () => {
    await db.settings.put({ key: 'deviceId', value: 'dev-a' })
    await createNote('Запись')
    await deleteAllData()
    expect(await db.settings.get('deviceId')).toEqual({ key: 'deviceId', value: 'dev-a' })
  })

  it('после удаления можно писать снова', async () => {
    await createNote('Старая запись')
    await deleteAllData()
    const fresh = await createNote('Новая запись')
    expect(fresh.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(await db.notes.count()).toBe(1)
  })
})
