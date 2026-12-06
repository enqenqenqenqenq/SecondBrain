import { useEffect, useMemo, useRef, useState } from 'react'
import {
  approximateEventsForMonth,
  buildAgenda,
  buildMonthGrid,
  buildWeekGrid,
  buildYearHeatmap,
  heatLevel,
  parseDateKey,
  summarizeMonth,
  toDateKey,
} from './calendarLogic'
import { setComposePrefill } from './composePrefill'
import EmptyState from './EmptyState'
import { formatBirthday } from './noteFormat'
import { isNoteDone, isTaskLike, moveEventToDay, NOTE_KIND_LABELS, postponeEvent } from './planning'
import { formatClockTime, readPreferences } from './preferences'
import { dayEvent, describeEvent, toggleNoteDone, updateNote } from './storage'
import type { Card, Note, NoteKind } from './storage'
import TopBar from './TopBar'
import { useCards, useNoteCards } from './useCards'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import { Icon } from './Icons'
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

type CalMode = 'month' | 'week' | 'year' | 'agenda'

function DayItems({
  notes,
  birthdays,
  now,
  onDragStartNote,
  onDragEndNote,
}: {
  notes: Note[]
  birthdays: Card[]
  now: Date
  onDragStartNote?: (id: string) => void
  onDragEndNote?: () => void
}) {
  const [movingId, setMovingId] = useState<string | null>(null)
  const [moveDateVal, setMoveDateVal] = useState('')

  return (
    <div className="cal-day-items">
      {birthdays.map((b) => (
        <a key={b.id} className="cal-bday-row" href={`#/card/${encodeURIComponent(b.id)}`}>
          <Icon name="cake" size={15} />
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
            const isMoving = movingId === n.id
            return (
              <li
                key={n.id}
                className={done ? 'cal-note-row done' : 'cal-note-row'}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer?.setData('text/plain', n.id)
                  onDragStartNote?.(n.id)
                }}
                onDragEnd={() => onDragEndNote?.()}
              >
                <div className="cal-note-main">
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
                  <button
                    type="button"
                    className="cal-move-btn"
                    title="Перенести на другую дату"
                    aria-label="Перенести на другую дату"
                    aria-expanded={isMoving}
                    onClick={() => {
                      if (isMoving) {
                        setMovingId(null)
                      } else {
                        setMovingId(n.id)
                        setMoveDateVal(n.event.from.slice(0, 10))
                      }
                    }}
                  >
                    ⇄
                  </button>
                </div>
                {isMoving && (
                  <div className="cal-move-bar">
                    <input
                      type="date"
                      className="cal-move-input"
                      aria-label="Новая дата"
                      value={moveDateVal}
                      onChange={(e) => {
                        const val = e.target.value
                        setMoveDateVal(val)
                        const parsed = parseDateKey(val)
                        if (parsed) {
                          void updateNote(n.id, {
                            event: moveEventToDay(n.event, parsed.year, parsed.month, parsed.day),
                          })
                          setMovingId(null)
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="cal-filter-chip"
                      onClick={() => {
                        void updateNote(n.id, { event: postponeEvent(n.event, 'tomorrow', now) })
                        setMovingId(null)
                      }}
                    >
                      Завтра
                    </button>
                    <button
                      type="button"
                      className="cal-filter-chip"
                      onClick={() => {
                        void updateNote(n.id, { event: postponeEvent(n.event, 'weekend', now) })
                        setMovingId(null)
                      }}
                    >
                      Выходные
                    </button>
                  </div>
                )}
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
  const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null)
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null)
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)
  const [prefs, setPrefs] = useState(readPreferences)

  useEffect(() => {
    const sync = () => setPrefs(readPreferences())
    window.addEventListener('secondbrain:prefs-changed', sync)
    return () => window.removeEventListener('secondbrain:prefs-changed', sync)
  }, [])

  const weekdayHeaders = useMemo(
    () => (prefs.weekStart === 'sun' ? ['Вс', ...WEEKDAYS.slice(0, 6)] : WEEKDAYS),
    [prefs.weekStart],
  )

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
    () => buildMonthGrid(viewYear, viewMonth, filteredNotes, filteredCards, now, prefs.weekStart),
    [viewYear, viewMonth, filteredNotes, filteredCards, now, prefs.weekStart],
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
  const selectedParts = useMemo(
    () => parseDateKey(selectedKey) ?? { year: viewYear, month: viewMonth, day: 1 },
    [selectedKey, viewYear, viewMonth],
  )
  const weekDays = useMemo(
    () =>
      mode === 'week'
        ? buildWeekGrid(
            selectedParts.year,
            selectedParts.month,
            selectedParts.day,
            filteredNotes,
            filteredCards,
            now,
            prefs.weekStart,
          )
        : [],
    [mode, selectedParts, filteredNotes, filteredCards, now, prefs.weekStart],
  )
  const weekHours = useMemo(() => {
    let minH = 8
    let maxH = 22
    for (const d of weekDays) {
      for (const item of d.timed) {
        if (item.hour < minH) minH = item.hour
        if (item.hour > maxH) maxH = item.hour
      }
    }
    return Array.from({ length: maxH - minH + 1 }, (_, i) => minH + i)
  }, [weekDays])
  const yearMonths = useMemo(
    () =>
      mode === 'year'
        ? buildYearHeatmap(viewYear, filteredNotes, filteredCards, now, prefs.weekStart)
        : [],
    [mode, viewYear, filteredNotes, filteredCards, now, prefs.weekStart],
  )

  const selectedCell = useMemo(
    () => grid.find((c) => c.key === selectedKey) ?? grid.find((c) => c.inMonth) ?? grid[0],
    [grid, selectedKey],
  )

  function shiftMonth(delta: number) {
    const next = new Date(viewYear, viewMonth - 1 + delta, 1)
    setViewYear(next.getFullYear())
    setViewMonth(next.getMonth() + 1)
  }

  function shiftWeek(deltaDays: number) {
    const d = new Date(selectedParts.year, selectedParts.month - 1, selectedParts.day + deltaDays)
    const key = toDateKey(d.getFullYear(), d.getMonth() + 1, d.getDate())
    setSelectedKey(key)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth() + 1)
  }

  function dropNoteOnDay(year: number, month: number, day: number, fallbackId?: string) {
    const id = draggingNoteId || fallbackId
    setDraggingNoteId(null)
    setDropTargetKey(null)
    if (!id || !notes) return
    const found = notes.find((n) => n.id === id)
    if (!found) return
    void updateNote(found.id, { event: moveEventToDay(found.event, year, month, day) })
  }

  function onSwipeEnd(clientX: number, clientY: number) {
    const start = swipeStartRef.current
    swipeStartRef.current = null
    if (!start) return
    const dx = clientX - start.x
    const dy = clientY - start.y
    if (Math.abs(dx) < 56 || Math.abs(dx) <= Math.abs(dy) * 1.4) return
    if (mode === 'month') shiftMonth(dx < 0 ? 1 : -1)
    else if (mode === 'week') shiftWeek(dx < 0 ? 7 : -7)
    else if (mode === 'year') setViewYear((y) => y + (dx < 0 ? 1 : -1))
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
        <button type="button" aria-pressed={mode === 'week'} onClick={() => setMode('week')}>
          Неделя
        </button>
        <button type="button" aria-pressed={mode === 'year'} onClick={() => setMode('year')}>
          Год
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
        <div
          className="cal-swipe-area"
          onTouchStart={(e) => {
            const t = e.changedTouches[0]
            if (t) swipeStartRef.current = { x: t.clientX, y: t.clientY }
          }}
          onTouchEnd={(e) => {
            const t = e.changedTouches[0]
            if (t) onSwipeEnd(t.clientX, t.clientY)
          }}
        >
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
            {weekdayHeaders.map((w) => (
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
                dropTargetKey === cell.key ? 'drop-target' : '',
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
                  onDragOver={(e) => {
                    e.preventDefault()
                    if (dropTargetKey !== cell.key) setDropTargetKey(cell.key)
                  }}
                  onDragLeave={() => {
                    if (dropTargetKey === cell.key) setDropTargetKey(null)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    const fallback = e.dataTransfer?.getData('text/plain')
                    dropNoteOnDay(cell.year, cell.month, cell.day, fallback)
                  }}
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
                <EmptyState
                  icon={<Icon name="calendar" size={32} />}
                  title={
                    selectedCell.key <
                    toDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate())
                      ? 'В этот день ничего не было'
                      : 'На этот день ничего не запланировано'
                  }
                  actionLabel="+ На этот день"
                  onAction={addOnSelectedDay}
                />
              ) : (
                <DayItems
                  notes={selectedCell.notes}
                  birthdays={selectedCell.birthdays}
                  now={now}
                  onDragStartNote={setDraggingNoteId}
                  onDragEndNote={() => {
                    setDraggingNoteId(null)
                    setDropTargetKey(null)
                  }}
                />
              )}
            </section>
          )}
        </div>
      ) : mode === 'week' ? (
        <div
          className="cal-swipe-area"
          onTouchStart={(e) => {
            const t = e.changedTouches[0]
            if (t) swipeStartRef.current = { x: t.clientX, y: t.clientY }
          }}
          onTouchEnd={(e) => {
            const t = e.changedTouches[0]
            if (t) onSwipeEnd(t.clientX, t.clientY)
          }}
        >
          <div className="cal-month-nav">
            <button
              type="button"
              className="cal-nav-btn"
              aria-label="Предыдущая неделя"
              onClick={() => shiftWeek(-7)}
            >
              ‹
            </button>
            <strong className="cal-month-title">
              {weekDays[0] && weekDays[6]
                ? `${weekDays[0].day}.${String(weekDays[0].month).padStart(2, '0')} — ${weekDays[6].day}.${String(weekDays[6].month).padStart(2, '0')}`
                : 'Неделя'}
            </strong>
            <button
              type="button"
              className="cal-nav-btn"
              aria-label="Следующая неделя"
              onClick={() => shiftWeek(7)}
            >
              ›
            </button>
          </div>

          <div className="cal-week-scroll">
            <div className="cal-week-header">
              <div className="cal-week-hour-col" aria-hidden="true" />
              {weekDays.map((wd) => (
                <button
                  key={wd.key}
                  type="button"
                  className={[
                    'cal-week-dayhead',
                    wd.isToday ? 'today' : '',
                    wd.key === selectedKey ? 'selected' : '',
                    dropTargetKey === wd.key ? 'drop-target' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setSelectedKey(wd.key)}
                  onDragOver={(e) => {
                    e.preventDefault()
                    if (dropTargetKey !== wd.key) setDropTargetKey(wd.key)
                  }}
                  onDragLeave={() => {
                    if (dropTargetKey === wd.key) setDropTargetKey(null)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    const fallback = e.dataTransfer?.getData('text/plain')
                    dropNoteOnDay(wd.year, wd.month, wd.day, fallback)
                  }}
                >
                  <span>{WEEKDAYS[wd.weekdayIndex]}</span>
                  <strong>{wd.day}</strong>
                </button>
              ))}
            </div>

            {weekDays.some((wd) => wd.allDay.length > 0 || wd.birthdays.length > 0) && (
              <div className="cal-week-allday">
                <div className="cal-week-hour-col">День</div>
                {weekDays.map((wd) => (
                  <div key={wd.key} className="cal-week-allday-cell">
                    {wd.birthdays.map((b) => (
                      <a
                        key={b.id}
                        className="cal-week-chip bday"
                        href={`#/card/${encodeURIComponent(b.id)}`}
                      >
                        <Icon name="cake" size={12} /> {b.name}
                      </a>
                    ))}
                    {wd.allDay.map((n) => (
                      <a
                        key={n.id}
                        className={isNoteDone(n) ? 'cal-week-chip done' : 'cal-week-chip'}
                        href={`#/note/${encodeURIComponent(n.id)}`}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer?.setData('text/plain', n.id)
                          setDraggingNoteId(n.id)
                        }}
                      >
                        {n.title || n.text}
                      </a>
                    ))}
                  </div>
                ))}
              </div>
            )}

            <div className="cal-week-body">
              {weekHours.map((hour) => (
                <div key={hour} className="cal-week-row">
                  <div className="cal-week-hour-col">
                    {formatClockTime(hour, 0, prefs.timeFormat)}
                  </div>
                  {weekDays.map((wd) => {
                    const items = wd.timed.filter((t) => t.hour === hour)
                    return (
                      <div key={wd.key} className="cal-week-cell">
                        {items.map((item) => (
                          <a
                            key={item.note.id}
                            className={
                              isNoteDone(item.note) ? 'cal-week-chip done' : 'cal-week-chip'
                            }
                            href={`#/note/${encodeURIComponent(item.note.id)}`}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer?.setData('text/plain', item.note.id)
                              setDraggingNoteId(item.note.id)
                            }}
                          >
                            <span className="cal-week-time">
                              {formatClockTime(item.hour, item.minute, prefs.timeFormat)}
                            </span>{' '}
                            {item.note.title || item.note.text}
                          </a>
                        ))}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : mode === 'year' ? (
        <div
          className="cal-swipe-area"
          onTouchStart={(e) => {
            const t = e.changedTouches[0]
            if (t) swipeStartRef.current = { x: t.clientX, y: t.clientY }
          }}
          onTouchEnd={(e) => {
            const t = e.changedTouches[0]
            if (t) onSwipeEnd(t.clientX, t.clientY)
          }}
        >
          <div className="cal-month-nav">
            <button
              type="button"
              className="cal-nav-btn"
              aria-label="Предыдущий год"
              onClick={() => setViewYear((y) => y - 1)}
            >
              ‹
            </button>
            <strong className="cal-month-title">{viewYear}</strong>
            <button
              type="button"
              className="cal-nav-btn"
              aria-label="Следующий год"
              onClick={() => setViewYear((y) => y + 1)}
            >
              ›
            </button>
          </div>
          <div className="cal-year-grid">
            {yearMonths.map((ym) => (
              <section key={ym.month} className="cal-year-card">
                <button
                  type="button"
                  className="cal-year-card-head"
                  onClick={() => {
                    setViewMonth(ym.month)
                    setMode('month')
                  }}
                >
                  <span>{MONTH_TITLES[ym.month - 1]}</span>
                  {ym.totalCount > 0 && <span className="cal-year-count">{ym.totalCount}</span>}
                </button>
                <div className="cal-year-days">
                  {Array.from({ length: ym.firstOffset }, (_, idx) => (
                    <span key={`empty-${idx}`} className="cal-year-day empty" />
                  ))}
                  {ym.days.map((d) => (
                    <button
                      key={d.key}
                      type="button"
                      className={[
                        'cal-year-day',
                        d.heat > 0 ? `heat-${d.heat}` : '',
                        d.isToday ? 'today' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      title={`${d.day} ${MONTH_TITLES[ym.month - 1]}: ${d.count}`}
                      onClick={() => {
                        setViewMonth(ym.month)
                        setSelectedKey(d.key)
                        setMode('month')
                      }}
                    >
                      {d.day}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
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
