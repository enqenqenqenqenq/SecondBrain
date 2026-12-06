import {
  dayEvent,
  daySpanEvent,
  minuteEvent,
  monthEvent,
  rangeEvent,
  seasonEvent,
  spanEvent,
  yearEvent,
} from './storage'
import type { EventTime, Precision, Season } from './storage'

// Всё, что человек вводит в окне «Время и точность». Поля общие для разных точностей,
// поэтому при смене точности введённое значение (например год) не теряется.
export interface TimeDraft {
  precision: Precision
  date: string // 2026-11-17
  time: string // 14:05
  toDate: string // 2026-11-18
  toTime: string // 18:00
  spanTimed: boolean
  month: number
  year: number
  season: Season
  fromYear: number
  toYear: number
}

export const PRECISIONS: { value: Precision; label: string }[] = [
  { value: 'minute', label: 'Минута' },
  { value: 'day', label: 'День' },
  { value: 'span', label: 'Промежуток' },
  { value: 'month', label: 'Месяц' },
  { value: 'season', label: 'Сезон' },
  { value: 'year', label: 'Год' },
  { value: 'range', label: 'Годы' },
]

export const SEASONS: { value: Season; label: string }[] = [
  { value: 'winter', label: 'Зима' },
  { value: 'spring', label: 'Весна' },
  { value: 'summer', label: 'Лето' },
  { value: 'autumn', label: 'Осень' },
]

export const MONTH_NAMES = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
]

const SEASON_BY_START_MONTH: Record<number, Season> = {
  12: 'winter',
  3: 'spring',
  6: 'summer',
  9: 'autumn',
}

function seasonOfMonth(month: number): Season {
  if (month === 12 || month <= 2) return 'winter'
  if (month <= 5) return 'spring'
  if (month <= 8) return 'summer'
  return 'autumn'
}

export function draftFromEvent(event: EventTime): TimeDraft {
  const [date, time = '00:00'] = event.from.split('T')
  const [toDate, toTimeRaw = '23:59'] = event.to.split('T')
  const [fromYear, month] = date.split('-').map(Number)
  const toYear = Number(event.to.slice(0, 4))
  const isSeason = event.precision === 'season'
  const season = isSeason ? (SEASON_BY_START_MONTH[month] ?? 'summer') : seasonOfMonth(month)
  // Зима года N начинается в декабре N-1, поэтому подписью берём год конца периода
  const year = isSeason && season === 'winter' ? fromYear + 1 : fromYear
  const spanTimed = event.precision === 'span' && !(time === '00:00' && toTimeRaw === '23:59')
  return {
    precision: event.precision,
    date,
    time,
    toDate,
    toTime: toTimeRaw,
    spanTimed,
    month,
    year,
    season,
    fromYear,
    toYear: event.precision === 'range' ? toYear : fromYear,
  }
}

// Собирает время события из введённого. Если ввод неполный или невозможный, возвращает пусто.
export function eventFromDraft(draft: TimeDraft): EventTime | null {
  try {
    switch (draft.precision) {
      case 'minute': {
        const [y, m, d] = draft.date.split('-').map(Number)
        const [hh, mm] = draft.time.split(':').map(Number)
        return minuteEvent(y, m, d, hh, mm)
      }
      case 'day': {
        const [y, m, d] = draft.date.split('-').map(Number)
        return dayEvent(y, m, d)
      }
      case 'span': {
        const [y1, m1, d1] = draft.date.split('-').map(Number)
        const [y2, m2, d2] = draft.toDate.split('-').map(Number)
        if (!draft.spanTimed) return daySpanEvent(y1, m1, d1, y2, m2, d2)
        const [hh1, mm1] = draft.time.split(':').map(Number)
        const [hh2, mm2] = draft.toTime.split(':').map(Number)
        return spanEvent(y1, m1, d1, hh1, mm1, y2, m2, d2, hh2, mm2)
      }
      case 'month':
        return monthEvent(draft.year, draft.month)
      case 'season':
        return seasonEvent(draft.year, draft.season)
      case 'year':
        return yearEvent(draft.year)
      case 'range':
        return rangeEvent(draft.fromYear, draft.toYear)
    }
  } catch {
    return null
  }
}

// При смене точности общий год берём из уже введённого, чтобы не вводить его заново
export function changePrecision(draft: TimeDraft, precision: Precision): TimeDraft {
  const year = Number(draft.date.slice(0, 4)) || draft.year
  if (precision === 'minute' || precision === 'day') return { ...draft, precision }
  if (precision === 'span') {
    return {
      ...draft,
      precision,
      toDate: draft.toDate >= draft.date ? draft.toDate : draft.date,
      spanTimed: draft.precision === 'minute' ? true : draft.spanTimed,
      toTime: draft.precision === 'minute' && !draft.spanTimed ? draft.time : draft.toTime,
    }
  }
  if (draft.precision === 'minute' || draft.precision === 'day' || draft.precision === 'span') {
    return { ...draft, precision, year, month: Number(draft.date.slice(5, 7)) || draft.month }
  }
  return { ...draft, precision }
}

export interface TimePreset {
  label: string
  event: EventTime
}

// Быстрые пресеты для выбора времени или фильтра по периоду с учётом разрешённых точностей
export function timePresets(now: Date, precisions?: Precision[]): TimePreset[] {
  const allowed = (p: Precision) => !precisions || precisions.includes(p)
  const presets: TimePreset[] = []
  if (allowed('minute')) {
    presets.push({
      label: 'Сейчас',
      event: minuteEvent(
        now.getFullYear(),
        now.getMonth() + 1,
        now.getDate(),
        now.getHours(),
        now.getMinutes(),
      ),
    })
  }
  if (allowed('day')) {
    presets.push({
      label: 'Сегодня',
      event: dayEvent(now.getFullYear(), now.getMonth() + 1, now.getDate()),
    })
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    presets.push({
      label: 'Завтра',
      event: dayEvent(tomorrow.getFullYear(), tomorrow.getMonth() + 1, tomorrow.getDate()),
    })
    const afterTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2)
    presets.push({
      label: 'Послезавтра',
      event: dayEvent(
        afterTomorrow.getFullYear(),
        afterTomorrow.getMonth() + 1,
        afterTomorrow.getDate(),
      ),
    })
    const nextWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7)
    presets.push({
      label: 'Через неделю',
      event: dayEvent(nextWeek.getFullYear(), nextWeek.getMonth() + 1, nextWeek.getDate()),
    })
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
    presets.push({
      label: 'Вчера',
      event: dayEvent(yesterday.getFullYear(), yesterday.getMonth() + 1, yesterday.getDate()),
    })
    const weekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7)
    presets.push({
      label: 'Неделю назад',
      event: dayEvent(weekAgo.getFullYear(), weekAgo.getMonth() + 1, weekAgo.getDate()),
    })
  }
  if (allowed('month')) {
    presets.push({
      label: 'Этот месяц',
      event: monthEvent(now.getFullYear(), now.getMonth() + 1),
    })
    const nextMonthDate = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    presets.push({
      label: 'Следующий месяц',
      event: monthEvent(nextMonthDate.getFullYear(), nextMonthDate.getMonth() + 1),
    })
  }
  if (allowed('season')) {
    const summerYear = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1
    presets.push({
      label: 'Прошлым летом',
      event: seasonEvent(summerYear, 'summer'),
    })
  }
  return presets
}
