import { useEffect, useMemo, useRef, useState } from 'react'
import { filterReportNotes } from './exporters/formats'
import type { ReportPeriod } from './exporters/formats'
import { NOTE_KIND_LABELS } from './planning'
import { describeEvent } from './storage'
import type { Card } from './storage'
import { useCardFeed, useCards } from './useCards'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import './PrintReportModal.css'

export default function PrintReportModal({
  initialCardId = null,
  onClose,
}: {
  initialCardId?: string | null
  onClose: () => void
}) {
  const { notes } = useNotes()
  const cards = useCards()
  const now = useNow()
  const [period, setPeriod] = useState<ReportPeriod>('30d')
  const [cardId, setCardId] = useState<string>(initialCardId ?? '')
  const cardFeed = useCardFeed(cardId || null)
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = ref.current
    if (el && !el.open) el.showModal()
  }, [])

  const cardNoteIds = useMemo(() => {
    if (!cardId) return null
    return new Set((cardFeed ?? []).map((e) => e.note.id))
  }, [cardId, cardFeed])

  const reportNotes = useMemo(
    () => (notes ? filterReportNotes(notes, { period, cardNoteIds, now }) : []),
    [notes, period, cardNoteIds, now],
  )

  const selectedCard: Card | undefined = useMemo(
    () => cards?.find((c) => c.id === cardId),
    [cards, cardId],
  )

  return (
    <dialog
      ref={ref}
      className="sheet print-dialog"
      aria-labelledby="print-report-title"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div className="print-controls">
        <div className="sheet-head">
          <h2 id="print-report-title">Отчёт для печати / PDF</h2>
          <button type="button" className="link-button" onClick={onClose}>
            Закрыть
          </button>
        </div>

        <div className="print-filters">
          <label className="field-label" htmlFor="report-period">
            Период
          </label>
          <select
            id="report-period"
            className="sync-input"
            value={period}
            onChange={(e) => setPeriod(e.target.value as ReportPeriod)}
          >
            <option value="30d">Последние 30 дней</option>
            <option value="year">За этот год</option>
            <option value="all">За всё время</option>
          </select>

          <label className="field-label" htmlFor="report-card">
            Человек или место
          </label>
          <select
            id="report-card"
            className="sync-input"
            value={cardId}
            onChange={(e) => setCardId(e.target.value)}
          >
            <option value="">Все записи</option>
            {(cards ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.kind === 'person' ? 'Человек' : 'Место'})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="print-sheet-body">
        <h3 className="print-doc-title">
          SecondBrain — отчёт
          {selectedCard ? `: ${selectedCard.name}` : ''}
        </h3>
        <p className="print-doc-meta">
          Записей: {reportNotes.length} · Сформировано:{' '}
          {describeEvent(
            {
              precision: 'day',
              from: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
              to: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
            },
            now,
          )}
        </p>

        {reportNotes.length === 0 ? (
          <p className="hint">По выбранному фильтру записей нет.</p>
        ) : (
          <ul className="print-items">
            {reportNotes.slice(0, 200).map((note) => (
              <li key={note.id} className="print-item">
                <div className="print-item-meta">
                  <span>{describeEvent(note.event, now)}</span>
                  {note.kind && note.kind !== 'note' && (
                    <span> · {NOTE_KIND_LABELS[note.kind]}</span>
                  )}
                </div>
                {note.title && <div className="print-item-title">{note.title}</div>}
                <div className="print-item-text">{note.text}</div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="print-controls settings-buttons" style={{ marginTop: 12 }}>
        <button type="button" className="settings-button" onClick={() => window.print()}>
          Печать / Сохранить в PDF
        </button>
        <button type="button" className="settings-button secondary" onClick={onClose}>
          Закрыть
        </button>
      </div>
    </dialog>
  )
}
