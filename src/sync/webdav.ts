import { recordSyncDiagnostic } from './diagnostics'
import { DriveError } from './drive'
import { withRetry } from './retry'
import type { RemoteFile, RemoteStore } from './types'

export interface WebDavConfig {
  url: string
  username: string
  password: string
}

export interface WebDavPreset {
  id: 'yandex' | 'nextcloud' | 'custom'
  label: string
  url: string
  hint: string
}

export const WEBDAV_PRESETS: WebDavPreset[] = [
  {
    id: 'yandex',
    label: 'Яндекс.Диск',
    url: 'https://webdav.yandex.ru/SecondBrain/',
    hint: 'Используйте логин Яндекса и пароль приложения из Яндекс ID (Безопасность → Пароли приложений).',
  },
  {
    id: 'nextcloud',
    label: 'Nextcloud / OwnCloud',
    url: 'https://cloud.example.com/remote.php/dav/files/USER/SecondBrain/',
    hint: 'Замените cloud.example.com и USER на адрес и имя вашего аккаунта.',
  },
  {
    id: 'custom',
    label: 'Свой сервер WebDAV',
    url: 'https://dav.example.com/secondbrain/',
    hint: 'Любой WebDAV-сервер или домашнее хранилище (Synology, WebDAV-сервер с поддержкой CORS).',
  },
]

const WEBDAV_STORAGE_KEY = 'sbWebDavConfig'

export function loadWebDavConfig(): WebDavConfig {
  try {
    const raw = globalThis.localStorage?.getItem(WEBDAV_STORAGE_KEY)
    if (!raw) return { url: WEBDAV_PRESETS[0].url, username: '', password: '' }
    const parsed = JSON.parse(raw) as Partial<WebDavConfig>
    return {
      url:
        typeof parsed.url === 'string' && parsed.url.trim()
          ? parsed.url.trim()
          : WEBDAV_PRESETS[0].url,
      username: typeof parsed.username === 'string' ? parsed.username : '',
      password: typeof parsed.password === 'string' ? parsed.password : '',
    }
  } catch {
    return { url: WEBDAV_PRESETS[0].url, username: '', password: '' }
  }
}

export function saveWebDavConfig(config: WebDavConfig): void {
  try {
    globalThis.localStorage?.setItem(
      WEBDAV_STORAGE_KEY,
      JSON.stringify({
        url: config.url.trim(),
        username: config.username.trim(),
        password: config.password,
      }),
    )
  } catch {
    // в приватном режиме хранилище может быть недоступно
  }
}

function encodeBasicAuth(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return `Basic ${btoa(bin)}`
}

// Достаёт список файлов из XML-ответа WebDAV PROPFIND Depth: 1
export function parsePropfindXml(xml: string, baseUrl: string): RemoteFile[] {
  const basePath = new URL(baseUrl).pathname.replace(/\/+$/, '')
  const regex = /<(?:[a-zA-Z0-9_-]+:)?href>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?href>/gi
  const seen = new Set<string>()
  const files: RemoteFile[] = []
  let match: RegExpExecArray | null
  while ((match = regex.exec(xml)) !== null) {
    const rawHref = match[1].trim()
    let pathname: string
    try {
      pathname = new URL(rawHref, baseUrl).pathname
    } catch {
      continue
    }
    if (pathname.endsWith('/')) continue
    const clean = pathname.replace(/\/+$/, '')
    if (clean === basePath) continue
    if (basePath && !clean.startsWith(`${basePath}/`)) continue
    const rel = basePath ? clean.slice(basePath.length + 1) : clean.replace(/^\/+/, '')
    if (!rel || rel.includes('/')) continue
    let name: string
    try {
      name = decodeURIComponent(rel)
    } catch {
      name = rel
    }
    if (seen.has(name)) continue
    seen.add(name)
    files.push({ id: name, name })
  }
  return files
}

function mapHttpError(status: number): DriveError {
  recordSyncDiagnostic({
    stage: 'drive',
    status,
    code: 'webdav',
    message: `WebDAV ответил HTTP ${status}`,
  })
  if (status === 401 || status === 403) {
    return new DriveError('auth', `Неверный логин или пароль WebDAV (${status})`, status)
  }
  if (status === 507) {
    return new DriveError('quota', 'На сервере WebDAV закончилось место', status)
  }
  if (status === 429 || status >= 500) {
    return new DriveError('busy', `Сервер WebDAV перегружен (${status})`, status)
  }
  return new DriveError('other', `WebDAV ответил ${status}`, status)
}

export interface WebDavOptions extends WebDavConfig {
  fetch?: typeof fetch
  delays?: number[]
  sleep?: (ms: number) => Promise<void>
}

export function webdavStore(options: WebDavOptions): RemoteStore {
  const base = options.url.trim().replace(/\/+$/, '') + '/'
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const authHeader = encodeBasicAuth(options.username, options.password)
  const retryOpts = {
    ...(options.delays !== undefined && { delays: options.delays }),
    ...(options.sleep !== undefined && { sleep: options.sleep }),
  }

  async function rawFetch(url: string, init: RequestInit = {}): Promise<Response> {
    return withRetry(async () => {
      let res: Response
      try {
        res = await doFetch(url, {
          ...init,
          headers: {
            Authorization: authHeader,
            ...(init.headers as Record<string, string>),
          },
        })
      } catch {
        recordSyncDiagnostic({
          stage: 'drive',
          code: 'network',
          message: 'Нет связи с сервером WebDAV',
        })
        throw new DriveError('network', 'Нет связи с сервером WebDAV')
      }
      if (res.status === 429 || (res.status >= 500 && res.status !== 507)) {
        throw mapHttpError(res.status)
      }
      return res
    }, retryOpts)
  }

  const fileUrl = (name: string) => base + encodeURIComponent(name)

  return {
    async list() {
      let res = await rawFetch(base, {
        method: 'PROPFIND',
        headers: { Depth: '1' },
      })
      if (res.status === 404) {
        const mk = await rawFetch(base, { method: 'MKCOL' })
        if (!mk.ok && mk.status !== 405 && mk.status !== 201) {
          throw mapHttpError(mk.status)
        }
        res = await rawFetch(base, {
          method: 'PROPFIND',
          headers: { Depth: '1' },
        })
      }
      if (!res.ok) throw mapHttpError(res.status)
      return parsePropfindXml(await res.text(), base)
    },

    async read(id) {
      const res = await rawFetch(fileUrl(id))
      if (!res.ok) throw mapHttpError(res.status)
      return res.text()
    },

    async create(name, content) {
      const res = await rawFetch(fileUrl(name), {
        method: 'PUT',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: content,
      })
      if (!res.ok) throw mapHttpError(res.status)
      return { id: name, name }
    },

    async delete(id) {
      const res = await rawFetch(fileUrl(id), { method: 'DELETE' })
      if (res.status === 404) return
      if (!res.ok) throw mapHttpError(res.status)
    },
  }
}
