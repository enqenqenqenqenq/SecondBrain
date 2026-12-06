import type { Auth } from './google'

export type SyncProvider = 'google' | 'webdav' | 'folder'

export const SYNC_PROVIDER_LABELS: Record<SyncProvider, string> = {
  google: 'Google Диск',
  webdav: 'WebDAV (Яндекс, Nextcloud, сервер)',
  folder: 'Локальная папка (ПК)',
}

const PROVIDER_KEY = 'sbSyncProvider'

export function getSyncProvider(): SyncProvider {
  try {
    const val = globalThis.localStorage?.getItem(PROVIDER_KEY)
    if (val === 'webdav' || val === 'folder' || val === 'google') return val
    return 'google'
  } catch {
    return 'google'
  }
}

export function setSyncProvider(provider: SyncProvider): void {
  try {
    globalThis.localStorage?.setItem(PROVIDER_KEY, provider)
  } catch {
    // в приватном режиме хранилище может быть недоступно
  }
}

// Заглушка Auth для транспортов без OAuth (WebDAV с Basic Auth, локальная папка)
export function noopAuth(): Auth {
  return {
    token: async () => '',
    hasToken: () => true,
    refresh: async () => '',
    signOut: async () => {},
  }
}
