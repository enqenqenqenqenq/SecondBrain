import { fold } from './search'
import { dayEvent, monthEvent, minuteEvent, seasonEvent, yearEvent } from './storage'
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
  // «в 9 вечера» значит 21:00, а «в 9 утра» остаётся девятью
  const part = spoken[2] ?? spoken[3]
  if (part && part !== 'утра' && hours < 12) hours += 12
  return { hours, minutes: 0 }
}

function findDayShift(text: string): number | null {
  for (const [name, shift] of Object.entries(DAY_SHIFTS)) {
    if (find(text, word(name))) return shift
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

// Год словами: «в прошлом году», «в позапрошлом году», «в этом году»
function findYearShift(text: string): number | null {
  const found = find(
    text,
    word('(позапрошл[а-яё]*|прошл[а-яё]*|эт[а-яё]*)\\s+(?:год[а-яё]*|лет[а-яё]*)'),
  )
  if (!found) return null
  if (found[1].startsWith('позапрошл')) return -2
  if (found[1].startsWith('прошл')) return -1
  return 0
}

// Точное число месяца: «12 ноября», «12 ноября 2019»
function findDate(text: string): { year: number; month: number; day: number } | null {
  const found = find(text, word(`(\\d{1,2})\\s+(${MONTHS_GENITIVE.join('|')})(?:\\s+(\\d{4}))?`))
  if (!found) return null
  return {
    year: found[3] ? Number(found[3]) : 0,
    month: MONTHS_GENITIVE.indexOf(found[2]) + 1,
    day: Number(found[1]),
  }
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

// Сезон: «летом», «прошлым летом», «летом 2019». Сдвиг (прошлым, позапрошлым) хранится
// отрицательным числом лет, точный год — самим годом.
function findSeason(text: string): { season: Season; year: number | null } | null {
  const found = find(
    text,
    word(
      `(позапрошл[а-яё]*|прошл[а-яё]*|этим)\\s+(${Object.keys(SEASON_WORDS).join('|')})|(${Object.keys(
        SEASON_WORDS,
      ).join('|')})(?:\\s+(\\d{4}))?`,
    ),
  )
  if (!found) return null
  const name = found[2] ?? found[3]
  const season = SEASON_WORDS[name]
  if (!season) return null
  const shiftWord = found[1] ?? ''
  const shift = shiftWord.startsWith('позапрошл') ? -2 : shiftWord ? -1 : null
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

  const date = findDate(flat)
  if (date) {
    const year = date.year || now.getFullYear()
    const time = findTime(flat)
    return time
      ? safeEvent(() => minuteEvent(year, date.month, date.day, time.hours, time.minutes))
      : safeEvent(() => dayEvent(year, date.month, date.day))
  }

  const shift = findDayShift(flat)
  if (shift !== null) {
    const [y, m, d] = dayOf(plusDays(now, shift))
    const time = findTime(flat)
    return time
      ? safeEvent(() => minuteEvent(y, m, d, time.hours, time.minutes))
      : safeEvent(() => dayEvent(y, m, d))
  }

  const season = findSeason(flat)
  if (season) {
    let year: number
    if (season.year === null) {
      year = season.season === 'winter' ? winterLabel(now) : now.getFullYear()
    } else {
      year = season.year < 0 ? now.getFullYear() + season.year : season.year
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
