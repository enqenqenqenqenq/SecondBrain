import { useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
import {
  cancelInAppUpdate,
  checkForAppUpdate,
  formatMb,
  markUpdateChecked,
  openUpdateDownload,
  shouldAutoCheckUpdate,
  startInAppUpdate,
  subscribeUpdateProgress,
} from './appUpdater'
import type { AppUpdateInfo, UpdateDownloadProgress } from './appUpdater'
import { isNativeApp } from './sync/google'
import './PwaUpdateBanner.css'

export default function PwaUpdateBanner() {
  const [needRefresh, setNeedRefresh] = useState(false)
  const [apkUpdate, setApkUpdate] = useState<AppUpdateInfo | null>(null)
  const [downloadState, setDownloadState] = useState<UpdateDownloadProgress | null>(null)
  const updateRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (isNativeApp()) {
      const unsub = subscribeUpdateProgress((p) => {
        setDownloadState(p.state === 'cancelled' ? null : p)
      })
      if (!shouldAutoCheckUpdate()) return unsub
      let alive = true
      markUpdateChecked()
      void checkForAppUpdate().then((res) => {
        if (alive && res.status === 'available' && res.update) {
          setApkUpdate(res.update)
        }
      })
      return () => {
        alive = false
        unsub()
      }
    }
    if (!('serviceWorker' in navigator)) return
    updateRef.current = registerSW({
      onNeedRefresh() {
        setNeedRefresh(true)
      },
    })
  }, [])

  if (apkUpdate) {
    const isDownloading = downloadState?.state === 'downloading'
    const pct = Math.max(0, Math.min(100, downloadState?.progress ?? 0))
    const hasBytes = (downloadState?.totalBytes ?? 0) > 0
    const statusText = (() => {
      if (!downloadState) return `Доступна версия ${apkUpdate.version}`
      if (downloadState.state === 'downloading') {
        return hasBytes
          ? `Скачиваю v${apkUpdate.version}… ${pct}% (${formatMb(downloadState.downloadedBytes)} / ${formatMb(downloadState.totalBytes)} МБ)`
          : `Скачиваю v${apkUpdate.version}… ${pct}%`
      }
      if (downloadState.state === 'permission_needed') {
        return 'Разрешите установку в открывшемся окне…'
      }
      if (downloadState.state === 'permission_denied') {
        return downloadState.message || 'Нужно разрешение на установку приложений'
      }
      if (downloadState.state === 'ready') {
        return `Открыто окно установки v${apkUpdate.version}`
      }
      if (downloadState.state === 'error') {
        return downloadState.message || 'Ошибка загрузки обновления'
      }
      return `Доступна версия ${apkUpdate.version}`
    })()

    return (
      <div className="pwa-update-banner" role="status" aria-live="polite">
        <div className="pwa-update-main">
          <span className="pwa-update-text">{statusText}</span>
          {isDownloading && (
            <div className="pwa-update-progress" aria-label={`Загружено ${pct}%`}>
              <div className="pwa-update-progress-bar" style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
        <div className="pwa-update-actions">
          {isDownloading ? (
            <button type="button" className="pwa-update-later" onClick={() => cancelInAppUpdate()}>
              Отмена
            </button>
          ) : (
            <>
              <button
                type="button"
                className="pwa-update-btn"
                onClick={() => startInAppUpdate(apkUpdate)}
              >
                {downloadState?.state === 'error' || downloadState?.state === 'permission_denied'
                  ? 'Повторить'
                  : 'Скачать'}
              </button>
              {downloadState?.state === 'error' && (
                <button
                  type="button"
                  className="pwa-update-later"
                  onClick={() => openUpdateDownload(apkUpdate.downloadUrl)}
                >
                  В браузере
                </button>
              )}
              <button
                type="button"
                className="pwa-update-later"
                onClick={() => {
                  setDownloadState(null)
                  setApkUpdate(null)
                }}
              >
                Позже
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  if (!needRefresh) return null

  return (
    <div className="pwa-update-banner" role="status" aria-live="polite">
      <span className="pwa-update-text">Доступна новая версия SecondBrain</span>
      <div className="pwa-update-actions">
        <button
          type="button"
          className="pwa-update-btn"
          onClick={() => void updateRef.current?.(true)}
        >
          Обновить
        </button>
        <button type="button" className="pwa-update-later" onClick={() => setNeedRefresh(false)}>
          Позже
        </button>
      </div>
    </div>
  )
}
