import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  formatAudioDuration,
  isAudioRecorderSupported,
  isValidMediaDataUrl,
  startVoiceNoteRecording,
} from './media'

describe('медиавложения (фото WebP и голосовые заметки)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('форматирует длительность аудио и валидирует безопасные data URI', () => {
    expect(formatAudioDuration(undefined)).toBe('0:00')
    expect(formatAudioDuration(7)).toBe('0:07')
    expect(formatAudioDuration(65)).toBe('1:05')

    expect(isValidMediaDataUrl('image', 'data:image/webp;base64,abc')).toBe(true)
    expect(isValidMediaDataUrl('audio', 'data:audio/webm;base64,abc')).toBe(true)
    expect(isValidMediaDataUrl('image', 'data:audio/webm;base64,abc')).toBe(false)
    expect(isValidMediaDataUrl('image', 'javascript:alert(1)')).toBe(false)
  })

  it('корректно определяет поддержку MediaRecorder в браузере и без него', () => {
    expect(isAudioRecorderSupported()).toBe(false)

    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn() } })
    vi.stubGlobal('MediaRecorder', vi.fn())
    expect(isAudioRecorderSupported()).toBe(true)
  })

  it('записывает голосовую заметку через MediaRecorder и останавливает треки', async () => {
    const trackStop = vi.fn()
    class FakeRecorder {
      state: 'inactive' | 'recording' = 'inactive'
      mimeType = 'audio/webm'
      ondataavailable: ((e: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      private stopListeners: (() => void)[] = []
      static isTypeSupported = () => true
      addEventListener(type: string, fn: () => void) {
        if (type === 'stop') this.stopListeners.push(fn)
      }
      start() {
        this.state = 'recording'
      }
      stop() {
        this.state = 'inactive'
        this.ondataavailable?.({ data: new Blob(['abc'], { type: 'audio/webm' }) })
        for (const fn of this.stopListeners) fn()
        this.onstop?.()
      }
    }
    class FakeFileReader {
      result = 'data:audio/webm;base64,YWJj'
      onload: (() => void) | null = null
      readAsDataURL() {
        this.onload?.()
      }
    }

    vi.stubGlobal('window', {
      setInterval: () => 1,
      clearInterval: () => {},
    })
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: trackStop }] }),
      },
    })
    vi.stubGlobal('MediaRecorder', FakeRecorder)
    vi.stubGlobal('FileReader', FakeFileReader)

    const active = await startVoiceNoteRecording()
    const att = await active.stop()
    expect(trackStop).toHaveBeenCalledTimes(1)
    expect(att.kind).toBe('audio')
    expect(att.dataUrl).toBe('data:audio/webm;base64,YWJj')
  })
})
