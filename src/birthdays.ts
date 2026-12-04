import type { Card } from './storage'

// Ближайшие дни рождения из досье. Год рождения может быть неизвестен: тогда показываем
// только дату, без возраста.

export interface BirthdaySoon {
  card: Card
  inDays: number // сколько дней ждать: 0 значит сегодня
  month: number
  day: number
  turns: number | null // сколько лет исполнится, если год рождения известен
}

const collator = new Intl.Collator('ru', { sensitivity: 'base' })

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

// День рождения в конкретном году. 29 февраля в невисокосный год отмечаем 28 февраля:
// иначе дата в этом году не наступила бы вовсе.
function occurrence(year: number, month: number, day: number): Date {
  if (month === 2 && day === 29 && !isLeap(year)) return new Date(year, 1, 28)
  return new Date(year, month - 1, day)
}

const DAY_MS = 24 * 60 * 60 * 1000

// Ближайший день рождения, начиная с сегодняшнего дня включительно
export function nextBirthday(
  birth: { month: number; day: number; year?: number },
  now: Date,
): { date: Date; inDays: number; turns: number | null } | null {
  const today = startOfDay(now)
  let date = occurrence(today.getFullYear(), birth.month, birth.day)
  if (date < today) date = occurrence(today.getFullYear() + 1, birth.month, birth.day)
  const inDays = Math.round((date.getTime() - today.getTime()) / DAY_MS)
  const turns = birth.year === undefined ? null : date.getFullYear() - birth.year
  return { date, inDays, turns }
}

// Ближайшие дни рождения в пределах окна, сначала самые близкие
export function upcomingBirthdays(cards: Card[], now: Date, days = 30): BirthdaySoon[] {
  const soon: BirthdaySoon[] = []
  for (const card of cards) {
    if (card.kind !== 'person' || card.deletedAt !== null || !card.birthday) continue
    const next = nextBirthday(card.birthday, now)
    if (!next || next.inDays > days) continue
    soon.push({
      card,
      inDays: next.inDays,
      month: card.birthday.month,
      day: card.birthday.day,
      turns: next.turns,
    })
  }
  return soon.sort((a, b) => a.inDays - b.inDays || collator.compare(a.card.name, b.card.name))
}
