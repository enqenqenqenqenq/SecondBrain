interface SpeechRecognitionResultAlternativeLike {
  transcript?: string
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean
  0?: SpeechRecognitionResultAlternativeLike
}

interface SpeechRecognitionEventLike {
  resultIndex?: number
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionInstance {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

export function isVoiceInputSupported(): boolean {
  return getRecognitionCtor() !== null
}

// Запускает диктовку через Web Speech API и возвращает функцию остановки
export function startVoiceDictation(options: {
  lang?: string
  onResult: (chunk: string) => void
  onEnd?: () => void
  onError?: () => void
}): () => void {
  const Ctor = getRecognitionCtor()
  if (!Ctor) {
    options.onError?.()
    options.onEnd?.()
    return () => {}
  }

  const rec = new Ctor()
  rec.lang = options.lang ?? 'ru-RU'
  rec.continuous = true
  rec.interimResults = false

  let stopped = false
  rec.onresult = (event) => {
    const chunks: string[] = []
    const startIdx = event.resultIndex ?? 0
    for (let i = startIdx; i < event.results.length; i++) {
      const res = event.results[i]
      if (!res || res.isFinal === false) continue
      const piece = res[0]?.transcript?.trim()
      if (piece) chunks.push(piece)
    }
    if (chunks.length > 0) options.onResult(chunks.join(' '))
  }
  rec.onerror = () => {
    options.onError?.()
  }
  rec.onend = () => {
    if (!stopped) options.onEnd?.()
  }

  try {
    rec.start()
  } catch {
    options.onError?.()
    options.onEnd?.()
    return () => {}
  }

  return () => {
    if (stopped) return
    stopped = true
    try {
      rec.stop()
    } catch {
      // игнорируем повторную остановку
    }
    options.onEnd?.()
  }
}
