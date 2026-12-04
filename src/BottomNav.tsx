import type { Route } from './useHashRoute'
import './BottomNav.css'

const TABS: {
  route: 'entry' | 'feed' | 'review' | 'dossier' | 'settings'
  href: string
  label: string
}[] = [
  { route: 'entry', href: '#/', label: 'Запись' },
  { route: 'feed', href: '#/feed', label: 'Лента' },
  { route: 'review', href: '#/review', label: 'Итоги' },
  { route: 'dossier', href: '#/dossier', label: 'Досье' },
  { route: 'settings', href: '#/settings', label: 'Настройки' },
]

export default function BottomNav({ route }: { route: Route }) {
  // Карточка записи открывается из ленты, поэтому подсвечиваем вкладку «Лента»
  const tab =
    route.name === 'entry' || route.name === 'settings' || route.name === 'review'
      ? route.name
      : route.name === 'dossier' || route.name === 'card'
        ? 'dossier'
        : 'feed'
  return (
    <nav className="nav" aria-label="Разделы">
      {TABS.map((item) => (
        <a key={item.route} href={item.href} aria-current={item.route === tab ? 'page' : undefined}>
          <span className="nav-dot" />
          <span>{item.label}</span>
        </a>
      ))}
    </nav>
  )
}
