import { afterEach, describe, expect, it } from 'vitest'
import {
  clearSyncHistory,
  defaultDeviceName,
  getDeviceName,
  getSyncHistory,
  recordSyncHistory,
  setDeviceName,
} from './deviceName'

afterEach(() => {
  setDeviceName('')
  clearSyncHistory()
})

describe('имя устройства и журнал синхронизации', () => {
  it('определяет понятное имя устройства по платформе и позволяет переименовать', () => {
    expect(defaultDeviceName('Mozilla/5.0 (Windows NT 10.0; Win64)', false)).toBe('Windows ПК')
    expect(defaultDeviceName('Mozilla/5.0 (iPhone)', false)).toBe('iPhone')
    expect(defaultDeviceName('Mozilla/5.0', true)).toBe('Android-телефон')

    setDeviceName('Мой ноутбук')
    expect(getDeviceName()).toBe('Мой ноутбук')
  })

  it('хранит не более 20 последних записей журнала', () => {
    for (let i = 1; i <= 25; i++) {
      recordSyncHistory({ at: i, provider: 'webdav', deviceName: 'ПК', ok: true, note: `#${i}` })
    }
    const list = getSyncHistory()
    expect(list).toHaveLength(20)
    expect(list[0].note).toBe('#6')
    expect(list[19].note).toBe('#25')
  })
})
