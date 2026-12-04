// Оформление: светлая, тёмная или как в системе. Выбор хранится в браузере, а не в базе:
// он относится к устройству, а не к записям, и нужен ещё до открытия базы.
export type ThemeChoice = 'system' | 'light' | 'dark'
export type Theme = 'light' | 'dark'

export const THEME_KEY = 'secondbrain.theme'

export const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'Как в системе' },
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
]

// Неизвестное или испорченное значение считаем выбором «как в системе»
export function parseTheme(value: unknown): ThemeChoice {
  return value === 'light' || value === 'dark' ? value : 'system'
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
