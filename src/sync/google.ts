import { recordSyncDiagnostic } from './diagnostics'

// Вход через Google. Токен доступа живёт только в памяти страницы: в базу и в localStorage он не пишется
// (после перезагрузки получаем заново). Новый токен без окна работает, пока в браузере открыт сеанс Google.

export const GOOGLE_CLIENT_ID =
  '979456919192-j0cq9ciuq9npluuf6ltisvpsfc1d4548.apps.googleusercontent.com'
export const WEB_CLIENT_ID_STORAGE_KEY = 'sbGoogleWebClientId'
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
const SCRIPT = 'https://accounts.google.com/gsi/client'
const SILENT_TIMEOUT = 15_000

export type AuthFailure = 'blocked' | 'denied' | 'closed' | 'timeout' | 'other'

export interface AuthErrorDetails {
  status?: number
  code?: string
  description?: string
  origin?: string
  redirectUri?: string
  platform?: 'android' | 'web'
}

export class AuthError extends Error {
  failure: AuthFailure
  details?: AuthErrorDetails
  constructor(failure: AuthFailure, message: string, details?: AuthErrorDetails) {
    super(message)
    this.name = 'AuthError'
    this.failure = failure
    this.details = details
  }
}

export function getConfiguredWebClientId(): string {
  try {
    const custom = globalThis.localStorage?.getItem(WEB_CLIENT_ID_STORAGE_KEY)?.trim()
    return custom || GOOGLE_CLIENT_ID
  } catch {
    return GOOGLE_CLIENT_ID
  }
}

// Что нужно остальному приложению от входа. Настоящий вход и заменитель для проверок на этом устройстве.
export interface Auth {
  // Действующий токен. С interactive равным false окно входа не показывается.
  token(interactive: boolean): Promise<string>
  // Вход есть и токен ещё действует
  hasToken(): boolean
  // Новый токен без окна, когда прежний отклонён Диском
  refresh(): Promise<string>
  // Выйти: токен отзывается и забывается
  signOut(): Promise<void>
}

// Минимальное описание нужной части библиотеки Google
interface TokenResponse {
  access_token?: string
  expires_in?: number
  error?: string
  error_description?: string
  scope?: string
}
interface TokenClient {
  requestAccessToken(config?: { prompt?: string }): void
}
interface GoogleOAuth {
  initTokenClient(config: {
    client_id: string
    scope: string
    callback: (response: TokenResponse) => void
    error_callback: (error: { type?: string; message?: string }) => void
  }): TokenClient
  revoke(token: string, done?: () => void): void
  hasGrantedAllScopes(response: TokenResponse, scope: string): boolean
}

// Приложение запущено как установленный файл Android (Capacitor), а не в браузере
export function isNativeApp(): boolean {
  const capacitor = (globalThis as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor
  return capacitor?.isNativePlatform?.() === true
}

let loading: Promise<GoogleOAuth> | null = null

function loadScript(): Promise<GoogleOAuth> {
  const existing = (window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth } } })
    .google?.accounts?.oauth2
  if (existing) return Promise.resolve(existing)
  loading ??= new Promise<GoogleOAuth>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT
    script.async = true
    const timer = setTimeout(() => {
      loading = null
      script.remove()
      reject(
        new AuthError('timeout', 'Не удалось загрузить вход Google вовремя. Проверьте соединение'),
      )
    }, SILENT_TIMEOUT)
    script.onload = () => {
      clearTimeout(timer)
      const oauth = (window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth } } })
        .google?.accounts?.oauth2
      if (oauth) resolve(oauth)
      else {
        loading = null
        reject(new AuthError('blocked', 'Библиотека входа Google не запустилась'))
      }
    }
    script.onerror = () => {
      clearTimeout(timer)
      loading = null
      script.remove()
      reject(
        new AuthError('blocked', 'Не удалось загрузить вход Google. Проверьте сеть и блокировщики'),
      )
    }
    document.head.append(script)
  })
  return loading
}

export function googleAuth(clientId: string = GOOGLE_CLIENT_ID): Auth {
  let token: string | null = null
  let expiresAt = 0
  let client: TokenClient | null = null
  let pending: ((r: TokenResponse | AuthError) => void) | null = null

  const valid = () => token !== null && Date.now() < expiresAt - 60_000

  async function ask(prompt: '' | 'select_account'): Promise<string> {
    // Google не пускает вход во встроенное окно приложения. В APK используется googleNative.ts, сюда по ошибке попасть нельзя.
    if (isNativeApp()) {
      throw new AuthError(
        'blocked',
        'Окно входа Google в приложении для Android не работает. Вход идёт через системный браузер.',
      )
    }
    const oauth = await loadScript()
    const currentOrigin = typeof window !== 'undefined' ? window.location.origin : ''
    client ??= oauth.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (response) => pending?.(response),
      error_callback: (error) => {
        const failure: AuthFailure =
          error.type === 'popup_closed'
            ? 'closed'
            : error.type === 'popup_failed_to_open'
              ? 'blocked'
              : 'other'
        const message = error.message ?? 'Окно входа Google не открылось'
        recordSyncDiagnostic({
          stage: 'auth',
          code: error.type,
          message,
        })
        pending?.(
          new AuthError(failure, message, {
            code: error.type,
            origin: currentOrigin,
            platform: 'web',
          }),
        )
      },
    })
    const response = await new Promise<TokenResponse | AuthError>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      pending = (r) => {
        clearTimeout(timer)
        resolve(r)
      }
      // Тихий запрос без окна может так и не ответить, если сеанс Google закрыт
      if (prompt === '') {
        timer = setTimeout(() => {
          recordSyncDiagnostic({
            stage: 'auth',
            code: 'timeout',
            message: 'Google не ответил вовремя',
          })
          resolve(
            new AuthError('timeout', 'Google не ответил', {
              code: 'timeout',
              origin: currentOrigin,
              platform: 'web',
            }),
          )
        }, SILENT_TIMEOUT)
      }
      client!.requestAccessToken({ prompt })
    })
    pending = null
    if (response instanceof AuthError) throw response
    if (response.error || !response.access_token) {
      const code = response.error ?? 'unknown'
      const desc = response.error_description
      recordSyncDiagnostic({
        stage: 'auth',
        code,
        message: desc ? `${code}: ${desc}` : code,
      })
      throw new AuthError(
        code === 'access_denied' ? 'denied' : 'other',
        desc ?? code ?? 'Вход не удался',
        {
          code,
          description: desc,
          origin: currentOrigin,
          platform: 'web',
        },
      )
    }
    if (!oauth.hasGrantedAllScopes(response, DRIVE_SCOPE)) {
      recordSyncDiagnostic({
        stage: 'auth',
        code: 'scope_denied',
        message: 'Доступ к папке приложения не выдан',
      })
      throw new AuthError('denied', 'Доступ к папке приложения не выдан', {
        code: 'scope_denied',
        origin: currentOrigin,
        platform: 'web',
      })
    }
    token = response.access_token
    expiresAt = Date.now() + (response.expires_in ?? 3600) * 1000
    return token
  }

  return {
    async token(interactive) {
      if (valid()) return token!
      if (interactive) return ask('select_account')
      return ask('')
    },
    hasToken: valid,
    async refresh() {
      token = null
      expiresAt = 0
      return ask('')
    },
    async signOut() {
      const old = token
      token = null
      expiresAt = 0
      if (!old) return
      try {
        const oauth = await loadScript()
        await new Promise<void>((resolve) => oauth.revoke(old, resolve))
      } catch {
        // отзыв не удался: токен всё равно забыт, а через час перестанет действовать
      }
    },
  }
}
