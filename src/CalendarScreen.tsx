import { useMemo, useState } from 'react'
import {
  approximateEventsForMonth,
  buildAgenda,
  buildMonthGrid,
  heatLevel,
  parseDateKey,
  summarizeMonth,
  toDateKey,
} from './calendarLogic'
import { setComposePrefill } from './composePrefill'
import { formatBirthday } from './noteFormat'
import { isNoteDone, isTaskLike, NOTE_KIND_LABELS } from './planning'
import { dayEvent, describeEvent, toggleNoteDone } from './storage'
import type { Card, Note, NoteKind } from './storage'
import TopBar from './TopBar'
import { useCards, useNoteCards } from './useCards'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import './CalendarScreen.css'

const MONTH_TITLES = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
]

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

type CalMode = 'month' | 'agenda'

function DayItems({ notes, birthdays, now }: { notes: Note[]; birthdays: Card[]; now: Date }) {
  return (
    <div className="cal-day-items">
      {birthdays.map((b) => (
        <a key={b.id} className="cal-bday-row" href={`#/card/${encodeURIComponent(b.id)}`}>
          <span aria-hidden="true">🎂</span>
          <span>
            День рождения: <strong>{b.name}</strong>
          </span>
          {b.birthday && <span className="cal-bday-date">{formatBirthday(b.birthday)}</span>}
        </a>
      ))}

      {notes.length > 0 && (
        <ul className="cal-note-list">
          {notes.map((n) => {
            const taskLike = isTaskLike(n)
            const done = isNoteDone(n)
            return (
              <li key={n.id} className={done ? 'cal-note-row done' : 'cal-note-row'}>
                {taskLike && (
                  <button
                    type="button"
                    className={done ? 'task-check done' : 'task-check'}
                    aria-label={done ? 'Снять отметку' : 'Отметить выполненной'}
                    aria-pressed={done}
                    onClick={() => void toggleNoteDone(n.id)}
                  >
                    {done ? '✓' : ''}
                  </button>
                )}
                <a className="cal-note-link" href={`#/note/${encodeURIComponent(n.id)}`}>
                  <span className="cal-note-title">{n.title || n.text}</span>
                  <span className="cal-note-meta">
                    {n.kind && n.kind !== 'note' ? `${NOTE_KIND_LABELS[n.kind]} · ` : ''}
                    {describeEvent(n.event, now)}
                  </span>
                </a>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default function CalendarScreen({ initialDate }: { initialDate?: string }) {
  const { notes } = useNotes()
  const cards = useCards()
  const noteCards = useNoteCards()
  const now = useNow()

  const todayKey = toDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate())
  const parsedInit = initialDate ? parseDateKey(initialDate) : null

  const [mode, setMode] = useState<CalMode>('month')
  const [viewYear, setViewYear] = useState(parsedInit?.year ?? now.getFullYear())
  const [viewMonth, setViewMonth] = useState(parsedInit?.month ?? now.getMonth() + 1)
  const [selectedKey, setSelectedKey] = useState(
    parsedInit ? toDateKey(parsedInit.year, parsedInit.month, parsedInit.day) : todayKey,
  )
  const [kindFilter, setKindFilter] = useState<'all' | NoteKind>('all')
  const [cardFilterId, setCardFilterId] = useState('')
  const [jumpOpen, setJumpOpen] = useState(false)

  const filteredNotes = useMemo(() => {
    if (!notes) return []
    return notes.filter((n) => {
      if (kindFilter !== 'all' && (n.kind ?? 'note') !== kindFilter) return false
      if (cardFilterId) {
        const linked = noteCards?.get(n.id) ?? []
        if (!linked.some((l) => l.card.id === cardFilterId)) return false
      }
      return true
    })
  }, [notes, kindFilter, cardFilterId, noteCards])

  const filteredCards = useMemo(() => {
    if (!cards) return []
    return cardFilterId ? cards.filter((c) => c.id === cardFilterId) : cards
  }, [cards, cardFilterId])

  const grid = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, filteredNotes, filteredCards, now),
    [viewYear, viewMonth, filteredNotes, filteredCards, now],
  )
  const approx = useMemo(
    () => approximateEventsForMonth(viewYear, viewMonth, filteredNotes),
    [viewYear, viewMonth, filteredNotes],
  )
  const agenda = useMemo(
    () => buildAgenda(filteredNotes, filteredCards, now, 14, 30),
    [filteredNotes, filteredCards, now],
  )
  const monthSummary = useMemo(() => summarizeMonth(grid, approx.length), [grid, approx.length])

  const selectedCell = useMemo(
    () => grid.find((c) => c.key === selectedKey) ?? grid.find((c) => c.inMonth) ?? grid[0],
    [grid, selectedKey],
  )

  function shiftMonth(delta: number) {
    const next = new Date(viewYear, viewMonth - 1 + delta, 1)
    setViewYear(next.getFullYear())
    setViewMonth(next.getMonth() + 1)
  }

  function goToday() {
    setViewYear(now.getFullYear())
    setViewMonth(now.getMonth() + 1)
    setSelectedKey(todayKey)
  }

  function addOnSelectedDay() {
    if (!selectedCell) return
    const event = dayEvent(selectedCell.year, selectedCell.month, selectedCell.day)
    setComposePrefill({
      text: '',
      picked: [],
      event,
      kind: selectedCell.key >= todayKey ? 'event' : 'note',
    })
    window.location.hash = '#/compose'
  }

  return (
    <main className="calendar-screen">
      <TopBar
        title="Календарь"
        right={
          <button type="button" className="cal-today-btn" onClick={goToday}>
            Сегодня
          </button>
        }
      />

      <div className="segmented" role="group" aria-label="Режим календаря">
        <button type="button" aria-pressed={mode === 'month'} onClick={() => setMode('month')}>
          Месяц
        </button>
        <button type="button" aria-pressed={mode === 'agenda'} onClick={() => setMode('agenda')}>
          Повестка
        </button>
      </div>

      <div className="cal-filters" role="group" aria-label="Фильтры календаря">
        {(
          [
            { value: 'all', label: 'Все' },
            { value: 'event', label: 'События' },
            { value: 'task', label: 'Задачи' },
            { value: 'agreement', label: 'Договорённости' },
          ] as const
        ).map((opt) => (
          <button
            key={opt.value}
            type="button"
            className="cal-filter-chip"
            aria-pressed={kindFilter === opt.value}
            onClick={() => setKindFilter(opt.value)}
          >
            {opt.label}
          </button>
        ))}
        {cards && cards.length > 0 && (
          <select
            className="cal-filter-select"
            aria-label="Человек или место в календаре"
            value={cardFilterId}
            onChange={(e) => setCardFilterId(e.target.value)}
          >
            <option value="">Все люди и места</option>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {mode === 'month' ? (
        <>
          <div className="cal-month-nav">
            <button
              type="button"
              className="cal-nav-btn"
              aria-label="Предыдущий месяц"
              onClick={() => shiftMonth(-1)}
            >
              ‹
            </button>
            <button
              type="button"
              className="cal-month-title-btn"
              aria-expanded={jumpOpen}
              onClick={() => setJumpOpen((v) => !v)}
              title="Нажмите, чтобы быстро выбрать месяц и год"
            >
              {MONTH_TITLES[viewMonth - 1]} {viewYear} ▾
            </button>
            <button
              type="button"
              className="cal-nav-btn"
              aria-label="Следующий месяц"
              onClick={() => shiftMonth(1)}
            >
              ›
            </button>
          </div>

          {jumpOpen && (
            <div
              className="cal-jump-bar"
              role="region"
              aria-label="Быстрый переход к месяцу и году"
            >
              <select
                className="cal-jump-select"
                aria-label="Месяц"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
              >
                {MONTH_TITLES.map((title, idx) => (
                  <option key={title} value={idx + 1}>
                    {title}
                  </option>
                ))}
              </select>
              <select
                className="cal-jump-select"
                aria-label="Год"
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
              >
                {Array.from({ length: 16 }, (_, i) => now.getFullYear() - 10 + i).map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
              <button type="button" className="cal-today-btn" onClick={() => setJumpOpen(false)}>
                Готово
              </button>
            </div>
          )}

          {approx.length > 0 && (
            <section className="cal-approx" aria-label="События с примерной датой">
              <span className="cal-approx-label">Примерно в этом месяце:</span>
              <div className="cal-approx-chips">
                {approx.map((n) => (
                  <a
                    key={n.id}
                    className="cal-approx-chip"
                    href={`#/note/${encodeURIComponent(n.id)}`}
                  >
                    {n.title || n.text}
                  </a>
                ))}
              </div>
            </section>
          )}

          <div className="cal-weekdays" aria-hidden="true">
            {WEEKDAYS.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>

          <div className="cal-grid" role="grid" aria-label="Сетка месяца">
            {grid.map((cell) => {
              const selected = cell.key === selectedKey
              const heat = cell.inMonth ? heatLevel(cell.notes.length + cell.birthdays.length) : 0
              const classes = [
                'cal-cell',
                heat > 0 ? `heat-${heat}` : '',
                cell.inMonth ? '' : 'outside',
                cell.isToday ? 'today' : '',
                selected ? 'selected' : '',
              ]
                .filter(Boolean)
                .join(' ')
              return (
                <button
                  key={cell.key}
                  type="button"
                  role="gridcell"
                  aria-selected={selected}
                  className={classes}
                  onClick={() => {
                    setSelectedKey(cell.key)
                    if (!cell.inMonth) {
                      setViewYear(cell.year)
                      setViewMonth(cell.month)
                    }
                  }}
                >
                  <span className="cal-day-num">{cell.day}</span>
                  {cell.spans.length > 0 && (
                    <span className="cal-spans" aria-hidden="true">
                      {cell.spans.slice(0, 2).map((s) => (
                        <span
                          key={s.note.id}
                          className={[
                            'cal-span-bar',
                            s.isStart ? 'start' : '',
                            s.isEnd ? 'end' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        />
                      ))}
                    </span>
                  )}
                  <span className="cal-dots" aria-hidden="true">
                    {cell.hasOverdue && <span className="cal-dot overdue" />}
                    {cell.hasFuture && <span className="cal-dot future" />}
                    {cell.hasPast && <span className="cal-dot past" />}
                    {cell.birthdays.length > 0 && <span className="cal-dot bday" />}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="cal-month-summary" aria-label="Сводка месяца">
            <span>Записей: {monthSummary.totalNotes}</span>
            <span>Открыто задач: {monthSummary.tasksOpen}</span>
            <span>Выполнено: {monthSummary.tasksDone}</span>
            {monthSummary.birthdays > 0 && <span>ДР: {monthSummary.birthdays}</span>}
            <span>Активных дней: {monthSummary.busyDays}</span>
          </div>

          {selectedCell && (
            <section className="cal-day-panel" aria-label="Выбранный день">
              <div className="cal-day-head">
                <h3>
                  {describeEvent(
                    dayEvent(selectedCell.year, selectedCell.month, selectedCell.day),
                    now,
                  )}
                </h3>
                <button type="button" className="cal-add-btn" onClick={addOnSelectedDay}>
                  + На этот день
                </button>
              </div>
              {selectedCell.notes.length === 0 && selectedCell.birthdays.length === 0 ? (
                <p className="empty">На этот день ничего не запланировано.</p>
              ) : (
                <DayItems notes={selectedCell.notes} birthdays={selectedCell.birthdays} now={now} />
              )}
            </section>
          )}
        </>
      ) : (
        <div className="cal-agenda">
          {agenda.map((day) => (
            <section
              key={day.key}
              className={day.isToday ? 'cal-agenda-day today' : 'cal-agenda-day'}
            >
              <h2 className="cal-agenda-head">
                {describeEvent(dayEvent(day.year, day.month, day.day), now)}
              </h2>
              {day.notes.length === 0 && day.birthdays.length === 0 ? (
                <p className="empty">На сегодня планов и записей пока нет.</p>
              ) : (
                <DayItems notes={day.notes} birthdays={day.birthdays} now={now} />
              )}
            </section>
          ))}
        </div>
      )}
    </main>
  )
}
