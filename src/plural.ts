// Склонение по числу: 1 запись, 2 записи, 5 записей, 11 записей, 21 запись
export function plural(n: number, forms: [string, string, string]): string {
  const hundred = Math.abs(n) % 100
  const digit = hundred % 10
  if (hundred > 10 && hundred < 20) return forms[2]
  if (digit > 1 && digit < 5) return forms[1]
  if (digit === 1) return forms[0]
  return forms[2]
}

export const withUnit = (n: number, forms: [string, string, string]) => `${n} ${plural(n, forms)}`

export const UNITS: Record<
  'notes' | 'cards' | 'links' | 'days' | 'years' | 'edits' | 'tasks' | 'minutes' | 'seconds',
  [string, string, string]
> = {
  notes: ['запись', 'записи', 'записей'],
  cards: ['карточка', 'карточки', 'карточек'],
  links: ['связь', 'связи', 'связей'],
  days: ['день', 'дня', 'дней'],
  years: ['год', 'года', 'лет'],
  edits: ['правка', 'правки', 'правок'],
  tasks: ['задача', 'задачи', 'задач'],
  minutes: ['минута', 'минуты', 'минут'],
  seconds: ['секунда', 'секунды', 'секунд'],
}

// Согласованная фраза остатка: «осталась 1 запись», «осталось 2 записи», «осталось 11 записей»
export function remaining(
  n: number,
  forms: [string, string, string],
  gender: 'f' | 'm' | 'n' = 'f',
): string {
  const abs = Math.abs(n)
  const isSingular = abs % 10 === 1 && abs % 100 !== 11
  const verb = !isSingular
    ? 'осталось'
    : gender === 'f'
      ? 'осталась'
      : gender === 'm'
        ? 'остался'
        : 'осталось'
  return `${verb} ${withUnit(n, forms)}`
}
