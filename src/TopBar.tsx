import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { TOOLTIPS } from './copy'
import { isPrivacyOn, subscribePrivacy, togglePrivacy } from './privacy'
import SyncIndicator from './SyncIndicator'
import './TopBar.css'

export default function TopBar({
  title,
  left,
  right,
  hideSync = false,
}: {
  title: string
  left?: ReactNode
  right?: ReactNode
  hideSync?: boolean
}) {
  const [privacy, setPrivacy] = useState(() => isPrivacyOn())

  useEffect(() => subscribePrivacy(setPrivacy), [])

  return (
    <header className="top-bar">
      {left && <div className="top-bar-left">{left}</div>}
      <h1 className="top-bar-title">{title}</h1>
      <div className="top-bar-right">
        {right}
        <button
          type="button"
          className="privacy-toggle"
          aria-pressed={privacy}
          aria-label={privacy ? TOOLTIPS.privacyOn : 'Режим приватности: скрыть тексты'}
          title={privacy ? TOOLTIPS.privacyOn : TOOLTIPS.privacyOff}
          onClick={() => togglePrivacy()}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="12" r="2.7" fill="none" stroke="currentColor" strokeWidth="1.9" />
            {privacy && (
              <line
                x1="4"
                y1="20"
                x2="20"
                y2="4"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            )}
          </svg>
        </button>
        {!hideSync && <SyncIndicator inline />}
      </div>
    </header>
  )
}
