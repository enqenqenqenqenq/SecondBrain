import { useCallback, useEffect, useState } from 'react'
import BottomNav from './BottomNav'
import CalendarScreen from './CalendarScreen'
import CardPage from './CardPage'
import Complete from './Complete'
import DossierList from './DossierList'
import Dev from './Dev'
import Feed from './Feed'
import FullEntry from './FullEntry'
import { isLockOn, sessionUnlocked } from './lock'
import LockScreen from './LockScreen'
import NoteCard from './NoteCard'
import QuickEntry from './QuickEntry'
import ReminderBanner from './ReminderBanner'
import ReviewScreen from './ReviewScreen'
import Settings from './Settings'
import Toast from './Toast'
import type { ToastState } from './Toast'
import { deleteNote, restoreNote } from './storage'
import { useHashRoute } from './useHashRoute'

export default function App() {
  const route = useHashRoute()
  const [toast, setToast] = useState<ToastState>(null)
  const closeToast = useCallback(() => setToast(null), [])
  // Проверка кода идёт до первой отрисовки: пока она не закончилась, ничего не показываем,
  // иначе записи мелькнут на экране запертого приложения
  const [lock, setLock] = useState<'checking' | 'locked' | 'open'>('checking')

  useEffect(() => {
    let alive = true
    void isLockOn()
      .then((on) => {
        if (!alive) return
        setLock(on && !sessionUnlocked() ? 'locked' : 'open')
      })
      .catch(() => alive && setLock('open'))
    return () => {
      alive = false
    }
  }, [])

  // Сначала уходим в ленту, потом удаляем: карточка не успевает показать «запись не найдена»
  async function remove(id: string) {
    window.location.hash = '#/feed'
    try {
      await deleteNote(id)
      setToast({ kind: 'deleted', id })
    } catch {
      setToast({ kind: 'error' })
    }
  }

  async function undoRemove(id: string) {
    setToast(null)
    try {
      await restoreNote(id)
    } catch {
      setToast({ kind: 'error' })
    }
  }

  useEffect(() => {
    if (lock !== 'open') return
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      if (document.querySelector('dialog[open]')) return
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const tabs = ['#/', '#/feed', '#/calendar', '#/review', '#/dossier', '#/settings']
        const index = Number(e.key) - 1
        if (index >= 0 && index < tabs.length) {
          e.preventDefault()
          window.location.hash = tabs[index]
        }
        return
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === '/') {
        const search = document.querySelector<HTMLInputElement>('.search input')
        if (search) {
          e.preventDefault()
          search.focus()
        }
      } else if (e.key === 'n' || e.key === 'N' || e.key === 'т' || e.key === 'Т') {
        e.preventDefault()
        window.location.hash = '#/'
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lock])

  if (lock === 'checking') return null
  if (lock === 'locked') return <LockScreen onUnlock={() => setLock('open')} />

  return (
    <>
      <ReminderBanner />
      {route.name === 'feed' && <Feed />}
      {route.name === 'calendar' && <CalendarScreen initialDate={route.date} />}
      {route.name === 'note' && <NoteCard id={route.id} onDelete={(id) => void remove(id)} />}
      {route.name === 'complete' && <Complete id={route.id} />}
      {route.name === 'entry' && <QuickEntry />}
      {route.name === 'compose' && <FullEntry />}
      {route.name === 'settings' && <Settings />}
      {route.name === 'dossier' && <DossierList />}
      {route.name === 'review' && <ReviewScreen />}
      {route.name === 'card' && <CardPage id={route.id} />}
      {import.meta.env.DEV && route.name === 'dev' && <Dev />}
      <Toast toast={toast} onUndo={(id) => void undoRemove(id)} onClose={closeToast} />
      <BottomNav route={route} />
    </>
  )
}
