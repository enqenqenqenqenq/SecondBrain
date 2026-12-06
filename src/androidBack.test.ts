import { describe, expect, it } from 'vitest'
import { resolveBackAction } from './androidBack'

describe('resolveBackAction', () => {
  it('сначала закрывает открытый диалог', () => {
    expect(resolveBackAction('#/settings', true, true)).toBe('close-dialog')
  })

  it('возвращает из графа в досье, а из вложенных экранов по истории или вверх', () => {
    expect(resolveBackAction('#/graph', false, false)).toBe('go-dossier')
    expect(resolveBackAction('#/note/1', false, true)).toBe('history-back')
    expect(resolveBackAction('#/note/1', false, false)).toBe('go-feed')
    expect(resolveBackAction('#/card/1', false, false)).toBe('go-dossier')
    expect(resolveBackAction('#/settings', false, false)).toBe('go-home')
  })

  it('на главном экране закрывает приложение', () => {
    expect(resolveBackAction('#/', false, false)).toBe('exit')
    expect(resolveBackAction('', false, true)).toBe('exit')
  })
})
