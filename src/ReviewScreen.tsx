import { useMemo } from 'react'
import NoteList from './NoteList'
import { dayReview } from './review'
import { dayEvent, describeEvent } from './storage'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import { withUnit } from './plural'
import './ReviewScreen.css'

const NOTES: [string, string, string] = ['запись', 'записи', 'записей']

// Вечерний обзор: что записано за сегодня и что ещё не разобрано. Разбор это обычный экран
// дополнения записи, поэтому здесь только счёт и переход к самой старой неразобранной записи.
export default function Review() {
  const { notes, failed } = useNotes()
  const now = useNow()
  const review = useMemo(() => (notes ? dayReview(notes, now) : null), [notes, now])

  // Разбираем с самой давней записи дня: она первая потеряется из памяти
  const next = review?.unreviewed.at(-1)
  const day = dayEvent(now.getFullYear(), now.getMonth() + 1, now.getDate())

  return (
    <main className="review">
      <h1>Итоги дня</h1>
      <p className="review-day">{describeEvent(day, now)}</p>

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
                : `Разобрать ${review.unreviewed.length} записей`}
            </a>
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
            <NoteList notes={review.today} now={now} />
          ) : (
            <p className="empty">
              {review.total === 0 ? (
                <>
                  Пока пусто. Начните с <a href="#/">быстрой записи</a>.
                </>
              ) : (
                'Сегодня записей нет'
              )}
            </p>
          )}
        </>
      )}
    </main>
  )
}
