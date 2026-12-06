import { useEffect, useRef, useState } from 'react'
import {
  disableBiometric,
  isBiometricEnabled,
  isBiometricSupported,
  registerBiometric,
} from './biometrics'
import {
  AUTO_LOCK_OPTIONS,
  changePin,
  clearUnlocked,
  getAutoLockMinutes,
  isLockOn,
  isPinFormatOk,
  PIN_MIN,
  setAutoLockMinutes,
  setPin as savePin,
  turnOffLock,
} from './lock'
import type { AutoLockMinutes } from './lock'
import './TimeSheet.css'

// Раздел «Защита входа» в настройках: включить, безопасно сменить, автоблокировка и выключение кода.
export default function LockSection() {
  const [on, setOn] = useState<boolean | null>(null)
  const [dialog, setDialog] = useState<'set' | 'change' | 'off' | null>(null)
  const [autoLock, setAutoLock] = useState<AutoLockMinutes>(() => getAutoLockMinutes())
  const [pin, setPin] = useState('')
  const [repeat, setRepeat] = useState('')
  const [current, setCurrent] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [bioSupported, setBioSupported] = useState(false)
  const [bioEnabled, setBioEnabled] = useState(() => isBiometricEnabled())
  const [bioMsg, setBioMsg] = useState('')
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    let alive = true
    void isLockOn()
      .then((value) => alive && setOn(value))
      .catch(() => alive && setOn(false))
    void isBiometricSupported()
      .then((supported) => alive && setBioSupported(supported))
      .catch(() => alive && setBioSupported(false))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (dialog && !el.open) el.showModal()
    if (!dialog && el.open) el.close()
  }, [dialog])

  const close = () => {
    setDialog(null)
    setPin('')
    setRepeat('')
    setCurrent('')
    setError('')
  }

  async function enable() {
    if (!isPinFormatOk(pin)) {
      setError(`Код состоит только из цифр, не короче ${PIN_MIN}`)
      return
    }
    if (pin !== repeat) {
      setError('Коды не совпадают')
      return
    }
    setBusy(true)
    try {
      await savePin(pin)
      setOn(true)
      close()
    } catch {
      setError('Не удалось сохранить код')
    } finally {
      setBusy(false)
    }
  }

  async function saveChange() {
    if (!isPinFormatOk(pin)) {
      setError(`Новый код состоит только из цифр, не короче ${PIN_MIN}`)
      return
    }
    if (pin !== repeat) {
      setError('Новые коды не совпадают')
      return
    }
    setBusy(true)
    try {
      const ok = await changePin(current, pin)
      if (!ok) {
        setError('Текущий код не подошёл')
        return
      }
      close()
    } catch {
      setError('Не удалось сменить код')
    } finally {
      setBusy(false)
    }
  }

  async function disable() {
    setBusy(true)
    try {
      const ok = await turnOffLock(current)
      if (!ok) {
        setError('Код не подошёл')
        return
      }
      setOn(false)
      setBioEnabled(false)
      setBioMsg('')
      close()
    } catch {
      setError('Не удалось выключить защиту')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="settings-lock">
      <h2 id="settings-lock">Защита входа</h2>
      <dl>
        <div>
          <dt>Код на приложение</dt>
          <dd>{on === null ? '…' : on ? 'Включён' : 'Выключен'}</dd>
        </div>
      </dl>

      {on === false && (
        <>
          <button
            type="button"
            className="settings-button"
            onClick={() => {
              setError('')
              setDialog('set')
            }}
          >
            Включить защиту входа
          </button>
          <p className="hint">Приложение будет спрашивать код при входе.</p>
        </>
      )}

      {on === true && (
        <>
          <div className="settings-buttons">
            <button
              type="button"
              className="settings-button secondary"
              onClick={() => {
                setError('')
                setDialog('change')
              }}
            >
              Сменить код
            </button>
            <button
              type="button"
              className="settings-button secondary"
              onClick={() => {
                clearUnlocked()
                window.dispatchEvent(new CustomEvent('secondbrain:lock-now'))
              }}
            >
              Заблокировать сейчас
            </button>
            <button
              type="button"
              className="settings-button secondary"
              onClick={() => {
                setError('')
                setDialog('off')
              }}
            >
              Выключить защиту
            </button>
          </div>

          {bioSupported && (
            <div className="settings-buttons" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="settings-button secondary"
                disabled={busy}
                onClick={() => {
                  setBioMsg('')
                  if (bioEnabled) {
                    disableBiometric()
                    setBioEnabled(false)
                    setBioMsg('Вход по отпечатку отключён')
                    return
                  }
                  setBusy(true)
                  void registerBiometric()
                    .then((ok) => {
                      setBioEnabled(ok)
                      setBioMsg(
                        ok
                          ? 'Вход по отпечатку включён'
                          : 'Не удалось подключить отпечаток на этом устройстве',
                      )
                    })
                    .finally(() => setBusy(false))
                }}
              >
                {bioEnabled ? 'Отключить вход по отпечатку' : 'Включить вход по отпечатку'}
              </button>
            </div>
          )}
          {bioMsg && <p className="hint">{bioMsg}</p>}

          <label className="field-label" htmlFor="lock-autolock">
            Автоблокировка
          </label>
          <select
            id="lock-autolock"
            className="sync-input"
            value={String(autoLock)}
            onChange={(e) => {
              const next = Number(e.target.value) as AutoLockMinutes
              setAutoLock(next)
              setAutoLockMinutes(next)
            }}
          >
            {AUTO_LOCK_OPTIONS.map((opt) => (
              <option key={opt.value} value={String(opt.value)}>
                {opt.label}
              </option>
            ))}
          </select>
        </>
      )}

      <dialog
        ref={ref}
        className="sheet"
        aria-labelledby="lock-dialog-title"
        onClose={close}
        onCancel={(e) => {
          e.preventDefault()
          close()
        }}
      >
        <div className="sheet-head">
          <h2 id="lock-dialog-title">
            {dialog === 'off'
              ? 'Выключить защиту'
              : dialog === 'change'
                ? 'Смена кода'
                : 'Код на приложение'}
          </h2>
          <button type="button" className="link-button" onClick={close}>
            Закрыть
          </button>
        </div>

        {(dialog === 'off' || dialog === 'change') && (
          <>
            <label className="field-label" htmlFor="lock-current">
              Текущий код
            </label>
            <input
              id="lock-current"
              className="sync-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={current}
              onChange={(e) => {
                setCurrent(e.target.value.replace(/\D/g, ''))
                setError('')
              }}
              autoFocus
            />
          </>
        )}

        {dialog !== 'off' && (
          <>
            <label className="field-label" htmlFor="lock-new">
              {dialog === 'change' ? 'Новый код' : 'Код'}
            </label>
            <input
              id="lock-new"
              className="sync-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, ''))
                setError('')
              }}
              autoFocus={dialog === 'set'}
            />
            <label className="field-label" htmlFor="lock-repeat">
              Повторите код
            </label>
            <input
              id="lock-repeat"
              className="sync-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={repeat}
              onChange={(e) => {
                setRepeat(e.target.value.replace(/\D/g, ''))
                setError('')
              }}
            />
          </>
        )}

        {error && <p className="settings-error">{error}</p>}

        <div className="settings-buttons" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="settings-button"
            disabled={
              busy ||
              (dialog === 'off'
                ? current.length < PIN_MIN
                : dialog === 'change'
                  ? current.length < PIN_MIN || !pin
                  : !pin)
            }
            onClick={() =>
              void (dialog === 'off' ? disable() : dialog === 'change' ? saveChange() : enable())
            }
          >
            {busy ? 'Сохраняю…' : dialog === 'off' ? 'Выключить' : 'Сохранить код'}
          </button>
          <button type="button" className="settings-button secondary" onClick={close}>
            Отмена
          </button>
        </div>
      </dialog>
    </section>
  )
}
