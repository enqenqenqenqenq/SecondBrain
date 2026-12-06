import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useWindowVirtualizer } from '@tanstack/react-virtual'
import { dateGroupLabel, isApproximate } from './noteFormat'
import { findRanges, makeSnippet, splitByRanges } from './search'
import { describeEvent, isUnreviewed } from './storage'
import type { CardOfNote, LinkRole, Note } from './storage'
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

  return (
    <div ref={listRef} className="list" style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((item) => {
        const note = notes[item.index]
        const groupHeading = groups?.[item.index] ?? null
        const cardsOfNote = noteCards?.get(note.id) ?? []
        const shownCards = cardsOfNote.slice(0, 3)
        const extraCards = cardsOfNote.length - shownCards.length
        return (
          <a
            key={note.id}
            href={`#/note/${encodeURIComponent(note.id)}`}
            data-index={item.index}
            ref={virtualizer.measureElement}
            className="row"
            style={{
              transform: `translateY(${item.start - virtualizer.options.scrollMargin}px)`,
            }}
          >
            {groupHeading && <div className="row-group">{groupHeading}</div>}
            <div className={words.length > 0 ? 'row-text searching' : 'row-text'}>
              <RowText text={note.text} words={words} />
            </div>
            <div className="row-meta">
              {isUnreviewed(note) && (
                <span className="unreviewed-dot" title="Не разобрано" aria-label="Не разобрано" />
              )}
              <span className={isApproximate(note) ? 'when approx' : 'when'}>
                {describeEvent(note.event, now)}
              </span>
              {note.conflictOf && <span className="role">копия при конфликте</span>}
              {roles?.get(note.id) && (
                <span className="role">
                  {roles.get(note.id) === 'with' ? 'был со мной' : 'упомянут'}
                </span>
              )}
              {shownCards.map((entry) => (
                <span key={entry.card.id} className={`row-card-chip ${entry.card.kind}`}>
                  {entry.card.name}
                </span>
              ))}
              {extraCards > 0 && <span className="row-card-chip more">+{extraCards}</span>}
            </div>
          </a>
        )
      })}
    </div>
  )
}
