import { db } from './storage/db'

// Защита входа: код на приложение. Код не хранится, хранится только его отпечаток с солью,
// поэтому по базе исходный код не восстановить. Это замок на экран, а не шифрование данных:
// сами записи в браузере лежат открыто, а при синхронизации шифруются паролем хранилища.

const SALT_KEY = 'lockSalt'
const HASH_KEY = 'lockHash'
const SESSION_KEY = 'secondbrain.unlocked'
const ITERATIONS = 120_000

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

// Выключить защиту можно только зная текущий код
export async function turnOffLock(pin: string): Promise<boolean> {
  if (!(await verifyPin(pin))) return false
  await db.transaction('rw', db.settings, async () => {
    await db.settings.delete(SALT_KEY)
    await db.settings.delete(HASH_KEY)
  })
  markUnlocked()
  return true
}

// Открыто ли приложение в этой вкладке. Отметка живёт до закрытия вкладки,
// поэтому после перезапуска код спрашивается снова.
export function markUnlocked(): void {
  try {
    sessionStorage.setItem(SESSION_KEY, '1')
  } catch {
    // приватный режим: отметка не сохранится, код спросится ещё раз — это безопаснее
  }
}

export function sessionUnlocked(): boolean {
  try {
    return sessionStorage.getItem(SESSION_KEY) === '1'
  } catch {
    return false
  }
}
