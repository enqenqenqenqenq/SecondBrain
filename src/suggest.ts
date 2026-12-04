import { fold } from './search'
import { parseTimeFromText } from './timeFromText'
import type { Card, EventTime, LinkRole } from './storage'

// Подсказки при дополнении записи: кого и что человек уже назвал в тексте. Это не поиск по
// каталогу, а попытка угадать по самому тексту, поэтому подсказки ничего не меняют сами.

const LIMIT = 5

const isLetter = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}_]/u.test(ch)

// Имя или прозвище встретилось в тексте отдельным словом, а не куском другого слова
function found(haystack: string, needle: string): boolean {
  if (!needle) return false
  let at = haystack.indexOf(needle)
  while (at !== -1) {
    const before = haystack[at - 1]
    const after = haystack[at + needle.length]
    if (!isLetter(before) && !isLetter(after)) return true
    at = haystack.indexOf(needle, at + 1)
  }
  return false
}

export interface CardSuggestion {
  card: Card
  role: LinkRole | null
}

// Люди и места, которые упомянуты в тексте и ещё не привязаны. Порядок: сначала те, чьё имя
// встретилось раньше, при равенстве — по длине имени: «Анна Мария» точнее, чем «Анна».
export function suggestCards(
  text: string,
  cards: Card[],
  attached: ReadonlySet<string>,
): CardSuggestion[] {
  if (!text.trim() || cards.length === 0) return []
  const flat = fold(text)
  const hits: { card: Card; at: number; length: number }[] = []
  for (const card of cards) {
    if (attached.has(card.id)) continue
    let best: { at: number; length: number } | null = null
    for (const title of [card.name, ...card.aliases]) {
      const folded = fold(title.trim())
      if (!found(flat, folded)) continue
      const at = flat.indexOf(folded)
      if (!best || folded.length > best.length || (folded.length === best.length && at < best.at)) {
        best = { at, length: folded.length }
      }
    }
    if (best) hits.push({ card, ...best })
  }
  return hits
    .sort((a, b) => a.at - b.at || b.length - a.length)
    .slice(0, LIMIT)
    .map(({ card }) => ({ card, role: card.kind === 'person' ? 'mentioned' : null }))
}

// Время, если оно есть в тексте и отличается от того, что уже стоит у записи
export function suggestTime(text: string, current: EventTime, now: Date): EventTime | null {
  const parsed = parseTimeFromText(text, now)
  if (!parsed) return null
  if (
    parsed.precision === current.precision &&
    parsed.from === current.from &&
    parsed.to === current.to
  ) {
    return null
  }
  return parsed
}
