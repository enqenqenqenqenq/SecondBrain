import { createVault, ITERATIONS, MIN_ITERATIONS, openEnvelope, openVault, seal } from './vault'
import type { Envelope, VaultMeta } from './vault'
import { parseExport, serializeExport } from '../storage'
import type { ExportFile, ParseResult } from '../storage'

export const SBRAIN_FORMAT = 'secondbrain-encrypted'
export const SBRAIN_AAD = 'sb1|package'

export interface SbrainPackage {
  format: typeof SBRAIN_FORMAT
  v: 1
  meta: VaultMeta
  payload: Envelope
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export async function sealSbrainPackage(
  file: ExportFile,
  password: string,
  iterations: number = ITERATIONS,
): Promise<string> {
  const { meta, key } = await createVault(password, iterations)
  const payload = await seal(key, encoder.encode(serializeExport(file)), SBRAIN_AAD)
  const pkg: SbrainPackage = {
    format: SBRAIN_FORMAT,
    v: 1,
    meta,
    payload,
  }
  return JSON.stringify(pkg)
}

export function isSbrainPackage(raw: string): boolean {
  try {
    const clean = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
    const parsed = JSON.parse(clean) as Partial<SbrainPackage>
    return parsed?.format === SBRAIN_FORMAT
  } catch {
    return false
  }
}

export async function openSbrainPackage(
  raw: string,
  password: string,
  minIterations: number = MIN_ITERATIONS,
): Promise<ParseResult> {
  let parsed: Partial<SbrainPackage>
  try {
    const clean = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
    parsed = JSON.parse(clean) as Partial<SbrainPackage>
  } catch {
    return { ok: false, error: 'Файл .sbrain повреждён' }
  }
  if (parsed.format !== SBRAIN_FORMAT) {
    return { ok: false, error: 'Это не зашифрованный пакет SecondBrain (.sbrain)' }
  }
  if (typeof parsed.v === 'number' && parsed.v > 1) {
    return { ok: false, error: 'Пакет создан более новой версией приложения' }
  }
  if (parsed.v !== 1 || !parsed.meta || !parsed.payload) {
    return { ok: false, error: 'Пакет .sbrain повреждён' }
  }
  const key = await openVault(parsed.meta, password, minIterations)
  const plainBytes = await openEnvelope(key, parsed.payload, SBRAIN_AAD)
  return parseExport(decoder.decode(plainBytes))
}
