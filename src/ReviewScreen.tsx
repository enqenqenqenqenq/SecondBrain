import { useMemo, useState } from 'react'
import { EMPTY_COPY, SCREEN_TITLES } from './copy'
import NoteList from './NoteList'
import { upcomingNotes } from './planning'
import TopBar from './TopBar'
import { allUnreviewedNotes, dayReview } from './review'
import { dayEvent, describeEvent } from './storage'
import { useNoteCards } from './useCards'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import { withUnit } from './plural'
import './ReviewScreen.css'

const NOTES: [string, string, string] = ['запись', 'записи', 'записей']

// Вечерний обзор: что записано за выбранный день и какие неразобранные остались (включая прошлые дни).
export default function Review() {
  const { notes, failed } = useNotes()
  const noteCards = useNoteCards()
  const now = useNow()
  const [dayOffset, setDayOffset] = useState(0)

  const targetDate = useMemo(
    () => new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset),
    [now, dayOffset],
  )
  const review = useMemo(() => (notes ? dayReview(notes, targetDate) : null), [notes, targetDate])
  const allPending = useMemo(() => (notes ? allUnreviewedNotes(notes) : []), [notes])
  const upcoming = useMemo(() => (notes ? upcomingNotes(notes, now, 7) : []), [notes, now])

  // Разбираем с самой давней записи дня: она первая потеряется из памяти
  const next = review?.unreviewed.at(-1)
  const oldestPending = allPending[0]
  const day = dayEvent(targetDate.getFullYear(), targetDate.getMonth() + 1, targetDate.getDate())

  return (
    <main className="review">
      <TopBar title={SCREEN_TITLES.review} />
      <div className="review-day-nav">
        <button
          type="button"
          className="review-day-btn"
          aria-label="Предыдущий день"
          onClick={() => setDayOffset((d) => d - 1)}
        >
          ‹
        </button>
        <p className="review-day">{describeEvent(day, now)}</p>
        <button
          type="button"
          className="review-day-btn"
          aria-label="Следующий день"
          disabled={dayOffset === 0}
          onClick={() => setDayOffset((d) => Math.min(0, d + 1))}
        >
          ›
        </button>
      </div>

      {failed && <p className="empty">Не удалось прочитать записи</p>}

      {review && (
        <>
          <div className="review-stats">
            <div>
              <span className="review-number">{review.today.length}</span>
              <span className="review-label">{withUnit(review.today.length, NOTES)} за день</span>
            </div>
            <div>
              <span className="review-number">{review.unreviewed.length}</span>
              <span className="review-label">не разобрано</span>
            </div>
          </div>

          {next && (
            <a className="review-start" href={`#/complete/${encodeURIComponent(next.id)}`}>
              {review.unreviewed.length === 1
                ? 'Разобрать запись'
                : `Разобрать ${review.unreviewed.length} за день`}
            </a>
          )}

          {oldestPending && allPending.length > review.unreviewed.length && (
            <a
              className="review-start secondary-cta"
              href={`#/complete/${encodeURIComponent(oldestPending.id)}`}
            >
              Все неразобранные (с прошлыми днями): {allPending.length}
            </a>
          )}

          {allPending.length === 0 && review.total > 0 && dayOffset === 0 && (
            <p className="review-all-done" role="status">
              Всё разобрано ✓
            </p>
          )}

          {review.unreviewed.length > 0 && (
            <p className="hint">
              У этих записей не хватает людей, мест или точного времени. Разбор добавляет их, и
              запись перестаёт висеть в списке неразобранных.
            </p>
          )}

          <h2 className="review-title">
            Записи дня <span className="count-badge">{review.today.length}</span>
          </h2>
          {review.today.length > 0 ? (
            <NoteList notes={review.today} now={now} noteCards={noteCards} />
          ) : (
            <p className="empty">
              {review.total === 0 ? (
                <>
                  {EMPTY_COPY.reviewAppEmpty} <a href="#/">Открыть заметку</a>
                </>
              ) : (
                EMPTY_COPY.reviewDayEmpty
              )}
            </p>
          )}

          {upcoming.length > 0 && (
            <section aria-labelledby="review-upcoming-title">
              <h2 id="review-upcoming-title" className="review-title">
                Планы на 7 дней <span className="count-badge">{upcoming.length}</span>
              </h2>
              <NoteList notes={upcoming} now={now} noteCards={noteCards} />
            </section>
          )}
        </>
      )}
    </main>
  )
}
