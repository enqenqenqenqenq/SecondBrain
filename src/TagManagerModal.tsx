import { useEffect, useMemo, useRef, useState } from 'react'
import type { Note, NoteColor } from './storage'
import { collectAllTags } from './tags'
import { deleteTagEverywhere, getTagColors, renameOrMergeTag, setTagColor } from './tagManager'
import { NOTE_COLOR_OPTIONS } from './textLinks'
import './TagManagerModal.css'

export default function TagManagerModal({
  notes,
  onColorsChange,
  onClose,
}: {
  notes: Note[]
  onColorsChange: (colors: Record<string, NoteColor>) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const tags = useMemo(() => collectAllTags(notes), [notes])
  const [colors, setColors] = useState<Record<string, NoteColor>>(getTagColors)
  const [editingTag, setEditingTag] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [busyTag, setBusyTag] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState('')

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])

  function pickColor(tag: string, color: NoteColor) {
    const next = setTagColor(tag, colors[tag] === color ? null : color)
    setColors(next)
    onColorsChange(next)
  }

  async function submitRename(oldTag: string) {
    const target = renameDraft.trim().replace(/^#+/, '').toLowerCase()
    if (!target || target === oldTag || busyTag) return
    setBusyTag(oldTag)
    setStatusMsg('')
    try {
      const updated = await renameOrMergeTag(oldTag, target)
      const fresh = getTagColors()
      setColors(fresh)
      onColorsChange(fresh)
      setEditingTag(null)
      setRenameDraft('')
      setStatusMsg(`Обновлено записей: ${updated}`)
    } catch {
      setStatusMsg('Не удалось переименовать тег')
    } finally {
      setBusyTag(null)
    }
  }

  async function removeTag(tag: string) {
    if (busyTag) return
    setBusyTag(tag)
    setStatusMsg('')
    try {
      const updated = await deleteTagEverywhere(tag)
      const fresh = getTagColors()
      setColors(fresh)
      onColorsChange(fresh)
      setStatusMsg(`Тег #${tag} удалён из записей: ${updated}`)
    } catch {
      setStatusMsg('Не удалось удалить тег')
    } finally {
      setBusyTag(null)
    }
  }

  return (
    <dialog
      ref={ref}
      className="sheet tag-manager"
      aria-labelledby="tag-manager-title"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="sheet-head">
        <h2 id="tag-manager-title">Управление тегами</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Закрыть
        </button>
      </div>
      <p className="hint">
        Если задать существующее имя тега, записи с обоими тегами объединятся под одним именем.
      </p>
      {statusMsg && (
        <p className="tag-manager-status" role="status">
          {statusMsg}
        </p>
      )}
      {tags.length === 0 ? (
        <p className="empty">Тегов пока нет.</p>
      ) : (
        <ul className="tag-manager-list">
          {tags.map((entry) => {
            const currentColor = colors[entry.tag]
            const isEditing = editingTag === entry.tag
            const busy = busyTag === entry.tag
            return (
              <li key={entry.tag} className="tag-manager-row">
                <div className="tag-manager-main">
                  <span className="tag-manager-name">
                    #{entry.tag} <span className="tag-manager-count">({entry.count})</span>
                  </span>
                  <div
                    className="tag-manager-dots"
                    role="group"
                    aria-label={`Цвет для ${entry.tag}`}
                  >
                    {NOTE_COLOR_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className="tag-color-dot"
                        aria-label={opt.label}
                        aria-pressed={currentColor === opt.value}
                        style={{ backgroundColor: opt.hex }}
                        onClick={() => pickColor(entry.tag, opt.value)}
                      />
                    ))}
                  </div>
                  <div className="tag-manager-btns">
                    <button
                      type="button"
                      className="tag-mgr-btn"
                      disabled={busy}
                      onClick={() => {
                        if (isEditing) {
                          setEditingTag(null)
                        } else {
                          setEditingTag(entry.tag)
                          setRenameDraft(entry.tag)
                        }
                      }}
                    >
                      {isEditing ? 'Отмена' : 'Переименовать'}
                    </button>
                    <button
                      type="button"
                      className="tag-mgr-btn danger"
                      disabled={busy}
                      onClick={() => void removeTag(entry.tag)}
                    >
                      Удалить
                    </button>
                  </div>
                </div>
                {isEditing && (
                  <form
                    className="tag-rename-form"
                    onSubmit={(e) => {
                      e.preventDefault()
                      void submitRename(entry.tag)
                    }}
                  >
                    <input
                      type="text"
                      className="tag-rename-input"
                      aria-label={`Новое имя для #${entry.tag}`}
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="tag-mgr-btn"
                      disabled={busy || !renameDraft.trim()}
                    >
                      Сохранить
                    </button>
                  </form>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </dialog>
  )
}
