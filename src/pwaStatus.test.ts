import { afterEach, describe, expect, it, vi } from 'vitest'
import { readPwaCacheInfo } from './pwaStatus'

describe('индикатор офлайн-готовности и кэша PWA', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('возвращает число закэшированных записей и размер при наличии CacheStorage', async () => {
    const fakeRes = (bytes: number) => ({
      headers: { get: (k: string) => (k === 'content-length' ? String(bytes) : null) },
    })
    vi.stubGlobal('caches', {
      keys: async () => ['workbox-precache-v2'],
      open: async () => ({
        keys: async () => ['/index.html', '/app.js'],
        match: async (req: string) => fakeRes(req === '/app.js' ? 2048 : 512),
      }),
    })
    vi.stubGlobal('navigator', { onLine: true, serviceWorker: { controller: {} } })

    const info = await readPwaCacheInfo()
    expect(info.online).toBe(true)
    expect(info.swActive).toBe(true)
    expect(info.cacheNames).toEqual(['workbox-precache-v2'])
    expect(info.entryCount).toBe(2)
    expect(info.estimatedBytes).toBe(2560)
  })
})
