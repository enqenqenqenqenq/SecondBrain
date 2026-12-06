import { recordSyncDiagnostic } from './diagnostics'
import { DriveError } from './drive'
import { withRetry } from './retry'
import type { RemoteFile, RemoteStore } from './types'

export interface S3Config {
  endpoint: string
  region: string
  bucket: string
  prefix: string
  accessKeyId: string
  secretAccessKey: string
}

export interface S3Preset {
  id: 'yandex' | 'r2' | 'minio'
  label: string
  endpoint: string
  region: string
  hint: string
}

export const S3_PRESETS: S3Preset[] = [
  {
    id: 'yandex',
    label: 'Yandex Object Storage',
    endpoint: 'https://storage.yandexcloud.net',
    region: 'ru-central1',
    hint: 'Укажите бакет, статический ключ доступа (Access Key ID и Secret) и настройте CORS на бакете.',
  },
  {
    id: 'r2',
    label: 'Cloudflare R2',
    endpoint: 'https://<account-id>.r2.cloudflarestorage.com',
    region: 'auto',
    hint: 'Замените <account-id> на ваш ID аккаунта Cloudflare и создайте R2 API Token.',
  },
  {
    id: 'minio',
    label: 'MinIO / свой S3',
    endpoint: 'http://localhost:9000',
    region: 'us-east-1',
    hint: 'Любой S3-совместимый сервер (MinIO, Garage, Ceph RGW) с включённым CORS.',
  },
]

const S3_STORAGE_KEY = 'sbS3Config'

export function loadS3Config(): S3Config {
  try {
    const raw = globalThis.localStorage?.getItem(S3_STORAGE_KEY)
    if (!raw) {
      return {
        endpoint: S3_PRESETS[0].endpoint,
        region: S3_PRESETS[0].region,
        bucket: '',
        prefix: 'secondbrain/',
        accessKeyId: '',
        secretAccessKey: '',
      }
    }
    const parsed = JSON.parse(raw) as Partial<S3Config>
    return {
      endpoint:
        typeof parsed.endpoint === 'string' && parsed.endpoint.trim()
          ? parsed.endpoint.trim()
          : S3_PRESETS[0].endpoint,
      region:
        typeof parsed.region === 'string' && parsed.region.trim()
          ? parsed.region.trim()
          : S3_PRESETS[0].region,
      bucket: typeof parsed.bucket === 'string' ? parsed.bucket.trim() : '',
      prefix: typeof parsed.prefix === 'string' ? parsed.prefix.trim() : 'secondbrain/',
      accessKeyId: typeof parsed.accessKeyId === 'string' ? parsed.accessKeyId.trim() : '',
      secretAccessKey: typeof parsed.secretAccessKey === 'string' ? parsed.secretAccessKey : '',
    }
  } catch {
    return {
      endpoint: S3_PRESETS[0].endpoint,
      region: S3_PRESETS[0].region,
      bucket: '',
      prefix: 'secondbrain/',
      accessKeyId: '',
      secretAccessKey: '',
    }
  }
}

export function saveS3Config(config: S3Config): void {
  try {
    globalThis.localStorage?.setItem(
      S3_STORAGE_KEY,
      JSON.stringify({
        endpoint: config.endpoint.trim(),
        region: config.region.trim() || 'us-east-1',
        bucket: config.bucket.trim(),
        prefix: config.prefix.trim(),
        accessKeyId: config.accessKeyId.trim(),
        secretAccessKey: config.secretAccessKey,
      }),
    )
  } catch {
    // в приватном режиме хранилище может быть недоступно
  }
}

const enc = new TextEncoder()

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function sha256Hex(data: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(data)))
}

async function hmac(keyBytes: BufferSource, msg: string): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return crypto.subtle.sign('HMAC', key, enc.encode(msg))
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

export interface SignedS3Headers {
  Authorization: string
  'x-amz-date': string
  'x-amz-content-sha256': string
}

// Подпись AWS Signature Version 4 средствами встроенного Web Crypto (без SDK и зависимостей)
export async function signS3Request(params: {
  method: string
  url: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  body?: string
  date?: Date
}): Promise<SignedS3Headers> {
  const now = params.date ?? new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const dateStamp = amzDate.slice(0, 8)

  const parsed = new URL(params.url)
  const canonicalUri = parsed.pathname
    .split('/')
    .map((part) => encodeRfc3986(decodeURIComponent(part)))
    .join('/')

  const queryEntries = [...parsed.searchParams.entries()]
    .map(([k, v]) => [encodeRfc3986(k), encodeRfc3986(v)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const canonicalQuery = queryEntries.map(([k, v]) => `${k}=${v}`).join('&')

  const payloadHash = await sha256Hex(params.body ?? '')
  const canonicalHeaders = `host:${parsed.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date'

  const canonicalRequest = [
    params.method.toUpperCase(),
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n')

  const scope = `${dateStamp}/${params.region}/s3/aws4_request`
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canonicalRequest)].join(
    '\n',
  )

  const kDate = await hmac(enc.encode(`AWS4${params.secretAccessKey}`), dateStamp)
  const kRegion = await hmac(kDate, params.region)
  const kService = await hmac(kRegion, 's3')
  const kSigning = await hmac(kService, 'aws4_request')
  const signature = toHex(await hmac(kSigning, stringToSign))

  return {
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
  }
}

export function normalizePrefix(prefix: string): string {
  const clean = prefix.trim().replace(/^\/+|\/+$/g, '')
  return clean ? `${clean}/` : ''
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

// Извлекает имена объектов из XML-ответа ListObjectsV2
export function parseS3ListXml(xml: string, prefix: string): RemoteFile[] {
  const norm = normalizePrefix(prefix)
  const regex = /<Key>([^<]+)<\/Key>/gi
  const seen = new Set<string>()
  const files: RemoteFile[] = []
  let match: RegExpExecArray | null
  while ((match = regex.exec(xml)) !== null) {
    const key = decodeXmlEntities(match[1].trim())
    if (norm && !key.startsWith(norm)) continue
    const rel = key.slice(norm.length)
    if (!rel || rel.endsWith('/') || rel.includes('/')) continue
    if (seen.has(rel)) continue
    seen.add(rel)
    files.push({ id: rel, name: rel })
  }
  return files
}

function mapS3HttpError(status: number): DriveError {
  recordSyncDiagnostic({
    stage: 'drive',
    status,
    code: 's3',
    message: `S3 ответил HTTP ${status}`,
  })
  if (status === 401 || status === 403) {
    return new DriveError('auth', `Доступ к S3 бакету отклонён (${status})`, status)
  }
  if (status === 507) {
    return new DriveError('quota', 'В S3 бакете закончилось место', status)
  }
  if (status === 429 || status >= 500) {
    return new DriveError('busy', `S3 сейчас перегружен (${status})`, status)
  }
  return new DriveError('other', `S3 ответил ${status}`, status)
}

export interface S3Options extends S3Config {
  fetch?: typeof fetch
  delays?: number[]
  sleep?: (ms: number) => Promise<void>
}

export function s3Store(options: S3Options): RemoteStore {
  const endpoint = options.endpoint.trim().replace(/\/+$/, '')
  const bucket = options.bucket.trim().replace(/^\/+|\/+$/g, '')
  const region = options.region.trim() || 'us-east-1'
  const normPrefix = normalizePrefix(options.prefix)
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const retryOpts = {
    ...(options.delays !== undefined && { delays: options.delays }),
    ...(options.sleep !== undefined && { sleep: options.sleep }),
  }

  const bucketUrl = `${endpoint}/${encodeURIComponent(bucket)}`
  const objectUrl = (name: string) => {
    const fullKey = `${normPrefix}${name}`
    const encodedPath = fullKey.split('/').map(encodeRfc3986).join('/')
    return `${bucketUrl}/${encodedPath}`
  }

  async function signedFetch(method: string, url: string, body?: string): Promise<Response> {
    if (!endpoint || !bucket || !options.accessKeyId.trim() || !options.secretAccessKey) {
      throw new DriveError('auth', 'Заполните адрес, бакет и ключи доступа S3')
    }
    return withRetry(async () => {
      const signed = await signS3Request({
        method,
        url,
        region,
        accessKeyId: options.accessKeyId.trim(),
        secretAccessKey: options.secretAccessKey,
        body,
      })
      let res: Response
      try {
        res = await doFetch(url, {
          method,
          headers: {
            ...signed,
            ...(body !== undefined ? { 'Content-Type': 'text/plain; charset=utf-8' } : {}),
          },
          ...(body !== undefined ? { body } : {}),
        })
      } catch {
        recordSyncDiagnostic({
          stage: 'drive',
          code: 'network',
          message: 'Нет связи с S3-хранилищем',
        })
        throw new DriveError('network', 'Нет связи с S3-хранилищем')
      }
      if (res.status === 429 || (res.status >= 500 && res.status !== 507)) {
        throw mapS3HttpError(res.status)
      }
      return res
    }, retryOpts)
  }

  return {
    async list() {
      const qs = new URLSearchParams({ 'list-type': '2' })
      if (normPrefix) qs.set('prefix', normPrefix)
      const res = await signedFetch('GET', `${bucketUrl}?${qs.toString()}`)
      if (!res.ok) throw mapS3HttpError(res.status)
      return parseS3ListXml(await res.text(), normPrefix)
    },

    async read(id) {
      const res = await signedFetch('GET', objectUrl(id))
      if (!res.ok) throw mapS3HttpError(res.status)
      return res.text()
    },

    async create(name, content) {
      const res = await signedFetch('PUT', objectUrl(name), content)
      if (!res.ok) throw mapS3HttpError(res.status)
      return { id: name, name }
    },

    async delete(id) {
      const res = await signedFetch('DELETE', objectUrl(id))
      if (res.status === 404) return
      if (!res.ok) throw mapS3HttpError(res.status)
    },
  }
}
