import { useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
import './PwaUpdateBanner.css'

export default function PwaUpdateBanner() {
  const [needRefresh, setNeedRefresh] = useState(false)
  const updateRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
    updateRef.current = registerSW({
      onNeedRefresh() {
        setNeedRefresh(true)
      },
    })
  }, [])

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
