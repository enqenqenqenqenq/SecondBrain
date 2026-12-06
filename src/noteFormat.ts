import { MONTHS_OF } from './storage'
import type { Birthday, EventTime, Note } from './storage'

const GROUP_MONTHS = [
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
const MS_PER_DAY = 86_400_000

// Сплошная плашка для точного времени и интервала, пунктирная для приблизительного
export const isApproximate = (note: Note) =>
  note.event.precision !== 'minute' &&
  note.event.precision !== 'day' &&
  note.event.precision !== 'span'

// «14 марта 1990», а если год неизвестен, «14 марта»
export const formatBirthday = (b: Birthday): string =>
  `${b.day} ${MONTHS_OF[b.month - 1]}${b.year === undefined ? '' : ` ${b.year}`}`

// Заголовок группы дат для ленты: «Сегодня», «Вчера», «На этой неделе», «Месяц ГГГГ» или «ГГГГ»
export function dateGroupLabel(event: EventTime, now: Date): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(event.from)
  if (!match) return ''
  const [y, m, d] = match.slice(1).map(Number)
  if (event.precision === 'year' || event.precision === 'range') return String(y)
  if (event.precision === 'month' || event.precision === 'season') {
    return y === now.getFullYear() ? `${GROUP_MONTHS[m - 1]} ${y}` : String(y)
  }
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const targetUtc = Date.UTC(y, m - 1, d)
  const diffDays = Math.round((todayUtc - targetUtc) / MS_PER_DAY)
  if (diffDays === 0) return 'Сегодня'
  if (diffDays === -1) return 'Завтра'
  if (diffDays === -2) return 'Послезавтра'
  if (diffDays < -2 && diffDays >= -7) return 'На ближайшей неделе'
  if (diffDays === 1) return 'Вчера'
  if (diffDays > 1 && diffDays < 7) return 'На этой неделе'
  if (y === now.getFullYear()) return `${GROUP_MONTHS[m - 1]} ${y}`
  return String(y)
}
