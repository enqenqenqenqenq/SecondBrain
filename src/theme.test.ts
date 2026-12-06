import { describe, expect, it } from 'vitest'
import { parseAccent, parseTheme, resolveTheme } from './theme'

describe('выбор оформления', () => {
  it('понимает светлую, тёмную, AMOLED и системную тему', () => {
    expect(parseTheme('light')).toBe('light')
    expect(parseTheme('dark')).toBe('dark')
    expect(parseTheme('amoled')).toBe('amoled')
    expect(parseTheme('system')).toBe('system')
  })

  it('распознаёт акцентный цвет и подставляет синий по умолчанию', () => {
    expect(parseAccent('violet')).toBe('violet')
    expect(parseAccent('emerald')).toBe('emerald')
    expect(parseAccent('unknown')).toBe('blue')
  })

  it('неизвестное значение считает выбором «как в системе»', () => {
    expect(parseTheme(null)).toBe('system')
    expect(parseTheme(undefined)).toBe('system')
    expect(parseTheme('')).toBe('system')
    expect(parseTheme('тёмная')).toBe('system')
  })
})

describe('какая тема показывается', () => {
  it('явный выбор не зависит от системы', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('light', false)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('dark', true)).toBe('dark')
  })

  it('«как в системе» повторяет системную', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })
})
