import { useEffect, useRef } from 'react'
import { APP_RELEASE_VERSION, markWhatsNewSeen, WHATS_NEW_ITEMS } from './preferences'
import './TimeSheet.css'
import './NoteCard.css'
import './Settings.css'
import './WhatsNewModal.css'

export default function WhatsNewModal({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])

  function dismiss() {
    markWhatsNewSeen()
    onClose()
  }

  return (
    <dialog
      ref={ref}
      className="sheet whats-new-modal"
      aria-labelledby="whats-new-title"
      onClose={dismiss}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onClick={(e) => {
        if (e.target === ref.current) dismiss()
      }}
    >
      <div className="sheet-head">
        <h2 id="whats-new-title">Что нового в версии {APP_RELEASE_VERSION}</h2>
        <button type="button" className="link-button" onClick={dismiss}>
          Закрыть
        </button>
      </div>
      <ul className="whats-new-list">
        {WHATS_NEW_ITEMS.map((item) => (
          <li key={item.title} className="whats-new-item">
            <strong>{item.title}</strong>
            <p>{item.detail}</p>
          </li>
        ))}
      </ul>
      <div className="settings-buttons">
        <button type="button" className="settings-button" onClick={dismiss}>
          Понятно
        </button>
      </div>
    </dialog>
  )
}
