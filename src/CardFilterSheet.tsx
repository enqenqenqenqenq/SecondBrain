import { useEffect, useRef, useState } from 'react'
import { EMPTY_COPY } from './copy'
import { matchCards } from './cardSearch'
import type { PeopleFilterMode } from './feedFilters'
import type { Card } from './storage'
import './CardPicker.css'

// Окно выбора одного или нескольких людей/мест для фильтра или массовой привязки
export default function CardFilterSheet({
  title,
  cards,
  selectedId,
  onSelect,
  selectedIds,
  onToggle,
  mode,
  onModeChange,
  onClearAll,
  onClose,
}: {
  title: string
  cards: Card[]
  selectedId?: string | null
  onSelect?: (card: Card | null) => void
  selectedIds?: string[]
  onToggle?: (card: Card) => void
  mode?: PeopleFilterMode
  onModeChange?: (mode: PeopleFilterMode) => void
  onClearAll?: () => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const multi = Boolean(onToggle && selectedIds)

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])

  const found = matchCards(cards, query)

  return (
    <dialog
      ref={ref}
      className="sheet picker"
      aria-labelledby="filter-sheet-title"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target !== ref.current) return
        const box = ref.current?.getBoundingClientRect()
        if (!box) return
        const outside =
          e.clientX < box.left ||
          e.clientX > box.right ||
          e.clientY < box.top ||
          e.clientY > box.bottom
        if (outside) onClose()
      }}
    >
      <div className="sheet-head">
        <h2 id="filter-sheet-title">{title}</h2>
        <button type="button" className="link-button" onClick={onClose}>
          {multi ? 'Готово' : 'Закрыть'}
        </button>
      </div>
      {multi && onModeChange && (
        <div className="segmented" role="group" aria-label="Условие по людям">
          <button type="button" aria-pressed={mode !== 'or'} onClick={() => onModeChange('and')}>
            И (все выбранные)
          </button>
          <button type="button" aria-pressed={mode === 'or'} onClick={() => onModeChange('or')}>
            ИЛИ (любой)
          </button>
        </div>
      )}
      <input
        type="search"
        className="picker-search"
        placeholder="Имя или прозвище"
        aria-label="Имя или прозвище"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoFocus
      />
      <ul className="picker-list">
        {found.map((card) => {
          const active = multi ? selectedIds!.includes(card.id) : card.id === selectedId
          return (
            <li key={card.id}>
              <button
                type="button"
                className="picker-choice"
                aria-pressed={active}
                onClick={() => (multi ? onToggle?.(card) : onSelect?.(card))}
              >
                <span className="picker-name">
                  {active ? '✓ ' : ''}
                  {card.name}
                </span>
                {card.aliases.length > 0 && (
                  <span className="picker-sub">{card.aliases.join(', ')}</span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
      {found.length === 0 && <p className="empty">{EMPTY_COPY.pickerEmpty}</p>}
      {multi && selectedIds && selectedIds.length > 0 && onClearAll && (
        <button type="button" className="settings-button secondary" onClick={onClearAll}>
          Сбросить выбранных ({selectedIds.length})
        </button>
      )}
      {!multi && selectedId && onSelect && (
        <button type="button" className="settings-button secondary" onClick={() => onSelect(null)}>
          Сбросить
        </button>
      )}
    </dialog>
  )
}
