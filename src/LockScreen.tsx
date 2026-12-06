import { useCallback, useEffect, useState } from 'react'
import { getPinLockout, markUnlocked, recordPinFailure, resetPinFailures, verifyPin } from './lock'
import './LockScreen.css'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Очистить', '0', '⌫'] as const
const MAX_PIN = 12

// Экран входа: приложение открывается только после верного кода. Пока код не введён,
// ни один раздел не показывается, поэтому данные не мелькнут на экране.
export default function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(() => getPinLockout().remainingSec)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setInterval(() => {
      const { remainingSec } = getPinLockout()
      setCooldown(remainingSec)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  const submit = useCallback(async () => {
    if (busy || cooldown > 0 || pin.length < 4) return
    setBusy(true)
    setError(false)
    const ok = await verifyPin(pin)
    setBusy(false)
    if (!ok) {
      const lockout = recordPinFailure()
      setCooldown(lockout.remainingSec)
      setError(true)
      setPin('')
      return
    }
    resetPinFailures()
    markUnlocked()
    onUnlock()
  }, [busy, cooldown, onUnlock, pin])

  const pushDigit = useCallback(
    (digit: string) => {
      if (cooldown > 0) return
      setError(false)
      setPin((prev) => (prev.length >= MAX_PIN ? prev : prev + digit))
    },
    [cooldown],
  )

  const backspace = useCallback(() => {
    if (cooldown > 0) return
    setError(false)
    setPin((prev) => prev.slice(0, -1))
  }, [cooldown])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (busy) return
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault()
        pushDigit(e.key)
      } else if (e.key === 'Backspace') {
        e.preventDefault()
        backspace()
      } else if (e.key === 'Enter') {
        e.preventDefault()
        void submit()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [backspace, busy, pushDigit, submit])

  const dotsCount = Math.max(4, pin.length)

  return (
    <main className="lock">
      <h1 className="lock-title">Вход</h1>
      <p className="lock-hint">Введите код, чтобы открыть записи</p>

      <div className="pin-dots" aria-label={`Введено цифр: ${pin.length}`}>
        {Array.from({ length: dotsCount }, (_, i) => (
          <span key={i} className={i < pin.length ? 'pin-dot filled' : 'pin-dot'} />
        ))}
      </div>

      {cooldown > 0 ? (
        <p className="lock-error" role="alert">
          Слишком много попыток. Повторите через {cooldown} сек.
        </p>
      ) : (
        error && (
          <p className="lock-error" role="alert">
            Код не подошёл
          </p>
        )
      )}

      <div className="pin-pad" role="group" aria-label="Цифровая клавиатура">
        {KEYS.map((key) => {
          if (key === 'Очистить') {
            return (
              <button
                key={key}
                type="button"
                className="pin-key aux"
                disabled={busy || cooldown > 0 || pin.length === 0}
                onClick={() => {
                  setError(false)
                  setPin('')
                }}
              >
                {key}
              </button>
            )
          }
          if (key === '⌫') {
            return (
              <button
                key={key}
                type="button"
                className="pin-key aux"
                aria-label="Стереть цифру"
                disabled={busy || cooldown > 0 || pin.length === 0}
                onClick={backspace}
              >
                ⌫
              </button>
            )
          }
          return (
            <button
              key={key}
              type="button"
              className="pin-key"
              disabled={busy || cooldown > 0}
              onClick={() => pushDigit(key)}
            >
              {key}
            </button>
          )
        })}
      </div>

      <button
        type="button"
        className="lock-submit"
        onClick={() => void submit()}
        disabled={busy || cooldown > 0 || pin.length < 4}
      >
        {cooldown > 0 ? `Подождите ${cooldown} с` : busy ? 'Проверяю…' : 'Открыть'}
      </button>
      <p className="lock-note">
        Код хранится на этом устройстве в виде отпечатка. Если забыть код, открыть записи можно
        будет только очисткой данных.
      </p>
    </main>
  )
}
