import { useEffect, useMemo, useState } from 'react'
import { TOOLTIPS } from './copy'
import { readPreferences } from './preferences'
import { isUnreviewed } from './storage'
import { useNotes } from './useNotes'
import type { Route } from './useHashRoute'
import './BottomNav.css'

type TabRoute = 'entry' | 'feed' | 'calendar' | 'review' | 'dossier' | 'settings'

const TABS: {
  route: TabRoute
  href: string
  label: string
}[] = [
  { route: 'entry', href: '#/', label: 'Запись' },
  { route: 'feed', href: '#/feed', label: 'Лента' },
  { route: 'calendar', href: '#/calendar', label: 'Календарь' },
  { route: 'review', href: '#/review', label: 'Итоги' },
  { route: 'dossier', href: '#/dossier', label: 'Досье' },
  { route: 'settings', href: '#/settings', label: 'Настройки' },
]

function TabIcon({ route }: { route: TabRoute }) {
  switch (route) {
    case 'entry':
      return (
        <svg viewBox="0 0 24 24" className="nav-icon" aria-hidden="true">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      )
    case 'feed':
      return (
        <svg viewBox="0 0 24 24" className="nav-icon" aria-hidden="true">
          <line x1="8" y1="6" x2="21" y2="6" />
          <line x1="8" y1="12" x2="21" y2="12" />
          <line x1="8" y1="18" x2="21" y2="18" />
          <circle cx="4" cy="6" r="1" fill="currentColor" stroke="none" />
          <circle cx="4" cy="12" r="1" fill="currentColor" stroke="none" />
          <circle cx="4" cy="18" r="1" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'calendar':
      return (
        <svg viewBox="0 0 24 24" className="nav-icon" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      )
    case 'review':
      return (
        <svg viewBox="0 0 24 24" className="nav-icon" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      )
    case 'dossier':
      return (
        <svg viewBox="0 0 24 24" className="nav-icon" aria-hidden="true">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      )
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" className="nav-icon" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
      )
  }
}

export default function BottomNav({ route }: { route: Route }) {
  const { notes } = useNotes()
  const [hiddenTabs, setHiddenTabs] = useState(() => readPreferences().hiddenTabs)
  const unreviewed = useMemo(() => notes?.filter(isUnreviewed).length ?? 0, [notes])

  useEffect(() => {
    const sync = () => setHiddenTabs(readPreferences().hiddenTabs)
    window.addEventListener('secondbrain:prefs-changed', sync)
    return () => window.removeEventListener('secondbrain:prefs-changed', sync)
  }, [])

  const visibleTabs = useMemo(
    () =>
      TABS.filter(
        (item) =>
          item.route === 'entry' || item.route === 'settings' || !hiddenTabs.includes(item.route),
      ),
    [hiddenTabs],
  )

  // Карточка записи открывается из ленты, поэтому подсвечиваем вкладку «Лента»
  const tab =
    route.name === 'entry' ||
    route.name === 'settings' ||
    route.name === 'review' ||
    route.name === 'calendar'
      ? route.name
      : route.name === 'dossier' || route.name === 'card' || route.name === 'graph'
        ? 'dossier'
        : 'feed'
  return (
    <nav className="nav" aria-label="Разделы">
      <div className="nav-brand">SecondBrain</div>
      {visibleTabs.map((item) => (
        <a
          key={item.route}
          href={item.href}
          title={TOOLTIPS.nav[item.route]}
          aria-current={item.route === tab ? 'page' : undefined}
        >
          <span className="nav-icon-wrap">
            <TabIcon route={item.route} />
            {item.route === 'review' && unreviewed > 0 && (
              <span className="nav-badge" aria-label={`Неразобранных: ${unreviewed}`}>
                {unreviewed > 99 ? '99+' : unreviewed}
              </span>
            )}
          </span>
          <span>{item.label}</span>
        </a>
      ))}
    </nav>
  )
}
