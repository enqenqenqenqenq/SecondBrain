import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import CardFilterSheet from './CardFilterSheet'
import { EMPTY_COPY, SCREEN_TITLES } from './copy'
import { feedSaved as saved, filterNotes } from './feedFilters'
import type { FeedScope } from './feedFilters'
import TopBar from './TopBar'
import NoteList from './NoteList'
import {
  isTaskLike,
  NOTE_KIND_LABELS,
  overdueTasks,
  postponeEvent,
  upcomingNotes,
} from './planning'
import { foldedFor, parseQuery } from './search'
import { describeEvent, isUnreviewed, toggleNoteDone, updateNote, yearEvent } from './storage'
import type { Card, EventTime } from './storage'
import { collectAllTags } from './tags'
import TimeSheet from './TimeSheet'
import { useCardFeed, useCards, useNoteCards } from './useCards'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import './Feed.css'

const SCOPE_OPTIONS: { value: FeedScope; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 'past', label: 'Прошлое' },
  { value: 'future', label: 'Будущее' },
  { value: 'tasks', label: 'Задачи' },
]

// Кнопка фильтра с крестиком сброса
function Filter({
  label,
  active,
  onOpen,
  onClear,
  clearLabel,
}: {
  label: string
  active: boolean
  onOpen: () => void
  onClear: () => void
  clearLabel: string
}) {
  return (
    <span className="filter-group">
      <button type="button" className="filter" aria-pressed={active} onClick={onOpen}>
        {label}
      </button>
      {active && (
        <button type="button" className="filter-clear" aria-label={clearLabel} onClick={onClear}>
          ×
        </button>
      )}
    </span>
  )
}

export default function Feed() {
  const { notes, failed } = useNotes()
  const now = useNow()
  const [query, setQuery] = useState(saved.query)
  const [scope, setScope] = useState<FeedScope>(saved.scope)
  const [unreviewed, setUnreviewed] = useState(saved.unreviewed)
  const [period, setPeriod] = useState(saved.period)
  const [periodOpen, setPeriodOpen] = useState(false)
  const [chosenPerson, setPersonId] = useState(saved.personId)
  const [chosenPlace, setPlaceId] = useState(saved.placeId)
  const [tag, setTag] = useState(saved.tag)
  const [chooser, setChooser] = useState<'person' | 'place' | null>(null)
  const cards = useCards()
  const noteCards = useNoteCards()
  // Если выбранную карточку удалили, фильтр по ней не действует
  const exists = (id: string | null) =>
    id && cards?.some((c) => c.id === id) !== false ? id : null
  const personId = exists(chosenPerson)
  const placeId = exists(chosenPlace)
  const personFeed = useCardFeed(personId)
  const placeFeed = useCardFeed(placeId)
  // Поле реагирует сразу, а список пересчитывается без задержки ввода
  const deferred = useDeferredValue(query)
  const words = useMemo(() => parseQuery(deferred), [deferred])

  const conflicts = useMemo(() => notes?.filter((n) => n.conflictOf) ?? [], [notes])
  const unreviewedTotal = useMemo(() => notes?.filter(isUnreviewed).length ?? 0, [notes])
  // Записи выбранных людей и мест. Пока они читаются, список не показываем, чтобы он не мигал неотфильтрованным.
  const linkedReady =
    (personId === null || personFeed !== null) && (placeId === null || placeFeed !== null)
  const linked = useMemo(
    () =>
      [personFeed, placeFeed]
        .filter((feed) => feed !== null)
        .map((feed) => new Set(feed.map((e) => e.note.id))),
    [personFeed, placeFeed],
  )
  const filters = useMemo(
    () => ({ words, unreviewed, period, linked, tag, scope, now }),
    [words, unreviewed, period, linked, tag, scope, now],
  )
  const allTags = useMemo(() => collectAllTags(notes ?? []), [notes])
  const shown = useMemo(
    () =>
      notes && linkedReady
        ? filterNotes(notes, filters, (n) => foldedFor(n.id, n.rev, `${n.title ?? ''} ${n.text}`))
        : null,
    [notes, filters, linkedReady],
  )

  const overdue = useMemo(() => (notes ? overdueTasks(notes, now) : []), [notes, now])
  const upcoming = useMemo(() => (notes ? upcomingNotes(notes, now, 7) : []), [notes, now])
  const restoredRef = useRef(false)

  useEffect(() => {
    if (shown === null || restoredRef.current) return
    restoredRef.current = true
    if (saved.scrollY > 0) {
      const targetY = saved.scrollY
      requestAnimationFrame(() =>
        window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior }),
      )
    }
  }, [shown])

  useEffect(() => {
    const onScroll = () => {
      if (restoredRef.current) saved.scrollY = window.scrollY
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  function changeQuery(value: string) {
    saved.scrollY = 0
    saved.query = value
    setQuery(value)
  }
  function changeScope(value: FeedScope) {
    saved.scrollY = 0
    saved.scope = value
    setScope(value)
  }
  function changeUnreviewed(value: boolean) {
    saved.scrollY = 0
    saved.unreviewed = value
    setUnreviewed(value)
  }
  function changePeriod(value: EventTime | null) {
    saved.scrollY = 0
    saved.period = value
    setPeriod(value)
  }
  function changePerson(value: string | null) {
    saved.scrollY = 0
    saved.personId = value
    setPersonId(value)
  }
  function changePlace(value: string | null) {
    saved.scrollY = 0
    saved.placeId = value
    setPlaceId(value)
  }
  function changeTag(value: string | null) {
    saved.scrollY = 0
    saved.tag = value
    setTag(value)
  }
  const nameOf = (id: string | null, fallback: string) =>
    (id && cards?.find((c) => c.id === id)?.name) || fallback

  const nothingFound = notes && notes.length > 0 && shown?.length === 0
  const onlyUnreviewed =
    unreviewed &&
    !period &&
    !tag &&
    words.length === 0 &&
    linked.length === 0 &&
    unreviewedTotal === 0
  const activeCount = [
    query.trim() !== '',
    scope !== 'all',
    unreviewed,
    period !== null,
    personId !== null,
    placeId !== null,
    tag !== null,
  ].filter(Boolean).length

  function resetAllFilters() {
    changeQuery('')
    changeScope('all')
    changeUnreviewed(false)
    changePeriod(null)
    changePerson(null)
    changePlace(null)
    changeTag(null)
  }

  const showPlanBanners =
    notes &&
    notes.length > 0 &&
    !query.trim() &&
    !unreviewed &&
    period === null &&
    personId === null &&
    placeId === null &&
    tag === null

  return (
    <main className="feed">
      <TopBar
        title={SCREEN_TITLES.feed}
        right={
          <a className="feed-compose-btn" href="#/compose" title="Открыть обычную запись">
            + Запись
          </a>
        }
      />

      {conflicts.length > 0 && (
        <a
          className="conflict-banner"
          href={`#/note/${encodeURIComponent(conflicts[0].id)}`}
          role="alert"
        >
          <span>
            Конфликтов синхронизации: {conflicts.length}. Нажмите, чтобы выбрать или объединить
            версии
          </span>
          <span aria-hidden="true">›</span>
        </a>
      )}

      <div className="search">
        <svg className="search-icon" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <line x1="12.7" y1="12.7" x2="17" y2="17" stroke="currentColor" strokeWidth="1.8" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(e) => changeQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && changeQuery('')}
          placeholder="Поиск"
          aria-label="Поиск по записям"
          enterKeyHint="search"
          autoComplete="off"
        />
      </div>

      {notes && (
        <>
          <div className="segmented" role="group" aria-label="Раздел ленты">
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={scope === opt.value}
                onClick={() => changeScope(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="filters">
            <Filter
              label={period ? describeEvent(period, now) : 'Период'}
              active={period !== null}
              onOpen={() => setPeriodOpen(true)}
              onClear={() => changePeriod(null)}
              clearLabel="Сбросить период"
            />
            <Filter
              label={nameOf(personId, 'Человек')}
              active={personId !== null}
              onOpen={() => setChooser('person')}
              onClear={() => changePerson(null)}
              clearLabel="Сбросить человека"
            />
            <Filter
              label={nameOf(placeId, 'Место')}
              active={placeId !== null}
              onOpen={() => setChooser('place')}
              onClear={() => changePlace(null)}
              clearLabel="Сбросить место"
            />
            <button
              type="button"
              className="filter"
              aria-pressed={unreviewed}
              onClick={() => changeUnreviewed(!unreviewed)}
            >
              Неразобранные <span className="badge">{unreviewedTotal}</span>
            </button>
          </div>
          {allTags.length > 0 && (
            <div className="tag-bar" role="group" aria-label="Фильтр по тегам">
              {allTags.slice(0, 12).map((entry) => (
                <button
                  key={entry.tag}
                  type="button"
                  className="tag-filter"
                  aria-pressed={tag === entry.tag}
                  onClick={() => changeTag(tag === entry.tag ? null : entry.tag)}
                >
                  #{entry.tag} <span className="tag-count">{entry.count}</span>
                </button>
              ))}
            </div>
          )}
          <div className="count-row">
            <p className="count" role="status">
              Записей: {shown?.length ?? 0}
            </p>
            {activeCount >= 2 && (
              <button type="button" className="count-reset" onClick={resetAllFilters}>
                Сбросить всё
              </button>
            )}
          </div>
        </>
      )}

      {showPlanBanners && overdue.length > 0 && (
        <section className="plan-card overdue" aria-label="Просроченные задачи">
          <div className="plan-card-head">
            <h2>Просрочено · {overdue.length}</h2>
          </div>
          <ul className="plan-list">
            {overdue.slice(0, 5).map((item) => (
              <li key={item.id} className="plan-row">
                <button
                  type="button"
                  className="task-check"
                  aria-label="Отметить выполненной"
                  onClick={() => void toggleNoteDone(item.id)}
                />
                <a className="plan-main" href={`#/note/${encodeURIComponent(item.id)}`}>
                  <span className="plan-title">{item.title || item.text}</span>
                  <span className="plan-meta">{describeEvent(item.event, now)}</span>
                </a>
                <div className="plan-postpone">
                  <button
                    type="button"
                    onClick={() =>
                      void updateNote(item.id, { event: postponeEvent(item.event, 'today', now) })
                    }
                  >
                    Сегодня
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updateNote(item.id, {
                        event: postponeEvent(item.event, 'tomorrow', now),
                      })
                    }
                  >
                    Завтра
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updateNote(item.id, {
                        event: postponeEvent(item.event, 'nextWeek', now),
                      })
                    }
                  >
                    +7д
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {showPlanBanners && upcoming.length > 0 && (
        <details className="plan-card upcoming" open={scope === 'future' || scope === 'tasks'}>
          <summary className="plan-card-summary">Предстоящие на 7 дней · {upcoming.length}</summary>
          <ul className="plan-list">
            {upcoming.slice(0, 7).map((item) => (
              <li key={item.id} className="plan-row">
                {isTaskLike(item) && (
                  <button
                    type="button"
                    className="task-check"
                    aria-label="Отметить выполненной"
                    onClick={() => void toggleNoteDone(item.id)}
                  />
                )}
                <a className="plan-main" href={`#/note/${encodeURIComponent(item.id)}`}>
                  <span className="plan-title">{item.title || item.text}</span>
                  <span className="plan-meta">
                    {item.kind && item.kind !== 'note' ? `${NOTE_KIND_LABELS[item.kind]} · ` : ''}
                    {describeEvent(item.event, now)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}

      {shown && <NoteList notes={shown} now={now} words={words} noteCards={noteCards} grouped />}

      {failed && <p className="empty">Не удалось прочитать записи</p>}
      {notes?.length === 0 && (
        <section className="onboarding" aria-label="Первое знакомство">
          <h2>Добро пожаловать в SecondBrain</h2>
          <ol>
            <li>
              <strong>Пишите мысли на ходу</strong> — поле ввода на вкладке «Запись» открыто сразу и
              работает без интернета.
            </li>
            <li>
              <strong>Ставьте @</strong>, чтобы сразу привязать человека или место, а дату можно
              писать словами («вчера», «летом»).
            </li>
            <li>
              <strong>Разбирайте в «Итогах»</strong> — превращайте быстрые черновики в связанные
              досье.
            </li>
          </ol>
          <div className="onboarding-actions">
            <a className="onboarding-cta" href="#/">
              Записать первую мысль
            </a>
            <a className="onboarding-secondary" href="#/settings">
              Примеры в настройках
            </a>
          </div>
        </section>
      )}
      {nothingFound && (
        <p className="empty">
          {onlyUnreviewed ? EMPTY_COPY.feedAllReviewed : EMPTY_COPY.feedNoResults}
        </p>
      )}

      {chooser && cards && (
        <CardFilterSheet
          title={chooser === 'person' ? 'Человек' : 'Место'}
          cards={cards.filter((c: Card) => c.kind === chooser)}
          selectedId={chooser === 'person' ? personId : placeId}
          onSelect={(card) => {
            if (chooser === 'person') changePerson(card?.id ?? null)
            else changePlace(card?.id ?? null)
            setChooser(null)
          }}
          onClose={() => setChooser(null)}
        />
      )}

      {periodOpen && (
        <TimeSheet
          title="Период"
          precisions={['day', 'month', 'season', 'year', 'range']}
          event={period ?? yearEvent(now.getFullYear())}
          now={now}
          onSave={(event) => {
            changePeriod(event)
            setPeriodOpen(false)
          }}
          onClose={() => setPeriodOpen(false)}
        />
      )}
    </main>
  )
}
