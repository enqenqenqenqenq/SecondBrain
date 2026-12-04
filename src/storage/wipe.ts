import { db } from './db'

// Полное удаление всего, что человек ввёл: записей, карточек, связей, состояния синхронизации
// и её настроек (подключение к Диску, запомненный ключ, токен). Идентификатор устройства остаётся:
// это не данные человека, и с новым идентификатором устройство представилось бы как ещё одно новое.
// Отменить удаление нельзя, поэтому вызывать его можно только после явного подтверждения.
export const KEPT_SETTINGS = ['deviceId']

export async function deleteAllData(): Promise<void> {
  await db.transaction('rw', db.notes, db.cards, db.links, db.settings, db.syncState, async () => {
    await db.notes.clear()
    await db.cards.clear()
    await db.links.clear()
    await db.syncState.clear()
    const keys = await db.settings.toCollection().primaryKeys()
    const kept = new Set(KEPT_SETTINGS)
    await db.settings.bulkDelete(keys.filter((key) => !kept.has(String(key))))
  })
}
