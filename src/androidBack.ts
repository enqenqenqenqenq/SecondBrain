import { resolveShortcutDeepLink } from './shareTarget'

export type BackAction =
  'close-dialog' | 'history-back' | 'go-feed' | 'go-dossier' | 'go-home' | 'exit'

// Выбирает безопасное действие аппаратной кнопки «Назад» в Android
export function resolveBackAction(
  hash: string,
  hasOpenDialog: boolean,
  canGoBack: boolean,
): BackAction {
  if (hasOpenDialog) return 'close-dialog'
  if (hash === '#/graph') return 'go-dossier'
  if (
    hash.startsWith('#/card/') ||
    hash.startsWith('#/note/') ||
    hash.startsWith('#/complete/') ||
    hash === '#/compose' ||
    hash.startsWith('#/compose?')
  ) {
    return canGoBack ? 'history-back' : hash.startsWith('#/card/') ? 'go-dossier' : 'go-feed'
  }
  if (hash && hash !== '#/' && hash !== '#') {
    return canGoBack ? 'history-back' : 'go-home'
  }
  return 'exit'
}

export function installAndroidBackHandler(): () => void {
  let active = true
  const handles: { remove: () => Promise<void> }[] = []

  void (async () => {
    const [{ Capacitor }, { App: CapApp }] = await Promise.all([
      import('@capacitor/core'),
      import('@capacitor/app'),
    ])
    if (!active || !Capacitor.isNativePlatform()) return

    const launch = await CapApp.getLaunchUrl().catch(() => null)
    const launchHash = launch?.url ? resolveShortcutDeepLink(launch.url) : null
    if (launchHash) window.location.hash = launchHash

    const [backHandle, urlHandle] = await Promise.all([
      CapApp.addListener('backButton', ({ canGoBack }) => {
        const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')
        const action = resolveBackAction(window.location.hash, Boolean(dialog), canGoBack)
        if (action === 'close-dialog' && dialog) {
          dialog.close()
        } else if (action === 'history-back') {
          window.history.back()
        } else if (action === 'go-dossier') {
          window.location.hash = '#/dossier'
        } else if (action === 'go-feed') {
          window.location.hash = '#/feed'
        } else if (action === 'go-home') {
          window.location.hash = '#/'
        } else {
          void CapApp.exitApp()
        }
      }),
      CapApp.addListener('appUrlOpen', ({ url }) => {
        const hash = resolveShortcutDeepLink(url)
        if (hash) window.location.hash = hash
      }),
    ])

    if (active) handles.push(backHandle, urlHandle)
    else {
      void backHandle.remove()
      void urlHandle.remove()
    }
  })()

  return () => {
    active = false
    for (const h of handles) void h.remove()
  }
}
