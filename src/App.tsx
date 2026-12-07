import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { installAndroidBackHandler } from './androidBack'
import BottomNav from './BottomNav'
import { clearUnlocked, getAutoLockMinutes, isLockOn, sessionUnlocked } from './lock'
import LockScreen from './LockScreen'
import { isTourDone, shouldShowWhatsNew } from './preferences'
import PwaUpdateBanner from './PwaUpdateBanner'
import QuickEntry from './QuickEntry'
import ReminderBanner from './ReminderBanner'
import ScreenSkeleton from './ScreenSkeleton'
import ScrollToTop from './ScrollToTop'
import Toast from './Toast'
import type { ToastState } from './Toast'
import { deleteNote, restoreNote } from './storage'
import { useHashRoute } from './useHashRoute'

const ShortcutsModal = lazy(() => import('./ShortcutsModal'))
const WhatsNewModal = lazy(() => import('./WhatsNewModal'))
const OnboardingTour = lazy(() => import('./OnboardingTour'))

const Feed = lazy(() => import('./Feed'))
const CalendarScreen = lazy(() => import('./CalendarScreen'))
const NoteCard = lazy(() => import('./NoteCard'))
const Complete = lazy(() => import('./Complete'))
const FullEntry = lazy(() => import('./FullEntry'))
const Settings = lazy(() => import('./Settings'))
const TrashScreen = lazy(() => import('./TrashScreen'))
const DossierList = lazy(() => import('./DossierList'))
const GraphScreen = lazy(() => import('./GraphScreen'))
const ReviewScreen = lazy(() => import('./ReviewScreen'))
const CardPage = lazy(() => import('./CardPage'))
const Dev = lazy(() => import('./Dev'))

class RouteErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="quick" style={{ textAlign: 'center', paddingTop: 48 }}>
          <p className="empty">Не удалось открыть экран (возможно, вышло обновление).</p>
          <button
            type="button"
            className="save"
            style={{ maxWidth: 260, margin: '12px auto 0' }}
            onClick={() => window.location.reload()}
          >
            Обновить страницу
          </button>
        </main>
      )
    }
    return this.props.children
  }
}

export default function App() {
  const route = useHashRoute()
  const [toast, setToast] = useState<ToastState>(null)
  const closeToast = useCallback(() => setToast(null), [])
  // Проверка кода идёт до первой отрисовки: пока она не закончилась, ничего не показываем,
  // иначе записи мелькнут на экране запертого приложения
  const [lock, setLock] = useState<'checking' | 'locked' | 'open'>('checking')
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [tourOpen, setTourOpen] = useState(() => !isTourDone())
  const [whatsNewOpen, setWhatsNewOpen] = useState(() => isTourDone() && shouldShowWhatsNew())
  const lastActiveRef = useRef(0)
  const hiddenAtRef = useRef<number | null>(null)

  useEffect(() => installAndroidBackHandler(), [])

  useEffect(() => {
    const open = () => setShortcutsOpen(true)
    const openWhatsNew = () => setWhatsNewOpen(true)
    const openTour = () => setTourOpen(true)
    window.addEventListener('secondbrain:shortcuts', open)
    window.addEventListener('secondbrain:whats-new', openWhatsNew)
    window.addEventListener('secondbrain:start-tour', openTour)
    return () => {
      window.removeEventListener('secondbrain:shortcuts', open)
      window.removeEventListener('secondbrain:whats-new', openWhatsNew)
      window.removeEventListener('secondbrain:start-tour', openTour)
    }
  }, [])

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

  // Ручная блокировка с экрана настроек
  useEffect(() => {
    const lockNow = () => setLock('locked')
    window.addEventListener('secondbrain:lock-now', lockNow)
    return () => window.removeEventListener('secondbrain:lock-now', lockNow)
  }, [])

  // Автоблокировка PIN-кодом при простое или сворачивании приложения
  useEffect(() => {
    if (lock !== 'open') return
    let cancelled = false
    let cleanup: (() => void) | undefined

    void isLockOn().then((enabled) => {
      if (cancelled || !enabled) return
      lastActiveRef.current = Date.now()
      hiddenAtRef.current = null

      const markActivity = () => {
        lastActiveRef.current = Date.now()
      }
      const triggerLock = () => {
        clearUnlocked()
        setLock('locked')
      }
      const onVisibility = () => {
        const minutes = getAutoLockMinutes()
        if (minutes < 0) return
        if (document.hidden) {
          hiddenAtRef.current = Date.now()
          if (minutes === 0) triggerLock()
          return
        }
        const hiddenAt = hiddenAtRef.current
        hiddenAtRef.current = null
        if (hiddenAt !== null && minutes > 0 && Date.now() - hiddenAt >= minutes * 60_000) {
          triggerLock()
        } else {
          lastActiveRef.current = Date.now()
        }
      }

      const timer = window.setInterval(() => {
        const minutes = getAutoLockMinutes()
        if (minutes > 0 && Date.now() - lastActiveRef.current >= minutes * 60_000) {
          triggerLock()
        }
      }, 15_000)

      window.addEventListener('pointerdown', markActivity, { passive: true })
      window.addEventListener('keydown', markActivity)
      window.addEventListener('touchstart', markActivity, { passive: true })
      document.addEventListener('visibilitychange', onVisibility)

      cleanup = () => {
        window.clearInterval(timer)
        window.removeEventListener('pointerdown', markActivity)
        window.removeEventListener('keydown', markActivity)
        window.removeEventListener('touchstart', markActivity)
        document.removeEventListener('visibilitychange', onVisibility)
      }
    })

    return () => {
      cancelled = true
      cleanup?.()
    }
  }, [lock])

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
      if (e.key === '?' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (!document.querySelector('dialog[open]') || shortcutsOpen) {
          e.preventDefault()
          setShortcutsOpen((prev) => !prev)
          return
        }
      }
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
  }, [lock, shortcutsOpen])

  if (lock === 'checking') return null
  if (lock === 'locked') return <LockScreen onUnlock={() => setLock('open')} />

  return (
    <>
      <ReminderBanner />
      <RouteErrorBoundary key={route.name}>
        <Suspense fallback={<ScreenSkeleton />}>
          {route.name === 'feed' && <Feed />}
          {route.name === 'calendar' && <CalendarScreen initialDate={route.date} />}
          {route.name === 'note' && (
            <NoteCard key={route.id} id={route.id} onDelete={(id) => void remove(id)} />
          )}
          {route.name === 'complete' && <Complete id={route.id} />}
          {route.name === 'entry' && <QuickEntry />}
          {route.name === 'compose' && <FullEntry initialKind={route.initialKind} />}
          {route.name === 'settings' && <Settings />}
          {route.name === 'trash' && <TrashScreen />}
          {route.name === 'dossier' && <DossierList />}
          {route.name === 'graph' && <GraphScreen />}
          {route.name === 'review' && <ReviewScreen />}
          {route.name === 'card' && <CardPage id={route.id} />}
          {import.meta.env.DEV && route.name === 'dev' && <Dev />}
        </Suspense>
      </RouteErrorBoundary>
      {shortcutsOpen && (
        <Suspense fallback={null}>
          <ShortcutsModal onClose={() => setShortcutsOpen(false)} />
        </Suspense>
      )}
      {tourOpen && (
        <Suspense fallback={null}>
          <OnboardingTour onClose={() => setTourOpen(false)} />
        </Suspense>
      )}
      {whatsNewOpen && !tourOpen && (
        <Suspense fallback={null}>
          <WhatsNewModal onClose={() => setWhatsNewOpen(false)} />
        </Suspense>
      )}
      <ScrollToTop />
      <PwaUpdateBanner />
      <Toast toast={toast} onUndo={(id) => void undoRemove(id)} onClose={closeToast} />
      <BottomNav route={route} />
    </>
  )
}
