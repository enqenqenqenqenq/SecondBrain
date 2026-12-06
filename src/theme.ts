// Оформление: светлая, тёмная или как в системе. Выбор хранится в браузере, а не в базе:
// он относится к устройству, а не к записям, и нужен ещё до открытия базы.
export type ThemeChoice = 'system' | 'light' | 'dark' | 'amoled'
export type Theme = 'light' | 'dark' | 'amoled'
export type AccentChoice = 'blue' | 'violet' | 'emerald' | 'amber' | 'rose'

export const THEME_KEY = 'secondbrain.theme'
export const ACCENT_KEY = 'secondbrain.accent'

export const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'Как в системе' },
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
  { value: 'amoled', label: 'AMOLED' },
]

export const ACCENT_OPTIONS: { value: AccentChoice; label: string; color: string }[] = [
  { value: 'blue', label: 'Синий', color: '#3b6fd4' },
  { value: 'violet', label: 'Фиолетовый', color: '#7c4dff' },
  { value: 'emerald', label: 'Изумруд', color: '#1b9c6e' },
  { value: 'amber', label: 'Янтарь', color: '#d97706' },
  { value: 'rose', label: 'Розовый', color: '#db2777' },
]

// Неизвестное или испорченное значение считаем выбором «как в системе»
export function parseTheme(value: unknown): ThemeChoice {
  return value === 'light' || value === 'dark' || value === 'amoled' ? value : 'system'
}

export function parseAccent(value: unknown): AccentChoice {
  return value === 'violet' || value === 'emerald' || value === 'amber' || value === 'rose'
    ? value
    : 'blue'
}

// Что показать на экране при таком выборе
export function resolveTheme(choice: ThemeChoice, systemDark: boolean): Theme {
  if (choice !== 'system') return choice
  return systemDark ? 'dark' : 'light'
}

// Системная тема спрашивается у браузера; без него (проверки, сервер) считаем её светлой
export function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function readTheme(): ThemeChoice {
  if (typeof localStorage === 'undefined') return 'system'
  try {
    return parseTheme(localStorage.getItem(THEME_KEY))
  } catch {
    return 'system'
  }
}

export function saveTheme(choice: ThemeChoice): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(THEME_KEY, parseTheme(choice))
  } catch {
    // Приватный режим может запрещать запись: выбор тогда действует до перезагрузки
  }
}

export function readAccent(): AccentChoice {
  if (typeof localStorage === 'undefined') return 'blue'
  try {
    return parseAccent(localStorage.getItem(ACCENT_KEY))
  } catch {
    return 'blue'
  }
}

export function saveAccent(choice: AccentChoice): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(ACCENT_KEY, parseAccent(choice))
  } catch {
    // игнорируем ограничения приватного режима
  }
}

export function applyAccent(choice: AccentChoice): AccentChoice {
  const accent = parseAccent(choice)
  if (typeof document !== 'undefined') document.documentElement.dataset.accent = accent
  return accent
}

// Показывает тему и возвращает то, что получилось: по этому значению экран настроек
// понимает, какая тема сейчас на самом деле
export function applyTheme(choice: ThemeChoice): Theme {
  const theme = resolveTheme(choice, systemPrefersDark())
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = theme
  return theme
}

// Следит за системной темой: пока выбран вариант «как в системе», страница меняется вместе с ней
export function watchSystemTheme(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}
