import { useMemo, useState } from 'react'
import { EMPTY_COPY, SCREEN_TITLES, timeOfDayGreeting } from './copy'
import { onThisDayNotes } from './feedFilters'
import NoteList from './NoteList'
import { postponeEvent, upcomingNotes } from './planning'
import TopBar from './TopBar'
import { allUnreviewedNotes, completedTasksStats, dayReview, unfinishedTodayTasks } from './review'
import { dayEvent, describeEvent, updateNote } from './storage'
import { useNoteCards } from './useCards'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import { remaining, UNITS, withUnit } from './plural'
import './Dossier.css'
import './ReviewScreen.css'

const NOTES: [string, string, string] = ['запись', 'записи', 'записей']

// Вечерний обзор: что записано за выбранный день и какие неразобранные остались (включая прошлые дни).
export default function Review() {
  const { notes, failed } = useNotes()
  const noteCards = useNoteCards()
  const now = useNow()
  const [dayOffset, setDayOffset] = useState(0)
  const [rolloverMsg, setRolloverMsg] = useState('')
  const [rolling, setRolling] = useState(false)

  const targetDate = useMemo(
    () => new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset),
    [now, dayOffset],
  )
  const review = useMemo(() => (notes ? dayReview(notes, targetDate) : null), [notes, targetDate])
  const allPending = useMemo(() => (notes ? allUnreviewedNotes(notes) : []), [notes])
  const upcoming = useMemo(() => (notes ? upcomingNotes(notes, now, 7) : []), [notes, now])
  const taskStats = useMemo(() => (notes ? completedTasksStats(notes, now) : null), [notes, now])
  const unfinished = useMemo(() => (notes ? unfinishedTodayTasks(notes, now) : []), [notes, now])
  const onThisDay = useMemo(() => (notes ? onThisDayNotes(notes, now) : []), [notes, now])

  async function rolloverToTomorrow() {
    if (rolling || unfinished.length === 0) return
    setRolling(true)
    setRolloverMsg('')
    try {
      for (const task of unfinished) {
        await updateNote(task.id, { event: postponeEvent(task.event, 'tomorrow', now) })
      }
      setRolloverMsg(`Перенесено на завтра: ${withUnit(unfinished.length, UNITS.tasks)}.`)
    } catch {
      setRolloverMsg('Не удалось перенести часть задач.')
    } finally {
      setRolling(false)
    }
  }

  // Разбираем с самой давней записи дня: она первая потеряется из памяти
  const next = review?.unreviewed.at(-1)
  const oldestPending = allPending[0]
  const day = dayEvent(targetDate.getFullYear(), targetDate.getMonth() + 1, targetDate.getDate())

  return (
    <main className="review">
      <TopBar title={SCREEN_TITLES.review} />
      {dayOffset === 0 && <p className="review-greeting">{timeOfDayGreeting(now, 'review')}</p>}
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

          {taskStats && (taskStats.monthDone > 0 || taskStats.openTotal > 0) && (
            <div className="review-task-stats" aria-label="Статистика задач">
              <span>
                За неделю: <strong>{taskStats.weekDone}</strong>
              </span>
              <span>
                За 30 дней: <strong>{taskStats.monthDone}</strong>
              </span>
              <span>
                Открыто: <strong>{taskStats.openTotal}</strong>
              </span>
            </div>
          )}

          {dayOffset === 0 && unfinished.length > 0 && (
            <div className="review-rollover">
              <p className="hint">
                Невыполненных на сегодня: {withUnit(unfinished.length, UNITS.tasks)}
              </p>
              <button
                type="button"
                className="review-rollover-btn"
                disabled={rolling}
                onClick={() => void rolloverToTomorrow()}
              >
                {rolling ? 'Переношу…' : 'Перенести невыполненные на завтра'}
              </button>
            </div>
          )}
          {rolloverMsg && (
            <p className="hint" role="status">
              {rolloverMsg}
            </p>
          )}

          {next && (
            <a className="review-start" href={`#/complete/${encodeURIComponent(next.id)}`}>
              {review.unreviewed.length === 1
                ? 'Разобрать 1 запись'
                : `Разобрать (${remaining(review.unreviewed.length, UNITS.notes)})`}
            </a>
          )}

          {oldestPending && allPending.length > review.unreviewed.length && (
            <a
              className="review-start secondary-cta"
              href={`#/complete/${encodeURIComponent(oldestPending.id)}`}
            >
              Все неразобранные: {withUnit(allPending.length, UNITS.notes)}
            </a>
          )}

          {allPending.length === 0 && review.total > 0 && dayOffset === 0 && (
            <p className="review-all-done" role="status">
              Всё разобрано ✓
            </p>
          )}

          {review.unreviewed.length > 0 && (
            <p className="hint">Уточните людей, места или дату, чтобы заметка не потерялась.</p>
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

          {dayOffset === 0 && onThisDay.length > 0 && (
            <section aria-labelledby="review-onthisday-title">
              <h2 id="review-onthisday-title" className="review-title">
                В этот день в прошлые годы <span className="count-badge">{onThisDay.length}</span>
              </h2>
              <NoteList notes={onThisDay} now={now} noteCards={noteCards} />
            </section>
          )}
        </>
      )}
    </main>
  )
}
