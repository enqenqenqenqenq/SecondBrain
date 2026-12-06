import { describe, expect, it } from 'vitest'
import { createVault, openEnvelope, seal } from './vault'
import { openEnvelopeOffThread, sealOffThread, WORKER_THRESHOLD_BYTES } from './workerPool'

describe('шифрование крупных снимков (Web Worker и фолбэк)', () => {
  it('шифрует и расшифровывает малые и крупные (>64 КБ) массивы без потерь', async () => {
    const { key } = await createVault('strong-test-passphrase-123')
    const aad = 'sb1|snapshot|dev1|1000'

    const small = new TextEncoder().encode('hello')
    const smallEnv = await sealOffThread(key, small, aad)
    expect(await openEnvelopeOffThread(key, smallEnv, aad)).toEqual(small)

    const large = new Uint8Array(WORKER_THRESHOLD_BYTES + 2048)
    for (let i = 0; i < large.length; i++) large[i] = i % 251
    const largeEnv = await sealOffThread(key, large, aad)
    const opened = await openEnvelopeOffThread(key, largeEnv, aad)
    expect(opened).toEqual(large)

    // Полная совместимость с основным seal/openEnvelope
    const direct = await seal(key, small, aad)
    expect(await openEnvelopeOffThread(key, direct, aad)).toEqual(small)
    expect(await openEnvelope(key, smallEnv, aad)).toEqual(small)
  })
})
