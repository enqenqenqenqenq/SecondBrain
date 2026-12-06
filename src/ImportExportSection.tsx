import { useRef, useState } from 'react'
import { download, downloadBlob } from './download'
import { exportIcsCalendar, exportMarkdownZip } from './exporters/formats'
import { parseMarkdownFiles, parseTelegramExport, parseVcard } from './importers/parsers'
import PrintReportModal from './PrintReportModal'
import { createCard, createNote, listAllNoteCards, listCards, listNotes } from './storage'

export default function ImportExportSection() {
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)

  const mdInputRef = useRef<HTMLInputElement>(null)
  const tgInputRef = useRef<HTMLInputElement>(null)
  const vcfInputRef = useRef<HTMLInputElement>(null)

  async function importMarkdown(files: FileList | null) {
    if (!files || files.length === 0 || busy) return
    setBusy(true)
    setStatus('')
    try {
      const loaded = await Promise.all(
        Array.from(files).map(async (f) => ({ name: f.name, content: await f.text() })),
      )
      const drafts = parseMarkdownFiles(loaded)
      for (const draft of drafts) {
        await createNote(draft.text, draft.event, {
          title: draft.title,
          kind: draft.kind,
          checklist: draft.checklist,
          tagIds: draft.tagIds,
        })
      }
      setStatus(`Импортировано записей из Markdown: ${drafts.length}.`)
    } catch {
      setStatus('Не удалось прочитать Markdown-файлы.')
    } finally {
      setBusy(false)
      if (mdInputRef.current) mdInputRef.current.value = ''
    }
  }

  async function importTelegram(file: File | undefined) {
    if (!file || busy) return
    setBusy(true)
    setStatus('')
    try {
      const drafts = parseTelegramExport(await file.text())
      for (const draft of drafts) {
        await createNote(draft.text, draft.event, {
          title: draft.title,
          tagIds: draft.tagIds,
        })
      }
      setStatus(`Импортировано сообщений из Telegram: ${drafts.length}.`)
    } catch {
      setStatus('Не удалось разобрать Telegram result.json.')
    } finally {
      setBusy(false)
      if (tgInputRef.current) tgInputRef.current.value = ''
    }
  }

  async function importVcf(file: File | undefined) {
    if (!file || busy) return
    setBusy(true)
    setStatus('')
    try {
      const incoming = parseVcard(await file.text())
      const existing = await listCards()
      const known = new Set(existing.map((c) => c.name.trim().toLowerCase()))
      let added = 0
      let skipped = 0
      for (const contact of incoming) {
        if (known.has(contact.name.trim().toLowerCase())) {
          skipped++
          continue
        }
        await createCard(contact)
        known.add(contact.name.trim().toLowerCase())
        added++
      }
      setStatus(
        `Добавлено контактов: ${added}${skipped > 0 ? ` (пропущено дублей: ${skipped})` : ''}.`,
      )
    } catch {
      setStatus('Не удалось разобрать файл контактов .vcf.')
    } finally {
      setBusy(false)
      if (vcfInputRef.current) vcfInputRef.current.value = ''
    }
  }

  async function runZipExport() {
    if (busy) return
    setBusy(true)
    setStatus('')
    try {
      const [notes, cards, noteCards] = await Promise.all([
        listNotes(),
        listCards(),
        listAllNoteCards(),
      ])
      const zip = exportMarkdownZip(notes, cards, noteCards)
      const bytes = new Uint8Array(zip)
      downloadBlob(
        new Blob([bytes], { type: 'application/zip' }),
        `secondbrain-markdown-${new Date().toISOString().slice(0, 10)}.zip`,
      )
      setStatus(`Архив Markdown собран (${notes.length} записей, ${cards.length} карточек).`)
    } catch {
      setStatus('Не удалось сформировать ZIP-архив.')
    } finally {
      setBusy(false)
    }
  }

  async function runIcsExport() {
    if (busy) return
    setBusy(true)
    setStatus('')
    try {
      const notes = await listNotes()
      const ics = exportIcsCalendar(notes)
      download(
        ics,
        `secondbrain-calendar-${new Date().toISOString().slice(0, 10)}.ics`,
        'text/calendar;charset=utf-8',
      )
      setStatus(`Календарь .ics выгружен (${notes.length} записей).`)
    } catch {
      setStatus('Не удалось сформировать файл .ics.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="settings-portability">
      <h2 id="settings-portability">Импорт и экспорт форматов</h2>

      <div className="settings-buttons">
        <button
          type="button"
          className="settings-button secondary"
          disabled={busy}
          onClick={() => void runZipExport()}
        >
          Экспорт базы в ZIP (Markdown)
        </button>
        <button
          type="button"
          className="settings-button secondary"
          disabled={busy}
          onClick={() => void runIcsExport()}
        >
          Экспорт календаря (.ics)
        </button>
        <button
          type="button"
          className="settings-button secondary"
          disabled={busy}
          onClick={() => setReportOpen(true)}
        >
          Отчёт в PDF / печать
        </button>
      </div>

      <div className="settings-buttons" style={{ marginTop: 10 }}>
        <button
          type="button"
          className="settings-button secondary"
          disabled={busy}
          onClick={() => mdInputRef.current?.click()}
        >
          Импорт Obsidian / Markdown (.md)
        </button>
        <button
          type="button"
          className="settings-button secondary"
          disabled={busy}
          onClick={() => tgInputRef.current?.click()}
        >
          Импорт Telegram (result.json)
        </button>
        <button
          type="button"
          className="settings-button secondary"
          disabled={busy}
          onClick={() => vcfInputRef.current?.click()}
        >
          Импорт контактов vCard (.vcf)
        </button>
      </div>

      <input
        ref={mdInputRef}
        type="file"
        accept=".md,.markdown,.txt"
        multiple
        hidden
        onChange={(e) => void importMarkdown(e.target.files)}
      />
      <input
        ref={tgInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => void importTelegram(e.target.files?.[0])}
      />
      <input
        ref={vcfInputRef}
        type="file"
        accept=".vcf,text/vcard"
        hidden
        onChange={(e) => void importVcf(e.target.files?.[0])}
      />

      {status && (
        <p className="hint" role="status">
          {status}
        </p>
      )}
      <p className="hint">
        Данные разбираются полностью локально в браузере без отправки на сторонние серверы.
      </p>

      {reportOpen && <PrintReportModal onClose={() => setReportOpen(false)} />}
    </section>
  )
}
