import { openEnvelope, seal, VaultError } from './vault'
import type { Envelope, VaultErrorCode } from './vault'
import type { WorkerRequest, WorkerResponse } from './cryptoWorker'

// Снимки и сегменты крупнее этого порога шифруются и расшифровываются в фоновом Web Worker
export const WORKER_THRESHOLD_BYTES = 64 * 1024

interface PendingCall {
  resolve: (resp: WorkerResponse) => void
  reject: (err: unknown) => void
}

let worker: Worker | null = null
let workerFailed = false
let nextId = 1
const pending = new Map<number, PendingCall>()

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') return null
  if (worker) return worker
  try {
    worker = new Worker(new URL('./cryptoWorker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      const call = pending.get(event.data.id)
      if (!call) return
      pending.delete(event.data.id)
      call.resolve(event.data)
    })
    worker.addEventListener('error', () => {
      workerFailed = true
      worker?.terminate()
      worker = null
      for (const [, call] of pending) call.reject(new Error('Crypto worker failed'))
      pending.clear()
    })
    return worker
  } catch {
    workerFailed = true
    return null
  }
}

async function runInWorker(req: Omit<WorkerRequest, 'id'>): Promise<WorkerResponse | null> {
  const w = getWorker()
  if (!w) return null
  const id = nextId++
  return new Promise<WorkerResponse | null>((resolve) => {
    pending.set(id, {
      resolve,
      reject: () => resolve(null),
    })
    try {
      w.postMessage({ ...req, id })
    } catch {
      pending.delete(id)
      resolve(null)
    }
  })
}

const VALID_CODES = new Set<VaultErrorCode>([
  'wrong-password',
  'bad-meta',
  'newer-version',
  'bad-file',
  'unsupported',
])

function throwWorkerError(code: string, message: string): never {
  if (VALID_CODES.has(code as VaultErrorCode)) {
    throw new VaultError(code as VaultErrorCode, message)
  }
  throw new Error(message)
}

export async function sealOffThread(
  key: CryptoKey,
  bytes: Uint8Array,
  aad: string,
): Promise<Envelope> {
  if (bytes.byteLength >= WORKER_THRESHOLD_BYTES) {
    const resp = await runInWorker({ op: 'seal', key, bytes, aad })
    if (resp) {
      if (!resp.ok) throwWorkerError(resp.code, resp.message)
      if (resp.envelope) return resp.envelope
    }
  }
  return seal(key, bytes, aad)
}

export async function openEnvelopeOffThread(
  key: CryptoKey,
  envelope: Envelope,
  aad: string,
): Promise<Uint8Array> {
  if (envelope.data.length >= WORKER_THRESHOLD_BYTES) {
    const resp = await runInWorker({ op: 'open', key, envelope, aad })
    if (resp) {
      if (!resp.ok) throwWorkerError(resp.code, resp.message)
      if (resp.bytes) return resp.bytes
    }
  }
  return openEnvelope(key, envelope, aad)
}
