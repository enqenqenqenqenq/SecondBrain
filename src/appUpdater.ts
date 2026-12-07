import { APP_RELEASE_VERSION } from './preferences'

export const RELEASES_API_URL =
  'https://api.github.com/repos/enqenqenqenqenq/SecondBrain/releases/latest'
export const RELEASES_PAGE_URL = 'https://github.com/enqenqenqenqenq/SecondBrain/releases/latest'
const LAST_CHECK_KEY = 'secondbrain.lastUpdateCheckAt'
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000

export interface AppUpdateInfo {
  version: string
  downloadUrl: string
  releaseUrl: string
  isApkAsset: boolean
}

export type UpdateDownloadState =
  | 'idle'
  | 'downloading'
  | 'permission_needed'
  | 'permission_denied'
  | 'ready'
  | 'cancelled'
  | 'error'

export interface UpdateDownloadProgress {
  state: UpdateDownloadState
  progress: number
  downloadedBytes: number
  totalBytes: number
  message?: string
}

interface AndroidUpdaterBridge {
  downloadAndInstall?: (apkUrl: string, fileName: string) => void
  cancelDownload?: () => void
}

type WindowWithAndroidUpdater = Window & {
  SecondBrainAndroidUpdater?: AndroidUpdaterBridge
  sbAndroidUpdateProgress?: (payload: UpdateDownloadProgress) => void
}

const progressListeners = new Set<(p: UpdateDownloadProgress) => void>()

function ensureProgressHook(): void {
  if (typeof window === 'undefined') return
  const win = window as WindowWithAndroidUpdater
  if (!win.sbAndroidUpdateProgress) {
    win.sbAndroidUpdateProgress = (payload: UpdateDownloadProgress) => {
      for (const listener of progressListeners) {
        listener(payload)
      }
    }
  }
}

export function canInstallUpdateInApp(): boolean {
  if (typeof window === 'undefined') return false
  const bridge = (window as WindowWithAndroidUpdater).SecondBrainAndroidUpdater
  return typeof bridge?.downloadAndInstall === 'function'
}

export function subscribeUpdateProgress(
  listener: (progress: UpdateDownloadProgress) => void,
): () => void {
  ensureProgressHook()
  progressListeners.add(listener)
  return () => {
    progressListeners.delete(listener)
  }
}

export function startInAppUpdate(update: AppUpdateInfo): boolean {
  if (typeof window !== 'undefined' && update.isApkAsset) {
    const bridge = (window as WindowWithAndroidUpdater).SecondBrainAndroidUpdater
    if (typeof bridge?.downloadAndInstall === 'function') {
      ensureProgressHook()
      bridge.downloadAndInstall(update.downloadUrl, `SecondBrain-v${update.version}.apk`)
      return true
    }
  }
  openUpdateDownload(update.downloadUrl)
  return false
}

export function cancelInAppUpdate(): void {
  if (typeof window === 'undefined') return
  ;(window as WindowWithAndroidUpdater).SecondBrainAndroidUpdater?.cancelDownload?.()
}

export function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1)
}

export function parseSemver(raw: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(raw.trim())
  if (!m) return null
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

export function isNewerVersion(remote: string, current: string): boolean {
  const r = parseSemver(remote)
  const c = parseSemver(current)
  if (!r || !c) return false
  for (let i = 0; i < 3; i++) {
    if (r[i] > c[i]) return true
    if (r[i] < c[i]) return false
  }
  return false
}

export function shouldAutoCheckUpdate(nowMs = Date.now()): boolean {
  try {
    const raw = window.localStorage.getItem(LAST_CHECK_KEY)
    if (!raw) return true
    const last = Number(raw)
    return !Number.isFinite(last) || nowMs - last >= CHECK_INTERVAL_MS
  } catch {
    return false
  }
}

export function markUpdateChecked(nowMs = Date.now()): void {
  try {
    window.localStorage.setItem(LAST_CHECK_KEY, String(nowMs))
  } catch {
    // приватный режим
  }
}

interface GithubReleaseAsset {
  name?: string
  browser_download_url?: string
}

interface GithubReleasePayload {
  tag_name?: string
  html_url?: string
  assets?: GithubReleaseAsset[]
}

export function pickApkDownload(payload: GithubReleasePayload): {
  url: string
  isApkAsset: boolean
} {
  const assets = Array.isArray(payload.assets) ? payload.assets : []
  const apkAssets = assets.filter(
    (a) =>
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.apk') &&
      typeof a.browser_download_url === 'string' &&
      a.browser_download_url.startsWith('https://'),
  )
  const preferred = apkAssets.find((a) => !a.name!.toLowerCase().includes('debug')) ?? apkAssets[0]
  if (preferred?.browser_download_url) {
    return { url: preferred.browser_download_url, isApkAsset: true }
  }
  const fallback =
    typeof payload.html_url === 'string' && payload.html_url.startsWith('https://')
      ? payload.html_url
      : RELEASES_PAGE_URL
  return { url: fallback, isApkAsset: false }
}

export async function checkForAppUpdate(
  currentVersion: string = APP_RELEASE_VERSION,
  fetcher: typeof fetch = fetch,
): Promise<{ status: 'up-to-date' | 'available' | 'error'; update?: AppUpdateInfo }> {
  try {
    const res = await fetcher(RELEASES_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
    })
    if (res.status === 404) return { status: 'up-to-date' }
    if (!res.ok) return { status: 'error' }
    const data = (await res.json()) as GithubReleasePayload
    const tag = typeof data.tag_name === 'string' ? data.tag_name.replace(/^v/, '') : ''
    if (!tag || !isNewerVersion(tag, currentVersion)) {
      return { status: 'up-to-date' }
    }
    const picked = pickApkDownload(data)
    return {
      status: 'available',
      update: {
        version: tag,
        downloadUrl: picked.url,
        releaseUrl:
          typeof data.html_url === 'string' && data.html_url.startsWith('https://')
            ? data.html_url
            : RELEASES_PAGE_URL,
        isApkAsset: picked.isApkAsset,
      },
    }
  } catch {
    return { status: 'error' }
  }
}

export function openUpdateDownload(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer')
}
