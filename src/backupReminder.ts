const LAST_BACKUP_KEY = 'sbLastBackupAt'
const DISMISSED_KEY = 'sbBackupReminderDismissedAt'

const DAY_MS = 86_400_000

export function markBackupDone(now: number = Date.now()): void {
  try {
    globalThis.localStorage?.setItem(LAST_BACKUP_KEY, String(now))
  } catch {
    // в приватном режиме хранилище может быть недоступно
  }
}

export function getLastBackupAt(): number | null {
  try {
    const v = Number(globalThis.localStorage?.getItem(LAST_BACKUP_KEY))
    return Number.isFinite(v) && v > 0 ? v : null
  } catch {
    return null
  }
}

export function dismissBackupReminder(now: number = Date.now()): void {
  try {
    globalThis.localStorage?.setItem(DISMISSED_KEY, String(now))
  } catch {
    // игнорируем
  }
}

export function shouldRemindBackup({
  synced,
  notesCount,
  now = Date.now(),
}: {
  synced: boolean
  notesCount: number
  now?: number
}): boolean {
  if (synced || notesCount < 5) return false
  try {
    const dismissed = Number(globalThis.localStorage?.getItem(DISMISSED_KEY))
    if (Number.isFinite(dismissed) && now - dismissed < 7 * DAY_MS) return false
  } catch {
    // игнорируем
  }
  const last = getLastBackupAt()
  if (last === null) return true
  return now - last > 14 * DAY_MS
}
