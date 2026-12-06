import type { ReactNode, RefObject } from 'react'
import { Icon } from './Icons'
import { applyTextFormat } from './richText'
import type { FormatAction } from './richText'
import './FormatToolbar.css'

const BUTTONS: { action: FormatAction; label: ReactNode; title: string }[] = [
  { action: 'bold', label: 'Ж', title: 'Жирный (**текст**)' },
  { action: 'italic', label: 'К', title: 'Курсив (*текст*)' },
  { action: 'bullet', label: '•', title: 'Маркированный список (- )' },
  { action: 'quote', label: '❝', title: 'Цитата (> )' },
  { action: 'link', label: <Icon name="link" size={14} />, title: 'Ссылка [текст](url)' },
  { action: 'noteLink', label: '[[]]', title: 'Ссылка на запись [[название]]' },
]

// Мини-панель базового форматирования над полем ввода текста записи
export default function FormatToolbar({
  textareaRef,
  value,
  onChange,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>
  value: string
  onChange: (next: string) => void
}) {
  function run(action: FormatAction) {
    const el = textareaRef.current
    const start = el ? el.selectionStart : value.length
    const end = el ? el.selectionEnd : value.length
    const next = applyTextFormat(value, start, end, action)
    onChange(next.text)
    requestAnimationFrame(() => {
      if (!el) return
      el.focus()
      el.setSelectionRange(next.selectionStart, next.selectionEnd)
    })
  }

  return (
    <div className="format-toolbar" role="toolbar" aria-label="Форматирование текста">
      {BUTTONS.map((btn) => (
        <button
          key={btn.action}
          type="button"
          className={`format-btn fmt-${btn.action}`}
          title={btn.title}
          aria-label={btn.title}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => run(btn.action)}
        >
          {btn.label}
        </button>
      ))}
    </div>
  )
}
