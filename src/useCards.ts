import { useEffect, useState } from 'react'
import { watchAllNoteCards, watchCardFeed, watchCards, watchRelatedCards } from './storage'
import type { Card, CardFeedEntry, CardOfNote, RelatedCard } from './storage'

// Все карточки людей и мест. Список обновляется сам. Пока читаем, null.
export function useCards(): Card[] | null {
  const [cards, setCards] = useState<Card[] | null>(null)
  useEffect(() => watchCards(setCards), [])
  return cards
}

// Карта привязанных карточек для каждой записи. Пока читаем, null.
export function useNoteCards(): Map<string, CardOfNote[]> | null {
  const [map, setMap] = useState<Map<string, CardOfNote[]> | null>(null)
  useEffect(() => watchAllNoteCards(setMap), [])
  return map
}

// Лента одной карточки с ролями. Без карточки или пока читаем, null.
export function useCardFeed(cardId: string | null): CardFeedEntry[] | null {
  const [state, setState] = useState<{ id: string; feed: CardFeedEntry[] } | null>(null)
  useEffect(() => {
    if (cardId === null) return
    return watchCardFeed(cardId, (feed) => setState({ id: cardId, feed }))
  }, [cardId])
  // Лента чужой карточки, оставшаяся от прошлого выбора, не показывается
  return cardId !== null && state?.id === cardId ? state.feed : null
}

// Карточки, встречающиеся в тех же записях. Пока читаем, null.
export function useRelatedCards(cardId: string | null): RelatedCard[] | null {
  const [state, setState] = useState<{ id: string; related: RelatedCard[] } | null>(null)
  useEffect(() => {
    if (cardId === null) return
    return watchRelatedCards(cardId, (related) => setState({ id: cardId, related }))
  }, [cardId])
  return cardId !== null && state?.id === cardId ? state.related : null
}
