const PRIVACY_KEY = 'secondbrain.privacy'
const listeners = new Set<(on: boolean) => void>()

export function isPrivacyOn(): boolean {
  try {
    return globalThis.sessionStorage?.getItem(PRIVACY_KEY) === '1'
  } catch {
    return document.documentElement.dataset.privacy === 'on'
  }
}

export function setPrivacyOn(on: boolean): void {
  try {
    if (on) globalThis.sessionStorage?.setItem(PRIVACY_KEY, '1')
    else globalThis.sessionStorage?.removeItem(PRIVACY_KEY)
  } catch {
    // в приватном режиме полагаемся на атрибут корня
  }
  document.documentElement.dataset.privacy = on ? 'on' : 'off'
  for (const listener of listeners) listener(on)
}

export function togglePrivacy(): boolean {
  const next = !isPrivacyOn()
  setPrivacyOn(next)
  return next
}

export function subscribePrivacy(listener: (on: boolean) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
