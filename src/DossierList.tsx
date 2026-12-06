import { useEffect, useMemo, useState } from 'react'
import { upcomingBirthdays } from './birthdays'
import { EMPTY_COPY, SCREEN_TITLES, SORT_COPY } from './copy'
import EmptyState from './EmptyState'
import ScreenSkeleton from './ScreenSkeleton'
import TopBar from './TopBar'
import {
  avatarHue,
  cardInitials,
  compareActivityPeriods,
  dossierOverview,
  findDuplicateCards,
  findJointNotes,
  groupBirthdaysByMonth,
  longTimeNoSee,
  placeVisitAnalytics,
  sortCards,
} from './cardAnalytics'
import type { ActivityComparePeriod, DossierSort } from './cardAnalytics'
import { matchCards } from './cardSearch'
import NewCardSheet from './NewCardSheet'
import { formatBirthday } from './noteFormat'
import { withUnit } from './plural'
import { deleteCard, describeEvent, mergeCards, updateCard, watchCardStats } from './storage'
import type { Card, CardKind, CardStats } from './storage'
import { useCards, useNoteCards } from './useCards'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import { Icon } from './Icons'
import './Dossier.css'

const NOTES: [string, string, string] = ['запись', 'записи', 'записей']
const DAYS: [string, string, string] = ['день', 'дня', 'дней']
const YEARS: [string, string, string] = ['год', 'года', 'лет']

const SORT_OPTIONS: { value: DossierSort; label: string }[] = [
  { value: 'alpha', label: SORT_COPY.dossier.alpha },
  { value: 'freq', label: SORT_COPY.dossier.freq },
  { value: 'recent', label: SORT_COPY.dossier.recent },
  { value: 'stale', label: SORT_COPY.dossier.stale },
]

// «Сегодня», «Завтра» или «через 5 дней»: в пределах месяца дни считаем, а не показываем дату
const whenText = (inDays: number): string => {
  if (inDays === 0) return 'Сегодня'
  if (inDays === 1) return 'Завтра'
  return `Через ${withUnit(inDays, DAYS)}`
}

// Вкладка, поиск и сортировка помнятся, пока приложение открыто: после карточки список возвращается в тот же вид
const saved: { kind: CardKind; query: string; sort: DossierSort } = {
  kind: 'person',
  query: '',
  sort: 'alpha',
}

function useCardStats(): Map<string, CardStats> | null {
  const [stats, setStats] = useState<Map<string, CardStats> | null>(null)
  useEffect(() => watchCardStats(setStats), [])
  return stats
}

// Список досье: люди и места отдельными вкладками, поиск по имени и прозвищу, сортировка и напоминания
export default function DossierList() {
  const cards = useCards()
  const { notes } = useNotes()
  const noteCards = useNoteCards()
  const stats = useCardStats()
  const now = useNow()
  const [kind, setKind] = useState(saved.kind)
  const [query, setQuery] = useState(saved.query)
  const [sort, setSort] = useState<DossierSort>(saved.sort)
  const [groupFilter, setGroupFilter] = useState('')
  const [emptyOnly, setEmptyOnly] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [bulkGroupOpen, setBulkGroupOpen] = useState(false)
  const [bulkGroupInput, setBulkGroupInput] = useState('')
  const [comparePeriod, setComparePeriod] = useState<ActivityComparePeriod>('month')
  const [jointA, setJointA] = useState('')
  const [jointB, setJointB] = useState('')
  const [creating, setCreating] = useState(false)

  const counts = useMemo(() => {
    let person = 0
    let place = 0
    for (const c of cards ?? []) {
      if (c.kind === 'person') person++
      else place++
    }
    return { person, place }
  }, [cards])

  const peopleCards = useMemo(() => (cards ?? []).filter((c) => c.kind === 'person'), [cards])

  const groupsForKind = useMemo(() => {
    const set = new Set<string>()
    for (const c of cards ?? []) {
      if (c.kind === kind && c.group?.trim()) set.add(c.group.trim())
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ru'))
  }, [cards, kind])

  const emptyCount = useMemo(() => {
    if (!cards || !stats) return 0
    return cards.filter((c) => c.kind === kind && (stats.get(c.id)?.count ?? 0) === 0).length
  }, [cards, kind, stats])

  const shown = useMemo(() => {
    if (!cards) return null
    let base = cards.filter((c) => c.kind === kind)
    if (groupFilter) base = base.filter((c) => c.group?.trim() === groupFilter)
    if (emptyOnly && stats) base = base.filter((c) => (stats.get(c.id)?.count ?? 0) === 0)
    const filtered = matchCards(base, query)
    return query.trim() ? filtered : sortCards(filtered, stats, sort)
  }, [cards, kind, groupFilter, emptyOnly, query, sort, stats])

  // Ближайшие дни рождения и блок «давно не виделись» — напоминания без ИИ
  const soon = useMemo(() => upcomingBirthdays(cards ?? [], now, 30), [cards, now])
  const stale = useMemo(
    () => (cards && stats ? longTimeNoSee(cards, stats, now, 2, 30, 5) : []),
    [cards, stats, now],
  )
  const overview = useMemo(
    () => (cards && stats && notes ? dossierOverview(cards, stats, notes) : null),
    [cards, stats, notes],
  )
  const duplicates = useMemo(
    () => (cards ? findDuplicateCards(cards).filter((d) => d.a.kind === kind) : []),
    [cards, kind],
  )
  const periodCompare = useMemo(
    () => (notes ? compareActivityPeriods(notes, now, comparePeriod) : null),
    [notes, now, comparePeriod],
  )
  const placeStats = useMemo(
    () => (cards && noteCards && notes ? placeVisitAnalytics(cards, noteCards, notes) : null),
    [cards, noteCards, notes],
  )
  const birthdaysByMonth = useMemo(() => groupBirthdaysByMonth(cards ?? []), [cards])
  const jointNotes = useMemo(
    () =>
      notes && noteCards && jointA && jointB
        ? findJointNotes(jointA, jointB, notes, noteCards)
        : [],
    [notes, noteCards, jointA, jointB],
  )

  function changeKind(value: CardKind) {
    saved.kind = value
    setKind(value)
    setGroupFilter('')
    setSelectedIds(new Set())
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function mergeSelected() {
    if (!cards) return
    const selected = cards.filter((c) => c.kind === kind && selectedIds.has(c.id))
    if (selected.length < 2) return
    const target = selected.find((c) => c.pinned) ?? selected[0]
    for (const src of selected) {
      if (src.id !== target.id) await mergeCards(src.id, target.id)
    }
    setSelectMode(false)
    setSelectedIds(new Set())
  }

  async function applyBulkGroup() {
    const clean = bulkGroupInput.trim()
    for (const id of selectedIds) {
      await updateCard(id, { group: clean })
    }
    setBulkGroupInput('')
    setBulkGroupOpen(false)
    setSelectMode(false)
    setSelectedIds(new Set())
  }

  async function deleteSelected() {
    for (const id of selectedIds) {
      await deleteCard(id)
    }
    setSelectMode(false)
    setSelectedIds(new Set())
  }
  function changeQuery(value: string) {
    saved.query = value
    setQuery(value)
  }
  function changeSort(value: DossierSort) {
    saved.sort = value
    setSort(value)
  }

  const sub = (card: Card) => {
    const s = stats?.get(card.id)
    if (!stats) return ''
    if (!s) return 'Записей нет'
    return `${withUnit(s.count, NOTES)}, последняя ${s.last ? describeEvent(s.last, now) : ''}`
  }

  return (
    <main className="dossier">
      <TopBar
        title={SCREEN_TITLES.dossier}
        right={
          <div className="dossier-top-actions">
            <button
              type="button"
              className="dossier-graph-btn active"
              onClick={() => setCreating(true)}
            >
              {kind === 'person' ? '+ Человек' : '+ Место'}
            </button>
            {shown && shown.length > 0 && (
              <button
                type="button"
                className={selectMode ? 'dossier-graph-btn active' : 'dossier-graph-btn'}
                onClick={() => {
                  setSelectMode((v) => !v)
                  setSelectedIds(new Set())
                  setBulkGroupOpen(false)
                }}
              >
                {selectMode ? 'Готово' : 'Выбрать'}
              </button>
            )}
            <a className="dossier-graph-btn" href="#/graph" title="Открыть граф связей">
              Граф
            </a>
          </div>
        }
      />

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
          aria-label="Поиск по именам и прозвищам"
          autoComplete="off"
        />
      </div>

      <div className="segmented" role="group" aria-label="Вид карточек">
        {(['person', 'place'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => changeKind(k)}>
            {k === 'person' ? `Люди · ${counts.person}` : `Места · ${counts.place}`}
          </button>
        ))}
      </div>

      {!query.trim() && (
        <div className="sort-row" role="group" aria-label="Сортировка и фильтры списка">
          {SORT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className="sort-chip"
              aria-pressed={sort === opt.value}
              onClick={() => changeSort(opt.value)}
            >
              {opt.label}
            </button>
          ))}
          {emptyCount > 0 && (
            <button
              type="button"
              className="sort-chip"
              aria-pressed={emptyOnly}
              onClick={() => setEmptyOnly((v) => !v)}
            >
              Пустые · {emptyCount}
            </button>
          )}
          {groupsForKind.map((g) => (
            <button
              key={g}
              type="button"
              className="sort-chip"
              aria-pressed={groupFilter === g}
              onClick={() => setGroupFilter(groupFilter === g ? '' : g)}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      {selectMode && shown && (
        <section className="dossier-bulk-bar" aria-label="Массовые действия в Досье">
          <div className="dossier-bulk-top">
            <strong>Выбрано: {selectedIds.size}</strong>
            <button
              type="button"
              className="sort-chip"
              onClick={() =>
                setSelectedIds(
                  selectedIds.size === shown.length ? new Set() : new Set(shown.map((c) => c.id)),
                )
              }
            >
              {selectedIds.size === shown.length ? 'Снять все' : 'Выбрать все'}
            </button>
          </div>
          <div className="dossier-bulk-actions">
            <button
              type="button"
              className="sort-chip"
              disabled={selectedIds.size < 2}
              onClick={() => void mergeSelected()}
            >
              Объединить ({selectedIds.size})
            </button>
            <button
              type="button"
              className="sort-chip"
              disabled={selectedIds.size === 0}
              onClick={() => setBulkGroupOpen((v) => !v)}
            >
              Группа
            </button>
            <button
              type="button"
              className="sort-chip danger"
              disabled={selectedIds.size === 0}
              onClick={() => void deleteSelected()}
            >
              Удалить
            </button>
          </div>
          {bulkGroupOpen && (
            <form
              className="gift-form"
              onSubmit={(e) => {
                e.preventDefault()
                void applyBulkGroup()
              }}
            >
              <input
                type="text"
                className="gift-input"
                placeholder="Название группы (пусто — убрать)"
                value={bulkGroupInput}
                onChange={(e) => setBulkGroupInput(e.target.value)}
              />
              <button type="submit" className="sort-chip">
                Применить
              </button>
            </form>
          )}
        </section>
      )}

      {overview && (overview.totalLinks > 0 || (notes?.length ?? 0) > 0) && !query.trim() && (
        <details className="dossier-overview">
          <summary>
            Сводка по связям · {overview.totalLinks} · разобрано {overview.reviewedPercent}%
          </summary>
          <div className="overview-body">
            {overview.topPeople.length > 0 && (
              <div>
                <span className="overview-subtitle">Топ людей</span>
                <ul className="related-list">
                  {overview.topPeople.map((item) => (
                    <li key={item.card.id}>
                      <a
                        className="related-chip person"
                        href={`#/card/${encodeURIComponent(item.card.id)}`}
                      >
                        <span className="related-name">{item.card.name}</span>
                        <span className="related-count">{item.count}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {overview.topPlaces.length > 0 && (
              <div>
                <span className="overview-subtitle">Топ мест</span>
                <ul className="related-list">
                  {overview.topPlaces.map((item) => (
                    <li key={item.card.id}>
                      <a
                        className="related-chip place"
                        href={`#/card/${encodeURIComponent(item.card.id)}`}
                      >
                        <span className="related-name">{item.card.name}</span>
                        <span className="related-count">{item.count}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {periodCompare && (
              <div className="overview-compare">
                <div className="overview-compare-head">
                  <span className="overview-subtitle">Сравнение активности</span>
                  <div className="sort-row" role="group" aria-label="Период сравнения">
                    {(
                      [
                        { value: 'month', label: 'Месяц' },
                        { value: 'quarter', label: 'Квартал' },
                        { value: 'year', label: 'Год' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className="sort-chip"
                        aria-pressed={comparePeriod === opt.value}
                        onClick={() => setComparePeriod(opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="overview-compare-text">
                  {periodCompare.currentLabel}: <strong>{periodCompare.currentCount}</strong> ·{' '}
                  {periodCompare.previousLabel}: <strong>{periodCompare.previousCount}</strong>{' '}
                  <span className={periodCompare.delta >= 0 ? 'delta-pos' : 'delta-neg'}>
                    ({periodCompare.delta >= 0 ? `+${periodCompare.delta}` : periodCompare.delta})
                  </span>
                </p>
              </div>
            )}
            {placeStats && placeStats.bySeason.some((s) => s.total > 0) && (
              <div>
                <span className="overview-subtitle">Места по сезонам</span>
                <div className="season-stats-grid">
                  {placeStats.bySeason.map((bucket) => (
                    <div key={bucket.season} className="season-stat-card">
                      <strong>
                        {bucket.label}: {bucket.total}
                      </strong>
                      {bucket.topPlaces.length > 0 && (
                        <span>
                          {bucket.topPlaces.map((p) => `${p.card.name} (${p.count})`).join(', ')}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </details>
      )}

      {birthdaysByMonth.length > 0 && !query.trim() && (
        <details className="dossier-overview">
          <summary>
            Календарь дней рождения по месяцам ·{' '}
            {birthdaysByMonth.reduce((acc, b) => acc + b.items.length, 0)}
          </summary>
          <div className="bday-months-grid">
            {birthdaysByMonth.map((group) => (
              <div key={group.month} className="bday-month-box">
                <span className="overview-subtitle">{group.label}</span>
                <ul className="dupes-list">
                  {group.items.map((item) => (
                    <li key={item.card.id} className="dupe-row">
                      <span>{item.day}.</span>
                      <a href={`#/card/${encodeURIComponent(item.card.id)}`}>{item.card.name}</a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      )}

      {peopleCards.length >= 2 && !query.trim() && (
        <details className="dossier-overview">
          <summary>Совместные события двух людей</summary>
          <div className="joint-pickers">
            <select
              className="card-joint-select"
              aria-label="Первый человек"
              value={jointA}
              onChange={(e) => setJointA(e.target.value)}
            >
              <option value="">Выберите первого…</option>
              {peopleCards.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              className="card-joint-select"
              aria-label="Второй человек"
              value={jointB}
              onChange={(e) => setJointB(e.target.value)}
            >
              <option value="">Выберите второго…</option>
              {peopleCards
                .filter((p) => p.id !== jointA)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </div>
          {jointA &&
            jointB &&
            (jointNotes.length === 0 ? (
              <p className="hint">Совместных записей пока не найдено.</p>
            ) : (
              <ul className="dupes-list">
                {jointNotes.slice(0, 12).map((n) => (
                  <li key={n.id} className="dupe-row">
                    <a href={`#/note/${encodeURIComponent(n.id)}`}>
                      {n.title || n.text.slice(0, 60)}
                    </a>
                    <span className="dupe-reason">{describeEvent(n.event, now)}</span>
                  </li>
                ))}
              </ul>
            ))}
        </details>
      )}

      {soon.length > 0 && (
        <section className="birthdays" aria-labelledby="birthdays-title">
          <h2 id="birthdays-title">Скоро день рождения</h2>
          <ul>
            {soon.map(({ card, inDays, turns }) => (
              <li key={card.id}>
                <a href={`#/card/${encodeURIComponent(card.id)}`}>
                  <span className="birthday-when">{whenText(inDays)}</span>
                  <span className="birthday-who">{card.name}</span>
                  {turns !== null && (
                    <span className="birthday-turns">{withUnit(turns, YEARS)}</span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {kind === 'person' && !query.trim() && stale.length > 0 && (
        <section className="birthdays stale-contacts" aria-labelledby="stale-title">
          <h2 id="stale-title">Давно не виделись</h2>
          <ul>
            {stale.map(({ card, days, goalDays }) => (
              <li key={card.id}>
                <a href={`#/card/${encodeURIComponent(card.id)}`}>
                  <span className="birthday-when">
                    {withUnit(days, DAYS)} назад{card.contactGoalDays ? ` (цель ${goalDays})` : ''}
                  </span>
                  <span className="birthday-who">{card.name}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {duplicates.length > 0 && !query.trim() && (
        <details className="dossier-overview dossier-dupes">
          <summary>Возможные дубли · {duplicates.length}</summary>
          <ul className="dupes-list">
            {duplicates.slice(0, 6).map((d) => (
              <li key={`${d.a.id}-${d.b.id}`} className="dupe-row">
                <a href={`#/card/${encodeURIComponent(d.a.id)}`}>{d.a.name}</a>
                <span>и</span>
                <a href={`#/card/${encodeURIComponent(d.b.id)}`}>{d.b.name}</a>
                <span className="dupe-reason">({d.reason})</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <ul className="dossier-list">
        {shown?.map((card) => {
          const selected = selectedIds.has(card.id)
          return (
            <li key={card.id}>
              <a
                href={`#/card/${encodeURIComponent(card.id)}`}
                className={selected ? 'dossier-row selected' : 'dossier-row'}
                onClick={(e) => {
                  if (selectMode) {
                    e.preventDefault()
                    toggleSelect(card.id)
                  }
                }}
              >
                {selectMode && (
                  <input
                    type="checkbox"
                    className="dossier-select-check"
                    checked={selected}
                    aria-label={`Выбрать ${card.name}`}
                    onChange={() => toggleSelect(card.id)}
                    onClick={(e) => e.stopPropagation()}
                  />
                )}
                {card.avatar && card.avatar.startsWith('data:') ? (
                  <img className="dossier-avatar img" src={card.avatar} alt="" />
                ) : card.avatar ? (
                  <span className="dossier-avatar emoji" aria-hidden="true">
                    {card.avatar}
                  </span>
                ) : card.kind === 'person' ? (
                  <span
                    className="dossier-avatar"
                    aria-hidden="true"
                    style={{ ['--hue' as string]: avatarHue(card.name) }}
                  >
                    {cardInitials(card.name)}
                  </span>
                ) : (
                  <span className="dossier-avatar place" aria-hidden="true">
                    <svg
                      viewBox="0 0 20 20"
                      width="16"
                      height="16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    >
                      <path d="M10 18s5.5-5 5.5-9.5a5.5 5.5 0 1 0-11 0C4.5 13 10 18 10 18Z" />
                      <circle cx="10" cy="8.5" r="2" />
                    </svg>
                  </span>
                )}
                <span className="dossier-row-main">
                  <span className="dossier-row-name">
                    {card.pinned ? '★ ' : ''}
                    {card.name}
                    {card.rating ? ` · ★${card.rating}` : ''}
                  </span>
                  <span className="dossier-row-sub">
                    {card.group ? `${card.group} · ` : ''}
                    {sub(card)}
                  </span>
                </span>
                {card.birthday && (
                  <span className="birthday-chip">
                    ДР {formatBirthday({ ...card.birthday, year: undefined })}
                  </span>
                )}
                <span className="dossier-row-arrow" aria-hidden="true">
                  ›
                </span>
              </a>
            </li>
          )
        })}
      </ul>
      {cards === null && <ScreenSkeleton />}
      {shown?.length === 0 && (
        <EmptyState
          icon={<Icon name={kind === 'person' ? 'person' : 'place'} size={32} />}
          title={
            cards && cards.some((c) => c.kind === kind)
              ? EMPTY_COPY.dossierSearchEmpty
              : EMPTY_COPY.dossierEmpty
          }
          actionLabel={
            cards && cards.some((c) => c.kind === kind) ? 'Сбросить поиск' : 'Создать карточку'
          }
          onAction={() => {
            if (cards && cards.some((c) => c.kind === kind)) {
              changeQuery('')
              setGroupFilter('')
              setEmptyOnly(false)
            } else {
              setCreating(true)
            }
          }}
        />
      )}

      <button
        type="button"
        className="fab"
        aria-label="Новая карточка"
        onClick={() => setCreating(true)}
      >
        +
      </button>
      {creating && <NewCardSheet initialKind={kind} onClose={() => setCreating(false)} />}
    </main>
  )
}
