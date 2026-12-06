// Биометрическая разблокировка через локальный WebAuthn (отпечаток пальца / Face ID на устройстве)

const CRED_KEY = 'secondbrain.biometric.credId'
const memStore = new Map<string, string>()

function getLocal(): Storage | null {
  try {
    const s = globalThis.localStorage
    return s && typeof s.getItem === 'function' && typeof s.setItem === 'function' ? s : null
  } catch {
    return null
  }
}

function readCredId(): string | null {
  const store = getLocal()
  if (store) {
    try {
      return store.getItem(CRED_KEY)
    } catch {
      return memStore.get(CRED_KEY) ?? null
    }
  }
  return memStore.get(CRED_KEY) ?? null
}

function writeCredId(value: string | null): void {
  if (value === null) memStore.delete(CRED_KEY)
  else memStore.set(CRED_KEY, value)
  const store = getLocal()
  if (store) {
    try {
      if (value === null) store.removeItem(CRED_KEY)
      else store.setItem(CRED_KEY, value)
    } catch {
      // игнорируем ограничения приватного режима
    }
  }
}

export function toBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromBase64Url(str: string): ArrayBuffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)
  const bin = atob(padded)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

export async function isBiometricSupported(): Promise<boolean> {
  try {
    if (typeof window === 'undefined') return false
    const pkc = (globalThis as { PublicKeyCredential?: typeof PublicKeyCredential })
      .PublicKeyCredential
    if (!pkc || typeof pkc.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
      return false
    }
    return await pkc.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}

export function isBiometricEnabled(): boolean {
  const saved = readCredId()
  return typeof saved === 'string' && saved.length > 0
}

export async function registerBiometric(): Promise<boolean> {
  try {
    if (
      typeof navigator === 'undefined' ||
      !navigator.credentials ||
      typeof navigator.credentials.create !== 'function'
    ) {
      return false
    }
    const challenge = crypto.getRandomValues(new Uint8Array(32))
    const userId = crypto.getRandomValues(new Uint8Array(16))
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'SecondBrain' },
        user: { id: userId, name: 'secondbrain-owner', displayName: 'SecondBrain' },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 60_000,
      },
    })) as { rawId?: ArrayBuffer } | null

    if (!cred?.rawId) return false
    writeCredId(toBase64Url(cred.rawId))
    return true
  } catch {
    return false
  }
}

export async function verifyBiometric(): Promise<boolean> {
  const credId = readCredId()
  if (!credId) return false
  try {
    if (
      typeof navigator === 'undefined' ||
      !navigator.credentials ||
      typeof navigator.credentials.get !== 'function'
    ) {
      return false
    }
    const challenge = crypto.getRandomValues(new Uint8Array(32))
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{ id: fromBase64Url(credId), type: 'public-key' }],
        userVerification: 'required',
        timeout: 60_000,
      },
    })
    return Boolean(assertion)
  } catch {
    return false
  }
}

export function disableBiometric(): void {
  writeCredId(null)
}
