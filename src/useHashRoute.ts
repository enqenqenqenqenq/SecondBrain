import { useEffect, useState } from 'react'
import type { NoteKind } from './storage'

export type Route =
  | { name: 'entry' }
  | { name: 'compose'; initialKind?: NoteKind }
  | { name: 'feed' }
  | { name: 'calendar'; date?: string }
  | { name: 'note'; id: string }
  | { name: 'complete'; id: string }
  | { name: 'settings' }
  | { name: 'trash' }
  | { name: 'dossier' }
  | { name: 'graph' }
  | { name: 'review' }
  | { name: 'card'; id: string }
  | { name: 'dev' }

const read = (): Route => {
  const hash = window.location.hash
  if (hash === '#/compose') return { name: 'compose' }
  const composeMatch = /^#\/compose\?kind=(note|event|task|agreement)$/.exec(hash)
  if (composeMatch) return { name: 'compose', initialKind: composeMatch[1] as NoteKind }
  if (hash === '#/feed') return { name: 'feed' }
  if (hash === '#/calendar') return { name: 'calendar' }
  const calDay = /^#\/calendar\/(\d{4}-\d{2}-\d{2})$/.exec(hash)
  if (calDay) return { name: 'calendar', date: calDay[1] }
  if (hash === '#/settings') return { name: 'settings' }
  if (hash === '#/trash') return { name: 'trash' }
  if (hash === '#/dossier') return { name: 'dossier' }
  if (hash === '#/graph') return { name: 'graph' }
  if (hash === '#/review') return { name: 'review' }
  const card = /^#\/card\/(.+)$/.exec(hash)
  if (card) return { name: 'card', id: decodeURIComponent(card[1]) }
  // Служебная страница есть только при разработке
  if (hash === '#/dev' && import.meta.env.DEV) return { name: 'dev' }
  const complete = /^#\/complete\/(.+)$/.exec(hash)
  if (complete) return { name: 'complete', id: decodeURIComponent(complete[1]) }
  const note = /^#\/note\/(.+)$/.exec(hash)
  if (note) return { name: 'note', id: decodeURIComponent(note[1]) }
  return { name: 'entry' }
}

// Простая маршрутизация по части адреса после решётки, работает на GitHub Pages без настроек
export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(read)
  useEffect(() => {
    const onChange = () => setRoute(read())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
