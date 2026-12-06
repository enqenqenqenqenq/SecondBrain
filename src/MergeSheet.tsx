import { useEffect, useRef, useState } from 'react'
import { matchCards } from './cardSearch'
import { CONFIRM_COPY } from './copy'
import type { Card } from './storage'
import './CardPicker.css'

// Окно объединения дублей: выбираем, с какой карточкой слить текущую, и подтверждаем.
// Текущая карточка уходит, выбранная остаётся: её имя, адрес и заполненные поля главнее.
export default function MergeSheet({
  card,
  cards,
  onMerge,
  onClose,
}: {
  card: Card
  cards: Card[] // только живые карточки того же вида, без текущей
  onMerge: (targetId: string) => Promise<void>
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<Card | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])

  const found = matchCards(cards, query)

  async function merge() {
    if (!chosen || busy) return
    setBusy(true)
    setFailed(false)
    try {
      await onMerge(chosen.id)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={ref}
      className="sheet picker"
      aria-labelledby="merge-title"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div className="sheet-head">
        <h2 id="merge-title">{chosen ? CONFIRM_COPY.mergeTitle : 'Объединить с дублем'}</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Закрыть
        </button>
      </div>

      {chosen === null ? (
        <>
          <input
            type="search"
            className="picker-search"
            placeholder="Имя карточки, которая останется"
            aria-label="Имя карточки, которая останется"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <ul className="picker-list">
            {found.map((item) => (
              <li key={item.id}>
                <button type="button" className="picker-choice" onClick={() => setChosen(item)}>
                  <span className="picker-name">{item.name}</span>
                  {item.aliases.length > 0 && (
                    <span className="picker-sub">{item.aliases.join(', ')}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          {found.length === 0 && (
            <p className="empty">
              {cards.length === 0 ? 'Других карточек этого вида нет' : 'Ничего не найдено'}
            </p>
          )}
        </>
      ) : (
        <div className="merge-confirm">
          <p>
            «{card.name}» перейдёт в «{chosen.name}». Записи, прозвища и анкета останутся, а
            карточка «{card.name}» скроется.
          </p>
          {failed && <p className="settings-error">Не удалось объединить. Попробуйте ещё раз.</p>}
          <div className="merge-actions">
            <button
              type="button"
              className="picker-choice"
              onClick={() => void merge()}
              disabled={busy}
            >
              {busy ? 'Объединяю…' : CONFIRM_COPY.mergeAction}
            </button>
            <button
              type="button"
              className="picker-choice"
              onClick={() => setChosen(null)}
              disabled={busy}
            >
              Выбрать другую
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}
