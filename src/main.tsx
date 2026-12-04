import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startSync } from './sync'
import { applyTheme, readTheme, watchSystemTheme } from './theme'

// Служебные команды только при разработке
if (import.meta.env.DEV) void import('./devTools')

// Тема ставится ещё раз после загрузки и дальше следит за системной
applyTheme(readTheme())
watchSystemTheme(() => applyTheme(readTheme()))

startSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
