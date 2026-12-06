import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { addedTotal, backupFileName, describeAdded, previewLines } from './backupText'
import {
  dismissBackupReminder,
  getLastBackupAt,
  markBackupDone,
  shouldRemindBackup,
} from './backupReminder'
import { isSbrainPackage, openSbrainPackage, sealSbrainPackage } from './crypto/sbrainPackage'
import { passwordStrength } from './crypto/vault'
import { download } from './download'
import { exportData, exportText, importData, parseExport, serializeExport } from './storage'
import type { ImportReport, ParsedExport } from './storage'
import { useSync } from './sync'
import { describeError, STRENGTH } from './sync/messages'
import { useNotes } from './useNotes'

// Файл больше этого размера не читаем: настоящая копия на двадцать тысяч записей около десяти мегабайт
const MAX_FILE_BYTES = 100 * 1024 * 1024

type Message = { kind: 'ok' | 'error'; text: string } | null
interface Pending {
  data: ParsedExport
  report: ImportReport
}
type PassDialog = { mode: 'export'; delta?: boolean } | { mode: 'import'; raw: string } | null

export default function Backup() {
  const [message, setMessage] = useState<Message>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [passDialog, setPassDialog] = useState<PassDialog>(null)
  const [pass, setPass] = useState('')
  const [passRepeat, setPassRepeat] = useState('')
  const [passError, setPassError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reminderDismissed, setReminderDismissed] = useState(false)
  const { notes } = useNotes()
  const synced = useSync().status.kind !== 'off'
  const showReminder =
    !reminderDismissed && shouldRemindBackup({ synced, notesCount: notes?.length ?? 0 })

  const dialogRef = useRef<HTMLDialogElement>(null)
  const passRef = useRef<HTMLDialogElement>(null)
  const pickerRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (pending && !dialogRef.current?.open) dialogRef.current?.showModal()
  }, [pending])

  useEffect(() => {
    const el = passRef.current
    if (!el) return
    if (passDialog && !el.open) el.showModal()
    if (!passDialog && el.open) el.close()
  }, [passDialog])

  function openExportSbrain(delta = false) {
    setPass('')
    setPassRepeat('')
    setPassError('')
    setPassDialog({ mode: 'export', delta })
  }

  async function save(kind: 'json' | 'txt') {
    setBusy(true)
    setMessage(null)
    try {
      const now = new Date()
      const file = await exportData(now)
      if (file.notes.length === 0 && file.cards.length === 0) {
        setMessage({ kind: 'ok', text: 'Пока нечего сохранять' })
        return
      }
      if (kind === 'json') {
        download(serializeExport(file), backupFileName(now, 'json'), 'application/json')
      } else {
        download(exportText(file), backupFileName(now, 'txt'), 'text/plain;charset=utf-8')
      }
      markBackupDone(now.getTime())
      setMessage({ kind: 'ok', text: 'Файл сохранён' })
    } catch {
      setMessage({ kind: 'error', text: 'Не удалось сохранить файл' })
    } finally {
      setBusy(false)
    }
  }

  async function finishPassDialog() {
    if (!passDialog || busy) return
    setPassError('')
    if (passDialog.mode === 'export') {
      if (passwordStrength(pass) === 'short') {
        setPassError(STRENGTH.short)
        return
      }
      if (pass !== passRepeat) {
        setPassError('Пароли не совпадают')
        return
      }
      setBusy(true)
      try {
        const now = new Date()
        const since = passDialog.delta
          ? (getLastBackupAt() ?? now.getTime() - 7 * 86_400_000)
          : undefined
        const file = await exportData(now, since !== undefined ? { since } : undefined)
        if (file.notes.length === 0 && file.cards.length === 0) {
          setPassDialog(null)
          setMessage({
            kind: 'ok',
            text: passDialog.delta
              ? 'Новых изменений с прошлой копии нет'
              : 'Пока нечего сохранять',
          })
          return
        }
        const packed = await sealSbrainPackage(file, pass)
        const baseName = backupFileName(now, 'json').replace(
          /\.json$/,
          passDialog.delta ? '-delta.sbrain' : '.sbrain',
        )
        download(packed, baseName, 'application/octet-stream')
        markBackupDone(now.getTime())
        setPassDialog(null)
        setMessage({
          kind: 'ok',
          text: passDialog.delta
            ? 'Инкрементальный файл изменений сохранён'
            : 'Зашифрованный файл .sbrain сохранён',
        })
      } catch (e) {
        setPassError(describeError(e))
      } finally {
        setBusy(false)
      }
      return
    }

    setBusy(true)
    try {
      const parsed = await openSbrainPackage(passDialog.raw, pass)
      if (!parsed.ok) {
        setPassError(parsed.error)
        return
      }
      const report = await importData(parsed.data, { commit: false })
      setPassDialog(null)
      if (addedTotal(report) === 0) {
        setMessage({ kind: 'ok', text: 'В файле нет ничего нового' })
        return
      }
      setPending({ data: parsed.data, report })
    } catch (e) {
      setPassError(describeError(e))
    } finally {
      setBusy(false)
    }
  }

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // чтобы тот же файл можно было выбрать ещё раз
    if (!file) return
    setMessage(null)
    if (file.size > MAX_FILE_BYTES) {
      setMessage({ kind: 'error', text: 'Файл слишком большой для копии данных' })
      return
    }
    setBusy(true)
    try {
      const raw = await file.text()
      if (isSbrainPackage(raw)) {
        setPass('')
        setPassRepeat('')
        setPassError('')
        setPassDialog({ mode: 'import', raw })
        return
      }
      const parsed = parseExport(raw)
      if (!parsed.ok) {
        setMessage({ kind: 'error', text: parsed.error })
        return
      }
      const report = await importData(parsed.data, { commit: false })
      if (addedTotal(report) === 0) {
        setMessage({ kind: 'ok', text: 'В файле нет ничего нового' })
        return
      }
      setPending({ data: parsed.data, report })
    } catch {
      setMessage({ kind: 'error', text: 'Не удалось прочитать файл' })
    } finally {
      setBusy(false)
    }
  }

  async function confirm() {
    if (!pending) return
    const { data } = pending
    dialogRef.current?.close()
    setPending(null)
    setBusy(true)
    try {
      setMessage({ kind: 'ok', text: describeAdded(await importData(data, { commit: true })) })
    } catch {
      setMessage({ kind: 'error', text: 'Не удалось загрузить данные, ничего не изменилось' })
    } finally {
      setBusy(false)
    }
  }

  function cancel() {
    dialogRef.current?.close()
    setPending(null)
  }

  return (
    <section aria-labelledby="settings-backup">
      <h2 id="settings-backup">Копия данных</h2>

      {showReminder && (
        <div className="backup-reminder" role="status">
          <p className="hint">
            Облако не подключено — советуем сохранить резервную копию (удобнее в зашифрованном{' '}
            <code>.sbrain</code>).
          </p>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              dismissBackupReminder()
              setReminderDismissed(true)
            }}
          >
            Напомнить позже
          </button>
        </div>
      )}

      <div className="settings-buttons">
        <button
          type="button"
          className="settings-button"
          disabled={busy}
          onClick={() => openExportSbrain(false)}
        >
          Сохранить зашифрованный (.sbrain)
        </button>
        <button
          type="button"
          className="settings-button secondary"
          disabled={busy}
          onClick={() => openExportSbrain(true)}
        >
          Только новые изменения (.sbrain)
        </button>
        <button
          type="button"
          className="settings-button secondary"
          disabled={busy}
          onClick={() => void save('json')}
        >
          Сохранить копию (JSON)
        </button>
        <button
          type="button"
          className="settings-button secondary"
          disabled={busy}
          onClick={() => void save('txt')}
        >
          Сохранить как текст
        </button>
        <button
          type="button"
          className="settings-button secondary"
          disabled={busy}
          onClick={() => pickerRef.current?.click()}
        >
          Загрузить из файла (.sbrain / .json)
        </button>
      </div>
      <input
        ref={pickerRef}
        type="file"
        accept=".json,.sbrain,application/json"
        hidden
        aria-label="Файл копии данных"
        onChange={(e) => void onPick(e)}
      />
      <p className="hint">
        Пакет <code>.sbrain</code> зашифрован паролем — его безопасно пересылать.
      </p>
      <div role="status" aria-live="polite">
        {message && (
          <p className={message.kind === 'error' ? 'settings-error' : 'hint'}>{message.text}</p>
        )}
      </div>

      <dialog
        ref={passRef}
        className="confirm sync-dialog"
        aria-labelledby="sbrain-pass-title"
        onCancel={(e) => {
          e.preventDefault()
          if (!busy) setPassDialog(null)
        }}
      >
        {passDialog && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void finishPassDialog()
            }}
          >
            <h2 id="sbrain-pass-title">
              {passDialog.mode === 'export'
                ? 'Зашифровать пакет .sbrain'
                : 'Пароль от файла .sbrain'}
            </h2>
            <div className="sync-body">
              <p>
                {passDialog.mode === 'export'
                  ? 'Задайте пароль для защиты файла перед отправкой или сохранением.'
                  : 'Введите пароль, которым был зашифрован пакет.'}
              </p>
              <input
                type="password"
                className="sync-input"
                placeholder="Пароль"
                aria-label="Пароль"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                autoFocus
              />
              {passDialog.mode === 'export' && (
                <>
                  <input
                    type="password"
                    className="sync-input"
                    placeholder="Повторите пароль"
                    aria-label="Повторите пароль"
                    value={passRepeat}
                    onChange={(e) => setPassRepeat(e.target.value)}
                  />
                  {pass && <p className="sync-strength">{STRENGTH[passwordStrength(pass)]}</p>}
                </>
              )}
              {passError && <p className="settings-error">{passError}</p>}
            </div>
            <div className="confirm-actions">
              <button type="button" onClick={() => setPassDialog(null)} disabled={busy}>
                Отмена
              </button>
              <button type="submit" className="accent-text" disabled={busy || !pass}>
                {passDialog.mode === 'export' ? 'Сохранить' : 'Открыть'}
              </button>
            </div>
          </form>
        )}
      </dialog>

      <dialog ref={dialogRef} className="confirm" aria-labelledby="import-title" onCancel={cancel}>
        <h2 id="import-title">Загрузить данные из файла?</h2>
        <div className="backup-lines">
          {pending && previewLines(pending.report).map((line) => <p key={line}>{line}</p>)}
          {pending?.report.preview && pending.report.preview.addedNotes.length > 0 && (
            <details className="sync-more">
              <summary>Новые записи ({pending.report.preview.addedNotes.length})</summary>
              <ul>
                {pending.report.preview.addedNotes.slice(0, 8).map((n) => (
                  <li key={n.id}>{n.text.slice(0, 70)}</li>
                ))}
              </ul>
            </details>
          )}
          {pending?.report.preview && pending.report.preview.conflictNotes.length > 0 && (
            <details className="sync-more">
              <summary>
                Спорные записи с разным текстом ({pending.report.preview.conflictNotes.length})
              </summary>
              <ul>
                {pending.report.preview.conflictNotes.slice(0, 5).map((c) => (
                  <li key={c.id}>
                    У вас: «{c.localText.slice(0, 40)}» ↔ В файле: «{c.incomingText.slice(0, 40)}»
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <div className="confirm-actions">
          <button type="button" onClick={cancel}>
            Отмена
          </button>
          <button type="button" className="accent-text" onClick={() => void confirm()}>
            Загрузить
          </button>
        </div>
      </dialog>
    </section>
  )
}
