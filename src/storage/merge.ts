import { bumpClock, compareClocks, mergeClocks } from './clock'
import { idFromKey } from './ids'
import type { Clock } from './clock'
import type { Note } from './types'

// Разбор расхождений между этим устройством и тем, что пришло с другого. Чистые функции без базы:
// движок синхронизации вызывает их для каждого пришедшего объекта и сам записывает результат.

// Всё, что нужно для слияния у любого синхронизируемого объекта
export interface Syncable {
  id: string
  createdAt: number
  updatedAt: number
  rev: number
  clock?: Clock
  deviceId: string
  deletedAt: number | null
}

export type MergeResult<T> =
  // Пришедшее уже учтено или старее: ничего не делаем
  | { action: 'skip' }
  // Записать пришедшее как есть. Номер правки согласован с Диском, отправлять не нужно
  | { action: 'apply'; object: T }
  // Правили независимо. object это итог (его надо записать и отправить), copy проигравшая версия,
  // если её надо сохранить отдельной записью (тоже отправить)
  | { action: 'conflict'; object: T; copy: T | null }

// Что считается содержимым при сравнении: всё, кроме служебных полей правки. Два удалённых объекта
// одинаковы, что бы в них ни осталось.
export function sameContent(a: Syncable, b: Syncable): boolean {
  if (a.deletedAt !== null && b.deletedAt !== null) return true
  if ((a.deletedAt === null) !== (b.deletedAt === null)) return false
  const comparable = (o: Syncable) => {
    const copy: Record<string, unknown> = { ...o }
    for (const key of ['rev', 'clock', 'updatedAt', 'deviceId']) delete copy[key]
    // Копия, которую уже разобрали (null), и обычная запись (нет поля) одно и то же
    if (copy.conflictOf === null) delete copy.conflictOf
    // Запись отметили дополненной на двух устройствах в разное время: отметка есть у обеих, это одно и то же
    if (typeof copy.reviewedAt === 'number') copy.reviewedAt = true
    if (copy.doneAt === null) delete copy.doneAt
    if (typeof copy.doneAt === 'number') copy.doneAt = true
    if (copy.kind === 'note') delete copy.kind
    if (copy.title === '') delete copy.title
    if (copy.repeat === null) delete copy.repeat
    if (copy.remindMinutes === null) delete copy.remindMinutes
    if (copy.pinned === false) delete copy.pinned
    if (copy.priority === 'normal') delete copy.priority
    if (copy.color === null) delete copy.color
    if (copy.archivedAt === null) delete copy.archivedAt
    if (typeof copy.archivedAt === 'number') copy.archivedAt = true
    if (copy.group === '') delete copy.group
    if (copy.directions === '') delete copy.directions
    if (copy.avatar === '') delete copy.avatar
    if (copy.contactGoalDays === null) delete copy.contactGoalDays
    if (copy.rating === null) delete copy.rating
    if (Array.isArray(copy.giftIdeas) && copy.giftIdeas.length === 0) delete copy.giftIdeas
    if (Array.isArray(copy.checklist) && copy.checklist.length === 0) delete copy.checklist
    return JSON.stringify(sortKeys(copy))
  }
  return comparable(a) === comparable(b)
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
        .map(([k, v]) => [k, sortKeys(v)]),
    )
  }
  return value
}

// Победитель при конфликте. Больше updatedAt, при равенстве больше rev, потом больше deviceId.
// Результат один и тот же на любом устройстве, поэтому устройства выбирают одинаково без переговоров.
export function pickWinner<T extends Syncable>(a: T, b: T): T {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b
  if (a.rev !== b.rev) return a.rev > b.rev ? a : b
  return a.deviceId >= b.deviceId ? a : b
}

// Копия проигравшей версии записи. Идентификатор считается из содержимого проигравшей версии, а все остальные
// поля у копии постоянные. Поэтому любое устройство, в каком бы порядке оно ни получало чужие версии, строит
// одну и ту же копию, и дублей не бывает. Время создания и правки берутся у проигравшей версии: итоги
// конфликта их не меняют, они остаются от настоящей правки.
export const COPY_DEVICE = 'conflict'

export async function conflictCopy(loser: Note): Promise<Note> {
  const content = JSON.stringify(
    sortKeys({
      text: loser.text,
      title: loser.title,
      kind: loser.kind,
      doneAt: loser.doneAt,
      checklist: loser.checklist,
      repeat: loser.repeat,
      remindMinutes: loser.remindMinutes,
      pinned: loser.pinned,
      priority: loser.priority,
      color: loser.color,
      archivedAt: loser.archivedAt,
      event: loser.event,
      timeIsAuto: loser.timeIsAuto,
      tagIds: loser.tagIds,
    }),
  )
  return {
    id: await idFromKey(`conflict:${loser.conflictOf ?? loser.id}:${content}`),
    text: loser.text,
    ...(loser.title ? { title: loser.title } : {}),
    ...(loser.kind ? { kind: loser.kind } : {}),
    ...(loser.doneAt !== undefined ? { doneAt: loser.doneAt } : {}),
    ...(loser.checklist && loser.checklist.length > 0 ? { checklist: loser.checklist } : {}),
    ...(loser.repeat ? { repeat: loser.repeat } : {}),
    ...(loser.remindMinutes !== undefined ? { remindMinutes: loser.remindMinutes } : {}),
    ...(loser.pinned ? { pinned: true } : {}),
    ...(loser.priority && loser.priority !== 'normal' ? { priority: loser.priority } : {}),
    ...(loser.color ? { color: loser.color } : {}),
    ...(loser.archivedAt !== undefined ? { archivedAt: loser.archivedAt } : {}),
    event: loser.event,
    timeIsAuto: loser.timeIsAuto,
    reviewedAt: null,
    tagIds: loser.tagIds,
    createdAt: loser.createdAt,
    updatedAt: loser.updatedAt,
    rev: 1,
    clock: { [COPY_DEVICE]: 1 },
    deviceId: COPY_DEVICE,
    deletedAt: null,
    conflictOf: loser.conflictOf ?? loser.id,
  }
}

// Применяет пришедший объект к местному. own это идентификатор этого устройства. Для записей на конфликте
// создаётся копия проигравшей, для остальных сущностей проигравшая версия не сохраняется (makeCopy не задан).
export async function mergeObject<T extends Syncable>(
  local: T | undefined,
  remote: T,
  own: string,
  makeCopy?: (loser: T) => Promise<T>,
): Promise<MergeResult<T>> {
  if (!local) return { action: 'apply', object: remote }

  const order = compareClocks(remote.clock, local.clock)
  if (order === 'equal' || order === 'before') return { action: 'skip' }
  // Пришедшее включает в себя всё, что было у нас
  if (order === 'after') return { action: 'apply', object: remote }

  // Правили независимо. Если получилось одно и то же, это не конфликт. Два удалённых объекта тоже считаются
  // одним и тем же: остаток текста у удалённого ни на что не влияет, а при возвращении запись станет новой
  // правкой и пройдёт обычные правила.
  if (sameContent(local, remote)) {
    const joined: T = {
      ...remote,
      clock: mergeClocks(local.clock, remote.clock),
      rev: Math.max(local.rev, remote.rev),
    }
    // Время отметки «дополнено» у двух устройств разное. Берём раннее: оба устройства выберут одно и то же.
    const both = [local, remote].map((o) => (o as { reviewedAt?: unknown }).reviewedAt)
    if (typeof both[0] === 'number' && typeof both[1] === 'number') {
      Object.assign(joined, { reviewedAt: Math.min(both[0], both[1]) })
    }
    // Если итог отличается от пришедшего, другие устройства о нём не знают: это новая правка, её надо отправить
    const fresh =
      (joined as { reviewedAt?: unknown }).reviewedAt !==
      (remote as { reviewedAt?: unknown }).reviewedAt
    if (fresh) {
      return {
        action: 'conflict',
        object: {
          ...joined,
          clock: bumpClock(joined.clock, own),
          rev: joined.rev + 1,
          deviceId: own,
        },
        copy: null,
      }
    }
    return { action: 'apply', object: joined }
  }

  const winner = pickWinner(local, remote)
  const loser = winner === local ? remote : local
  // Итог получает версии обеих сторон и ещё одну правку этого устройства. Поэтому он новее каждой
  // из них и принимается всеми без повторного конфликта.
  const object: T = {
    ...winner,
    clock: bumpClock(mergeClocks(local.clock, remote.clock), own),
    rev: Math.max(local.rev, remote.rev) + 1,
    deviceId: own,
  }
  // Проигравшая живая версия не должна пропасть. Удаление копировать нечего.
  const copy = makeCopy && loser.deletedAt === null ? await makeCopy(loser) : null
  return { action: 'conflict', object, copy }
}

export const mergeNote = (local: Note | undefined, remote: Note, own: string) =>
  mergeObject(local, remote, own, conflictCopy)
