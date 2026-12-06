import { fold } from './search'
import { dayEvent, daySpanEvent, monthEvent, minuteEvent, seasonEvent, yearEvent } from './storage'
import type { EventTime, Season } from './storage'

// Разбор времени из текста записи: «вчера в 14:30», «12 ноября», «прошлым летом», «в 2019 году».
// Подсказка предлагает только то время, которое хранилище умеет представить: минуту, день, месяц,
// сезон, год или годы. Всё остальное («на прошлой неделе») остаётся без подсказки.

const MONTHS_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
]

const MONTHS_PREPOSITIONAL = [
  'январе',
  'феврале',
  'марте',
  'апреле',
  'мае',
  'июне',
  'июле',
  'августе',
  'сентябре',
  'октябре',
  'ноябре',
  'декабре',
]

const SEASON_WORDS: Record<string, Season> = {
  зимой: 'winter',
  зима: 'winter',
  весной: 'spring',
  весна: 'spring',
  летом: 'summer',
  лето: 'summer',
  осенью: 'autumn',
  осень: 'autumn',
}

// Сдвиг в днях от сегодняшнего
const DAY_SHIFTS: Record<string, number> = {
  сегодня: 0,
  вчера: -1,
  позавчера: -2,
  завтра: 1,
  послезавтра: 2,
}

// ISO день недели (пн=1..вс=7)
const WEEKDAYS: Record<string, number> = {
  понедельник: 1,
  вторник: 2,
  среду: 3,
  среда: 3,
  четверг: 4,
  пятницу: 5,
  пятница: 5,
  субботу: 6,
  суббота: 6,
  воскресенье: 7,
}

// Часть суток без числа: «вечером» значит сегодня вечером
const DAY_PARTS = ['утром', 'днем', 'вечером', 'ночью']

// Слова в тексте отделяются пробелом или знаком препинания, но не буквой. Внутренние группы
// шаблона не сбиваются, потому что обёртка не создаёт своих групп.
const word = (pattern: string) => `(?:^|[^а-яё])(?:${pattern})(?![а-яё])`

function find(text: string, pattern: string): RegExpExecArray | null {
  return new RegExp(pattern).exec(text)
}

const inRange = (value: number, low: number, high: number): number | null =>
  Number.isInteger(value) && value >= low && value <= high ? value : null

const dayOf = (date: Date): [number, number, number] => [
  date.getFullYear(),
  date.getMonth() + 1,
  date.getDate(),
]

function plusDays(now: Date, days: number): Date {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  date.setDate(date.getDate() + days)
  return date
}

// «в 14:30», «14.30», «в 9 часов», «в 9 вечера». Часы без минут считаем временем, только если
// рядом есть слово «час» или часть суток: «в 9» слишком часто означает не время.
function findTime(text: string): { hours: number; minutes: number } | null {
  const colon = find(text, word('в?\\s*(\\d{1,2})[:.](\\d{2})(?!\\d)'))
  if (colon) {
    const hours = inRange(Number(colon[1]), 0, 23)
    const minutes = inRange(Number(colon[2]), 0, 59)
    if (hours !== null && minutes !== null) return { hours, minutes }
  }
  const spoken = find(
    text,
    word(
      'в\\s*(\\d{1,2})(?!\\d)\\s*(?:час(?:а|ов)?\\s*(утра|дня|вечера|ночи)?|(утра|дня|вечера|ночи))',
    ),
  )
  if (!spoken) return null
  let hours = inRange(Number(spoken[1]), 0, 23)
  if (hours === null) return null
  // «в 9 вечера» значит 21:00, а «в 9 утра» остаётся девятью.
  // «В 12 ночи» это полночь, «в 3 ночи» остаётся тремя часами, «в 11 ночи» это 23:00.
  const part = spoken[2] ?? spoken[3]
  if (part === 'ночи') {
    if (hours === 12) hours = 0
    else if (hours >= 6 && hours < 12) hours += 12
  } else if (part && part !== 'утра' && hours < 12) {
    hours += 12
  }
  return { hours, minutes: 0 }
}

function findDayShift(text: string, now: Date): number | null {
  for (const [name, shift] of Object.entries(DAY_SHIFTS)) {
    if (find(text, word(name))) return shift
  }
  // «через день», «через неделю», «через 3 дня», «через 2 недели»
  if (find(text, word('через\\s+день'))) return 1
  if (find(text, word('через\\s+недел[юе]'))) return 7
  const inDays = find(text, word('через\\s+(\\d{1,3})\\s+д(?:ень|ня|ней)'))
  if (inDays) {
    const n = Number(inDays[1])
    if (n >= 1 && n <= 366) return n
  }
  const inWeeks = find(text, word('через\\s+(\\d{1,2})\\s+недел[иь]'))
  if (inWeeks) {
    const n = Number(inWeeks[1])
    if (n >= 1 && n <= 52) return n * 7
  }
  // «в пятницу», «в следующую среду»
  const weekdayMatch = find(
    text,
    word(`в\\s+(?:(следующ[а-яё]*)\\s+)?(${Object.keys(WEEKDAYS).join('|')})`),
  )
  if (weekdayMatch) {
    const targetIso = WEEKDAYS[weekdayMatch[2]]
    const curIso = now.getDay() || 7
    const isNextWeek = Boolean(weekdayMatch[1])
    if (isNextWeek) {
      return targetIso - curIso + 7
    }
    return (targetIso - curIso + 7) % 7 || 7
  }
  for (const part of DAY_PARTS) {
    if (find(text, word(part))) return 0
  }
  return null
}

// Год числом: «в 2019 году», «2019 год»
function findYearNumber(text: string): number | null {
  const found = find(text, word('(?:в\\s+)?(\\d{4})(?!\\d)\\s*год[а-яё]*'))
  return found ? Number(found[1]) : null
}

// Год словами: «в прошлом году», «в позапрошлом году», «в этом году», «в следующем году»
function findYearShift(text: string): number | null {
  const found = find(
    text,
    word('(позапрошл[а-яё]*|прошл[а-яё]*|эт[а-яё]*|следующ[а-яё]*)\\s+(?:год[а-яё]*|лет[а-яё]*)'),
  )
  if (!found) return null
  if (found[1].startsWith('позапрошл')) return -2
  if (found[1].startsWith('прошл')) return -1
  if (found[1].startsWith('следующ')) return 1
  return 0
}

interface FoundDate {
  year: number
  month: number
  day: number
  // Найденный кусок текста, чтобы «15.03.2027» не приняли потом за время 15:03
  raw: string
}

// Точное число месяца: «12 ноября», «12 ноября 2019», «15.03.2027»
function findDate(text: string): FoundDate | null {
  const found = find(text, word(`(\\d{1,2})\\s+(${MONTHS_GENITIVE.join('|')})(?:\\s+(\\d{4}))?`))
  if (found) {
    return {
      year: found[3] ? Number(found[3]) : 0,
      month: MONTHS_GENITIVE.indexOf(found[2]) + 1,
      day: Number(found[1]),
      raw: found[0],
    }
  }
  // Числами: «15.03.2027», «15.03.27». Без года «15.03» оставляем временем, если есть «в»
  const dotted = find(
    text,
    '(?:^|[^\\d:.])(в\\s*)?(\\d{1,2})\\.(\\d{1,2})(?:\\.(\\d{4}|\\d{2}))?(?![\\d:])',
  )
  if (!dotted) return null
  const day = inRange(Number(dotted[2]), 1, 31)
  const month = inRange(Number(dotted[3]), 1, 12)
  if (day === null || month === null) return null
  if (!dotted[4] && dotted[1]) return null
  const rawYear = dotted[4] ? Number(dotted[4]) : 0
  return {
    year: dotted[4] && dotted[4].length === 2 ? 2000 + rawYear : rawYear,
    month,
    day,
    raw: dotted[0],
  }
}

// Диапазон дней: «с 3 по 5 марта», «3-5 марта», «с 1 мая по 5 июня 2027»
function findDaySpan(text: string, now: Date): EventTime | null {
  const months = MONTHS_GENITIVE.join('|')
  const found = find(
    text,
    word(
      `(?:с\\s+)?(\\d{1,2})(?:\\s+(${months}))?\\s*(?:по|[-–—])\\s*(\\d{1,2})\\s+(${months})(?:\\s+(\\d{4}))?`,
    ),
  )
  if (!found) return null
  const toMonth = MONTHS_GENITIVE.indexOf(found[4]) + 1
  const fromMonth = found[2] ? MONTHS_GENITIVE.indexOf(found[2]) + 1 : toMonth
  const toYear = found[5] ? Number(found[5]) : now.getFullYear()
  // «с 20 декабря по 5 января»: начало в предыдущем году
  const fromYear = fromMonth > toMonth ? toYear - 1 : toYear
  return safeEvent(() =>
    daySpanEvent(fromYear, fromMonth, Number(found[1]), toYear, toMonth, Number(found[3])),
  )
}

// Месяц без числа: «в ноябре», «в ноябре 2019»
function findMonth(text: string): { year: number; month: number } | null {
  const found = find(text, word(`(?:в\\s+)?(${MONTHS_PREPOSITIONAL.join('|')})(?:\\s+(\\d{4}))?`))
  if (!found) return null
  return {
    year: found[2] ? Number(found[2]) : 0,
    month: MONTHS_PREPOSITIONAL.indexOf(found[1]) + 1,
  }
}

// Сезон: «летом», «прошлым летом», «летом 2019», «следующим летом».
function findSeason(text: string): { season: Season; year: number | null } | null {
  const found = find(
    text,
    word(
      `(позапрошл[а-яё]*|прошл[а-яё]*|этим|следующ[а-яё]*)\\s+(${Object.keys(SEASON_WORDS).join('|')})|(${Object.keys(
        SEASON_WORDS,
      ).join('|')})(?:\\s+(\\d{4}))?`,
    ),
  )
  if (!found) return null
  const name = found[2] ?? found[3]
  const season = SEASON_WORDS[name]
  if (!season) return null
  const shiftWord = found[1] ?? ''
  const shift = shiftWord.startsWith('позапрошл')
    ? -2
    : shiftWord.startsWith('следующ')
      ? 1
      : shiftWord.startsWith('прошл')
        ? -1
        : shiftWord
          ? 0
          : null
  const explicit = found[4] ? Number(found[4]) : null
  return { season, year: explicit ?? shift }
}

// Зима года N длится с декабря N-1 по февраль N. В декабре «зимой» значит следующую зиму,
// в январе и феврале — текущую, в остальные месяцы — ближайшую будущую.
function winterLabel(now: Date): number {
  const month = now.getMonth() + 1
  if (month === 12) return now.getFullYear() + 1
  if (month <= 2) return now.getFullYear()
  return now.getFullYear() + 1
}

// Месяц без года: берём ближайший прошедший, потому что записи чаще о том, что уже было
function monthLabel(now: Date, month: number): number {
  return month <= now.getMonth() + 1 ? now.getFullYear() : now.getFullYear() - 1
}

function safeEvent(build: () => EventTime): EventTime | null {
  try {
    return build()
  } catch {
    return null
  }
}

// now нужен, чтобы понимать «вчера», «прошлым летом» и месяц без года
export function parseTimeFromText(text: string, now: Date = new Date()): EventTime | null {
  if (!text.trim()) return null
  // Нижний регистр и «ё» как «е»: длина строки не меняется, поэтому разбор не сдвигается
  const flat = fold(text)

  const span = findDaySpan(flat, now)
  if (span) return span

  const date = findDate(flat)
  if (date) {
    const year = date.year || now.getFullYear()
    const time = findTime(flat.replace(date.raw, ' '))
    return time
      ? safeEvent(() => minuteEvent(year, date.month, date.day, time.hours, time.minutes))
      : safeEvent(() => dayEvent(year, date.month, date.day))
  }

  const shift = findDayShift(flat, now)
  if (shift !== null) {
    const [y, m, d] = dayOf(plusDays(now, shift))
    const time = findTime(flat)
    return time
      ? safeEvent(() => minuteEvent(y, m, d, time.hours, time.minutes))
      : safeEvent(() => dayEvent(y, m, d))
  }

  if (find(flat, word('через\\s+месяц'))) {
    const targetMonth = now.getMonth() + 2
    const y = targetMonth > 12 ? now.getFullYear() + 1 : now.getFullYear()
    const m = targetMonth > 12 ? 1 : targetMonth
    return safeEvent(() => monthEvent(y, m))
  }

  const season = findSeason(flat)
  if (season) {
    let year: number
    if (season.year === null) {
      year = season.season === 'winter' ? winterLabel(now) : now.getFullYear()
    } else if (season.year === 0) {
      year = now.getFullYear()
    } else if (season.year === 1 || season.year < 0) {
      year = now.getFullYear() + season.year
    } else {
      year = season.year
    }
    if (year < 1) return null
    return safeEvent(() => seasonEvent(year, season.season))
  }

  const month = findMonth(flat)
  if (month) {
    const year = month.year || monthLabel(now, month.month)
    return safeEvent(() => monthEvent(year, month.month))
  }

  const yearNumber = findYearNumber(flat)
  if (yearNumber !== null) return safeEvent(() => yearEvent(yearNumber))

  const yearShift = findYearShift(flat)
  if (yearShift !== null) {
    const year = now.getFullYear() + yearShift
    if (year < 1) return null
    return safeEvent(() => yearEvent(year))
  }

  const time = findTime(flat)
  if (time) {
    const [y, m, d] = dayOf(now)
    return safeEvent(() => minuteEvent(y, m, d, time.hours, time.minutes))
  }

  return null
}
