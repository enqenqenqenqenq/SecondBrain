import type { Card } from './storage'

let pendingPrefill: Card | null = null

// Передаёт карточку в «Быструю запись» при переходе со страницы досье
export function prefillQuickEntry(card: Card) {
  pendingPrefill = card
}

export function takeQuickEntryPrefill(): Card | null {
  const card = pendingPrefill
  pendingPrefill = null
  return card
}
