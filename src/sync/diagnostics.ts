import type { Status } from './controller'

export type DiagnosticStage = 'auth' | 'token' | 'drive' | 'sync'

export interface SyncDiagnosticEntry {
  at: number
  stage: DiagnosticStage
  status?: number | null
  code?: string
  message: string
}

const MAX_ENTRIES = 25
const entries: SyncDiagnosticEntry[] = []

export function recordSyncDiagnostic(
  entry: Omit<SyncDiagnosticEntry, 'at'> & { at?: number },
): void {
  entries.push({
    at: entry.at ?? Date.now(),
    stage: entry.stage,
    status: entry.status,
    code: entry.code,
    message: entry.message,
  })
  if (entries.length > MAX_ENTRIES) {
    entries.splice(0, entries.length - MAX_ENTRIES)
  }
}

export function getSyncDiagnostics(): SyncDiagnosticEntry[] {
  return [...entries]
}

export function clearSyncDiagnostics(): void {
  entries.length = 0
}

export function truncateClientId(clientId: string): string {
  const trimmed = clientId.trim()
  if (trimmed.length <= 16) return trimmed
  return `${trimmed.slice(0, 16)}…`
}

export function explainHttp400(
  code: string | undefined,
  description: string | undefined,
  platform: 'android' | 'web',
  origin: string,
): string {
  const normalizedCode = (code ?? '').toLowerCase()
  const normalizedDesc = (description ?? '').toLowerCase()
  const combined = `${normalizedCode} ${normalizedDesc}`

  if (platform === 'android') {
    if (
      combined.includes('redirect_uri_mismatch') ||
      combined.includes('invalid_request') ||
      combined.includes('invalid_client') ||
      combined.includes('400')
    ) {
      return (
        'Google отклонил вход с ошибкой 400 (не совпадает подпись APK или настройки OAuth-клиента для Android). ' +
        'Проверьте свой Client ID в разделе «Диагностика подключения» ниже или перенесите данные через файл копии.'
      )
    }
    return (
      'Сервер Google не принял запрос входа (HTTP 400). ' +
      'Откройте «Диагностика подключения», чтобы скопировать отчёт или указать свой Android Client ID.'
    )
  }

  if (
    combined.includes('origin_mismatch') ||
    combined.includes('redirect_uri_mismatch') ||
    combined.includes('invalid_client') ||
    combined.includes('invalid_request')
  ) {
    const place = origin && origin !== 'null' ? origin : 'текущий адрес'
    return (
      `Google отклонил запрос (HTTP 400): адрес ${place} не добавлен в разрешённые JavaScript origins ` +
      'для этого OAuth-клиента. Добавьте адрес в Google Cloud или укажите свой Web Client ID в диагностике.'
    )
  }

  return (
    'Google отклонил запрос с ошибкой 400. Проверьте адрес сайта в настройках OAuth-клиента ' +
    'или воспользуйтесь диагностикой ниже.'
  )
}

export interface DiagnosticReportInput {
  platform: 'android' | 'web'
  origin: string
  redirectUri: string
  clientId: string
  customClientId?: boolean
  status: Status
  pending: number
  problems: number
}

export function formatDiagnosticReport(input: DiagnosticReportInput): string {
  const lines = [
    '=== SecondBrain — Диагностика синхронизации ===',
    `Время отчёта: ${new Date().toISOString()}`,
    `Платформа: ${input.platform === 'android' ? 'Android APK' : 'Браузер (Web)'}`,
    `Origin: ${input.origin || '—'}`,
    `Redirect URI: ${input.redirectUri || '—'}`,
    `Client ID: ${truncateClientId(input.clientId)}${input.customClientId ? ' (пользовательский)' : ' (по умолчанию)'}`,
    `Статус: ${input.status.kind}${input.status.kind === 'error' ? ` (${input.status.message})` : ''}`,
    `В очереди на отправку: ${input.pending}`,
    `Ошибок чтения файлов: ${input.problems}`,
    '',
    'Последние события:',
  ]

  const list = getSyncDiagnostics()
  if (list.length === 0) {
    lines.push('  (событий пока нет)')
  } else {
    for (const item of list) {
      const time = new Date(item.at).toISOString()
      const statusPart = item.status ? ` HTTP ${item.status}` : ''
      const codePart = item.code ? ` [${item.code}]` : ''
      lines.push(`  - ${time} (${item.stage}${statusPart}${codePart}): ${item.message}`)
    }
  }

  return lines.join('\n')
}
