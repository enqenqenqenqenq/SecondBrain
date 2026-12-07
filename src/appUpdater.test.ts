import { describe, expect, it, vi } from 'vitest'
import { checkForAppUpdate, isNewerVersion, parseSemver, pickApkDownload } from './appUpdater'

describe('проверка и скачивание обновлений приложения', () => {
  it('корректно сравнивает semver-версии', () => {
    expect(parseSemver('v2.6.0')).toEqual([2, 6, 0])
    expect(isNewerVersion('2.6.0', '2.5.5')).toBe(true)
    expect(isNewerVersion('v3.0.0', '2.9.9')).toBe(true)
    expect(isNewerVersion('2.5.5', '2.5.5')).toBe(false)
    expect(isNewerVersion('2.4.9', '2.5.5')).toBe(false)
  })

  it('выбирает release APK выше debug APK и находит обновление через API', async () => {
    const picked = pickApkDownload({
      html_url: 'https://github.com/enqenqenqenqenq/SecondBrain/releases/tag/v2.7.0',
      assets: [
        { name: 'app-debug.apk', browser_download_url: 'https://example.com/debug.apk' },
        { name: 'SecondBrain-v2.7.0.apk', browser_download_url: 'https://example.com/release.apk' },
      ],
    })
    expect(picked).toEqual({ url: 'https://example.com/release.apk', isApkAsset: true })

    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: 'v2.7.0',
        html_url: 'https://github.com/enqenqenqenqenq/SecondBrain/releases/tag/v2.7.0',
        assets: [
          {
            name: 'SecondBrain-v2.7.0.apk',
            browser_download_url: 'https://example.com/v2.7.0.apk',
          },
        ],
      }),
    })
    const result = await checkForAppUpdate('2.6.0', fakeFetch as unknown as typeof fetch)
    expect(result.status).toBe('available')
    expect(result.update?.version).toBe('2.7.0')
    expect(result.update?.downloadUrl).toBe('https://example.com/v2.7.0.apk')
  })

  it('возвращает up-to-date, если релизов ещё нет (404) или версия не новее', async () => {
    const fake404 = vi.fn().mockResolvedValue({ ok: false, status: 404 })
    expect(await checkForAppUpdate('2.6.0', fake404 as unknown as typeof fetch)).toEqual({
      status: 'up-to-date',
    })
  })
})
