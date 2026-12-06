import { describe, expect, it } from 'vitest'
import {
  clearComposeDraft,
  deleteCustomTemplate,
  getCustomTemplates,
  readComposeDraft,
  saveCustomTemplate,
  writeComposeDraft,
} from './composeTemplates'

describe('шаблоны и черновик обычной записи', () => {
  it('сохраняет и очищает отдельный черновик', () => {
    clearComposeDraft()
    expect(readComposeDraft()).toBeNull()
    writeComposeDraft({
      kind: 'task',
      title: 'Важное дело',
      text: 'Подготовить макет',
      priority: 'high',
      color: 'amber',
      checklist: [],
      repeat: null,
      remindMinutes: 15,
    })
    const loaded = readComposeDraft()
    expect(loaded?.title).toBe('Важное дело')
    expect(loaded?.priority).toBe('high')
    clearComposeDraft()
    expect(readComposeDraft()).toBeNull()
  })

  it('добавляет и удаляет пользовательский шаблон', () => {
    const saved = saveCustomTemplate({
      label: 'Еженедельный созвон',
      kind: 'event',
      text: 'Обсудить итоги',
      priority: 'normal',
      color: 'blue',
    })
    expect(saved.some((t) => t.label === 'Еженедельный созвон')).toBe(true)
    const id = saved[0].id
    expect(deleteCustomTemplate(id).some((t) => t.id === id)).toBe(false)
    expect(getCustomTemplates().some((t) => t.id === id)).toBe(false)
  })
})
