import { useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
import {
  checkForAppUpdate,
  markUpdateChecked,
  openUpdateDownload,
  shouldAutoCheckUpdate,
} from './appUpdater'
import type { AppUpdateInfo } from './appUpdater'
import { isNativeApp } from './sync/google'
import './PwaUpdateBanner.css'

export default function PwaUpdateBanner() {
  const [needRefresh, setNeedRefresh] = useState(false)
  const [apkUpdate, setApkUpdate] = useState<AppUpdateInfo | null>(null)
  const updateRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (isNativeApp()) {
      if (!shouldAutoCheckUpdate()) return
      let alive = true
      markUpdateChecked()
      void checkForAppUpdate().then((res) => {
        if (alive && res.status === 'available' && res.update) {
          setApkUpdate(res.update)
        }
      })
      return () => {
        alive = false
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
    return (
      <div className="pwa-update-banner" role="status" aria-live="polite">
        <span className="pwa-update-text">Доступна версия {apkUpdate.version}</span>
        <div className="pwa-update-actions">
          <button
            type="button"
            className="pwa-update-btn"
            onClick={() => openUpdateDownload(apkUpdate.downloadUrl)}
          >
            Скачать
          </button>
          <button type="button" className="pwa-update-later" onClick={() => setApkUpdate(null)}>
            Позже
          </button>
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
