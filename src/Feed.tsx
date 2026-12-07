import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import CardFilterSheet from './CardFilterSheet'
import { EMPTY_COPY, SCREEN_TITLES, SORT_COPY, TOOLTIPS } from './copy'
import EmptyState from './EmptyState'
import ScreenSkeleton from './ScreenSkeleton'
import {
  feedSaved as saved,
  filterNotes,
  onThisDayNotes,
  pickRandomNote,
  sortFeedNotes,
  summarizeSearchResults,
} from './feedFilters'
import type { FeedScope, FeedSort, PeopleFilterMode } from './feedFilters'
import TopBar from './TopBar'
import NoteList from './NoteList'
import NotePreviewPane from './NotePreviewPane'
import TagManagerModal from './TagManagerModal'
import { getTagColors, tagColorHex } from './tagManager'
import {
  buildMorningDigest,
  isTaskLike,
  NOTE_KIND_LABELS,
  overdueTasks,
  postponeEvent,
  upcomingNotes,
} from './planning'
import { foldedFor } from './search'
import { NoteSearchIndex } from './searchIndex'
import {
  BUILTIN_PRESETS,
  clearSearchHistory,
  deleteFilterPreset,
  getSavedPresets,
  getSearchHistory,
  parseAdvancedQuery,
  pushSearchHistory,
  saveFilterPreset,
} from './searchQuery'
import type { SavedFilterPreset } from './searchQuery'
import {
  archiveNote,
  deleteNote,
  describeEvent,
  isUnreviewed,
  linkNote,
  markReviewed,
  toggleNoteDone,
  unarchiveNote,
  unmarkReviewed,
  updateNote,
  yearEvent,
} from './storage'
import type { Card, EventTime, NoteColor } from './storage'
import { collectAllTags } from './tags'
import TimeSheet from './TimeSheet'
import { useCardFeed, useCards, useNoteCards } from './useCards'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import { Icon } from './Icons'
import './Feed.css'

const feedSearchIndex = new NoteSearchIndex()

const SCOPE_OPTIONS: { value: FeedScope; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 'past', label: 'Прошлое' },
  { value: 'future', label: 'Будущее' },
  { value: 'tasks', label: 'Задачи' },
  { value: 'archived', label: 'Архив' },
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
  const [sort, setSort] = useState<FeedSort>(saved.sort)
  const [unreviewed, setUnreviewed] = useState(saved.unreviewed)
  const [unlinkedOnly, setUnlinkedOnly] = useState(saved.unlinkedOnly)
  const [period, setPeriod] = useState(saved.period)
  const [periodOpen, setPeriodOpen] = useState(false)
  const [chosenPeople, setPersonIds] = useState<string[]>(saved.personIds)
  const [personMode, setPersonMode] = useState<PeopleFilterMode>(saved.personMode)
  const [chosenPlace, setPlaceId] = useState(saved.placeId)
  const [tag, setTag] = useState(saved.tag)
  const [chooser, setChooser] = useState<'person' | 'place' | 'bulk-person' | null>(null)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [bulkTagOpen, setBulkTagOpen] = useState(false)
  const [bulkTagInput, setBulkTagInput] = useState('')
  const [tagColors, setTagColors] = useState<Record<string, NoteColor>>(getTagColors)
  const [tagManagerOpen, setTagManagerOpen] = useState(false)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [searchFocused, setSearchFocused] = useState(false)
  const [searchHistory, setSearchHistory] = useState<string[]>(getSearchHistory)
  const [customPresets, setCustomPresets] = useState<SavedFilterPreset[]>(getSavedPresets)
  const [presetFormOpen, setPresetFormOpen] = useState(false)
  const [presetName, setPresetName] = useState('')
  const [presetTag, setPresetTag] = useState('')
  const [presetQuery, setPresetQuery] = useState('')
  const [presetScope, setPresetScope] = useState<FeedScope>('all')
  const [presetUnreviewed, setPresetUnreviewed] = useState(false)
  const [presetUnlinked, setPresetUnlinked] = useState(false)
  const cards = useCards()
  const noteCards = useNoteCards()
  // Если выбранную карточку удалили, фильтр по ней не действует
  const exists = (id: string | null) =>
    id && cards?.some((c) => c.id === id) !== false ? id : null
  const personIds = useMemo(
    () => chosenPeople.filter((id) => cards?.some((c) => c.id === id) !== false),
    [chosenPeople, cards],
  )
  const placeId = exists(chosenPlace)
  const placeFeed = useCardFeed(placeId)
  // Поле реагирует сразу, а список пересчитывается без задержки ввода
  const deferred = useDeferredValue(query)
  const advanced = useMemo(() => parseAdvancedQuery(deferred), [deferred])
  const words = advanced.include

  const conflicts = useMemo(() => notes?.filter((n) => n.conflictOf) ?? [], [notes])
  const unreviewedTotal = useMemo(
    () => notes?.filter((n) => typeof n.archivedAt !== 'number' && isUnreviewed(n)).length ?? 0,
    [notes],
  )
  const linkedNoteIds = useMemo(() => (noteCards ? new Set(noteCards.keys()) : null), [noteCards])
  // Записи выбранных людей и мест. Пока они читаются, список не показываем, чтобы он не мигал неотфильтрованным.
  const linkedReady =
    (personIds.length === 0 || noteCards !== null) && (placeId === null || placeFeed !== null)
  const linked = useMemo(
    () =>
      [placeFeed]
        .filter((feed) => feed !== null)
        .map((feed) => new Set(feed.map((e) => e.note.id))),
    [placeFeed],
  )
  const peopleLinked = useMemo(() => {
    if (personIds.length === 0 || !noteCards) return []
    return personIds.map((pid) => {
      const ids = new Set<string>()
      for (const [noteId, entries] of noteCards.entries()) {
        if (entries.some((e) => e.card.id === pid)) ids.add(noteId)
      }
      return ids
    })
  }, [personIds, noteCards])
  const filters = useMemo(
    () => ({
      words,
      advanced,
      unreviewed,
      unlinkedOnly,
      linkedNoteIds,
      period,
      linked,
      peopleLinked,
      peopleMode: personMode,
      tag,
      scope,
      now,
    }),
    [
      words,
      advanced,
      unreviewed,
      unlinkedOnly,
      linkedNoteIds,
      period,
      linked,
      peopleLinked,
      personMode,
      tag,
      scope,
      now,
    ],
  )
  const allTags = useMemo(() => collectAllTags(notes ?? []), [notes])
  const shown = useMemo(() => {
    if (!notes || !linkedReady) return null
    let source = notes
    if (filters.words.length > 0 && filters.advanced?.exclude.length === 0) {
      feedSearchIndex.sync(notes)
      const candidates = feedSearchIndex.queryCandidates(filters.words)
      if (candidates) source = notes.filter((n) => candidates.has(n.id))
    }
    const filtered = filterNotes(source, filters, (n) =>
      foldedFor(n.id, n.rev, `${n.title ?? ''} ${n.text}`),
    )
    return sortFeedNotes(filtered, sort)
  }, [notes, filters, linkedReady, sort])

  const searchStats = useMemo(
    () => (query.trim() && shown ? summarizeSearchResults(shown) : null),
    [query, shown],
  )
  const onThisDay = useMemo(() => (notes ? onThisDayNotes(notes, now) : []), [notes, now])
  const overdue = useMemo(() => (notes ? overdueTasks(notes, now) : []), [notes, now])
  const upcoming = useMemo(() => (notes ? upcomingNotes(notes, now, 7) : []), [notes, now])
  const morningDigest = useMemo(
    () => (notes ? buildMorningDigest(notes, cards ?? [], now) : null),
    [notes, cards, now],
  )
  const previewNote = useMemo(
    () => (previewId && notes ? (notes.find((n) => n.id === previewId) ?? null) : null),
    [previewId, notes],
  )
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

  useEffect(() => {
    const syncSaved = () => {
      setTag(saved.tag)
      setPersonIds(saved.personIds)
      setPersonMode(saved.personMode)
      setPlaceId(saved.placeId)
    }
    window.addEventListener('secondbrain:feed-filter', syncSaved)
    return () => window.removeEventListener('secondbrain:feed-filter', syncSaved)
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
  function changeSort(value: FeedSort) {
    saved.scrollY = 0
    saved.sort = value
    setSort(value)
  }
  function changeUnreviewed(value: boolean) {
    saved.scrollY = 0
    saved.unreviewed = value
    setUnreviewed(value)
  }
  function changeUnlinkedOnly(value: boolean) {
    saved.scrollY = 0
    saved.unlinkedOnly = value
    setUnlinkedOnly(value)
  }
  function changePeriod(value: EventTime | null) {
    saved.scrollY = 0
    saved.period = value
    setPeriod(value)
  }
  function changePeople(ids: string[]) {
    saved.scrollY = 0
    saved.personIds = ids
    setPersonIds(ids)
  }
  function changePersonMode(next: PeopleFilterMode) {
    saved.scrollY = 0
    saved.personMode = next
    setPersonMode(next)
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
    !unlinkedOnly &&
    !period &&
    !tag &&
    words.length === 0 &&
    !advanced.hasOperators &&
    linked.length === 0 &&
    unreviewedTotal === 0
  const activeCount = [
    query.trim() !== '',
    scope !== 'all',
    unreviewed,
    unlinkedOnly,
    period !== null,
    personIds.length > 0,
    placeId !== null,
    tag !== null,
  ].filter(Boolean).length

  function resetAllFilters() {
    changeQuery('')
    changeScope('all')
    changeSort('newest')
    changeUnreviewed(false)
    changeUnlinkedOnly(false)
    changePeriod(null)
    changePeople([])
    changePlace(null)
    changeTag(null)
  }

  function applyPreset(preset: SavedFilterPreset) {
    changeQuery(preset.query)
    changeScope(preset.scope)
    changeSort(preset.sort)
    changeUnreviewed(preset.unreviewed)
    changeUnlinkedOnly(preset.unlinkedOnly)
    changeTag(preset.tag)
    changePeriod(null)
    changePeople([])
    changePlace(null)
  }

  function openPresetCreator() {
    if (presetFormOpen) {
      setPresetFormOpen(false)
      return
    }
    const suggested = [
      query.trim(),
      tag ? `#${tag}` : '',
      unlinkedOnly ? 'Без связей' : '',
      unreviewed ? 'Неразобранные' : '',
      scope !== 'all' ? (SCOPE_OPTIONS.find((o) => o.value === scope)?.label ?? '') : '',
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 34)
    setPresetName(suggested)
    setPresetTag(tag ?? '')
    setPresetQuery(query)
    setPresetScope(scope)
    setPresetUnreviewed(unreviewed)
    setPresetUnlinked(unlinkedOnly)
    setPresetFormOpen(true)
  }

  function submitCustomPreset() {
    const cleanName = presetName.trim()
    if (!cleanName) return
    const cleanTag = presetTag.trim().replace(/^#/, '') || null
    const nextPreset = {
      label: cleanName.slice(0, 34),
      query: presetQuery.trim(),
      scope: presetScope,
      unreviewed: presetUnreviewed,
      unlinkedOnly: presetUnlinked,
      tag: cleanTag,
      sort,
    }
    const nextPresets = saveFilterPreset(nextPreset)
    setCustomPresets(nextPresets)
    const created = nextPresets[nextPresets.length - 1]
    if (created) applyPreset(created)
    setPresetFormOpen(false)
    setPresetName('')
  }

  function openRandom() {
    const pool = shown && shown.length > 0 ? shown : (notes ?? [])
    const picked = pickRandomNote(pool)
    if (picked) window.location.hash = `#/note/${encodeURIComponent(picked.id)}`
  }

  const toggleSelectNote = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function runBulkReview() {
    for (const id of selectedIds) await markReviewed(id)
    setSelectMode(false)
    setSelectedIds(new Set())
  }

  async function runBulkArchive() {
    for (const id of selectedIds) {
      if (scope === 'archived') await unarchiveNote(id)
      else await archiveNote(id)
    }
    setSelectMode(false)
    setSelectedIds(new Set())
  }

  async function runBulkDelete() {
    for (const id of selectedIds) await deleteNote(id)
    setSelectMode(false)
    setSelectedIds(new Set())
  }

  async function runBulkAddTag() {
    const clean = bulkTagInput.trim().replace(/^#+/, '').toLowerCase()
    if (!clean || !notes) return
    const byId = new Map(notes.map((n) => [n.id, n]))
    for (const id of selectedIds) {
      const n = byId.get(id)
      if (!n) continue
      const nextTags = Array.from(new Set([...n.tagIds, clean]))
      await updateNote(id, { tagIds: nextTags })
    }
    setBulkTagInput('')
    setBulkTagOpen(false)
  }

  async function runBulkLinkCard(card: Card) {
    for (const id of selectedIds) {
      await linkNote(id, card.id, card.kind === 'person' ? 'with' : null)
    }
    setChooser(null)
  }

  const personFilterLabel =
    personIds.length === 0
      ? 'Человек'
      : personIds.length === 1
        ? nameOf(personIds[0], 'Человек')
        : personIds.length === 2
          ? `${nameOf(personIds[0], '')} ${personMode === 'or' ? '/' : '+'} ${nameOf(personIds[1], '')}`
          : `Люди: ${personIds.length}`

  const showPlanBanners =
    notes &&
    notes.length > 0 &&
    scope !== 'archived' &&
    !query.trim() &&
    !unreviewed &&
    !unlinkedOnly &&
    period === null &&
    personIds.length === 0 &&
    placeId === null &&
    tag === null

  return (
    <main className={previewNote ? 'feed has-preview' : 'feed'}>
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
          onFocus={() => setSearchFocused(true)}
          onBlur={() => {
            if (query.trim()) setSearchHistory(pushSearchHistory(query))
            window.setTimeout(() => setSearchFocused(false), 160)
          }}
          onChange={(e) => changeQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') changeQuery('')
            else if (e.key === 'Enter' && query.trim()) setSearchHistory(pushSearchHistory(query))
          }}
          placeholder="Поиск по записям"
          title={TOOLTIPS.search}
          aria-label="Поиск по записям"
          enterKeyHint="search"
          autoComplete="off"
        />
      </div>

      {searchFocused && !query.trim() && searchHistory.length > 0 && (
        <div className="search-history" role="region" aria-label="История поиска">
          {searchHistory.map((item) => (
            <button
              key={item}
              type="button"
              className="history-chip"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                changeQuery(item)
                setSearchFocused(false)
              }}
            >
              ↺ {item}
            </button>
          ))}
          <button
            type="button"
            className="history-clear"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              clearSearchHistory()
              setSearchHistory([])
            }}
          >
            Очистить
          </button>
        </div>
      )}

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
              label={personFilterLabel}
              active={personIds.length > 0}
              onOpen={() => setChooser('person')}
              onClear={() => changePeople([])}
              clearLabel="Сбросить людей"
            />
            {personIds.length >= 2 && (
              <button
                type="button"
                className="filter"
                title="Переключить условие И / ИЛИ для выбранных людей"
                onClick={() => changePersonMode(personMode === 'and' ? 'or' : 'and')}
              >
                {personMode === 'and' ? 'И' : 'ИЛИ'}
              </button>
            )}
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
            <button
              type="button"
              className="filter"
              aria-pressed={unlinkedOnly}
              onClick={() => changeUnlinkedOnly(!unlinkedOnly)}
            >
              Без людей и мест
            </button>
          </div>

          <div className="preset-bar" role="group" aria-label="Категории и подборки">
            {[...BUILTIN_PRESETS, ...customPresets].map((preset) => (
              <span key={preset.id} className="filter-group">
                <button type="button" className="preset-chip" onClick={() => applyPreset(preset)}>
                  {preset.label}
                </button>
                {!preset.builtin && (
                  <button
                    type="button"
                    className="preset-del"
                    aria-label={`Удалить категорию ${preset.label}`}
                    onClick={() => setCustomPresets(deleteFilterPreset(preset.id))}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
            <button
              type="button"
              className="preset-save"
              aria-expanded={presetFormOpen}
              onClick={openPresetCreator}
            >
              {presetFormOpen ? 'Скрыть' : '+ Своя категория'}
            </button>
          </div>

          {presetFormOpen && (
            <form
              className="preset-creator"
              onSubmit={(e) => {
                e.preventDefault()
                submitCustomPreset()
              }}
            >
              <div className="preset-creator-row">
                <input
                  type="text"
                  className="preset-creator-input"
                  placeholder="Название категории (например, Работа)"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  required
                />
                <input
                  type="text"
                  className="preset-creator-input"
                  placeholder="Тег (необязательно)"
                  value={presetTag}
                  onChange={(e) => setPresetTag(e.target.value)}
                />
              </div>
              <div className="preset-creator-row">
                <input
                  type="text"
                  className="preset-creator-input"
                  placeholder="Слово в тексте (необязательно)"
                  value={presetQuery}
                  onChange={(e) => setPresetQuery(e.target.value)}
                />
                <select
                  className="preset-creator-select"
                  aria-label="Раздел для категории"
                  value={presetScope}
                  onChange={(e) => setPresetScope(e.target.value as FeedScope)}
                >
                  {SCOPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="preset-creator-flags">
                <label className="preset-creator-check">
                  <input
                    type="checkbox"
                    checked={presetUnreviewed}
                    onChange={(e) => setPresetUnreviewed(e.target.checked)}
                  />
                  <span>Только неразобранные</span>
                </label>
                <label className="preset-creator-check">
                  <input
                    type="checkbox"
                    checked={presetUnlinked}
                    onChange={(e) => setPresetUnlinked(e.target.checked)}
                  />
                  <span>Без людей и мест</span>
                </label>
              </div>
              <div className="preset-creator-actions">
                <button
                  type="submit"
                  className="preset-creator-submit"
                  disabled={!presetName.trim()}
                >
                  Создать категорию
                </button>
                <button
                  type="button"
                  className="preset-creator-cancel"
                  onClick={() => setPresetFormOpen(false)}
                >
                  Отмена
                </button>
              </div>
            </form>
          )}

          {allTags.length > 0 && (
            <div className="tag-bar" role="group" aria-label="Фильтр по тегам">
              {allTags.slice(0, 12).map((entry) => {
                const hex = tagColorHex(entry.tag, tagColors)
                return (
                  <button
                    key={entry.tag}
                    type="button"
                    className="tag-filter"
                    aria-pressed={tag === entry.tag}
                    style={
                      hex && tag !== entry.tag
                        ? { borderColor: hex, borderLeftWidth: 3 }
                        : undefined
                    }
                    onClick={() => changeTag(tag === entry.tag ? null : entry.tag)}
                  >
                    #{entry.tag} <span className="tag-count">{entry.count}</span>
                  </button>
                )
              })}
              <button
                type="button"
                className="preset-save"
                title="Переименовать, объединить или покрасить теги"
                onClick={() => setTagManagerOpen(true)}
              >
                <Icon name="settings" size={13} /> Теги
              </button>
            </div>
          )}
          <div className="count-row">
            <p className="count" role="status">
              Записей: {shown?.length ?? 0}
              {searchStats &&
                ` · задач: ${searchStats.tasks} · событий: ${searchStats.events}${
                  searchStats.minYear !== null
                    ? searchStats.minYear === searchStats.maxYear
                      ? ` · ${searchStats.minYear} г.`
                      : ` · ${searchStats.minYear}–${searchStats.maxYear}`
                    : ''
                }`}
            </p>
            <div className="feed-tools-right">
              {shown && shown.length > 0 && (
                <button
                  type="button"
                  className={selectMode ? 'count-reset active' : 'count-reset'}
                  onClick={() => {
                    setSelectMode((v) => !v)
                    setSelectedIds(new Set())
                    setBulkTagOpen(false)
                  }}
                >
                  {selectMode ? 'Отмена' : 'Выбрать'}
                </button>
              )}
              {notes.length > 0 && (
                <button
                  type="button"
                  className="count-reset"
                  title="Открыть случайную запись для обзора"
                  onClick={openRandom}
                >
                  Случайная
                </button>
              )}
              <select
                className="sort-select"
                aria-label="Сортировка ленты"
                value={sort}
                onChange={(e) => changeSort(e.target.value as FeedSort)}
              >
                <option value="newest">{SORT_COPY.feed.newest}</option>
                <option value="oldest">{SORT_COPY.feed.oldest}</option>
                <option value="updated">{SORT_COPY.feed.updated}</option>
                <option value="priority">{SORT_COPY.feed.priority}</option>
              </select>
              {activeCount >= 2 && (
                <button type="button" className="count-reset" onClick={resetAllFilters}>
                  Сбросить всё
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {selectMode && shown && (
        <section className="bulk-bar" aria-label="Массовые действия">
          <div className="bulk-bar-top">
            <strong>Выбрано: {selectedIds.size}</strong>
            <button
              type="button"
              className="count-reset"
              onClick={() =>
                setSelectedIds(
                  selectedIds.size === shown.length ? new Set() : new Set(shown.map((n) => n.id)),
                )
              }
            >
              {selectedIds.size === shown.length ? 'Снять все' : 'Выбрать все'}
            </button>
          </div>
          <div className="bulk-bar-actions">
            <button
              type="button"
              className="bulk-btn"
              disabled={selectedIds.size === 0}
              onClick={() => void runBulkReview()}
            >
              Разобрано
            </button>
            <button
              type="button"
              className="bulk-btn"
              disabled={selectedIds.size === 0}
              onClick={() => setBulkTagOpen((v) => !v)}
            >
              + Тег
            </button>
            {cards && cards.length > 0 && (
              <button
                type="button"
                className="bulk-btn"
                disabled={selectedIds.size === 0}
                onClick={() => setChooser('bulk-person')}
              >
                + Человек
              </button>
            )}
            <button
              type="button"
              className="bulk-btn"
              disabled={selectedIds.size === 0}
              onClick={() => void runBulkArchive()}
            >
              {scope === 'archived' ? 'Из архива' : 'В архив'}
            </button>
            <button
              type="button"
              className="bulk-btn danger"
              disabled={selectedIds.size === 0}
              onClick={() => void runBulkDelete()}
            >
              Удалить
            </button>
          </div>
          {bulkTagOpen && (
            <form
              className="bulk-tag-form"
              onSubmit={(e) => {
                e.preventDefault()
                void runBulkAddTag()
              }}
            >
              <input
                type="text"
                className="bulk-tag-input"
                placeholder="Имя тега (без #)"
                value={bulkTagInput}
                onChange={(e) => setBulkTagInput(e.target.value)}
              />
              <button type="submit" className="bulk-btn" disabled={!bulkTagInput.trim()}>
                Применить
              </button>
            </form>
          )}
        </section>
      )}

      {showPlanBanners && morningDigest && morningDigest.totalCount > 0 && (
        <details className="plan-card digest" open>
          <summary className="plan-card-summary">
            {morningDigest.greeting} · на сегодня {morningDigest.totalCount}
          </summary>
          <ul className="plan-list">
            {morningDigest.birthdays.map((b) => (
              <li key={b.id} className="plan-row">
                <a className="plan-main" href={`#/card/${encodeURIComponent(b.id)}`}>
                  <span className="plan-title">
                    <Icon name="cake" size={14} /> День рождения: {b.name}
                  </span>
                </a>
              </li>
            ))}
            {morningDigest.todayTasks.map((item) => (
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
                        event: postponeEvent(item.event, 'weekend', now),
                      })
                    }
                  >
                    Выходные
                  </button>
                </div>
              </li>
            ))}
            {morningDigest.todayEvents.map((item) => (
              <li key={item.id} className="plan-row">
                <a className="plan-main" href={`#/note/${encodeURIComponent(item.id)}`}>
                  <span className="plan-title">{item.title || item.text}</span>
                  <span className="plan-meta">Событие · {describeEvent(item.event, now)}</span>
                </a>
              </li>
            ))}
          </ul>
        </details>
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
                        event: postponeEvent(item.event, 'weekend', now),
                      })
                    }
                  >
                    Выходные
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

      {showPlanBanners && onThisDay.length > 0 && (
        <details className="plan-card upcoming">
          <summary className="plan-card-summary">
            В этот день в прошлые годы · {onThisDay.length}
          </summary>
          <ul className="plan-list">
            {onThisDay.slice(0, 5).map((item) => (
              <li key={item.id} className="plan-row">
                <a className="plan-main" href={`#/note/${encodeURIComponent(item.id)}`}>
                  <span className="plan-title">{item.title || item.text}</span>
                  <span className="plan-meta">{describeEvent(item.event, now)}</span>
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}

      {shown && (
        <div className="feed-layout">
          <div className="feed-list-col">
            <NoteList
              notes={shown}
              now={now}
              words={words}
              noteCards={noteCards}
              grouped={scope !== 'archived'}
              selectMode={selectMode}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelectNote}
              activeId={previewNote?.id ?? null}
              onPreviewNote={(n) => setPreviewId((prev) => (prev === n.id ? null : n.id))}
              onSwipeReview={(n) =>
                void (isUnreviewed(n) ? markReviewed(n.id) : unmarkReviewed(n.id))
              }
              onSwipeArchive={(n) =>
                void (typeof n.archivedAt === 'number' ? unarchiveNote(n.id) : archiveNote(n.id))
              }
            />
          </div>
          {previewNote && (
            <div className="feed-preview-col">
              <NotePreviewPane
                note={previewNote}
                allNotes={notes ?? []}
                linked={noteCards?.get(previewNote.id) ?? []}
                now={now}
                onSelectNote={(targetId) => setPreviewId(targetId)}
                onClose={() => setPreviewId(null)}
              />
            </div>
          )}
        </div>
      )}

      {tagManagerOpen && notes && (
        <TagManagerModal
          notes={notes}
          onColorsChange={setTagColors}
          onClose={() => setTagManagerOpen(false)}
        />
      )}

      {notes === null && !failed && <ScreenSkeleton />}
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
        <EmptyState
          icon={<Icon name="search" size={32} />}
          title={onlyUnreviewed ? EMPTY_COPY.feedAllReviewed : EMPTY_COPY.feedNoResults}
          description={
            onlyUnreviewed
              ? 'Все текущие заметки уже привязаны или проверены.'
              : 'Попробуйте изменить запрос или сбросить фильтры.'
          }
          actionLabel={activeCount > 0 ? 'Сбросить фильтры' : undefined}
          onAction={activeCount > 0 ? resetAllFilters : undefined}
        />
      )}

      {chooser === 'person' && cards && (
        <CardFilterSheet
          title="Люди"
          cards={cards.filter((c: Card) => c.kind === 'person')}
          selectedIds={personIds}
          mode={personMode}
          onModeChange={changePersonMode}
          onToggle={(card) => {
            const existsInList = personIds.includes(card.id)
            changePeople(
              existsInList ? personIds.filter((id) => id !== card.id) : [...personIds, card.id],
            )
          }}
          onClearAll={() => changePeople([])}
          onClose={() => setChooser(null)}
        />
      )}

      {chooser === 'place' && cards && (
        <CardFilterSheet
          title="Место"
          cards={cards.filter((c: Card) => c.kind === 'place')}
          selectedId={placeId}
          onSelect={(card) => {
            changePlace(card?.id ?? null)
            setChooser(null)
          }}
          onClose={() => setChooser(null)}
        />
      )}

      {chooser === 'bulk-person' && cards && (
        <CardFilterSheet
          title="Привязать человека или место"
          cards={cards}
          selectedId={null}
          onSelect={(card) => {
            if (card) void runBulkLinkCard(card)
            else setChooser(null)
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

      <a
        className="feed-trash-fab"
        href="#/trash"
        aria-label="Корзина удалённых записей"
        title="Корзина удалённых записей"
      >
        <Icon name="trash" size={20} />
      </a>
    </main>
  )
}
