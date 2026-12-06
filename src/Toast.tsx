import { useEffect } from 'react'
import { TOAST_COPY } from './copy'
import './Toast.css'

export type ToastState =
  { kind: 'deleted'; id: string } | { kind: 'info'; text: string } | { kind: 'error' } | null

// Сообщение над нижним меню. Гаснет само через шесть секунд.
export default function Toast({
  toast,
  onUndo,
  onClose,
}: {
  toast: ToastState
  onUndo: (id: string) => void
  onClose: () => void
}) {
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(onClose, 6000)
    return () => clearTimeout(timer)
  }, [toast, onClose])

  return (
    <div className="toast-area" role="status" aria-live="polite">
      {toast?.kind === 'deleted' && (
        <div className="toast">
          <span>{TOAST_COPY.deleted}</span>
          <button type="button" onClick={() => onUndo(toast.id)}>
            {TOAST_COPY.undo}
          </button>
        </div>
      )}
      {toast?.kind === 'info' && (
        <div className="toast">
          <span>{toast.text}</span>
        </div>
      )}
      {toast?.kind === 'error' && (
        <div className="toast">
          <span>{TOAST_COPY.error}</span>
        </div>
      )}
    </div>
  )
}
