import { openEnvelope, seal, VaultError } from './vault'
import type { Envelope } from './vault'

export interface WorkerRequest {
  id: number
  op: 'seal' | 'open'
  key: CryptoKey
  bytes?: Uint8Array
  envelope?: Envelope
  aad: string
}

export type WorkerResponse =
  | { id: number; ok: true; envelope?: Envelope; bytes?: Uint8Array }
  | { id: number; ok: false; code: string; message: string }

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const req = event.data
  void (async () => {
    try {
      if (req.op === 'seal' && req.bytes) {
        const envelope = await seal(req.key, req.bytes, req.aad)
        const resp: WorkerResponse = { id: req.id, ok: true, envelope }
        self.postMessage(resp)
      } else if (req.op === 'open' && req.envelope) {
        const bytes = await openEnvelope(req.key, req.envelope, req.aad)
        const resp: WorkerResponse = { id: req.id, ok: true, bytes }
        self.postMessage(resp, { transfer: [bytes.buffer] })
      } else {
        throw new VaultError('bad-file', 'Некорректная операция Web Worker')
      }
    } catch (err) {
      const resp: WorkerResponse = {
        id: req.id,
        ok: false,
        code: err instanceof VaultError ? err.code : 'other',
        message: err instanceof Error ? err.message : String(err),
      }
      self.postMessage(resp)
    }
  })()
})
