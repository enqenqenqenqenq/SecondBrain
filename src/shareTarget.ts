// Разбор параметров Web Share Target API (?title=...&text=...&url=...) для быстрой вставки в заметку
export function extractSharedText(search: string): string | null {
  if (!search) return null
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const title = params.get('title')?.trim() ?? ''
  const text = params.get('text')?.trim() ?? ''
  const url = params.get('url')?.trim() ?? ''

  const parts: string[] = []
  if (title && !text.includes(title)) parts.push(title)
  if (text) parts.push(text)
  if (url && !text.includes(url) && !title.includes(url)) parts.push(url)

  return parts.length > 0 ? parts.join('\n') : null
}

export function consumeBrowserShareTarget(): string | null {
  if (typeof window === 'undefined') return null
  const shared = extractSharedText(window.location.search)
  if (!shared) return null
  try {
    const cleanUrl = `${window.location.pathname}${window.location.hash || '#/'}`
    window.history.replaceState(null, '', cleanUrl)
  } catch {
    // игнорируем ошибки истории браузера
  }
  return shared
}

const SHORTCUT_HASH_BY_TAB: Record<string, string> = {
  entry: '#/',
  task: '#/compose?kind=task',
  review: '#/review',
  feed: '#/feed',
  calendar: '#/calendar',
}

// Преобразует глубокую ссылку из ярлыка/виджета Android (app.secondbrain.notes://open?tab=...) в hash-маршрут
export function resolveShortcutDeepLink(url: string): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'app.secondbrain.notes:') return null
    const tab = parsed.searchParams.get('tab') ?? ''
    return SHORTCUT_HASH_BY_TAB[tab] ?? null
  } catch {
    return null
  }
}
