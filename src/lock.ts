import { disableBiometric } from './biometrics'
import { db } from './storage/db'

// Защита входа: код на приложение. Код не хранится, хранится только его отпечаток с солью,
// поэтому по базе исходный код не восстановить. Это замок на экран, а не шифрование данных:
// сами записи в браузере лежат открыто, а при синхронизации шифруются паролем хранилища.

const SALT_KEY = 'lockSalt'
const HASH_KEY = 'lockHash'
const SESSION_KEY = 'secondbrain.unlocked'
const AUTOLOCK_KEY = 'secondbrain.autolock'
const FAILURES_KEY = 'secondbrain.pin_failures'
const ITERATIONS = 120_000

const memoryStore = new Map<string, string>()

function getWebStore(kind: 'local' | 'session'): Storage | null {
  try {
    const s = kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage
    return s && typeof s.getItem === 'function' && typeof s.setItem === 'function' ? s : null
  } catch {
    return null
  }
}

function readKey(kind: 'local' | 'session', key: string): string | null {
  const store = getWebStore(kind)
  if (store) {
    try {
      return store.getItem(key)
    } catch {
      return memoryStore.get(`${kind}:${key}`) ?? null
    }
  }
  return memoryStore.get(`${kind}:${key}`) ?? null
}

function writeKey(kind: 'local' | 'session', key: string, value: string | null): void {
  const memKey = `${kind}:${key}`
  if (value === null) memoryStore.delete(memKey)
  else memoryStore.set(memKey, value)
  const store = getWebStore(kind)
  if (store) {
    try {
      if (value === null) store.removeItem(key)
      else store.setItem(key, value)
    } catch {
      // игнорируем ограничения приватного режима
    }
  }
}

export type AutoLockMinutes = -1 | 0 | 1 | 5 | 15

export const AUTO_LOCK_OPTIONS: { value: AutoLockMinutes; label: string }[] = [
  { value: -1, label: 'Не блокировать автоматически' },
  { value: 0, label: 'Сразу при сворачивании' },
  { value: 1, label: 'Через 1 минуту' },
  { value: 5, label: 'Через 5 минут' },
  { value: 15, label: 'Через 15 минут' },
]

export const PIN_BACKOFF_SECONDS = [0, 0, 5, 15, 30, 60, 120, 300] as const

export const PIN_MIN = 4
export const PIN_MAX = 12

// Код из цифр: так его можно набрать на телефоне одной рукой
export const isPinFormatOk = (pin: string): boolean =>
  pin.length >= PIN_MIN && pin.length <= PIN_MAX && /^\d+$/.test(pin)

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

// Соль возвращается как ArrayBuffer: именно его ждёт Web Crypto
const fromHex = (hex: string): ArrayBuffer => {
  const bytes = new Uint8Array((hex.match(/.{2}/g) ?? []).map((pair) => parseInt(pair, 16)))
  return bytes.buffer as ArrayBuffer
}

export function randomSalt(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)))
}

// PBKDF2 с солью: одинаковый код на разных устройствах даёт разные отпечатки,
// а перебор вариантов стоит времени
export async function hashPin(
  pin: string,
  saltHex: string,
  iterations = ITERATIONS,
): Promise<string> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(saltHex), iterations, hash: 'SHA-256' },
    material,
    256,
  )
  return toHex(new Uint8Array(bits))
}

export async function isLockOn(): Promise<boolean> {
  const row = await db.settings.get(HASH_KEY)
  return typeof row?.value === 'string' && row.value !== ''
}

// Включить или сменить код. Пустой или короткий код не принимается.
export async function setPin(pin: string): Promise<void> {
  if (!isPinFormatOk(pin)) throw new Error('Код состоит только из цифр, не короче четырёх')
  const salt = randomSalt()
  const hash = await hashPin(pin, salt)
  await db.transaction('rw', db.settings, async () => {
    await db.settings.put({ key: SALT_KEY, value: salt })
    await db.settings.put({ key: HASH_KEY, value: hash })
  })
  markUnlocked()
}

export async function verifyPin(pin: string): Promise<boolean> {
  const salt = await db.settings.get(SALT_KEY)
  const saved = await db.settings.get(HASH_KEY)
  if (typeof salt?.value !== 'string' || typeof saved?.value !== 'string') return false
  if (!isPinFormatOk(pin)) return false
  const hash = await hashPin(pin, salt.value)
  return hash === saved.value
}

// Безопасная смена кода: проверяет старый код и атомарно заменяет отпечаток без отключения защиты
export async function changePin(currentPin: string, nextPin: string): Promise<boolean> {
  if (!isPinFormatOk(nextPin)) throw new Error('Код состоит только из цифр, не короче четырёх')
  if (!(await verifyPin(currentPin))) return false
  const salt = randomSalt()
  const hash = await hashPin(nextPin, salt)
  await db.transaction('rw', db.settings, async () => {
    await db.settings.put({ key: SALT_KEY, value: salt })
    await db.settings.put({ key: HASH_KEY, value: hash })
  })
  markUnlocked()
  return true
}

// Выключить защиту можно только зная текущий код
export async function turnOffLock(pin: string): Promise<boolean> {
  if (!(await verifyPin(pin))) return false
  await db.transaction('rw', db.settings, async () => {
    await db.settings.delete(SALT_KEY)
    await db.settings.delete(HASH_KEY)
  })
  disableBiometric()
  markUnlocked()
  resetPinFailures()
  return true
}

// Открыто ли приложение в этой вкладке. Отметка живёт до закрытия вкладки,
// поэтому после перезапуска код спрашивается снова.
export function markUnlocked(): void {
  writeKey('session', SESSION_KEY, '1')
}

export function clearUnlocked(): void {
  writeKey('session', SESSION_KEY, null)
}

export function sessionUnlocked(): boolean {
  return readKey('session', SESSION_KEY) === '1'
}

export function getAutoLockMinutes(): AutoLockMinutes {
  const raw = readKey('local', AUTOLOCK_KEY)
  const parsed = raw !== null ? Number(raw) : NaN
  if (parsed === -1 || parsed === 0 || parsed === 1 || parsed === 5 || parsed === 15) {
    return parsed
  }
  return 5
}

export function setAutoLockMinutes(minutes: AutoLockMinutes): void {
  writeKey('local', AUTOLOCK_KEY, String(minutes))
}

export interface PinLockout {
  attempts: number
  lockedUntil: number
  remainingSec: number
}

export function getPinLockout(now = Date.now()): PinLockout {
  const raw = readKey('local', FAILURES_KEY)
  if (!raw) return { attempts: 0, lockedUntil: 0, remainingSec: 0 }
  try {
    const parsed = JSON.parse(raw) as { attempts?: number; lockedUntil?: number }
    const attempts =
      typeof parsed.attempts === 'number' && parsed.attempts > 0 ? parsed.attempts : 0
    const lockedUntil = typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0
    const remainingSec = lockedUntil > now ? Math.ceil((lockedUntil - now) / 1000) : 0
    return { attempts, lockedUntil, remainingSec }
  } catch {
    return { attempts: 0, lockedUntil: 0, remainingSec: 0 }
  }
}

export function recordPinFailure(now = Date.now()): PinLockout {
  const prev = getPinLockout(now)
  const attempts = prev.attempts + 1
  const sec = PIN_BACKOFF_SECONDS[Math.min(attempts - 1, PIN_BACKOFF_SECONDS.length - 1)]
  const lockedUntil = sec > 0 ? now + sec * 1000 : 0
  writeKey('local', FAILURES_KEY, JSON.stringify({ attempts, lockedUntil }))
  return { attempts, lockedUntil, remainingSec: sec }
}

export function resetPinFailures(): void {
  writeKey('local', FAILURES_KEY, null)
}
