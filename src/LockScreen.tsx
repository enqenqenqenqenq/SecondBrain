import { useEffect, useRef, useState } from 'react'
import { markUnlocked, verifyPin } from './lock'
import './LockScreen.css'

// Экран входа: приложение открывается только после верного кода. Пока код не введён,
// ни один раздел не показывается, поэтому данные не мелькнут на экране.
export default function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    ref.current?.focus()
  }, [])

  async function submit() {
    if (busy || !pin) return
    setBusy(true)
    setError(false)
    const ok = await verifyPin(pin)
    setBusy(false)
    if (!ok) {
      setError(true)
      setPin('')
      ref.current?.focus()
      return
    }
    markUnlocked()
    onUnlock()
  }

  return (
    <main className="lock">
      <h1 className="lock-title">Вход</h1>
      <p className="lock-hint">Введите код, чтобы открыть записи</p>
      <input
        ref={ref}
        className="lock-input"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        aria-label="Код входа"
        value={pin}
        onChange={(e) => {
          setPin(e.target.value.replace(/\D/g, ''))
          setError(false)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void submit()
        }}
      />
      {error && <p className="lock-error">Код не подошёл</p>}
      <button
        type="button"
        className="lock-submit"
        onClick={() => void submit()}
        disabled={busy || pin.length < 4}
      >
        Открыть
      </button>
      <p className="lock-note">
        Код хранится на этом устройстве в виде отпечатка. Если забыть код, открыть записи можно
        будет только очисткой данных.
      </p>
    </main>
  )
}
