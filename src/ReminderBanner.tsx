import { useEffect, useMemo, useRef, useState } from 'react'
import { NOTE_KIND_LABELS } from './planning'
import { dueReminders } from './reminders'
import { describeEvent, toggleNoteDone } from './storage'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import { Icon } from './Icons'
import './ReminderBanner.css'

const SNOOZE_KEY = 'sbReminderSnooze'

function loadSnoozed(): Record<string, number> {
  try {
    const raw = globalThis.localStorage?.getItem(SNOOZE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, number>) : {}
  } catch {
    return {}
  }
}

function saveSnoozed(map: Record<string, number>) {
  try {
    globalThis.localStorage?.setItem(SNOOZE_KEY, JSON.stringify(map))
  } catch {
    // игнорируем
  }
}

export default function ReminderBanner() {
  const { notes } = useNotes()
  const now = useNow()
  const [snoozed, setSnoozed] = useState<Record<string, number>>(() => loadSnoozed())
  const notifiedIds = useRef(new Set<string>())

  const due = useMemo(() => (notes ? dueReminders(notes, now, snoozed) : []), [notes, now, snoozed])

  useEffect(() => {
    if (
      typeof Notification === 'undefined' ||
      Notification.permission !== 'granted' ||
      due.length === 0
    ) {
      return
    }
    for (const item of due.slice(0, 3)) {
      if (notifiedIds.current.has(item.id)) continue
      notifiedIds.current.add(item.id)
      try {
        const notification = new Notification(item.title || 'Напоминание SecondBrain', {
          body: `${item.text.slice(0, 120)} · ${describeEvent(item.event, now)}`,
        })
        void notification
      } catch {
        // в некоторых средах конструктор Notification недоступен без ServiceWorkerRegistration
      }
    }
  }, [due, now])

  if (due.length === 0) return null

  const first = due[0]

  function snooze(id: string, minutes: number) {
    const until = Date.now() + minutes * 60_000
    const next = { ...snoozed, [id]: until }
    saveSnoozed(next)
    setSnoozed(next)
  }

  return (
    <aside className="rem-banner" aria-label="Напоминание">
      <div className="rem-main">
        <span className="rem-badge">
          {first.kind === 'agreement' ? (
            <>
              <Icon name="handshake" size={13} /> Договорённость
            </>
          ) : (
            <>
              <Icon name="bell" size={13} /> Напоминание
            </>
          )}
          {due.length > 1 ? ` · ещё ${due.length - 1}` : ''}
        </span>
        <a className="rem-link" href={`#/note/${encodeURIComponent(first.id)}`}>
          <strong>{first.title || first.text}</strong>
          <span>
            {first.kind && first.kind !== 'note' ? `${NOTE_KIND_LABELS[first.kind]} · ` : ''}
            {describeEvent(first.event, now)}
          </span>
        </a>
      </div>
      <div className="rem-actions">
        <button
          type="button"
          className="rem-btn primary"
          onClick={() => void toggleNoteDone(first.id)}
        >
          Готово ✓
        </button>
        <button type="button" className="rem-btn" onClick={() => snooze(first.id, 60)}>
          +1 ч
        </button>
        <button
          type="button"
          className="rem-btn"
          aria-label="Скрыть на сутки"
          onClick={() => snooze(first.id, 24 * 60)}
        >
          ×
        </button>
      </div>
    </aside>
  )
}
