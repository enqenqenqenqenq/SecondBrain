import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  APP_RELEASE_VERSION,
  formatClockTime,
  markWhatsNewSeen,
  readPreferences,
  savePreferences,
  shouldShowWhatsNew,
  startScreenHash,
  VERSION_KEY,
} from './preferences'

describe('персонализация, время, стартовый экран и Что нового', () => {
  const store = new Map<string, string>()

  beforeEach(() => {
    store.clear()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('сохраняет настройки и защищает вкладки Запись и Настройки от скрытия', () => {
    const saved = savePreferences({
      fontScale: 'large',
      density: 'compact',
      startScreen: 'calendar',
      weekStart: 'sun',
      timeFormat: '12h',
      hiddenTabs: ['entry', 'review', 'settings'],
      haptics: true,
    })

    expect(saved.fontScale).toBe('large')
    expect(saved.density).toBe('compact')
    expect(saved.hiddenTabs).toEqual(['review'])
    expect(readPreferences().startScreen).toBe('calendar')
    expect(startScreenHash(saved.startScreen)).toBe('#/calendar')
  })

  it('форматирует часы в 24h и 12h форматах', () => {
    expect(formatClockTime(9, 5, '24h')).toBe('09:05')
    expect(formatClockTime(0, 5, '12h')).toBe('12:05 AM')
    expect(formatClockTime(14, 30, '12h')).toBe('2:30 PM')
  })

  it('показывает диалог Что нового при смене версии, но не на первом запуске', () => {
    expect(shouldShowWhatsNew()).toBe(false)
    expect(store.get(VERSION_KEY)).toBe(APP_RELEASE_VERSION)

    store.set(VERSION_KEY, '2.0.0')
    expect(shouldShowWhatsNew()).toBe(true)

    markWhatsNewSeen()
    expect(shouldShowWhatsNew()).toBe(false)
  })
})
