export interface PwaCacheInfo {
  online: boolean
  swActive: boolean
  cacheNames: string[]
  entryCount: number
  estimatedBytes: number | null
}

// Сводка офлайн-готовности и размера кэша PWA на устройстве
export async function readPwaCacheInfo(): Promise<PwaCacheInfo> {
  const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  const swActive =
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    Boolean(navigator.serviceWorker?.controller)

  const storage = (globalThis as { caches?: CacheStorage }).caches
  if (!storage || typeof storage.keys !== 'function') {
    return { online, swActive, cacheNames: [], entryCount: 0, estimatedBytes: null }
  }

  try {
    const names = await storage.keys()
    let entryCount = 0
    let bytesSum = 0
    let hasBytes = false

    for (const name of names) {
      const cache = await storage.open(name)
      const reqs = await cache.keys()
      entryCount += reqs.length
      for (const req of reqs) {
        const res = await cache.match(req)
        const lenHeader = res?.headers?.get?.('content-length')
        const len = lenHeader ? Number(lenHeader) : 0
        if (Number.isFinite(len) && len > 0) {
          bytesSum += len
          hasBytes = true
        }
      }
    }

    return {
      online,
      swActive,
      cacheNames: names,
      entryCount,
      estimatedBytes: hasBytes ? bytesSum : null,
    }
  } catch {
    return { online, swActive, cacheNames: [], entryCount: 0, estimatedBytes: null }
  }
}
