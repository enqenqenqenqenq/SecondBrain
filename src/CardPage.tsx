import { useEffect, useMemo, useState } from 'react'
import type { MouseEvent } from 'react'
import { buildCardSummary, monthlyActivity } from './cardAnalytics'
import EditCardSheet from './EditCardSheet'
import { formatBirthday } from './noteFormat'
import MergeSheet from './MergeSheet'
import NoteList from './NoteList'
import { withUnit } from './plural'
import { describeEvent, mergeCards, watchCard } from './storage'
import type { Card } from './storage'
import { useCardFeed, useCards, useRelatedCards } from './useCards'
import { useNow } from './useNow'
import './NoteCard.css'
import './Dossier.css'

const DAYS: [string, string, string] = ['день', 'дня', 'дней']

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
  const now = useNow()
  const cards = useCards()
  const [merging, setMerging] = useState(false)
  const [editing, setEditing] = useState(false)

  useEffect(() => watchCard(id, setCard, () => setCard(undefined)), [id])

  const notes = useMemo(() => feed?.map((e) => e.note) ?? [], [feed])
  const roles = useMemo(() => new Map(feed?.map((e) => [e.note.id, e.role]) ?? []), [feed])
  const summary = useMemo(
    () => (feed ? buildCardSummary(feed, related ?? [], now) : null),
    [feed, related, now],
  )
  const activity = useMemo(() => (feed ? monthlyActivity(feed, now, 6) : []), [feed, now])
  const maxMonthCount = useMemo(() => Math.max(1, ...activity.map((b) => b.count)), [activity])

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
    ...(card.birthday
      ? [['День рождения', formatBirthday(card.birthday)] as [string, string]]
      : []),
    ...(card.address ? [['Адрес', card.address] as [string, string]] : []),
    ...card.facts.map((f) => [f.label, f.value] as [string, string]),
  ]

  return (
    <main className="card dossier-card">
      {back}
      <p className="kind">{card.kind === 'person' ? 'Человек' : 'Место'}</p>
      <h1 className="dossier-name">{card.name}</h1>
      {card.aliases.length > 0 && <p className="aliases">{card.aliases.join(', ')}</p>}
      {card.description && <p className="description">{card.description}</p>}

      {details.length > 0 && (
        <dl className="details">
          {details.map(([label, value], i) => (
            <div key={`${i}-${label}`}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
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
              <span className="summary-value">
                {summary.daysSinceLast === 0
                  ? 'Сегодня'
                  : summary.daysSinceLast === 1
                    ? 'Вчера'
                    : summary.daysSinceLast !== null
                      ? `${withUnit(summary.daysSinceLast, DAYS)} назад`
                      : '—'}
              </span>
              <span className="summary-label">
                {summary.daysSinceLast !== null && summary.daysSinceLast >= 30 ? (
                  <span className="summary-stale">давно не виделись</span>
                ) : (
                  'последнее событие'
                )}
              </span>
            </div>
            {card.kind === 'person' && (summary.withCount > 0 || summary.mentionedCount > 0) && (
              <div className="summary-stat">
                <span className="summary-value">
                  {summary.withCount} / {summary.mentionedCount}
                </span>
                <span className="summary-label">вместе / упомянут</span>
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

      <h2 className="field-title">
        Записи <span className="count-badge">{feed?.length ?? 0}</span>
      </h2>
      {feed && feed.length > 0 && (
        <NoteList notes={notes} now={now} roles={card.kind === 'person' ? roles : undefined} />
      )}
      {feed?.length === 0 && <p className="empty">Пока пусто</p>}

      <button type="button" className="merge-open" onClick={() => setEditing(true)}>
        Изменить карточку
      </button>
      <button type="button" className="merge-open" onClick={() => setMerging(true)}>
        Объединить с другой карточкой
      </button>

      {editing && <EditCardSheet card={card} onClose={() => setEditing(false)} />}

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
    </main>
  )
}
