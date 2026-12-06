import { isNativeApp } from './google'

const DEVICE_NAME_KEY = 'sbDeviceName'
const HISTORY_KEY = 'sbSyncHistory'
const MAX_HISTORY = 20
const memoryFallback = new Map<string, string>()

function readItem(key: string): string | null {
  try {
    const ls = globalThis.localStorage
    if (ls && typeof ls.getItem === 'function') return ls.getItem(key)
  } catch {
    // в приватном режиме хранилище может быть недоступно
  }
  return memoryFallback.get(key) ?? null
}

function writeItem(key: string, value: string | null): void {
  try {
    const ls = globalThis.localStorage
    if (ls && typeof ls.setItem === 'function') {
      if (value === null) ls.removeItem(key)
      else ls.setItem(key, value)
      return
    }
  } catch {
    // в приватном режиме хранилище может быть недоступно
  }
  if (value === null) memoryFallback.delete(key)
  else memoryFallback.set(key, value)
}

export interface SyncHistoryEntry {
  at: number
  provider: string
  deviceName: string
  ok: boolean
  note: string
}

export function defaultDeviceName(
  ua = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  native = isNativeApp(),
): string {
  if (native || /Android/i.test(ua)) return 'Android-телефон'
  if (/iPad/i.test(ua)) return 'iPad'
  if (/iPhone|iPod/i.test(ua)) return 'iPhone'
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac'
  if (/Windows/i.test(ua)) return 'Windows ПК'
  if (/Linux/i.test(ua)) return 'Linux ПК'
  return 'Это устройство'
}

export function getDeviceName(): string {
  const saved = readItem(DEVICE_NAME_KEY)?.trim()
  return saved || defaultDeviceName()
}

export function setDeviceName(name: string): void {
  const cleaned = name.trim()
  writeItem(DEVICE_NAME_KEY, cleaned || null)
}

export function getSyncHistory(): SyncHistoryEntry[] {
  try {
    const raw = readItem(HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is SyncHistoryEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as SyncHistoryEntry).at === 'number' &&
        typeof (item as SyncHistoryEntry).provider === 'string' &&
        typeof (item as SyncHistoryEntry).deviceName === 'string' &&
        typeof (item as SyncHistoryEntry).ok === 'boolean' &&
        typeof (item as SyncHistoryEntry).note === 'string',
    )
  } catch {
    return []
  }
}

export function recordSyncHistory(
  entry: Omit<SyncHistoryEntry, 'at' | 'deviceName'> & { at?: number; deviceName?: string },
): void {
  const next: SyncHistoryEntry = {
    at: entry.at ?? Date.now(),
    provider: entry.provider,
    deviceName: entry.deviceName ?? getDeviceName(),
    ok: entry.ok,
    note: entry.note,
  }
  const list = [...getSyncHistory(), next].slice(-MAX_HISTORY)
  writeItem(HISTORY_KEY, JSON.stringify(list))
}

export function clearSyncHistory(): void {
  writeItem(HISTORY_KEY, null)
}
