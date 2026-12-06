import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startSync } from './sync'
import { applyAccent, applyTheme, readAccent, readTheme, watchSystemTheme } from './theme'

// Служебные команды только при разработке
if (import.meta.env.DEV) void import('./devTools')

// Тема и акцент ставятся ещё раз после загрузки и дальше следят за системной
applyTheme(readTheme())
applyAccent(readAccent())
watchSystemTheme(() => applyTheme(readTheme()))

startSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
