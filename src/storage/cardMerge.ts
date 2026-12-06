import Dexie from 'dexie'
import { bumpClock } from './clock'
import { db, getDeviceId } from './db'
import { idFromKey } from './ids'
import type { Card, Fact, Link } from './types'

// Слияние двух карточек одного вида: одна уходит в другую. Записи, люди и места при этом
// не теряются: связи переносятся на оставшуюся карточку, а прозвища и пустые поля дополняются.
// Ушедшая карточка не удаляется, а получает mergedInto: по нему видно, куда она делась,
// и это изменение доезжает до другого устройства как обычная правка.

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

// Прозвища без повторов, без самого имени и без пустых строк
function mergeAliases(target: Card, source: Card): string[] {
  const result: string[] = []
  const seen = new Set([target.name.trim().toLowerCase()])
  for (const alias of [...target.aliases, source.name, ...source.aliases]) {
    const value = alias.trim()
    const key = value.toLowerCase()
    if (!value || seen.has(key)) continue
    seen.add(key)
    result.push(value)
  }
  return result
}

// Анкета: строки целевой карточки остаются как есть, из исходной добавляются только новые вопросы
function mergeFacts(target: Card, source: Card): Fact[] {
  const result = [...target.facts]
  for (const fact of source.facts) {
    if (result.some((f) => same(f.label, fact.label))) continue
    result.push({ label: fact.label, value: fact.value })
  }
  return result
}

// Пустое поле целевой карточки заполняется из исходной, заполненное не перезаписывается
const orElse = (value: string, fallback: string) => (value.trim() ? value : fallback)

function mergeGiftIdeas(target?: string[], source?: string[]): string[] | undefined {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of [...(target ?? []), ...(source ?? [])]) {
    const val = item.trim()
    const key = val.toLowerCase()
    if (!val || seen.has(key)) continue
    seen.add(key)
    out.push(val)
  }
  return out.length > 0 ? out : undefined
}

export async function mergeCards(sourceId: string, targetId: string): Promise<Card> {
  if (sourceId === targetId) throw new Error('Нельзя объединить карточку с самой собой')
  const deviceId = await getDeviceId()
  return db.transaction('rw', db.cards, db.links, async () => {
    const source = await db.cards.get(sourceId)
    const target = await db.cards.get(targetId)
    if (!source || source.deletedAt !== null) throw new Error('Карточка не найдена')
    if (!target || target.deletedAt !== null) throw new Error('Карточка не найдена')
    if (source.kind !== target.kind) {
      throw new Error('Человека можно объединить только с человеком, а место с местом')
    }
    const now = Date.now()

    // Связи записи с исходной карточкой переезжают на целевую. Если у целевой связь с этой
    // записью уже есть, её роль остаётся: она появилась раньше, и человек её видел.
    const links = await db.links
      .filter((l) => l.cardId === sourceId && l.deletedAt === null)
      .toArray()
    for (const link of links) {
      // Ключ считается через crypto.subtle: его обещание живёт вне зоны сделки, поэтому
      // Dexie.waitFor удерживает сделку открытой, пока ключ не готов
      const id = await Dexie.waitFor(
        idFromKey(`link:${link.ownerType}:${link.ownerId}:${targetId}`),
      )
      const existing = await db.links.get(id)
      if (!existing || existing.deletedAt !== null) {
        const moved: Link = existing
          ? {
              ...existing,
              cardId: targetId,
              role: link.role,
              deletedAt: null,
              updatedAt: now,
              rev: existing.rev + 1,
              clock: bumpClock(existing.clock, deviceId),
              deviceId,
            }
          : {
              ...link,
              id,
              cardId: targetId,
              updatedAt: now,
              rev: link.rev + 1,
              clock: bumpClock(link.clock, deviceId),
              deviceId,
            }
        await db.links.put(moved)
      }
      await db.links.put({
        ...link,
        deletedAt: now,
        updatedAt: now,
        rev: link.rev + 1,
        clock: bumpClock(link.clock, deviceId),
        deviceId,
      })
    }

    const nextGroup = orElse(target.group ?? '', source.group ?? '')
    const nextDirections = orElse(target.directions ?? '', source.directions ?? '')
    const nextAvatar = orElse(target.avatar ?? '', source.avatar ?? '')
    const nextGifts = mergeGiftIdeas(target.giftIdeas, source.giftIdeas)
    const nextGoal = target.contactGoalDays ?? source.contactGoalDays
    const nextRating = target.rating ?? source.rating

    const next: Card = {
      ...target,
      aliases: mergeAliases(target, source),
      description: orElse(target.description, source.description),
      birthday: target.birthday ?? source.birthday,
      facts: mergeFacts(target, source),
      address: orElse(target.address, source.address),
      ...(target.pinned || source.pinned ? { pinned: true } : {}),
      ...(nextGroup ? { group: nextGroup } : {}),
      ...(nextGoal ? { contactGoalDays: nextGoal } : {}),
      ...(nextGifts ? { giftIdeas: nextGifts } : {}),
      ...(nextRating ? { rating: nextRating } : {}),
      ...(nextDirections ? { directions: nextDirections } : {}),
      ...(nextAvatar ? { avatar: nextAvatar } : {}),
      updatedAt: now,
      rev: target.rev + 1,
      clock: bumpClock(target.clock, deviceId),
      deviceId,
    }
    await db.cards.put(next)

    await db.cards.put({
      ...source,
      mergedInto: targetId,
      deletedAt: now,
      updatedAt: now,
      rev: source.rev + 1,
      clock: bumpClock(source.clock, deviceId),
      deviceId,
    })
    return next
  })
}
