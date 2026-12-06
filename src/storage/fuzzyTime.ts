import type { EventTime, RepeatRule } from './types'

export type Season = 'winter' | 'spring' | 'summer' | 'autumn'

const pad2 = (n: number) => String(n).padStart(2, '0')
const pad4 = (n: number) => String(n).padStart(4, '0')

export const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

export function daysInMonth(year: number, month: number): number {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
}

function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new RangeError(message)
}

function checkYear(year: number) {
  check(Number.isInteger(year) && year >= 1 && year <= 9999, `Год вне границ: ${year}`)
}

function checkMonth(year: number, month: number) {
  checkYear(year)
  check(Number.isInteger(month) && month >= 1 && month <= 12, `Месяц вне границ: ${month}`)
}

function checkDay(year: number, month: number, day: number) {
  checkMonth(year, month)
  check(
    Number.isInteger(day) && day >= 1 && day <= daysInMonth(year, month),
    `В этом месяце нет дня ${day}`,
  )
}

// Строка вида 2024-06-01T00:00, одной длины для любого времени
const stamp = (y: number, m: number, d: number, hh = 0, mm = 0) =>
  `${pad4(y)}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}`

export function minuteEvent(y: number, m: number, d: number, hh: number, mm: number): EventTime {
  checkDay(y, m, d)
  check(Number.isInteger(hh) && hh >= 0 && hh <= 23, `Час вне границ: ${hh}`)
  check(Number.isInteger(mm) && mm >= 0 && mm <= 59, `Минута вне границ: ${mm}`)
  const at = stamp(y, m, d, hh, mm)
  return { precision: 'minute', from: at, to: at }
}

export function dayEvent(y: number, m: number, d: number): EventTime {
  checkDay(y, m, d)
  return { precision: 'day', from: stamp(y, m, d), to: stamp(y, m, d, 23, 59) }
}

export function monthEvent(y: number, m: number): EventTime {
  checkMonth(y, m)
  return { precision: 'month', from: stamp(y, m, 1), to: stamp(y, m, daysInMonth(y, m), 23, 59) }
}

// Зима года N это декабрь N-1, январь и февраль N. Остальные сезоны лежат внутри года.
export function seasonEvent(year: number, season: Season): EventTime {
  checkYear(year)
  if (season === 'winter') {
    check(year >= 2, `Год вне границ: ${year}`)
    return {
      precision: 'season',
      from: stamp(year - 1, 12, 1),
      to: stamp(year, 2, daysInMonth(year, 2), 23, 59),
    }
  }
  const [first, last] = { spring: [3, 5], summer: [6, 8], autumn: [9, 11] }[season]
  return {
    precision: 'season',
    from: stamp(year, first, 1),
    to: stamp(year, last, daysInMonth(year, last), 23, 59),
  }
}

export function yearEvent(year: number): EventTime {
  checkYear(year)
  return { precision: 'year', from: stamp(year, 1, 1), to: stamp(year, 12, 31, 23, 59) }
}

export function rangeEvent(fromYear: number, toYear: number): EventTime {
  checkYear(fromYear)
  checkYear(toYear)
  check(fromYear <= toYear, 'Начало диапазона позже конца')
  return { precision: 'range', from: stamp(fromYear, 1, 1), to: stamp(toYear, 12, 31, 23, 59) }
}

export function spanEvent(
  fromYear: number,
  fromMonth: number,
  fromDay: number,
  fromHour: number,
  fromMinute: number,
  toYear: number,
  toMonth: number,
  toDay: number,
  toHour: number,
  toMinute: number,
): EventTime {
  const start = minuteEvent(fromYear, fromMonth, fromDay, fromHour, fromMinute)
  const end = minuteEvent(toYear, toMonth, toDay, toHour, toMinute)
  check(start.from <= end.to, 'Начало промежутка позже конца')
  return { precision: 'span', from: start.from, to: end.to }
}

export function daySpanEvent(
  fromYear: number,
  fromMonth: number,
  fromDay: number,
  toYear: number,
  toMonth: number,
  toDay: number,
): EventTime {
  return spanEvent(fromYear, fromMonth, fromDay, 0, 0, toYear, toMonth, toDay, 23, 59)
}

const FORMAT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

function parse(s: string): [number, number, number, number, number] | null {
  const match = FORMAT.exec(s)
  if (!match) return null
  return match.slice(1).map(Number) as [number, number, number, number, number]
}

const SEASON_BY_START_MONTH: Record<number, Season> = {
  12: 'winter',
  3: 'spring',
  6: 'summer',
  9: 'autumn',
}

// Время события целое и согласованное: строки нужного вида, точность совпадает с границами периода.
// Проверяется собранием ожидаемого значения тем же способом, которым оно создаётся.
export function isValidEvent(event: EventTime): boolean {
  // Данные могут прийти из другого устройства или из файла, поэтому проверяем и вид значения
  if (!event || typeof event.from !== 'string' || typeof event.to !== 'string') return false
  const from = parse(event.from)
  const to = parse(event.to)
  if (!from || !to || event.from > event.to) return false
  try {
    let expected: EventTime
    switch (event.precision) {
      case 'minute':
        expected = minuteEvent(from[0], from[1], from[2], from[3], from[4])
        break
      case 'day':
        expected = dayEvent(from[0], from[1], from[2])
        break
      case 'month':
        expected = monthEvent(from[0], from[1])
        break
      case 'season': {
        const season = SEASON_BY_START_MONTH[from[1]]
        if (!season) return false
        expected = seasonEvent(season === 'winter' ? from[0] + 1 : from[0], season)
        break
      }
      case 'year':
        expected = yearEvent(from[0])
        break
      case 'range':
        expected = rangeEvent(from[0], to[0])
        break
      case 'span':
        expected = spanEvent(
          from[0],
          from[1],
          from[2],
          from[3],
          from[4],
          to[0],
          to[1],
          to[2],
          to[3],
          to[4],
        )
        break
      default:
        return false
    }
    return expected.from === event.from && expected.to === event.to
  } catch {
    return false
  }
}

function addRepeatStep(
  y: number,
  m: number,
  d: number,
  rule: RepeatRule,
): [number, number, number] {
  if (rule === 'daily') {
    const dt = new Date(y, m - 1, d + 1)
    return [dt.getFullYear(), dt.getMonth() + 1, dt.getDate()]
  }
  if (rule === 'weekly') {
    const dt = new Date(y, m - 1, d + 7)
    return [dt.getFullYear(), dt.getMonth() + 1, dt.getDate()]
  }
  if (rule === 'monthly') {
    const nextMonth = m + 1 > 12 ? 1 : m + 1
    const nextYear = m + 1 > 12 ? y + 1 : y
    return [nextYear, nextMonth, Math.min(d, daysInMonth(nextYear, nextMonth))]
  }
  const nextYear = y + 1
  return [nextYear, m, Math.min(d, daysInMonth(nextYear, m))]
}

// Следующая дата события для повторяющегося распорядка (день, неделя, месяц, год)
export function advanceRepeatEvent(event: EventTime, rule: RepeatRule): EventTime {
  const from = parse(event.from)
  const to = parse(event.to)
  if (!from || !to) return event
  const [fy, fm, fd] = addRepeatStep(from[0], from[1], from[2], rule)
  if (event.precision === 'minute') {
    return minuteEvent(fy, fm, fd, from[3], from[4])
  }
  if (event.precision === 'span') {
    const [ty, tm, td] = addRepeatStep(to[0], to[1], to[2], rule)
    return spanEvent(fy, fm, fd, from[3], from[4], ty, tm, td, to[3], to[4])
  }
  if (event.precision === 'month') {
    const dt = addRepeatStep(from[0], from[1], 1, rule)
    return monthEvent(dt[0], dt[1])
  }
  // Год сдвигаем на год вперёд, сезон и диапазон лет в один день не превращаем
  if (event.precision === 'year') return yearEvent(from[0] + 1)
  if (event.precision !== 'day') return event
  return dayEvent(fy, fm, fd)
}
