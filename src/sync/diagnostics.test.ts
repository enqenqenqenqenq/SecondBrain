import { afterEach, describe, expect, it } from 'vitest'
import {
  clearSyncDiagnostics,
  explainHttp400,
  formatDiagnosticReport,
  getSyncDiagnostics,
  recordSyncDiagnostic,
  truncateClientId,
} from './diagnostics'

afterEach(() => {
  clearSyncDiagnostics()
})

describe('диагностика синхронизации', () => {
  it('хранит не более 25 последних событий и очищается', () => {
    for (let i = 1; i <= 30; i++) {
      recordSyncDiagnostic({
        at: 1000 + i,
        stage: 'drive',
        status: 400,
        code: `err_${i}`,
        message: `Событие ${i}`,
      })
    }
    const list = getSyncDiagnostics()
    expect(list).toHaveLength(25)
    expect(list[0].code).toBe('err_6')
    expect(list[24].code).toBe('err_30')

    clearSyncDiagnostics()
    expect(getSyncDiagnostics()).toEqual([])
  })

  it('обрезает clientId до 16 символов в отчёте и не включает секреты', () => {
    expect(
      truncateClientId('979456919192-j0cq9ciuq9npluuf6ltisvpsfc1d4548.apps.googleusercontent.com'),
    ).toBe('979456919192-j0c…')
    expect(truncateClientId('short-id')).toBe('short-id')

    recordSyncDiagnostic({
      at: Date.UTC(2026, 11, 6, 1, 0, 0),
      stage: 'token',
      status: 400,
      code: 'invalid_request',
      message: 'Malformed request',
    })
    const report = formatDiagnosticReport({
      platform: 'android',
      origin: 'https://localhost',
      redirectUri: 'app.secondbrain.notes:/oauth2redirect',
      clientId: '979456919192-vsnvd9pkq9m9aco9utm40s93u2c3ds0b.apps.googleusercontent.com',
      status: { kind: 'error', message: 'HTTP 400' },
      pending: 2,
      problems: 0,
    })
    expect(report).toContain('Android APK')
    expect(report).toContain('979456919192-vsn…')
    expect(report).not.toContain('vsnvd9pkq9m9aco9utm40s93u2c3ds0b')
    expect(report).toContain('(token HTTP 400 [invalid_request]): Malformed request')
  })

  it('объясняет причину ошибки 400 для Android и Web человеческим языком', () => {
    const androidText = explainHttp400('redirect_uri_mismatch', '', 'android', 'https://localhost')
    expect(androidText).toContain('подпись APK')
    expect(androidText).toContain('400')

    const webText = explainHttp400('origin_mismatch', '', 'web', 'http://localhost:5173')
    expect(webText).toContain('http://localhost:5173')
    expect(webText).toContain('JavaScript origins')
  })
})
