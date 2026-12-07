export type FontScale = 'small' | 'normal' | 'large'
export type ListDensity = 'compact' | 'comfortable'
export type StartScreen = 'entry' | 'feed' | 'calendar' | 'dossier'
export type WeekStart = 'mon' | 'sun'
export type TimeFormat = '24h' | '12h'
export type NavTabId = 'entry' | 'feed' | 'calendar' | 'review' | 'dossier' | 'settings'

export interface AppPreferences {
  fontScale: FontScale
  density: ListDensity
  startScreen: StartScreen
  weekStart: WeekStart
  timeFormat: TimeFormat
  hiddenTabs: NavTabId[]
  haptics: boolean
}

export const PREFS_KEY = 'secondbrain.prefs.v1'
export const VERSION_KEY = 'secondbrain.lastSeenVersion'
export const APP_RELEASE_VERSION = '2.6.2'

export const WHATS_NEW_ITEMS: { title: string; detail: string }[] = [
  {
    title: 'Автообновление приложения',
    detail: 'Android-версия сама проверяет новые релизы на GitHub и предлагает скачать свежий APK.',
  },
  {
    title: '12-шаговый spotlight-туториал',
    detail:
      'Подсветка нужных элементов без затемнения, автопозиционирование и переход по вкладкам.',
  },
  {
    title: 'Быстрая корзина и голос в поле ввода',
    detail: 'Круглая кнопка корзины в ленте, удаление крестиком с отменой и диктовка прямо в поле.',
  },
  {
    title: 'Масштаб шрифта и стабильность экранов',
    detail:
      'Переключение размера шрифта масштабирует весь интерфейс, добавлена защита от белого экрана.',
  },
]

const DEFAULT_PREFS: AppPreferences = {
  fontScale: 'normal',
  density: 'comfortable',
  startScreen: 'entry',
  weekStart: 'mon',
  timeFormat: '24h',
  hiddenTabs: [],
  haptics: false,
}

const memStore = new Map<string, string>()

function getItem(key: string): string | null {
  try {
    const ls = globalThis.localStorage
    if (ls && typeof ls.getItem === 'function') return ls.getItem(key)
  } catch {
    // игнорируем ограничения приватного режима
  }
  return memStore.get(key) ?? null
}

function setItem(key: string, value: string): void {
  memStore.set(key, value)
  try {
    const ls = globalThis.localStorage
    if (ls && typeof ls.setItem === 'function') ls.setItem(key, value)
  } catch {
    // игнорируем ограничения приватного режима
  }
}

const VALID_HIDEABLE = new Set<NavTabId>(['feed', 'calendar', 'review', 'dossier'])

export function sanitizePreferences(raw: unknown): AppPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_PREFS }
  const obj = raw as Record<string, unknown>
  const fontScale: FontScale =
    obj.fontScale === 'small' || obj.fontScale === 'large' ? obj.fontScale : 'normal'
  const density: ListDensity = obj.density === 'compact' ? 'compact' : 'comfortable'
  const startScreen: StartScreen =
    obj.startScreen === 'feed' || obj.startScreen === 'calendar' || obj.startScreen === 'dossier'
      ? obj.startScreen
      : 'entry'
  const weekStart: WeekStart = obj.weekStart === 'sun' ? 'sun' : 'mon'
  const timeFormat: TimeFormat = obj.timeFormat === '12h' ? '12h' : '24h'
  const hiddenTabs = Array.isArray(obj.hiddenTabs)
    ? Array.from(
        new Set(
          obj.hiddenTabs.filter(
            (t): t is NavTabId => typeof t === 'string' && VALID_HIDEABLE.has(t as NavTabId),
          ),
        ),
      )
    : []
  const haptics = obj.haptics === true
  return { fontScale, density, startScreen, weekStart, timeFormat, hiddenTabs, haptics }
}

export function readPreferences(): AppPreferences {
  const raw = getItem(PREFS_KEY)
  if (!raw) return { ...DEFAULT_PREFS }
  try {
    return sanitizePreferences(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

export function savePreferences(patch: Partial<AppPreferences>): AppPreferences {
  const next = sanitizePreferences({ ...readPreferences(), ...patch })
  setItem(PREFS_KEY, JSON.stringify(next))
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('secondbrain:prefs-changed'))
  }
  return next
}

export function applyPreferences(prefs: AppPreferences): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.fontScale = prefs.fontScale
  document.documentElement.dataset.density = prefs.density
}

export function startScreenHash(screen: StartScreen): string {
  if (screen === 'feed') return '#/feed'
  if (screen === 'calendar') return '#/calendar'
  if (screen === 'dossier') return '#/dossier'
  return '#/'
}

export function formatClockTime(
  hour: number,
  minute: number,
  format: TimeFormat = readPreferences().timeFormat,
): string {
  const mm = String(minute).padStart(2, '0')
  if (format === '12h') {
    const period = hour >= 12 ? 'PM' : 'AM'
    const h12 = hour % 12 || 12
    return `${h12}:${mm} ${period}`
  }
  return `${String(hour).padStart(2, '0')}:${mm}`
}

export function triggerHaptic(kind: 'light' | 'success' = 'light'): void {
  if (!readPreferences().haptics) return
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  try {
    navigator.vibrate(kind === 'success' ? [12, 24, 14] : 10)
  } catch {
    // игнорируем ограничения браузера
  }
}

// Показываем «Что нового» при обновлении с предыдущей версии, но не на самом первом входе
export function shouldShowWhatsNew(): boolean {
  const seen = getItem(VERSION_KEY)
  if (!seen) {
    setItem(VERSION_KEY, APP_RELEASE_VERSION)
    return false
  }
  return seen !== APP_RELEASE_VERSION
}

export function markWhatsNewSeen(): void {
  setItem(VERSION_KEY, APP_RELEASE_VERSION)
}

const TOUR_DONE_KEY = 'secondbrain.tourDone'

export function isTourDone(): boolean {
  return getItem(TOUR_DONE_KEY) === '1'
}

export function markTourDone(): void {
  setItem(TOUR_DONE_KEY, '1')
  markWhatsNewSeen()
}
