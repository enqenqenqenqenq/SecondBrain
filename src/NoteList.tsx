import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useWindowVirtualizer } from '@tanstack/react-virtual'
import { ROLE_LABELS_LOWER } from './copy'
import { openFeedWithCard, openFeedWithTag } from './feedFilters'
import { dateGroupLabel, isApproximate } from './noteFormat'
import { isFutureNote, isNoteDone, isOverdueTask, isTaskLike, NOTE_KIND_LABELS } from './planning'
import { REPEAT_LABELS } from './reminders'
import { findRanges, makeSnippet, splitByRanges } from './search'
import { describeEvent, isUnreviewed, toggleNoteDone } from './storage'
import type { CardOfNote, LinkRole, Note } from './storage'
import { noteTags } from './tags'
import { NOTE_PRIORITY_LABELS } from './textLinks'
import './NoteList.css'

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
  words = [],
  roles,
  noteCards,
  grouped = false,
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
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState(0)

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

  // Виртуальный список: в странице только видимые записи, поэтому лента не тормозит на тысячах
  // React Compiler в проекте не используется, поэтому его предупреждение про эту библиотеку не нужно
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useWindowVirtualizer({
    count: notes.length,
    getItemKey,
    estimateSize: () => 84,
    overscan: 8,
    scrollMargin: offset,
  })

  // Пересчитываем замеры виртуальных строк при изменении чипов, групп и отступов,
  // чтобы строки никогда не наезжали друг на друга после асинхронной загрузки связей.
  useLayoutEffect(() => {
    virtualizer.measure()
  }, [virtualizer, notes, noteCards, groups, words, offset])

  return (
    <div ref={listRef} className="list" style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((item) => {
        const note = notes[item.index]
        const groupHeading = groups?.[item.index] ?? null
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
        const rowClass = [
          'row',
          future && !done ? 'is-future' : '',
          overdue ? 'is-overdue' : '',
          done ? 'is-done' : '',
          note.color ? `note-color-${note.color}` : '',
        ]
          .filter(Boolean)
          .join(' ')
        const checklist = note.checklist ?? []
        const checkDone = checklist.filter((c) => c.done).length
        return (
          <a
            key={note.id}
            href={`#/note/${encodeURIComponent(note.id)}`}
            data-index={item.index}
            ref={virtualizer.measureElement}
            className={rowClass}
            style={{
              transform: `translateY(${item.start - virtualizer.options.scrollMargin}px)`,
            }}
          >
            {groupHeading && <div className="row-group">{groupHeading}</div>}
            <div className="row-body">
              {taskLike && (
                <button
                  type="button"
                  className={done ? 'task-check done' : 'task-check'}
                  aria-label={done ? 'Снять отметку выполнения' : 'Отметить выполненной'}
                  aria-pressed={done}
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    void toggleNoteDone(note.id)
                  }}
                >
                  {done ? '✓' : ''}
                </button>
              )}
              <div className="row-content">
                {note.title && <div className="row-title">{note.title}</div>}
                <div className={words.length > 0 ? 'row-text searching' : 'row-text'}>
                  <RowText text={note.text} words={words} />
                </div>
              </div>
            </div>
            <div className="row-meta">
              {note.pinned && (
                <span className="pin-pill" title="Закреплено">
                  📌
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
                  ☑ {checkDone}/{checklist.length}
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
          </a>
        )
      })}
    </div>
  )
}
