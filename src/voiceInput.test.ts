import { afterEach, describe, expect, it, vi } from 'vitest'
import { isVoiceInputSupported, startVoiceDictation } from './voiceInput'

describe('голосовой ввод', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('корректно сообщает отсутствие API без браузера', () => {
    expect(isVoiceInputSupported()).toBe(false)
    const onError = vi.fn()
    const onEnd = vi.fn()
    const stop = startVoiceDictation({ onResult: vi.fn(), onError, onEnd })
    stop()
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('читает финальные распознанные фразы и останавливает распознавание', () => {
    const startSpy = vi.fn()
    const stopSpy = vi.fn()
    const handlers: { onResult: ((e: unknown) => void) | null } = { onResult: null }

    class FakeSpeech {
      lang = ''
      continuous = false
      interimResults = false
      private storedOnResult: ((e: unknown) => void) | null = null
      get onresult() {
        return this.storedOnResult
      }
      set onresult(fn: ((e: unknown) => void) | null) {
        this.storedOnResult = fn
        handlers.onResult = fn
      }
      onerror = null
      onend = null
      start = startSpy
      stop = stopSpy
    }

    vi.stubGlobal('window', { SpeechRecognition: FakeSpeech })
    expect(isVoiceInputSupported()).toBe(true)

    const chunks: string[] = []
    const onEnd = vi.fn()
    const stop = startVoiceDictation({ onResult: (c) => chunks.push(c), onEnd })
    expect(startSpy).toHaveBeenCalledTimes(1)

    handlers.onResult?.({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: 'Купить молоко' } }],
    })
    expect(chunks).toEqual(['Купить молоко'])

    stop()
    expect(stopSpy).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenCalledTimes(1)
  })
})
