import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  changePin,
  getAutoLockMinutes,
  getPinLockout,
  hashPin,
  isLockOn,
  isPinFormatOk,
  randomSalt,
  recordPinFailure,
  resetPinFailures,
  setAutoLockMinutes,
  setPin,
  turnOffLock,
  verifyPin,
} from './lock'
import { db } from './storage/db'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('формат кода', () => {
  it('только цифры и не короче четырёх', () => {
    expect(isPinFormatOk('1234')).toBe(true)
    expect(isPinFormatOk('123456789012')).toBe(true)
    expect(isPinFormatOk('123')).toBe(false)
    expect(isPinFormatOk('1234567890123')).toBe(false)
    expect(isPinFormatOk('12a4')).toBe(false)
    expect(isPinFormatOk('')).toBe(false)
  })
})

describe('отпечаток кода', () => {
  it('одинаковый код с одной солью даёт один отпечаток', async () => {
    const salt = randomSalt()
    expect(await hashPin('1234', salt, 1000)).toBe(await hashPin('1234', salt, 1000))
  })

  it('другая соль даёт другой отпечаток', async () => {
    const a = await hashPin('1234', randomSalt(), 1000)
    const b = await hashPin('1234', randomSalt(), 1000)
    expect(a).not.toBe(b)
  })

  it('другой код даёт другой отпечаток', async () => {
    const salt = randomSalt()
    expect(await hashPin('1234', salt, 1000)).not.toBe(await hashPin('1235', salt, 1000))
  })
})

describe('защита входа', () => {
  it('по умолчанию выключена', async () => {
    expect(await isLockOn()).toBe(false)
  })

  it('включённый код проверяется, а исходный не хранится', async () => {
    await setPin('4321')
    expect(await isLockOn()).toBe(true)
    expect(await verifyPin('4321')).toBe(true)
    expect(await verifyPin('1234')).toBe(false)
    const saved = await db.settings.get('lockHash')
    expect(saved?.value).not.toBe('4321')
  })

  it('короткий код не принимается', async () => {
    await expect(setPin('12')).rejects.toThrow()
    expect(await isLockOn()).toBe(false)
  })

  it('выключить можно только верным кодом', async () => {
    await setPin('4321')
    expect(await turnOffLock('1111')).toBe(false)
    expect(await isLockOn()).toBe(true)
    expect(await turnOffLock('4321')).toBe(true)
    expect(await isLockOn()).toBe(false)
  })

  it('безопасно меняет код без отключения защиты и только со старым кодом', async () => {
    await setPin('1111')
    expect(await changePin('9999', '2222')).toBe(false)
    expect(await verifyPin('1111')).toBe(true)
    expect(await changePin('1111', '2222')).toBe(true)
    expect(await isLockOn()).toBe(true)
    expect(await verifyPin('1111')).toBe(false)
    expect(await verifyPin('2222')).toBe(true)
  })

  it('сохраняет и читает интервал автоблокировки', () => {
    setAutoLockMinutes(0)
    expect(getAutoLockMinutes()).toBe(0)
    setAutoLockMinutes(15)
    expect(getAutoLockMinutes()).toBe(15)
    setAutoLockMinutes(-1)
    expect(getAutoLockMinutes()).toBe(-1)
  })

  it('увеличивает задержку после повторных неверных попыток и сбрасывает при входе', () => {
    resetPinFailures()
    const t0 = 1_700_000_000_000
    expect(recordPinFailure(t0).remainingSec).toBe(0)
    expect(recordPinFailure(t0 + 100).remainingSec).toBe(0)
    expect(recordPinFailure(t0 + 200).remainingSec).toBe(5)
    expect(recordPinFailure(t0 + 6000).remainingSec).toBe(15)
    expect(getPinLockout(t0 + 7000).attempts).toBe(4)
    expect(getPinLockout(t0 + 7000).remainingSec).toBe(14)
    resetPinFailures()
    expect(getPinLockout(t0 + 7000).attempts).toBe(0)
  })
})
