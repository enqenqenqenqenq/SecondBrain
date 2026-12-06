import type { ReactNode } from 'react'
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
  return (
    <header className="top-bar">
      {left && <div className="top-bar-left">{left}</div>}
      <h1 className="top-bar-title">{title}</h1>
      <div className="top-bar-right">
        {right}
        {!hideSync && <SyncIndicator inline />}
      </div>
    </header>
  )
}
