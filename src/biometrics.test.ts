import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  disableBiometric,
  isBiometricEnabled,
  isBiometricSupported,
  registerBiometric,
  verifyBiometric,
} from './biometrics'

describe('биометрическая разблокировка WebAuthn', () => {
  afterEach(() => {
    disableBiometric()
    vi.unstubAllGlobals()
  })

  it('безопасно сообщает об отсутствии WebAuthn без браузера', async () => {
    expect(await isBiometricSupported()).toBe(false)
    expect(isBiometricEnabled()).toBe(false)
    expect(await registerBiometric()).toBe(false)
    expect(await verifyBiometric()).toBe(false)
  })

  it('регистрирует и проверяет учётную запись платформы и отключает её', async () => {
    vi.stubGlobal('window', {})
    vi.stubGlobal('PublicKeyCredential', {
      isUserVerifyingPlatformAuthenticatorAvailable: vi.fn().mockResolvedValue(true),
    })

    const rawId = new Uint8Array([10, 20, 30, 40]).buffer
    const createMock = vi.fn().mockResolvedValue({ rawId })
    const getMock = vi.fn().mockResolvedValue({ rawId })
    vi.stubGlobal('navigator', {
      credentials: {
        create: createMock,
        get: getMock,
      },
    })

    expect(await isBiometricSupported()).toBe(true)
    expect(await registerBiometric()).toBe(true)
    expect(isBiometricEnabled()).toBe(true)
    expect(createMock).toHaveBeenCalledTimes(1)

    expect(await verifyBiometric()).toBe(true)
    expect(getMock).toHaveBeenCalledTimes(1)

    getMock.mockRejectedValueOnce(new Error('Отменено'))
    expect(await verifyBiometric()).toBe(false)

    disableBiometric()
    expect(isBiometricEnabled()).toBe(false)
    expect(await verifyBiometric()).toBe(false)
  })
})
