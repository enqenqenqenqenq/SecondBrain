import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useWindowVirtualizer } from '@tanstack/react-virtual'
import { ROLE_LABELS_LOWER } from './copy'
import { openFeedWithCard, openFeedWithTag } from './feedFilters'
import { dateGroupLabel, isApproximate } from './noteFormat'
import { isFutureNote, isNoteDone, isOverdueTask, isTaskLike, NOTE_KIND_LABELS } from './planning'
import { triggerHaptic } from './preferences'
import { REPEAT_LABELS } from './reminders'
import { findRanges, makeSnippet, splitByRanges } from './search'
import { deleteNote, describeEvent, isUnreviewed, restoreNote, toggleNoteDone } from './storage'
import type { CardOfNote, LinkRole, Note } from './storage'
import { noteTags } from './tags'
import { NOTE_PRIORITY_LABELS } from './textLinks'
import { Icon } from './Icons'
import './NoteList.css'

const EMPTY_WORDS: string[] = []
const EXPAND_MIN_CHARS = 180
const VIRTUAL_THRESHOLD = 150
const isExpandable = (text: string): boolean =>
  text.length > EXPAND_MIN_CHARS || text.split('\n').length > 3

// Текст записи. При поиске найденное подсвечивается, а у длинной записи виден кусок вокруг него.
function RowText({ text, words }: { text: string; words: string[] }) {
  if (words.length === 0) return <>{text}</>
  const snippet = makeSnippet(text, findRanges(text, words))
  return (
    <>
      {splitByRanges(snippet.text, snippet.ranges).map((part, i) =>
        part.mark ? <mark key={i}>{part.text}</mark> : part.text,
      )}
    </>
  )
}

export default function NoteList({
  notes,
  now,
  words = EMPTY_WORDS,
  roles,
  noteCards,
  grouped = false,
  selectMode = false,
  selectedIds,
  onToggleSelect,
  activeId = null,
  onPreviewNote,
  onSwipeReview,
  onSwipeArchive,
}: {
  notes: Note[]
  now: Date
  words?: string[]
  // Роль человека в записи: если задана, рядом со временем показывается метка
  roles?: ReadonlyMap<string, LinkRole | null>
  // Связанные люди и места по каждой записи
  noteCards?: ReadonlyMap<string, CardOfNote[]> | null
  // Показывать заголовки групп дат при переходе к другому периоду
  grouped?: boolean
  selectMode?: boolean
  selectedIds?: ReadonlySet<string>
  onToggleSelect?: (id: string) => void
  activeId?: string | null
  onPreviewNote?: (note: Note) => void
  onSwipeReview?: (note: Note) => void
  onSwipeArchive?: (note: Note) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState(0)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set())
  const [swipeState, setSwipeState] = useState<{ id: string; dx: number } | null>(null)
  const [deletedId, setDeletedId] = useState<string | null>(null)
  const touchRef = useRef<{ id: string; x: number; y: number; active: boolean } | null>(null)
  const suppressClickIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (!deletedId) return
    const timer = window.setTimeout(() => setDeletedId(null), 5000)
    return () => window.clearTimeout(timer)
  }, [deletedId])

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const groups = useMemo(() => {
    if (!grouped) return null
    let prev = ''
    return notes.map((note) => {
      const label = dateGroupLabel(note.event, now)
      const heading = label && label !== prev ? label : null
      if (label) prev = label
      return heading
    })
  }, [grouped, notes, now])

  // Расстояние от верха страницы до списка может меняться, если над списком раскрываются фильтры,
  // баннеры или блок напоминаний — пересчитываем через ResizeObserver и resize.
  useLayoutEffect(() => {
    const measure = () => {
      const top = listRef.current ? listRef.current.getBoundingClientRect().top + window.scrollY : 0
      setOffset((prev) => (Math.abs(prev - top) < 0.5 ? prev : top))
    }
    measure()
    window.addEventListener('resize', measure)
    if (typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    if (listRef.current?.parentElement) observer.observe(listRef.current.parentElement)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  // Высоты запоминаются по номеру записи, а не по её месту в списке: при поиске под тем же
  // местом оказывается другая запись, и чужая высота давала бы наложение строк
  const getItemKey = useCallback((index: number) => notes[index].id, [notes])

  const useVirtual = notes.length > VIRTUAL_THRESHOLD

  // Виртуальный список включаем на больших лентах (>150 записей), а обычные списки
  // рендерим в естественном потоке, чтобы карточки никогда не накладывались друг на друга.
  // React Compiler в проекте не используется, поэтому его предупреждение про эту библиотеку не нужно
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useWindowVirtualizer({
    count: useVirtual ? notes.length : 0,
    getItemKey,
    estimateSize: () => 116,
    overscan: 8,
    scrollMargin: offset,
  })

  // При изменении отступа сверху (открылись фильтры/баннеры) обновляем смещение виртуализатора.
  useEffect(() => {
    if (!useVirtual) return
    const raf = requestAnimationFrame(() => virtualizer.measure())
    return () => cancelAnimationFrame(raf)
  }, [useVirtual, virtualizer, offset])

  const renderRow = (index: number, virtualStart?: number) => {
    const note = notes[index]
    const groupHeading = groups?.[index] ?? null
    const cardsOfNote = noteCards?.get(note.id) ?? []
    const shownCards = cardsOfNote.slice(0, 3)
    const extraCards = cardsOfNote.length - shownCards.length
    const tags = noteTags(note)
    const shownTags = tags.slice(0, 3)
    const extraTags = tags.length - shownTags.length
    const taskLike = isTaskLike(note)
    const done = isNoteDone(note)
    const future = isFutureNote(note, now)
    const overdue = isOverdueTask(note, now)
    const selected = Boolean(selectedIds?.has(note.id))
    const previewing = activeId === note.id
    const expanded = expandedIds.has(note.id)
    const canExpand = words.length === 0 && isExpandable(note.text)
    const swipeDx = swipeState?.id === note.id ? swipeState.dx : 0
    const canSwipe = !selectMode && Boolean(onSwipeReview || onSwipeArchive)
    const rowClass = [
      'row',
      future && !done ? 'is-future' : '',
      overdue ? 'is-overdue' : '',
      done ? 'is-done' : '',
      selected ? 'is-selected' : '',
      previewing ? 'is-previewing' : '',
      note.color ? `note-color-${note.color}` : '',
    ]
      .filter(Boolean)
      .join(' ')
    const checklist = note.checklist ?? []
    const checkDone = checklist.filter((c) => c.done).length
    const transform =
      virtualStart !== undefined
        ? `translateY(${virtualStart - virtualizer.options.scrollMargin}px)${swipeDx ? ` translateX(${swipeDx}px)` : ''}`
        : swipeDx
          ? `translateX(${swipeDx}px)`
          : undefined
    return (
      <a
        key={note.id}
        href={`#/note/${encodeURIComponent(note.id)}`}
        data-index={index}
        ref={virtualStart !== undefined ? virtualizer.measureElement : undefined}
        className={rowClass}
        style={transform ? { transform } : undefined}
        onClick={(e) => {
          if (suppressClickIdRef.current === note.id) {
            e.preventDefault()
            suppressClickIdRef.current = null
            return
          }
          if (selectMode && onToggleSelect) {
            e.preventDefault()
            onToggleSelect(note.id)
            return
          }
          if (
            onPreviewNote &&
            typeof window !== 'undefined' &&
            window.matchMedia?.('(min-width: 960px)').matches
          ) {
            e.preventDefault()
            onPreviewNote(note)
          }
        }}
        onTouchStart={(e) => {
          if (!canSwipe) return
          const t = e.changedTouches[0]
          if (t) touchRef.current = { id: note.id, x: t.clientX, y: t.clientY, active: false }
        }}
        onTouchMove={(e) => {
          const cur = touchRef.current
          if (!cur || cur.id !== note.id) return
          const t = e.changedTouches[0]
          if (!t) return
          const dx = t.clientX - cur.x
          const dy = t.clientY - cur.y
          if (!cur.active) {
            if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
              touchRef.current = null
              return
            }
            if (Math.abs(dx) < 16) return
            cur.active = true
          }
          const clamped = Math.max(-88, Math.min(88, dx))
          setSwipeState({ id: note.id, dx: clamped })
        }}
        onTouchEnd={() => {
          const cur = touchRef.current
          touchRef.current = null
          const dx = swipeState?.id === note.id ? swipeState.dx : 0
          setSwipeState(null)
          if (!cur || cur.id !== note.id || !cur.active) return
          if (Math.abs(dx) >= 72) {
            suppressClickIdRef.current = note.id
            if (dx > 0) onSwipeReview?.(note)
            else onSwipeArchive?.(note)
          }
        }}
      >
        {groupHeading && <div className="row-group">{groupHeading}</div>}
        <div className="row-card">
          {swipeDx > 24 && (
            <div className="row-swipe-hint right">
              {isUnreviewed(note) ? '✓ Разобрано' : '↺ Вернуть в неразобранные'}
            </div>
          )}
          {swipeDx < -24 && (
            <div className="row-swipe-hint left">
              {typeof note.archivedAt === 'number' ? 'Из архива' : 'В архив'}
            </div>
          )}
          <div className="row-body">
            {selectMode && (
              <input
                type="checkbox"
                className="row-select-check"
                checked={selected}
                aria-label="Выбрать запись"
                onChange={() => onToggleSelect?.(note.id)}
                onClick={(e) => e.stopPropagation()}
              />
            )}
            {taskLike && !selectMode && (
              <button
                type="button"
                className={done ? 'task-check done' : 'task-check'}
                aria-label={done ? 'Снять отметку выполнения' : 'Отметить выполненной'}
                aria-pressed={done}
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  triggerHaptic('success')
                  void toggleNoteDone(note.id)
                }}
              >
                {done ? '✓' : ''}
              </button>
            )}
            <div className="row-content">
              {note.title && <div className="row-title">{note.title}</div>}
              <div
                className={[
                  'row-text',
                  words.length > 0 ? 'searching' : '',
                  expanded ? 'expanded' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <RowText text={note.text} words={words} />
              </div>
              {canExpand && (
                <button
                  type="button"
                  className="row-expand-btn"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    toggleExpand(note.id)
                  }}
                >
                  {expanded ? 'Свернуть' : 'Показать полностью'}
                </button>
              )}
            </div>
            {!selectMode && (
              <button
                type="button"
                className="row-del-btn"
                title="Удалить в корзину"
                aria-label="Удалить запись"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  triggerHaptic('light')
                  setDeletedId(note.id)
                  void deleteNote(note.id)
                }}
              >
                ×
              </button>
            )}
          </div>
          <div className="row-meta">
            {note.pinned && (
              <span className="pin-pill" title="Закреплено" aria-label="Закреплено">
                <Icon name="pin" size={13} />
              </span>
            )}
            {note.priority && note.priority !== 'normal' && (
              <span className={`priority-pill ${note.priority}`}>
                {note.priority === 'high' ? '! ' : ''}
                {NOTE_PRIORITY_LABELS[note.priority]}
              </span>
            )}
            {isUnreviewed(note) && (
              <span className="unreviewed-dot" title="Не разобрано" aria-label="Не разобрано" />
            )}
            {note.kind && note.kind !== 'note' && (
              <span className={`kind-pill kind-${note.kind}`}>{NOTE_KIND_LABELS[note.kind]}</span>
            )}
            <span className={isApproximate(note) ? 'when approx' : 'when'}>
              {describeEvent(note.event, now)}
            </span>
            {overdue && <span className="overdue-pill">Просрочено</span>}
            {future && !done && !overdue && <span className="future-pill">Впереди</span>}
            {checklist.length > 0 && (
              <span className="check-pill">
                <Icon name="check-square" size={12} /> {checkDone}/{checklist.length}
              </span>
            )}
            {note.repeat && (
              <span className="check-pill" title={`Повтор: ${REPEAT_LABELS[note.repeat]}`}>
                ↻ {REPEAT_LABELS[note.repeat]}
              </span>
            )}
            {note.conflictOf && <span className="role">копия при конфликте</span>}
            {roles?.get(note.id) && (
              <span className="role">{ROLE_LABELS_LOWER[roles.get(note.id)!]}</span>
            )}
            {shownCards.map((entry) => (
              <button
                key={entry.card.id}
                type="button"
                className={`row-card-chip ${entry.card.kind}`}
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  openFeedWithCard(entry.card)
                }}
              >
                {entry.card.name}
              </button>
            ))}
            {extraCards > 0 && <span className="row-card-chip more">+{extraCards}</span>}
            {shownTags.map((tag) => (
              <button
                key={tag}
                type="button"
                className="tag-pill"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  openFeedWithTag(tag)
                }}
              >
                #{tag}
              </button>
            ))}
            {extraTags > 0 && <span className="row-card-chip more">+#{extraTags}</span>}
          </div>
        </div>
      </a>
    )
  }

  return (
    <>
      <div
        ref={listRef}
        className={useVirtual ? 'list virtual' : 'list'}
        style={useVirtual ? { height: virtualizer.getTotalSize() } : undefined}
      >
        {useVirtual
          ? virtualizer.getVirtualItems().map((item) => renderRow(item.index, item.start))
          : notes.map((_, index) => renderRow(index))}
      </div>
      {deletedId && (
        <div className="list-undo-toast" role="status" aria-live="polite">
          <span>Запись удалена в корзину</span>
          <button
            type="button"
            onClick={() => {
              const id = deletedId
              setDeletedId(null)
              void restoreNote(id)
            }}
          >
            Отменить
          </button>
        </div>
      )}
    </>
  )
}
