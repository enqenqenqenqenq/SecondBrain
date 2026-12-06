import { useEffect, useMemo, useState } from 'react'
import { upcomingBirthdays } from './birthdays'
import { EMPTY_COPY, SCREEN_TITLES } from './copy'
import TopBar from './TopBar'
import {
  avatarHue,
  cardInitials,
  dossierOverview,
  findDuplicateCards,
  longTimeNoSee,
  sortCards,
} from './cardAnalytics'
import type { DossierSort } from './cardAnalytics'
import { matchCards } from './cardSearch'
import NewCardSheet from './NewCardSheet'
import { formatBirthday } from './noteFormat'
import { withUnit } from './plural'
import { describeEvent, watchCardStats } from './storage'
import type { Card, CardKind, CardStats } from './storage'
import { useCards } from './useCards'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import './Dossier.css'

const NOTES: [string, string, string] = ['запись', 'записи', 'записей']
const DAYS: [string, string, string] = ['день', 'дня', 'дней']
const YEARS: [string, string, string] = ['год', 'года', 'лет']

const SORT_OPTIONS: { value: DossierSort; label: string }[] = [
  { value: 'alpha', label: 'По имени' },
  { value: 'freq', label: 'Частые' },
  { value: 'recent', label: 'Недавние' },
  { value: 'stale', label: 'Давно' },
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
  const stats = useCardStats()
  const now = useNow()
  const [kind, setKind] = useState(saved.kind)
  const [query, setQuery] = useState(saved.query)
  const [sort, setSort] = useState<DossierSort>(saved.sort)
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

  const shown = useMemo(() => {
    if (!cards) return null
    const filtered = matchCards(
      cards.filter((c) => c.kind === kind),
      query,
    )
    return query.trim() ? filtered : sortCards(filtered, stats, sort)
  }, [cards, kind, query, sort, stats])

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

  function changeKind(value: CardKind) {
    saved.kind = value
    setKind(value)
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
          <a className="dossier-graph-btn" href="#/graph" title="Открыть граф связей">
            Граф
          </a>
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
        <div className="sort-row" role="group" aria-label="Сортировка списка">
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
        </div>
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
          </div>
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
            {stale.map(({ card, days }) => (
              <li key={card.id}>
                <a href={`#/card/${encodeURIComponent(card.id)}`}>
                  <span className="birthday-when">{withUnit(days, DAYS)} назад</span>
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
        {shown?.map((card) => (
          <li key={card.id}>
            <a href={`#/card/${encodeURIComponent(card.id)}`} className="dossier-row">
              {card.kind === 'person' ? (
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
                </span>
                <span className="dossier-row-sub">{sub(card)}</span>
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
        ))}
      </ul>
      {shown?.length === 0 && (
        <p className="empty">
          {cards && cards.some((c) => c.kind === kind)
            ? EMPTY_COPY.dossierSearchEmpty
            : EMPTY_COPY.dossierEmpty}
        </p>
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
