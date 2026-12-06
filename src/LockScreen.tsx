import { useCallback, useEffect, useState } from 'react'
import { isBiometricEnabled, verifyBiometric } from './biometrics'
import { LOCK_COPY } from './copy'
import { getPinLockout, markUnlocked, recordPinFailure, resetPinFailures, verifyPin } from './lock'
import './LockScreen.css'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Очистить', '0', '⌫'] as const
const MAX_PIN = 12

// Экран входа: приложение открывается только после верного кода или подтверждения биометрии.
export default function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(() => getPinLockout().remainingSec)
  const bioEnabled = isBiometricEnabled()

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
    setErrorMsg('')
    const ok = await verifyPin(pin)
    setBusy(false)
    if (!ok) {
      const lockout = recordPinFailure()
      setCooldown(lockout.remainingSec)
      setErrorMsg(LOCK_COPY.wrongPin)
      setPin('')
      return
    }
    resetPinFailures()
    markUnlocked()
    onUnlock()
  }, [busy, cooldown, onUnlock, pin])

  const unlockWithBiometrics = useCallback(async () => {
    if (busy || !bioEnabled) return
    setBusy(true)
    setErrorMsg('')
    const ok = await verifyBiometric()
    setBusy(false)
    if (!ok) {
      setErrorMsg(LOCK_COPY.biometricFailed)
      return
    }
    resetPinFailures()
    markUnlocked()
    onUnlock()
  }, [bioEnabled, busy, onUnlock])

  const pushDigit = useCallback(
    (digit: string) => {
      if (cooldown > 0) return
      setErrorMsg('')
      setPin((prev) => (prev.length >= MAX_PIN ? prev : prev + digit))
    },
    [cooldown],
  )

  const backspace = useCallback(() => {
    if (cooldown > 0) return
    setErrorMsg('')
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
      <h1 className="lock-title">{LOCK_COPY.title}</h1>
      <p className="lock-hint">{LOCK_COPY.hint}</p>

      <div className="pin-dots" aria-label={`Введено цифр: ${pin.length}`}>
        {Array.from({ length: dotsCount }, (_, i) => (
          <span key={i} className={i < pin.length ? 'pin-dot filled' : 'pin-dot'} />
        ))}
      </div>

      {cooldown > 0 ? (
        <p className="lock-error" role="alert">
          Слишком много попыток. Повторите через {cooldown} с.
        </p>
      ) : (
        errorMsg && (
          <p className="lock-error" role="alert">
            {errorMsg}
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
                  setErrorMsg('')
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

      {bioEnabled && (
        <button
          type="button"
          className="lock-bio"
          onClick={() => void unlockWithBiometrics()}
          disabled={busy}
        >
          {LOCK_COPY.biometricBtn}
        </button>
      )}

      <details className="lock-help">
        <summary>{LOCK_COPY.helpSummary}</summary>
        <p className="lock-note">{LOCK_COPY.helpBody}</p>
      </details>
    </main>
  )
}
