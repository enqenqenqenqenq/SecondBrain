import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ClipboardEvent } from 'react'
import {
  compressImageToWebp,
  formatAudioDuration,
  isAudioRecorderSupported,
  MAX_ATTACHMENTS_PER_NOTE,
  startVoiceNoteRecording,
} from './media'
import type { ActiveVoiceRecording } from './media'
import type { NoteAttachment } from './storage'
import { Icon } from './Icons'
import './NoteCard.css'
import './NoteMediaSection.css'

export default function NoteMediaSection({
  attachments,
  onChange,
  compact = false,
}: {
  attachments: NoteAttachment[]
  onChange: (next: NoteAttachment[]) => void | Promise<void>
  compact?: boolean
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const recorderRef = useRef<ActiveVoiceRecording | null>(null)
  const [busy, setBusy] = useState(false)
  const [recording, setRecording] = useState(false)
  const [recordSec, setRecordSec] = useState(0)
  const [error, setError] = useState('')
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)
  const lightboxRef = useRef<HTMLDialogElement>(null)
  const audioSupported = isAudioRecorderSupported()

  useEffect(() => () => recorderRef.current?.cancel(), [])

  useEffect(() => {
    const el = lightboxRef.current
    if (!el) return
    if (lightboxSrc && !el.open) el.showModal()
    if (!lightboxSrc && el.open) el.close()
  }, [lightboxSrc])

  const images = attachments.filter((a) => a.kind === 'image')
  const audios = attachments.filter((a) => a.kind === 'audio')
  const canAddMore = attachments.length < MAX_ATTACHMENTS_PER_NOTE

  async function addFiles(files: File[]) {
    if (files.length === 0 || !canAddMore) return
    setBusy(true)
    setError('')
    try {
      const room = MAX_ATTACHMENTS_PER_NOTE - attachments.length
      const next: NoteAttachment[] = []
      for (const file of files.slice(0, room)) {
        if (!file.type.startsWith('image/')) continue
        next.push(await compressImageToWebp(file))
      }
      if (next.length > 0) await onChange([...attachments, ...next])
    } catch {
      setError('Не удалось сжать или прикрепить изображение')
    } finally {
      setBusy(false)
    }
  }

  function onFileInput(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    void addFiles(files)
  }

  function onPaste(e: ClipboardEvent<HTMLDivElement>) {
    const pasted = Array.from(e.clipboardData?.files ?? []).filter((f) =>
      f.type.startsWith('image/'),
    )
    if (pasted.length > 0) {
      e.preventDefault()
      void addFiles(pasted)
    }
  }

  async function toggleAudioRecording() {
    setError('')
    if (recording && recorderRef.current) {
      setBusy(true)
      try {
        const att = await recorderRef.current.stop()
        recorderRef.current = null
        setRecording(false)
        setRecordSec(0)
        await onChange([...attachments, att])
      } catch {
        setRecording(false)
        setError('Не удалось сохранить голосовую заметку')
      } finally {
        setBusy(false)
      }
      return
    }

    try {
      setRecordSec(0)
      recorderRef.current = await startVoiceNoteRecording((sec) => setRecordSec(sec))
      setRecording(true)
    } catch {
      setRecording(false)
      setError('Нет доступа к микрофону')
    }
  }

  function removeAttachment(id: string) {
    void onChange(attachments.filter((a) => a.id !== id))
  }

  return (
    <section
      className={compact ? 'media-section compact' : 'media-section'}
      aria-label="Фото и голосовые заметки"
      onPaste={onPaste}
    >
      {images.length > 0 && (
        <div className="media-photo-grid">
          {images.map((img) => (
            <div key={img.id} className="media-photo-card">
              <button
                type="button"
                className="media-photo-thumb"
                aria-label={img.name ? `Открыть фото ${img.name}` : 'Открыть фото'}
                onClick={() => setLightboxSrc(img.dataUrl)}
              >
                <img src={img.dataUrl} alt={img.name ?? 'Вложение'} loading="lazy" />
              </button>
              <button
                type="button"
                className="media-del-btn"
                aria-label="Удалить фото"
                onClick={() => removeAttachment(img.id)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {audios.length > 0 && (
        <ul className="media-audio-list">
          {audios.map((aud) => (
            <li key={aud.id} className="media-audio-row">
              <audio controls preload="metadata" src={aud.dataUrl} className="media-audio-player" />
              <span className="media-audio-dur">{formatAudioDuration(aud.durationSec)}</span>
              <button
                type="button"
                className="media-del-inline"
                aria-label="Удалить голосовую заметку"
                onClick={() => removeAttachment(aud.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {canAddMore && (
        <div className="media-controls">
          <button
            type="button"
            className="note-tool"
            disabled={busy || recording}
            onClick={() => fileRef.current?.click()}
          >
            {busy && !recording ? (
              'Сжимаю…'
            ) : (
              <>
                <Icon name="camera" size={14} /> Фото / скриншот
              </>
            )}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            aria-label="Прикрепить фото или скриншот"
            onChange={onFileInput}
          />
          {audioSupported && (
            <button
              type="button"
              className={recording ? 'note-tool active' : 'note-tool'}
              disabled={busy}
              onClick={() => void toggleAudioRecording()}
            >
              {recording ? (
                <>
                  <Icon name="stop" size={14} /> Стоп ({formatAudioDuration(recordSec)})
                </>
              ) : (
                <>
                  <Icon name="mic" size={14} /> Голосовая заметка
                </>
              )}
            </button>
          )}
        </div>
      )}

      {error && <p className="hint">{error}</p>}

      <dialog
        ref={lightboxRef}
        className="media-lightbox"
        aria-label="Просмотр фото"
        onClose={() => setLightboxSrc(null)}
        onCancel={() => setLightboxSrc(null)}
      >
        {lightboxSrc && (
          <div className="media-lightbox-body">
            <img src={lightboxSrc} alt="Просмотр изображения" />
            <button type="button" className="note-tool" onClick={() => setLightboxSrc(null)}>
              Закрыть
            </button>
          </div>
        )}
      </dialog>
    </section>
  )
}
