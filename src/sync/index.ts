import { useSyncExternalStore } from 'react'
import { createVault, openVault } from '../crypto/vault'
import { purgeOldTombstones } from '../storage'
import { db } from '../storage/db'
import { createController, defaultConfig } from './controller'
import type { Config, ConfigStore, Controller, SyncState } from './controller'
import { driveStore } from './drive'
import { getConfiguredWebClientId, googleAuth, isNativeApp } from './google'
import type { Auth } from './google'
import { getConfiguredAndroidClientId, nativeAuth } from './googleNative'
import type { TokenStore } from './googleNative'
import { capacitorBridge } from './nativeBridge'
import { dexieLocalStore, forgetSyncState } from './localStore'
import { recordSyncHistory } from './deviceName'
import { folderStore, getSelectedFolderHandle } from './folderStore'
import { AuthError } from './google'
import { githubGistStore, loadGitHubSyncConfig, saveGitHubSyncConfig } from './github'
import { loadS3Config, s3Store } from './s3'
import { getSyncProvider, noopAuth, SYNC_PROVIDER_LABELS } from './transport'
import { loadWebDavConfig, webdavStore } from './webdav'

// Настройки синхронизации и запомненный ключ лежат в таблице настроек этого устройства.
// Ни то, ни другое в копию данных и на Диск не попадает.
const configStore: ConfigStore = {
  async load() {
    const row = await db.settings.get('syncConfig')
    return { ...defaultConfig(), ...((row?.value as Partial<Config> | undefined) ?? {}) }
  },
  async save(config) {
    await db.settings.put({ key: 'syncConfig', value: config })
  },
  async loadKey() {
    const row = await db.settings.get('syncKey')
    return typeof CryptoKey !== 'undefined' && row?.value instanceof CryptoKey ? row.value : null
  },
  async saveKey(key) {
    try {
      if (key) await db.settings.put({ key: 'syncKey', value: key })
      else await db.settings.delete('syncKey')
      return true
    } catch {
      // например приватный режим: ключ не запомнился, пароль будет нужен при каждом запуске
      return false
    }
  },
}

// Токен обновления нужен только установленному приложению Android. Он даёт доступ лишь к скрытой папке
// приложения на Диске, а файлы в ней зашифрованы. Хранится рядом с остальными настройками устройства.
const refreshTokenStore: TokenStore = {
  async load() {
    const row = await db.settings.get('googleRefresh')
    return typeof row?.value === 'string' ? row.value : null
  },
  async save(token) {
    if (token) await db.settings.put({ key: 'googleRefresh', value: token })
    else await db.settings.delete('googleRefresh')
  },
}

// При разработке можно подменить Диск локальным сервером (localStorage sbFakeDrive), чтобы проверять
// обмен двух устройств без Google. В выложенной сборке этой ветки нет.
function developmentRemote() {
  if (!import.meta.env.DEV) return null
  const base = localStorage.getItem('sbFakeDrive')
  if (!base) return null
  const auth: Auth = {
    token: async () => 'dev-token',
    hasToken: () => true,
    refresh: async () => 'dev-token',
    signOut: async () => {},
  }
  return {
    auth,
    remote: driveStore({ token: () => auth.token(false), apiBase: base, delays: [0, 0] }),
  }
}

function connect() {
  const fake = developmentRemote()
  if (fake) return fake

  const provider = getSyncProvider()
  if (provider === 'webdav') {
    const cfg = loadWebDavConfig()
    return {
      auth: noopAuth(),
      remote: webdavStore(cfg),
    }
  }
  if (provider === 'folder') {
    const handle = getSelectedFolderHandle()
    if (!handle) {
      return {
        auth: {
          token: async () => {
            throw new AuthError('other', 'Выберите папку на компьютере для синхронизации')
          },
          hasToken: () => false,
          refresh: async () => {
            throw new AuthError('other', 'Выберите папку на компьютере заново')
          },
          signOut: async () => {},
        },
        remote: {
          list: async () => {
            throw new AuthError('other', 'Выберите папку для синхронизации')
          },
          read: async () => '',
          create: async () => ({ id: '', name: '' }),
          delete: async () => {},
        },
      }
    }
    return {
      auth: noopAuth(),
      remote: folderStore(handle),
    }
  }
  if (provider === 's3') {
    const cfg = loadS3Config()
    return {
      auth: noopAuth(),
      remote: s3Store(cfg),
    }
  }
  if (provider === 'github') {
    const cfg = loadGitHubSyncConfig()
    return {
      auth: noopAuth(),
      remote: githubGistStore({
        ...cfg,
        onGistId: (gistId) => saveGitHubSyncConfig({ ...loadGitHubSyncConfig(), gistId }),
      }),
    }
  }

  // В установленном приложении Android вход идёт через системный браузер, в браузере через окно Google
  const auth = isNativeApp()
    ? nativeAuth({
        bridge: capacitorBridge(),
        store: refreshTokenStore,
        clientId: getConfiguredAndroidClientId(),
      })
    : googleAuth(getConfiguredWebClientId())
  return {
    auth,
    remote: driveStore({ token: () => auth.token(false), refresh: () => auth.refresh() }),
  }
}

export const sync: Controller = createController({
  local: dexieLocalStore(),
  config: configStore,
  connect,
  vault: {
    create: (password) => createVault(password),
    open: (meta, password) => openVault(meta, password),
  },
  forgetSyncState,
})

let started = false

// Запускается один раз при открытии приложения: круг сразу, потом при возврате на вкладку, при появлении
// сети и после изменений данных (через минуту после последнего).
export function startSync() {
  if (started) return
  started = true
  // Хуки Dexie работают внутри транзакции записи: обращаться к базе оттуда нельзя, поэтому выходим из неё через таймер
  // Хук срабатывает на каждый объект, а загрузка файла пишет тысячи объектов сразу: сообщаем один раз за ход
  let scheduled = false
  const notify = () => {
    if (scheduled) return
    scheduled = true
    setTimeout(() => {
      scheduled = false
      sync.notifyLocalChange()
    }, 0)
  }
  for (const table of [db.notes, db.cards, db.links]) {
    table.hook('creating', () => {
      notify()
    })
    table.hook('updating', () => {
      notify()
    })
    table.hook('deleting', () => {
      notify()
    })
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void sync.syncNow()
  })
  window.addEventListener('online', () => void sync.syncNow())
  let prevKind = sync.getState().status.kind
  const TOMBSTONE_GC_KEY = 'sbTombstoneGcAt'
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60_000
  sync.subscribe(() => {
    const { status: st, pending } = sync.getState()
    if (st.kind !== prevKind) {
      if (prevKind === 'syncing' && st.kind === 'idle') {
        recordSyncHistory({
          provider: SYNC_PROVIDER_LABELS[getSyncProvider()],
          ok: true,
          note: 'Синхронизация завершена',
        })
        if (pending === 0) {
          try {
            const lastGc = Number(globalThis.localStorage?.getItem(TOMBSTONE_GC_KEY) ?? '0')
            if (!Number.isFinite(lastGc) || Date.now() - lastGc >= SEVEN_DAYS_MS) {
              globalThis.localStorage?.setItem(TOMBSTONE_GC_KEY, String(Date.now()))
              void purgeOldTombstones()
            }
          } catch {
            // игнорируем ограничения хранилища
          }
        }
      } else if (prevKind === 'syncing' && st.kind === 'error') {
        recordSyncHistory({
          provider: SYNC_PROVIDER_LABELS[getSyncProvider()],
          ok: false,
          note: st.message || 'Ошибка синхронизации',
        })
      }
      prevKind = st.kind
    }
  })
  void sync.start()
}

export function useSync(): SyncState {
  return useSyncExternalStore(sync.subscribe, sync.getState)
}
