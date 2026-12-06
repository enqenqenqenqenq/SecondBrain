import { useEffect, useState } from 'react'
import EmptyState from './EmptyState'
import { clearNoteRevisions } from './noteHistory'
import { isTaskLike, NOTE_KIND_LABELS } from './planning'
import {
  describeEvent,
  emptyTrash,
  permanentlyDeleteNote,
  restoreNote,
  TRASH_RETENTION_DAYS,
  watchDeletedNotes,
} from './storage'
import type { Note } from './storage'
import TopBar from './TopBar'
import { useNow } from './useNow'
import { Icon } from './Icons'
import './TrashScreen.css'

export default function TrashScreen() {
  const [deleted, setDeleted] = useState<Note[] | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [busy, setBusy] = useState(false)
  const now = useNow()

  useEffect(() => watchDeletedNotes(setDeleted), [])

  async function restore(id: string) {
    await restoreNote(id)
  }

  async function removeForever(id: string) {
    await permanentlyDeleteNote(id)
    clearNoteRevisions(id)
  }

  async function clearAll() {
    if (busy) return
    setBusy(true)
    try {
      await emptyTrash()
      setConfirmClear(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="trash-screen">
      <TopBar
        title="Корзина"
        left={
          <a className="back" href="#/feed">
            ‹ Лента
          </a>
        }
      />

      <p className="hint">
        Удалённые записи хранятся {TRASH_RETENTION_DAYS} дней. Их можно восстановить или стереть
        навсегда.
      </p>

      {deleted && deleted.length > 0 && (
        <div className="trash-actions-bar">
          {!confirmClear ? (
            <button type="button" className="trash-clear-btn" onClick={() => setConfirmClear(true)}>
              Очистить корзину ({deleted.length})
            </button>
          ) : (
            <div className="trash-confirm-row">
              <button
                type="button"
                className="trash-clear-btn danger"
                disabled={busy}
                onClick={() => void clearAll()}
              >
                {busy ? 'Удаляем…' : 'Удалить все навсегда'}
              </button>
              <button
                type="button"
                className="trash-cancel-btn"
                disabled={busy}
                onClick={() => setConfirmClear(false)}
              >
                Отмена
              </button>
            </div>
          )}
        </div>
      )}

      {deleted === null ? null : deleted.length === 0 ? (
        <EmptyState
          icon={<Icon name="trash" size={32} />}
          title="Корзина пуста"
          description="Удалённые записи будут храниться здесь 30 дней перед окончательной очисткой."
          actionLabel="Вернуться в ленту"
          actionHref="#/feed"
        />
      ) : (
        <ul className="trash-list">
          {deleted.map((note) => {
            const elapsedDays = Math.max(
              0,
              Math.floor((now.getTime() - (note.deletedAt ?? now.getTime())) / 86_400_000),
            )
            const daysLeft = Math.max(1, TRASH_RETENTION_DAYS - elapsedDays)
            return (
              <li key={note.id} className="trash-item">
                <div className="trash-item-head">
                  <span className="trash-days">Осталось {daysLeft} дн.</span>
                  {(note.kind && note.kind !== 'note') || isTaskLike(note) ? (
                    <span className="trash-kind">{NOTE_KIND_LABELS[note.kind ?? 'note']}</span>
                  ) : null}
                  <span className="trash-date">{describeEvent(note.event, now)}</span>
                </div>
                {note.title && <div className="trash-title">{note.title}</div>}
                <p className="trash-text">{note.text}</p>
                <div className="trash-item-actions">
                  <button
                    type="button"
                    className="trash-restore-btn"
                    onClick={() => void restore(note.id)}
                  >
                    Восстановить
                  </button>
                  <button
                    type="button"
                    className="trash-delete-btn"
                    onClick={() => void removeForever(note.id)}
                  >
                    Удалить навсегда
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </main>
  )
}
