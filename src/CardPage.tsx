import { useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { avatarHue, buildCardSummary, cardInitials, monthlyActivity } from './cardAnalytics'
import { EMPTY_COPY, ROLE_LABELS } from './copy'
import { download } from './download'
import EditCardSheet from './EditCardSheet'
import { exportContactMarkdown } from './exporters/formats'
import { formatBirthday } from './noteFormat'
import MergeSheet from './MergeSheet'
import NoteList from './NoteList'
import { isNoteDone, isTaskLike, NOTE_KIND_LABELS } from './planning'
import { withUnit } from './plural'
import PrintReportModal from './PrintReportModal'
import { prefillQuickEntry } from './quickEntryPrefill'
import { foldedFor, matches, parseQuery } from './search'
import {
  deleteCard,
  describeEvent,
  formatMinute,
  mergeCards,
  toggleNoteDone,
  updateCard,
  watchCard,
} from './storage'
import type { Card, LinkRole } from './storage'
import { factHref, mapsHref } from './textLinks'
import { useCardFeed, useCards, useNoteCards, useRelatedCards } from './useCards'
import { useNow } from './useNow'
import './NoteCard.css'
import { Icon } from './Icons'
import './Feed.css'
import './Dossier.css'

const DAYS: [string, string, string] = ['день', 'дня', 'дней']
const NOTES: [string, string, string] = ['запись', 'записи', 'записей']

type RoleFilter = 'all' | LinkRole

// Назад в то место, откуда пришли, а если пришли по прямой ссылке, то в досье
function goBack(e: MouseEvent<HTMLAnchorElement>) {
  if (window.history.length > 1) {
    e.preventDefault()
    window.history.back()
  }
}

// Досье человека или места: данные карточки, сводка, связи и лента записей, где он встречается.
export default function CardPage({ id }: { id: string }) {
  // null: ещё читаем, undefined: такой карточки нет
  const [card, setCard] = useState<Card | undefined | null>(null)
  const feed = useCardFeed(id)
  const related = useRelatedCards(id)
  const noteCards = useNoteCards()
  const now = useNow()
  const cards = useCards()
  const [merging, setMerging] = useState(false)
  const [editing, setEditing] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all')
  const [jointPersonId, setJointPersonId] = useState('')
  const [giftDraft, setGiftDraft] = useState('')
  const [query, setQuery] = useState('')
  const [deleteError, setDeleteError] = useState(false)
  const deleteDialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => watchCard(id, setCard, () => setCard(undefined)), [id])

  const roles = useMemo(() => new Map(feed?.map((e) => [e.note.id, e.role]) ?? []), [feed])
  const words = useMemo(() => parseQuery(query), [query])
  const shownNotes = useMemo(() => {
    if (!feed) return []
    const byRole = roleFilter === 'all' ? feed : feed.filter((entry) => entry.role === roleFilter)
    let raw = byRole.map((e) => e.note)
    if (jointPersonId && noteCards) {
      raw = raw.filter((n) => (noteCards.get(n.id) ?? []).some((e) => e.card.id === jointPersonId))
    }
    if (words.length === 0) return raw
    return raw.filter((note) => matches(foldedFor(note.id, note.rev, note.text), words))
  }, [feed, roleFilter, jointPersonId, noteCards, words])

  const relatedPeople = useMemo(
    () => (related ?? []).filter((r) => r.card.kind === 'person'),
    [related],
  )

  const summary = useMemo(
    () => (feed ? buildCardSummary(feed, related ?? [], now) : null),
    [feed, related, now],
  )
  const activity = useMemo(() => (feed ? monthlyActivity(feed, now, 6) : []), [feed, now])
  const maxMonthCount = useMemo(() => Math.max(1, ...activity.map((b) => b.count)), [activity])
  const openCommitments = useMemo(
    () =>
      (feed ?? [])
        .map((e) => e.note)
        .filter((n) => isTaskLike(n) && !isNoteDone(n))
        .sort((a, b) => a.event.from.localeCompare(b.event.from)),
    [feed],
  )

  if (card === null) return null

  const back = (
    <a className="back" href="#/dossier" onClick={goBack}>
      ‹ Досье
    </a>
  )

  if (card === undefined) {
    return (
      <main className="card">
        {back}
        <p className="empty">Карточка не найдена</p>
      </main>
    )
  }

  const details: [string, string][] = [
    ...(card.group ? [['Группа', card.group] as [string, string]] : []),
    ...(card.rating
      ? [['Оценка', `${'★'.repeat(card.rating)} (${card.rating}/5)`] as [string, string]]
      : []),
    ...(card.birthday
      ? [['День рождения', formatBirthday(card.birthday)] as [string, string]]
      : []),
    ...(card.address ? [['Адрес', card.address] as [string, string]] : []),
    ...(card.directions ? [['Как добраться', card.directions] as [string, string]] : []),
    ...(card.contactGoalDays
      ? [['Цель контакта', `Раз в ${card.contactGoalDays} дн.`] as [string, string]]
      : []),
    ...card.facts.map((f) => [f.label, f.value] as [string, string]),
  ]

  async function addGiftIdea() {
    if (!card) return
    const clean = giftDraft.trim()
    if (!clean) return
    setGiftDraft('')
    await updateCard(card.id, { giftIdeas: [...(card.giftIdeas ?? []), clean] })
  }

  async function removeGiftIdea(index: number) {
    if (!card) return
    const next = (card.giftIdeas ?? []).filter((_, idx) => idx !== index)
    await updateCard(card.id, { giftIdeas: next })
  }

  async function removeCard() {
    if (!card) return
    try {
      await deleteCard(card.id)
      deleteDialogRef.current?.close()
      window.location.hash = '#/dossier'
    } catch {
      setDeleteError(true)
    }
  }

  const startNote = () => {
    prefillQuickEntry(card)
    window.location.hash = '#/'
  }

  return (
    <main className="card dossier-card">
      {back}
      <p className="kind">
        {card.kind === 'person' ? 'Человек' : 'Место'}
        {card.group ? ` · ${card.group}` : ''}
      </p>
      <div className="card-header-row">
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
        ) : null}
        <h1 className="dossier-name">{card.name}</h1>
      </div>
      {card.aliases.length > 0 && <p className="aliases">{card.aliases.join(', ')}</p>}

      <div className="card-actions-bar" role="toolbar" aria-label="Действия с карточкой">
        <button type="button" className="card-action primary" onClick={startNote}>
          + Запись
        </button>
        <button type="button" className="card-action" onClick={() => setEditing(true)}>
          Изменить
        </button>
        <button type="button" className="card-action" onClick={() => setMerging(true)}>
          Объединить
        </button>
        <button
          type="button"
          className={card.pinned ? 'card-action primary' : 'card-action'}
          onClick={() => void updateCard(card.id, { pinned: !card.pinned })}
        >
          {card.pinned ? (
            <>
              <Icon name="star" size={14} /> В избранном
            </>
          ) : (
            <>
              <Icon name="star-outline" size={14} /> Закрепить
            </>
          )}
        </button>
        <button
          type="button"
          className="card-action"
          onClick={() => {
            const md = exportContactMarkdown(card, feed ?? [], related ?? [], now)
            const slug = card.name.toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, '-') || 'contact'
            download(md, `${slug}.md`, 'text/markdown;charset=utf-8')
          }}
        >
          Экспорт .md
        </button>
        <button type="button" className="card-action" onClick={() => setReportOpen(true)}>
          PDF
        </button>
        <button
          type="button"
          className="card-action danger"
          onClick={() => {
            setDeleteError(false)
            deleteDialogRef.current?.showModal()
          }}
        >
          Удалить
        </button>
      </div>

      {card.description && <p className="description">{card.description}</p>}

      {details.length > 0 && (
        <dl className="details">
          {details.map(([label, value], i) => {
            const href = label === 'Адрес' ? mapsHref(value) : factHref(label, value)
            return (
              <div key={`${i}-${label}`}>
                <dt>{label}</dt>
                <dd>
                  {href ? (
                    <a
                      className="note-inline-link"
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {value}
                    </a>
                  ) : (
                    value
                  )}
                </dd>
              </div>
            )
          })}
        </dl>
      )}

      {summary && summary.total > 0 && (
        <section className="card-summary" aria-label="Сводка перед встречей">
          <div className="summary-grid">
            <div className="summary-stat">
              <span className="summary-value">{summary.total}</span>
              <span className="summary-label">всего записей</span>
            </div>
            <div className="summary-stat">
              {(() => {
                const isFutureLast = Boolean(
                  summary.lastEvent && summary.lastEvent.from > formatMinute(now),
                )
                return (
                  <>
                    <span className="summary-value">
                      {isFutureLast && summary.lastEvent
                        ? describeEvent(summary.lastEvent, now)
                        : summary.daysSinceLast === 0
                          ? 'Сегодня'
                          : summary.daysSinceLast === 1
                            ? 'Вчера'
                            : summary.daysSinceLast !== null
                              ? `${withUnit(summary.daysSinceLast, DAYS)} назад`
                              : '—'}
                    </span>
                    <span className="summary-label">
                      {isFutureLast ? (
                        'запланировано'
                      ) : summary.daysSinceLast !== null &&
                        summary.daysSinceLast >= (card.contactGoalDays ?? 30) ? (
                        <span className="summary-stale">давно не виделись</span>
                      ) : (
                        'последнее событие'
                      )}
                    </span>
                  </>
                )
              })()}
            </div>
            {card.kind === 'person' && (summary.withCount > 0 || summary.mentionedCount > 0) && (
              <div className="summary-stat">
                <span className="summary-value">
                  {summary.withCount > 0 && summary.mentionedCount > 0
                    ? `${summary.withCount} встр. · ${summary.mentionedCount} упом.`
                    : summary.withCount > 0
                      ? summary.withCount
                      : summary.mentionedCount}
                </span>
                <span className="summary-label">
                  {summary.withCount > 0 && summary.mentionedCount > 0
                    ? 'встречи и упоминания'
                    : summary.withCount > 0
                      ? 'совместных встреч'
                      : 'упоминаний в записях'}
                </span>
              </div>
            )}
            {summary.lastPlace && (
              <div className="summary-stat">
                <a
                  className="summary-place"
                  href={`#/card/${encodeURIComponent(summary.lastPlace.card.id)}`}
                >
                  {summary.lastPlace.card.name}
                </a>
                <span className="summary-label">последнее место</span>
              </div>
            )}
            {summary.firstEvent && (
              <div className="summary-stat">
                <span className="summary-value">{describeEvent(summary.firstEvent, now)}</span>
                <span className="summary-label">
                  {summary.daysSinceFirst !== null && summary.daysSinceFirst > 0
                    ? `первое событие (${withUnit(summary.daysSinceFirst, DAYS)})`
                    : 'первое событие'}
                </span>
              </div>
            )}
          </div>

          <div className="activity-block">
            <span className="activity-title">Активность за 6 месяцев</span>
            <div className="activity-bars" role="img" aria-label="График активности по месяцам">
              {activity.map((bucket) => {
                const height =
                  bucket.count === 0
                    ? 4
                    : Math.max(8, Math.round((bucket.count / maxMonthCount) * 44))
                return (
                  <div key={`${bucket.year}-${bucket.month}`} className="activity-col">
                    <span className="activity-count">{bucket.count > 0 ? bucket.count : ''}</span>
                    <div
                      className={bucket.count > 0 ? 'activity-bar active' : 'activity-bar'}
                      style={{ height: `${height}px` }}
                      title={`${bucket.label} ${bucket.year}: ${bucket.count}`}
                    />
                    <span className="activity-month">{bucket.label}</span>
                  </div>
                )
              })}
            </div>
          </div>

          {summary.recentTopics.length > 0 && (
            <div className="recent-topics">
              <span className="activity-title">Последние темы перед встречей</span>
              <ul className="recent-topics-list">
                {summary.recentTopics.map((topic) => (
                  <li key={topic.id}>
                    <a
                      className="recent-topic-link"
                      href={`#/note/${encodeURIComponent(topic.id)}`}
                    >
                      <span className="recent-topic-text">{topic.headline}</span>
                      <span className="recent-topic-date">{describeEvent(topic.event, now)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {card.kind === 'person' && (
        <section className="card-gifts" aria-label="Идеи подарков">
          <h2 className="field-title">Идеи подарков</h2>
          {card.giftIdeas && card.giftIdeas.length > 0 && (
            <ul className="gift-list">
              {card.giftIdeas.map((idea, i) => (
                <li key={`${i}-${idea}`} className="gift-item">
                  <span>
                    <Icon name="gift" size={14} /> {idea}
                  </span>
                  <button
                    type="button"
                    className="gift-del"
                    aria-label={`Удалить идею: ${idea}`}
                    onClick={() => void removeGiftIdea(i)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="gift-form"
            onSubmit={(e) => {
              e.preventDefault()
              void addGiftIdea()
            }}
          >
            <input
              type="text"
              className="gift-input"
              placeholder="Добавить идею подарка…"
              value={giftDraft}
              onChange={(e) => setGiftDraft(e.target.value)}
            />
            <button type="submit" className="card-action" disabled={!giftDraft.trim()}>
              + Идея
            </button>
          </form>
        </section>
      )}

      {related && related.length > 0 && (
        <section className="related-section" aria-labelledby="related-title">
          <h2 id="related-title" className="field-title">
            Частые связи <span className="count-badge">{related.length}</span>
          </h2>
          <ul className="related-list">
            {related.slice(0, 8).map((item) => (
              <li key={item.card.id}>
                <a
                  className={`related-chip ${item.card.kind}`}
                  href={`#/card/${encodeURIComponent(item.card.id)}`}
                  title={`${item.card.kind === 'person' ? 'Человек' : 'Место'}, последнее событие: ${describeEvent(item.lastEvent, now)}`}
                >
                  <span className="related-name">{item.card.name}</span>
                  <span className="related-count">{item.count}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {openCommitments.length > 0 && (
        <section className="plan-card upcoming" aria-labelledby="card-open-tasks">
          <div className="plan-card-head">
            <h2 id="card-open-tasks">
              Открытые договорённости и задачи · {openCommitments.length}
            </h2>
          </div>
          <ul className="plan-list">
            {openCommitments.map((item) => (
              <li key={item.id} className="plan-row">
                <button
                  type="button"
                  className="task-check"
                  aria-label="Отметить выполненной"
                  onClick={() => void toggleNoteDone(item.id)}
                />
                <a className="plan-main" href={`#/note/${encodeURIComponent(item.id)}`}>
                  <span className="plan-title">{item.title || item.text}</span>
                  <span className="plan-meta">
                    {item.kind ? `${NOTE_KIND_LABELS[item.kind]} · ` : ''}
                    {describeEvent(item.event, now)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="field-title">
        Записи <span className="count-badge">{feed?.length ?? 0}</span>
      </h2>

      {feed && feed.length > 0 && (
        <div className="card-feed-controls">
          {card.kind === 'person' && (
            <div className="sort-row" role="group" aria-label="Фильтр по роли">
              {(
                [
                  { value: 'all', label: 'Все' },
                  { value: 'with', label: ROLE_LABELS.with },
                  { value: 'mentioned', label: ROLE_LABELS.mentioned },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="sort-chip"
                  aria-pressed={roleFilter === opt.value}
                  onClick={() => setRoleFilter(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {card.kind === 'person' && relatedPeople.length > 0 && (
            <select
              className="card-joint-select"
              aria-label="Совместные события с другим человеком"
              value={jointPersonId}
              onChange={(e) => setJointPersonId(e.target.value)}
            >
              <option value="">Совместно с… (все записи)</option>
              {relatedPeople.map((r) => (
                <option key={r.card.id} value={r.card.id}>
                  Только с {r.card.name} ({r.count})
                </option>
              ))}
            </select>
          )}

          <div className="search">
            <svg className="search-icon" viewBox="0 0 20 20" aria-hidden="true">
              <circle
                cx="8.5"
                cy="8.5"
                r="5.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <line x1="12.7" y1="12.7" x2="17" y2="17" stroke="currentColor" strokeWidth="1.8" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
              placeholder="Поиск в записях карточки"
              aria-label="Поиск в записях карточки"
              autoComplete="off"
            />
          </div>
        </div>
      )}

      {shownNotes.length > 0 && (
        <NoteList
          notes={shownNotes}
          now={now}
          words={words}
          roles={card.kind === 'person' ? roles : undefined}
        />
      )}
      {feed?.length === 0 && <p className="empty">{EMPTY_COPY.cardNotesEmpty}</p>}
      {feed && feed.length > 0 && shownNotes.length === 0 && (
        <p className="empty">Ничего не найдено</p>
      )}

      {editing && <EditCardSheet card={card} onClose={() => setEditing(false)} />}

      {reportOpen && (
        <PrintReportModal initialCardId={card.id} onClose={() => setReportOpen(false)} />
      )}

      {merging && cards && (
        <MergeSheet
          card={card}
          cards={cards.filter((c) => c.kind === card.kind && c.id !== card.id)}
          onMerge={async (targetId) => {
            const kept = await mergeCards(card.id, targetId)
            setMerging(false)
            window.location.hash = `#/card/${encodeURIComponent(kept.id)}`
          }}
          onClose={() => setMerging(false)}
        />
      )}

      <dialog ref={deleteDialogRef} className="confirm" aria-labelledby="delete-card-title">
        <h2 id="delete-card-title">Удалить карточку «{card.name}»?</h2>
        <p>
          {(feed?.length ?? 0) > 0
            ? `Связь потеряют ${withUnit(feed!.length, NOTES)}, но сами записи останутся в ленте.`
            : 'Карточка скроется из досье.'}
        </p>
        {deleteError && <p className="empty">Не удалось удалить карточку</p>}
        <div className="confirm-actions">
          <button type="button" onClick={() => deleteDialogRef.current?.close()}>
            Отмена
          </button>
          <button type="button" className="danger-text" onClick={() => void removeCard()}>
            Удалить
          </button>
        </div>
      </dialog>
    </main>
  )
}
