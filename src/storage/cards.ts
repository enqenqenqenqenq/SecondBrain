import { liveQuery } from 'dexie'
import { bumpClock } from './clock'
import { db, getDeviceId } from './db'
import type { Birthday, Card, CardKind, CardPatch, Fact, NewCard } from './types'

const collator = new Intl.Collator('ru', { sensitivity: 'base' })

function cleanName(name: string): string {
  const value = name.trim()
  if (!value) throw new Error('Имя не может быть пустым')
  return value
}

// Прозвища: без пустых и без повторов (регистр не важен), порядок сохраняется
function cleanAliases(aliases: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const alias of aliases) {
    const value = alias.trim()
    const key = value.toLowerCase()
    if (!value || seen.has(key)) continue
    seen.add(key)
    result.push(value)
  }
  return result
}

function cleanFacts(facts: Fact[]): Fact[] {
  return facts.map((fact) => {
    const label = fact.label.trim()
    const value = fact.value.trim()
    if (!label || !value) throw new Error('Строка анкеты не может быть пустой')
    return { label, value }
  })
}

const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n)

// 29 февраля допустимо без года и в високосном году
export function isValidBirthday(value: unknown): value is Birthday {
  if (typeof value !== 'object' || value === null) return false
  const { month, day, year } = value as Birthday
  if (!isInt(month) || month < 1 || month > 12) return false
  if (!isInt(day) || day < 1) return false
  if (year === undefined) return day <= new Date(2024, month, 0).getDate()
  if (!isInt(year) || year < 1 || year > 9999) return false
  const probe = new Date(2000, month - 1, day)
  probe.setFullYear(year)
  return probe.getMonth() === month - 1 && probe.getDate() === day
}

function cleanBirthday(value: Birthday | null): Birthday | null {
  if (value === null) return null
  if (!isValidBirthday(value)) throw new Error('Некорректный день рождения')
  return value.year === undefined
    ? { month: value.month, day: value.day }
    : { month: value.month, day: value.day, year: value.year }
}

// Поля человека не должны попасть к месту и наоборот
function checkKindFields(
  kind: CardKind,
  birthday: unknown,
  facts: unknown[],
  address: string,
  extra?: {
    contactGoalDays?: number | null
    giftIdeas?: string[]
    rating?: number | null
    directions?: string
  },
) {
  if (kind === 'place' && (birthday !== null || facts.length > 0)) {
    throw new Error('День рождения и анкета бывают только у человека')
  }
  if (kind === 'place' && (extra?.contactGoalDays || (extra?.giftIdeas?.length ?? 0) > 0)) {
    throw new Error('Подарки и цель контакта бывают только у человека')
  }
  if (kind === 'person' && address !== '') {
    throw new Error('Адрес бывает только у места')
  }
  if (kind === 'person' && (extra?.rating || extra?.directions)) {
    throw new Error('Оценка и дорога бывают только у места')
  }
}

function cleanGiftIdeas(list?: string[]): string[] {
  if (!list) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const val = raw.trim()
    const key = val.toLowerCase()
    if (!val || seen.has(key)) continue
    seen.add(key)
    out.push(val)
  }
  return out
}

function cleanGoalDays(val: number | null | undefined): number | undefined {
  if (val === undefined || val === null) return undefined
  if (!Number.isInteger(val) || val < 1 || val > 365) {
    throw new Error('Порог напоминания должен быть от 1 до 365 дней')
  }
  return val
}

function cleanRating(val: number | null | undefined): number | undefined {
  if (val === undefined || val === null) return undefined
  if (!Number.isInteger(val) || val < 1 || val > 5) {
    throw new Error('Оценка места должна быть от 1 до 5')
  }
  return val
}

function cleanAvatar(val: string | undefined): string | undefined {
  if (val === undefined) return undefined
  const trimmed = val.trim()
  if (!trimmed) return undefined
  if (trimmed.length > 80_000) throw new Error('Аватар слишком большой')
  if (trimmed.startsWith('data:') && !/^data:image\/(png|jpeg|webp|gif);base64,/i.test(trimmed)) {
    throw new Error('Допустимы только изображения PNG, JPEG, WebP или GIF')
  }
  return trimmed
}

// Собирает проверенную карточку, ничего не записывая. Используется и при создании, и при дополнении записи.
export function buildCard(input: NewCard, deviceId: string, now: number): Card {
  if (input.kind !== 'person' && input.kind !== 'place') throw new Error('Неизвестный вид карточки')
  const birthday = cleanBirthday(input.birthday ?? null)
  const facts = cleanFacts(input.facts ?? [])
  const address = (input.address ?? '').trim()
  const group = input.group?.trim() || undefined
  const contactGoalDays = cleanGoalDays(input.contactGoalDays)
  const giftIdeas = cleanGiftIdeas(input.giftIdeas)
  const rating = cleanRating(input.rating)
  const directions = input.directions?.trim() || undefined
  const avatar = cleanAvatar(input.avatar)
  checkKindFields(input.kind, birthday, facts, address, {
    contactGoalDays,
    giftIdeas,
    rating,
    directions,
  })
  return {
    id: crypto.randomUUID(),
    kind: input.kind,
    name: cleanName(input.name),
    aliases: cleanAliases(input.aliases ?? []),
    description: (input.description ?? '').trim(),
    birthday,
    facts,
    address,
    ...(group ? { group } : {}),
    ...(contactGoalDays !== undefined ? { contactGoalDays } : {}),
    ...(giftIdeas.length > 0 ? { giftIdeas } : {}),
    ...(rating !== undefined ? { rating } : {}),
    ...(directions ? { directions } : {}),
    ...(avatar ? { avatar } : {}),
    mergedInto: null,
    createdAt: now,
    updatedAt: now,
    rev: 1,
    clock: bumpClock(undefined, deviceId),
    deviceId,
    deletedAt: null,
  }
}

export async function createCard(input: NewCard): Promise<Card> {
  const card = buildCard(input, await getDeviceId(), Date.now())
  await db.cards.add(card)
  return card
}

export async function getCard(id: string): Promise<Card | undefined> {
  const card = await db.cards.get(id)
  return card && card.deletedAt === null ? card : undefined
}

// Карточки по имени, без учёта регистра. Без вида возвращаются и люди, и места
export async function listCards(options: { kind?: CardKind } = {}): Promise<Card[]> {
  const cards = await db.cards
    .filter((c) => c.deletedAt === null && (!options.kind || c.kind === options.kind))
    .toArray()
  return cards.sort((a, b) => collator.compare(a.name, b.name) || a.createdAt - b.createdAt)
}

export async function updateCard(id: string, patch: CardPatch): Promise<Card | undefined> {
  const existing = await getCard(id)
  if (!existing) return undefined
  // Пустое изменение не считается правкой
  if (Object.values(patch).every((value) => value === undefined)) return existing
  const birthday = patch.birthday === undefined ? existing.birthday : cleanBirthday(patch.birthday)
  const facts = patch.facts === undefined ? existing.facts : cleanFacts(patch.facts)
  const address = patch.address === undefined ? existing.address : patch.address.trim()
  const contactGoalDays =
    patch.contactGoalDays === undefined
      ? existing.contactGoalDays
      : cleanGoalDays(patch.contactGoalDays)
  const giftIdeas =
    patch.giftIdeas === undefined ? existing.giftIdeas : cleanGiftIdeas(patch.giftIdeas)
  const rating = patch.rating === undefined ? existing.rating : cleanRating(patch.rating)
  const directions =
    patch.directions === undefined ? existing.directions : patch.directions.trim() || undefined
  checkKindFields(existing.kind, birthday, facts, address, {
    contactGoalDays,
    giftIdeas,
    rating,
    directions,
  })
  const changes: Partial<Card> = {
    ...(patch.name !== undefined && { name: cleanName(patch.name) }),
    ...(patch.aliases !== undefined && { aliases: cleanAliases(patch.aliases) }),
    ...(patch.description !== undefined && { description: patch.description.trim() }),
    ...(patch.birthday !== undefined && { birthday }),
    ...(patch.facts !== undefined && { facts }),
    ...(patch.address !== undefined && { address }),
    ...(patch.pinned !== undefined && { pinned: patch.pinned ? true : undefined }),
    ...(patch.group !== undefined && { group: patch.group.trim() || undefined }),
    ...(patch.contactGoalDays !== undefined && { contactGoalDays: contactGoalDays ?? undefined }),
    ...(patch.giftIdeas !== undefined && {
      giftIdeas: giftIdeas && giftIdeas.length > 0 ? giftIdeas : undefined,
    }),
    ...(patch.rating !== undefined && { rating: rating ?? undefined }),
    ...(patch.directions !== undefined && { directions }),
    ...(patch.avatar !== undefined && { avatar: cleanAvatar(patch.avatar) }),
  }
  const deviceId = await getDeviceId()
  return db.transaction('rw', db.cards, async () => {
    const current = await db.cards.get(id)
    if (!current || current.deletedAt !== null) return undefined
    const next: Card = {
      ...current,
      ...changes,
      updatedAt: Date.now(),
      rev: current.rev + 1,
      clock: bumpClock(current.clock, deviceId),
      deviceId,
    }
    await db.cards.put(next)
    return next
  })
}

// Мягкое удаление. Связи карточки удаляются в тот же момент, поэтому отмена возвращает именно их
export async function deleteCard(id: string): Promise<boolean> {
  if (!(await getCard(id))) return false
  const deviceId = await getDeviceId()
  return db.transaction('rw', db.cards, db.links, async () => {
    const current = await db.cards.get(id)
    if (!current || current.deletedAt !== null) return false
    const at = Date.now()
    await db.cards.put({
      ...current,
      deletedAt: at,
      updatedAt: at,
      rev: current.rev + 1,
      clock: bumpClock(current.clock, deviceId),
      deviceId,
    })
    const links = await db.links
      .where('cardId')
      .equals(id)
      .filter((l) => l.deletedAt === null)
      .toArray()
    await db.links.bulkPut(
      links.map((l) => ({
        ...l,
        deletedAt: at,
        updatedAt: at,
        rev: l.rev + 1,
        clock: bumpClock(l.clock, deviceId),
        deviceId,
      })),
    )
    return true
  })
}

// Отмена удаления возвращает карточку и те связи, что ушли вместе с ней, но не те, что убрали раньше
export async function restoreCard(id: string): Promise<boolean> {
  const current = await db.cards.get(id)
  if (!current || current.deletedAt === null) return false
  const deviceId = await getDeviceId()
  return db.transaction('rw', db.cards, db.links, async () => {
    const card = await db.cards.get(id)
    if (!card || card.deletedAt === null) return false
    const removedAt = card.deletedAt
    const at = Date.now()
    await db.cards.put({
      ...card,
      deletedAt: null,
      updatedAt: at,
      rev: card.rev + 1,
      clock: bumpClock(card.clock, deviceId),
      deviceId,
    })
    const links = await db.links
      .where('cardId')
      .equals(id)
      .filter((l) => l.deletedAt === removedAt)
      .toArray()
    await db.links.bulkPut(
      links.map((l) => ({
        ...l,
        deletedAt: null,
        updatedAt: at,
        rev: l.rev + 1,
        clock: bumpClock(l.clock, deviceId),
        deviceId,
      })),
    )
    return true
  })
}

export function watchCards(
  onChange: (cards: Card[]) => void,
  onError?: (error: unknown) => void,
  options: { kind?: CardKind } = {},
): () => void {
  const subscription = liveQuery(() => listCards(options)).subscribe({
    next: onChange,
    error: onError,
  })
  return () => subscription.unsubscribe()
}

export function watchCard(
  id: string,
  onChange: (card: Card | undefined) => void,
  onError?: (error: unknown) => void,
): () => void {
  const subscription = liveQuery(() => getCard(id)).subscribe({ next: onChange, error: onError })
  return () => subscription.unsubscribe()
}
