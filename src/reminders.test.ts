import { describe, expect, it } from 'vitest'
import { dueReminders, reminderTriggerMs } from './reminders'
import { advanceRepeatEvent, dayEvent, minuteEvent } from './storage'
import type { EventTime, Note } from './storage'

let counter = 0
const note = (text: string, event: EventTime, extra: Partial<Note> = {}): Note => ({
  id: `r${++counter}`,
  text,
  event,
  timeIsAuto: false,
  reviewedAt: null,
  tagIds: [],
  createdAt: counter,
  updatedAt: counter,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
  ...extra,
})

describe('напоминания и договорённости', () => {
  const now = new Date(2026, 11, 6, 12, 0) // 6 дек 2026, 12:00

  it('вычисляет время напоминания и автоматически напоминает о договорённостях за сутки', () => {
    const withRem = note('Врач', minuteEvent(2026, 12, 6, 12, 10), {
      kind: 'event',
      remindMinutes: 15,
    })
    const agr = note('Прислать макет Ане', dayEvent(2026, 12, 7), { kind: 'agreement' })
    const regular = note('Обычная мысль', dayEvent(2026, 12, 6))

    expect(reminderTriggerMs(withRem)).not.toBeNull()
    expect(reminderTriggerMs(agr)).not.toBeNull()
    expect(reminderTriggerMs(regular)).toBeNull()

    const due = dueReminders([regular, agr, withRem], now, {})
    expect(due.map((n) => n.text)).toEqual(['Врач', 'Прислать макет Ане'])
  })

  it('скрывает отложенные и выполненные напоминания', () => {
    const task = note('Созвон', minuteEvent(2026, 12, 6, 12, 0), {
      kind: 'task',
      remindMinutes: 0,
    })
    const done = note('Готово', minuteEvent(2026, 12, 6, 12, 0), {
      kind: 'task',
      remindMinutes: 0,
      doneAt: 100,
    })
    const snoozed = { [task.id]: now.getTime() + 60_000 }
    expect(dueReminders([task, done], now, snoozed)).toEqual([])
  })

  it('заметка в архиве не напоминает о себе', () => {
    const archived = note('Старое', minuteEvent(2026, 12, 6, 11, 0), {
      remindMinutes: 0,
      archivedAt: 5,
    })
    expect(reminderTriggerMs(archived)).toBeNull()
    expect(dueReminders([archived], now)).toEqual([])
  })
})

describe('повторяющийся распорядок', () => {
  it('сдвигает дату по правилам день / неделя / месяц / год с защитой конца месяца', () => {
    expect(advanceRepeatEvent(minuteEvent(2026, 12, 6, 9, 0), 'daily')).toEqual(
      minuteEvent(2026, 12, 7, 9, 0),
    )
    expect(advanceRepeatEvent(dayEvent(2026, 12, 6), 'weekly')).toEqual(dayEvent(2026, 12, 13))
    expect(advanceRepeatEvent(dayEvent(2026, 1, 31), 'monthly')).toEqual(dayEvent(2026, 2, 28))
    expect(advanceRepeatEvent(dayEvent(2024, 2, 29), 'yearly')).toEqual(dayEvent(2025, 2, 28))
  })
})
