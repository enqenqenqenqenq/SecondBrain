import { useEffect, useRef } from 'react'
import './TimeSheet.css'
import './NoteCard.css'
import './ShortcutsModal.css'

const ITEMS: { keys: string; desc: string }[] = [
  {
    keys: 'Alt + 1 … 6',
    desc: 'Переключение вкладок (Запись, Лента, Календарь, Итоги, Досье, Настройки)',
  },
  { keys: 'N', desc: 'Быстрый переход к новой записи' },
  { keys: '/', desc: 'Фокус на строку поиска' },
  { keys: 'Ctrl + Enter', desc: 'Сохранить запись в редакторе' },
  { keys: 'Esc', desc: 'Закрыть окно или подсказку' },
  { keys: '?', desc: 'Открыть или закрыть эту подсказку' },
]

export default function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = ref.current
    if (el && !el.open) el.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      className="sheet shortcuts-dialog"
      aria-labelledby="shortcuts-title"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div className="sheet-head">
        <h2 id="shortcuts-title">Горячие клавиши</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Закрыть
        </button>
      </div>
      <ul className="shortcuts-list">
        {ITEMS.map((item) => (
          <li key={item.keys} className="shortcuts-row">
            <kbd className="shortcuts-kbd">{item.keys}</kbd>
            <span className="shortcuts-desc">{item.desc}</span>
          </li>
        ))}
      </ul>
    </dialog>
  )
}
