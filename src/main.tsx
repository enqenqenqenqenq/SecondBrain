import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { applyPreferences, readPreferences, startScreenHash } from './preferences'
import { consumeBrowserShareTarget } from './shareTarget'
import { startSync } from './sync'
import { applyAccent, applyTheme, readAccent, readTheme, watchSystemTheme } from './theme'

// Служебные команды только при разработке
if (import.meta.env.DEV) void import('./devTools')

// Тема, акцент и настройки интерфейса ставятся до первого рендера
applyTheme(readTheme())
applyAccent(readAccent())
const prefs = readPreferences()
applyPreferences(prefs)
watchSystemTheme(() => applyTheme(readTheme()))

const shared = consumeBrowserShareTarget()
if (shared) {
  try {
    const prev = window.localStorage.getItem('secondbrain:quick-draft') ?? ''
    window.localStorage.setItem('secondbrain:quick-draft', prev ? `${prev}\n${shared}` : shared)
  } catch {
    // игнорируем ограничения приватного режима
  }
  window.location.hash = '#/'
} else if (
  prefs.startScreen !== 'entry' &&
  (window.location.hash === '' || window.location.hash === '#/')
) {
  window.location.hash = startScreenHash(prefs.startScreen)
}

// Если после обновления приложения устарел ленивый чанк, мягко перезагружаем страницу
window.addEventListener('vite:preloadError', () => {
  window.location.reload()
})

startSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
