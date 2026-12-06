import { describe, expect, it } from 'vitest'
import { dayEvent } from '../storage'
import { decodeQrPayload, encodeDirectNoteCode, encodeSyncConfigCode } from './qrPair'

describe('QR-обмен синхронизацией и записями', () => {
  it('кодирует и декодирует настройки WebDAV без пароля', () => {
    const code = encodeSyncConfigCode({
      provider: 'webdav',
      url: 'https://webdav.yandex.ru',
      user: 'timofey',
      folder: 'SecondBrain',
    })
    expect(decodeQrPayload(code)).toEqual({
      kind: 'sync',
      data: {
        provider: 'webdav',
        url: 'https://webdav.yandex.ru',
        user: 'timofey',
        folder: 'SecondBrain',
      },
    })
  })

  it('кодирует и декодирует запись для прямой передачи между телефоном и ПК', () => {
    const code = encodeDirectNoteCode({
      title: 'План на день',
      text: 'Созвониться в 15:00',
      kind: 'task',
      event: dayEvent(2026, 12, 6),
    })
    const decoded = decodeQrPayload(code)
    expect(decoded.kind).toBe('note')
    if (decoded.kind === 'note') {
      expect(decoded.data.title).toBe('План на день')
      expect(decoded.data.text).toBe('Созвониться в 15:00')
      expect(decoded.data.kind).toBe('task')
    }
  })
})
