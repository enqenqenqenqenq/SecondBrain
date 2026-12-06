import type { NoteAttachment } from './storage'

export const MAX_ATTACHMENTS_PER_NOTE = 8
export const MAX_IMAGE_EDGE = 1024
export const MAX_AUDIO_SECONDS = 60

export function formatAudioDuration(sec?: number): string {
  const clean = typeof sec === 'number' && Number.isFinite(sec) && sec >= 0 ? Math.round(sec) : 0
  const m = Math.floor(clean / 60)
  const s = clean % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function isValidMediaDataUrl(kind: 'image' | 'audio', dataUrl: string): boolean {
  if (!dataUrl || dataUrl.length > 1_200_000) return false
  return kind === 'image' ? dataUrl.startsWith('data:image/') : dataUrl.startsWith('data:audio/')
}

function estimateBase64Bytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',')
  if (comma === -1) return dataUrl.length
  return Math.round(((dataUrl.length - comma - 1) * 3) / 4)
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Не удалось прочитать медиафайл'))
    reader.readAsDataURL(blob)
  })
}

// Сжимает изображение или скриншот на клиенте до <=1024px по длинной стороне в WebP (или JPEG фолбэк)
export async function compressImageToWebp(file: File): Promise<NoteAttachment> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Не удалось прочитать изображение'))
      el.src = url
    })
    const origW = img.naturalWidth || MAX_IMAGE_EDGE
    const origH = img.naturalHeight || MAX_IMAGE_EDGE
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(origW, origH))
    const width = Math.max(1, Math.round(origW * scale))
    const height = Math.max(1, Math.round(origH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Холст недоступен')
    ctx.drawImage(img, 0, 0, width, height)

    let dataUrl = canvas.toDataURL('image/webp', 0.78)
    let mime = 'image/webp'
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.82)
      mime = 'image/jpeg'
    }
    if (!isValidMediaDataUrl('image', dataUrl)) throw new Error('Изображение слишком большое')
    return {
      id: crypto.randomUUID(),
      kind: 'image',
      mime,
      ...(file.name ? { name: file.name } : {}),
      dataUrl,
      size: estimateBase64Bytes(dataUrl),
      createdAt: Date.now(),
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function isAudioRecorderSupported(): boolean {
  if (typeof navigator === 'undefined') return false
  return Boolean(
    navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === 'function' &&
    typeof MediaRecorder !== 'undefined',
  )
}

export function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm'
  }
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
  return candidates.find((c) => MediaRecorder.isTypeSupported(c)) ?? 'audio/webm'
}

export interface ActiveVoiceRecording {
  stop: () => Promise<NoteAttachment>
  cancel: () => void
}

export async function startVoiceNoteRecording(
  onTick?: (sec: number) => void,
): Promise<ActiveVoiceRecording> {
  if (!isAudioRecorderSupported()) {
    throw new Error('Запись звука недоступна на этом устройстве')
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const mimeType = pickSupportedAudioMime()
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
  const chunks: Blob[] = []
  const startedAt = Date.now()
  let stoppedAt = 0
  let cancelled = false

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data)
  }

  const cleanupTracks = () => {
    for (const track of stream.getTracks()) track.stop()
  }
  const durationNow = () =>
    Math.min(
      MAX_AUDIO_SECONDS,
      Math.max(1, Math.round(((stoppedAt || Date.now()) - startedAt) / 1000)),
    )
  const finish = (blob: Blob): Promise<NoteAttachment> =>
    blobToDataUrl(blob).then((dataUrl) => {
      if (!isValidMediaDataUrl('audio', dataUrl)) throw new Error('Запись слишком большая')
      return {
        id: crypto.randomUUID(),
        kind: 'audio',
        mime: blob.type || mimeType,
        dataUrl,
        size: blob.size || estimateBase64Bytes(dataUrl),
        durationSec: durationNow(),
        createdAt: Date.now(),
      }
    })

  // Любая остановка, в том числе автоматическая на лимите, сразу выключает микрофон
  recorder.addEventListener('stop', () => {
    stoppedAt = Date.now()
    cleanupTracks()
  })

  const tickTimer = window.setInterval(() => {
    const elapsed = Math.floor((Date.now() - startedAt) / 1000)
    onTick?.(elapsed)
    if (elapsed >= MAX_AUDIO_SECONDS && recorder.state !== 'inactive') {
      window.clearInterval(tickTimer)
      recorder.stop()
    }
  }, 500)

  recorder.start()

  return {
    stop: () =>
      new Promise<NoteAttachment>((resolve, reject) => {
        window.clearInterval(tickTimer)
        if (recorder.state === 'inactive') {
          cleanupTracks()
          void finish(new Blob(chunks, { type: recorder.mimeType || mimeType }))
            .then(resolve)
            .catch(reject)
          return
        }
        recorder.onstop = () => {
          if (cancelled) {
            reject(new Error('Запись отменена'))
            return
          }
          void finish(new Blob(chunks, { type: recorder.mimeType || mimeType }))
            .then(resolve)
            .catch(reject)
        }
        recorder.stop()
      }),
    cancel: () => {
      cancelled = true
      window.clearInterval(tickTimer)
      if (recorder.state !== 'inactive') recorder.stop()
      cleanupTracks()
    },
  }
}
