import { useMemo, useState } from 'react'
import { createNote } from './storage'
import { encodeQrMatrix } from './sync/qrCode'
import { decodeQrPayload, encodeDirectNoteCode, encodeSyncConfigCode } from './sync/qrPair'
import { useNotes } from './useNotes'

function QrSvg({ value }: { value: string }) {
  const result = useMemo(() => {
    try {
      return { matrix: encodeQrMatrix(value), error: '' }
    } catch (e) {
      return { matrix: null, error: e instanceof Error ? e.message : 'Слишком длинный текст' }
    }
  }, [value])

  if (result.error || !result.matrix) {
    return <p className="hint">{result.error}</p>
  }

  const size = result.matrix.length
  const cells: string[] = []
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (result.matrix[r][c]) cells.push(`M${c},${r}h1v1h-1z`)
    }
  }

  return (
    <div className="qr-frame" role="img" aria-label="QR-код для сканирования с другого устройства">
      <svg viewBox={`-2 -2 ${size + 4} ${size + 4}`} width={184} height={184}>
        <rect x={-2} y={-2} width={size + 4} height={size + 4} fill="#ffffff" rx={2} />
        <path d={cells.join('')} fill="#111827" />
      </svg>
    </div>
  )
}

export default function QrSyncSection({
  webdavUrl,
  webdavUser,
  webdavFolder,
  onApplyWebdav,
}: {
  webdavUrl: string
  webdavUser: string
  webdavFolder: string
  onApplyWebdav: (cfg: { url: string; user: string; folder: string }) => void
}) {
  const { notes } = useNotes()
  const [tab, setTab] = useState<'sync' | 'note'>('note')
  const [incoming, setIncoming] = useState('')
  const [status, setStatus] = useState('')
  const [copied, setCopied] = useState(false)

  const latestNote = notes?.[0] ?? null
  const qrCodeString = useMemo(() => {
    if (tab === 'sync') {
      if (!webdavUrl.trim() || !webdavUser.trim()) return ''
      return encodeSyncConfigCode({
        provider: 'webdav',
        url: webdavUrl,
        user: webdavUser,
        folder: webdavFolder,
      })
    }
    return latestNote ? encodeDirectNoteCode(latestNote) : ''
  }, [tab, webdavUrl, webdavUser, webdavFolder, latestNote])

  async function applyIncoming() {
    setStatus('')
    try {
      const decoded = decodeQrPayload(incoming)
      if (decoded.kind === 'sync') {
        onApplyWebdav({
          url: decoded.data.url,
          user: decoded.data.user,
          folder: decoded.data.folder ?? 'SecondBrain',
        })
        setStatus('Настройки WebDAV подставлены. Введите пароль и нажмите «Подключить».')
      } else {
        await createNote(decoded.data.text, decoded.data.event, {
          title: decoded.data.title,
          kind: decoded.data.kind,
        })
        setStatus('Запись принята и добавлена в вашу ленту.')
      }
      setIncoming('')
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Не удалось прочитать код')
    }
  }

  return (
    <details className="sync-qr-box" style={{ marginTop: 14 }}>
      <summary>Передача по QR-коду (телефон ↔ ПК)</summary>
      <div style={{ paddingTop: 10 }}>
        <div className="segmented" role="group" aria-label="Что передать по QR">
          <button type="button" aria-pressed={tab === 'note'} onClick={() => setTab('note')}>
            Последняя запись
          </button>
          <button type="button" aria-pressed={tab === 'sync'} onClick={() => setTab('sync')}>
            Настройки WebDAV
          </button>
        </div>

        {qrCodeString ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <QrSvg value={qrCodeString} />
            <button
              type="button"
              className="settings-button secondary"
              onClick={() => {
                void navigator.clipboard?.writeText(qrCodeString)
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1800)
              }}
            >
              {copied ? 'Код скопирован ✓' : 'Скопировать код передачи'}
            </button>
          </div>
        ) : (
          <p className="hint">
            {tab === 'sync'
              ? 'Заполните адрес и логин WebDAV выше, чтобы сформировать QR-код.'
              : 'Создайте хотя бы одну запись для передачи по QR.'}
          </p>
        )}

        <label className="field-label" htmlFor="qr-incoming" style={{ marginTop: 12 }}>
          Принять код с другого устройства
        </label>
        <input
          id="qr-incoming"
          className="sync-input"
          type="text"
          placeholder="Вставьте secondbrain://note?d=… или secondbrain://sync?d=…"
          value={incoming}
          onChange={(e) => setIncoming(e.target.value)}
        />
        <button
          type="button"
          className="settings-button secondary"
          style={{ marginTop: 8 }}
          disabled={!incoming.trim()}
          onClick={() => void applyIncoming()}
        >
          Применить код
        </button>
        {status && (
          <p className="hint" role="status">
            {status}
          </p>
        )}
      </div>
    </details>
  )
}
