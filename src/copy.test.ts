import { describe, expect, it } from 'vitest'
import {
  CONFIRM_COPY,
  LOCK_COPY,
  ONBOARDING_EXAMPLES,
  SORT_COPY,
  TOAST_COPY,
  TOOLTIPS,
  timeOfDayGreeting,
} from './copy'

describe('единый словарь текстов и живые приветствия', () => {
  it('возвращает живые приветствия по времени суток для старта и итогов', () => {
    const morning = new Date(2026, 4, 10, 8, 30)
    const day = new Date(2026, 4, 10, 14, 0)
    const evening = new Date(2026, 4, 10, 20, 15)
    const night = new Date(2026, 4, 10, 1, 10)

    expect(timeOfDayGreeting(morning, 'entry')).toContain('Доброе утро')
    expect(timeOfDayGreeting(morning, 'review')).toContain('Доброе утро')
    expect(timeOfDayGreeting(day, 'entry')).toContain('Добрый день')
    expect(timeOfDayGreeting(day, 'review')).toContain('Добрый день')
    expect(timeOfDayGreeting(evening, 'entry')).toContain('Добрый вечер')
    expect(timeOfDayGreeting(evening, 'review')).toBe('Как прошёл день?')
    expect(timeOfDayGreeting(night, 'entry')).toContain('Тихой ночи')
    expect(timeOfDayGreeting(night, 'review')).toContain('разбор дня')
  })

  it('содержит три жизненных примера и человечные разделы словаря', () => {
    expect(ONBOARDING_EXAMPLES).toHaveLength(3)
    expect(TOAST_COPY.saved).toBe('Сохранили')
    expect(LOCK_COPY.title).toBe('Введите код')
    expect(CONFIRM_COPY.disconnectAction).toBe('Отключить')
    expect(SORT_COPY.feed.newest).toBe('Сначала свежие')
    expect(SORT_COPY.dossier.stale).toBe('Давно не виделись')
    expect(TOOLTIPS.nav.entry).toContain('Alt+1')
  })
})
