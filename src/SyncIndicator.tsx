import { useEffect, useRef, useState } from 'react'
import { UNITS, withUnit } from './plural'
import { useSync, sync } from './sync'
import {
  lastAtText,
  popoverStatusText,
  progressText,
  visualLabel,
  visualState,
  visualTitle,
} from './sync/messages'
import SyncIcon from './SyncIcon'
import './SyncIndicator.css'

export default function SyncIndicator({
  hidden = false,
  inline = false,
}: {
  hidden?: boolean
  inline?: boolean
}) {
  const { status, pending, lastAt, progress } = useSync()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Если синхронизация не подключена или экран содержит свою верхнюю панель действий, скрываем индикатор
  if (hidden || status.kind === 'off') {
    return null
  }

  const vState = visualState(status)
  const progLabel = status.kind === 'syncing' ? progressText(progress) : null
  const label = progLabel ?? visualLabel(vState)
  const title = visualTitle(status)
  const canSyncNow = status.kind !== 'signin' && status.kind !== 'password'

  return (
    <div ref={wrapRef} className={inline ? 'sync-indicator-wrap inline' : 'sync-indicator-wrap'}>
      <button
        type="button"
        className={`sync-indicator sync-indicator-${vState}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={title}
        aria-label={`${label}${pending > 0 ? `, ждёт отправки: ${pending}` : ''}`}
      >
        <SyncIcon state={vState} size={16} />
        <span className="sync-indicator-label">{label}</span>
        {pending > 0 && <span className="sync-indicator-badge">{pending}</span>}
      </button>

      {open && (
        <div className="sync-popover" role="dialog" aria-label="Состояние синхронизации">
          <p className="sync-popover-status">{progLabel ?? popoverStatusText(status, pending)}</p>
          <dl className="sync-popover-meta">
            <div>
              <dt>Последний обмен</dt>
              <dd>{lastAt !== null ? lastAtText(lastAt) : 'ещё не было'}</dd>
            </div>
            <div>
              <dt>В очереди</dt>
              <dd>{pending > 0 ? withUnit(pending, UNITS.edits) : 'Нет'}</dd>
            </div>
          </dl>
          <div className="sync-popover-actions">
            {canSyncNow && (
              <button
                type="button"
                className="sync-popover-btn primary"
                disabled={status.kind === 'syncing'}
                onClick={() => {
                  void sync.syncNow('indicator-click')
                  setOpen(false)
                }}
              >
                Синхронизировать сейчас
              </button>
            )}
            <a href="#/settings" className="sync-popover-btn" onClick={() => setOpen(false)}>
              Настройки синхронизации
            </a>
          </div>
        </div>
      )}
    </div>
  )
}
