import type { ReactNode } from 'react'
import './EmptyState.css'

// Оформленное пустое состояние с иконкой, текстом и опциональной кнопкой действия
export default function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
}: {
  icon: ReactNode
  title: string
  description?: string
  actionLabel?: string
  actionHref?: string
  onAction?: () => void
}) {
  return (
    <div className="empty-state" role="status">
      <div className="empty-state-icon" aria-hidden="true">
        {icon}
      </div>
      <p className="empty-state-title">{title}</p>
      {description && <p className="empty-state-desc">{description}</p>}
      {actionLabel && actionHref && (
        <a className="empty-state-btn" href={actionHref}>
          {actionLabel}
        </a>
      )}
      {actionLabel && onAction && !actionHref && (
        <button type="button" className="empty-state-btn" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  )
}
