import type { EventTime, Note, NoteKind } from '../storage'

export interface QrSyncConfigPayload {
  provider: 'webdav'
  url: string
  user: string
  folder?: string
}

export interface QrDirectNotePayload {
  text: string
  title?: string
  kind?: NoteKind
  event?: EventTime
}

export type QrDecoded =
  { kind: 'sync'; data: QrSyncConfigPayload } | { kind: 'note'; data: QrDirectNotePayload }

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(b64: string): string {
  const norm = b64.replace(/-/g, '+').replace(/_/g, '/')
  const pad = norm + '='.repeat((4 - (norm.length % 4)) % 4)
  const bin = atob(pad)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

export function encodeSyncConfigCode(cfg: QrSyncConfigPayload): string {
  const payload = {
    p: cfg.provider,
    u: cfg.url.trim(),
    n: cfg.user.trim(),
    ...(cfg.folder?.trim() ? { f: cfg.folder.trim() } : {}),
  }
  return `secondbrain://sync?d=${toBase64Url(JSON.stringify(payload))}`
}

export function encodeDirectNoteCode(
  note: Pick<Note, 'text' | 'title' | 'kind' | 'event'>,
): string {
  const payload = {
    t: note.text.slice(0, 150),
    ...(note.title?.trim() ? { h: note.title.trim().slice(0, 60) } : {}),
    ...(note.kind && note.kind !== 'note' ? { k: note.kind } : {}),
    e: note.event,
  }
  return `secondbrain://note?d=${toBase64Url(JSON.stringify(payload))}`
}

export function decodeQrPayload(raw: string): QrDecoded {
  const s = raw.trim()
  if (s.startsWith('secondbrain://sync?d=')) {
    const data = JSON.parse(fromBase64Url(s.slice('secondbrain://sync?d='.length))) as {
      p?: string
      u?: string
      n?: string
      f?: string
    }
    if (data.p !== 'webdav' || typeof data.u !== 'string' || typeof data.n !== 'string') {
      throw new Error('Неверный код настроек синхронизации')
    }
    return {
      kind: 'sync',
      data: { provider: 'webdav', url: data.u, user: data.n, folder: data.f },
    }
  }
  if (s.startsWith('secondbrain://note?d=')) {
    const data = JSON.parse(fromBase64Url(s.slice('secondbrain://note?d='.length))) as {
      t?: string
      h?: string
      k?: NoteKind
      e?: EventTime
    }
    if (typeof data.t !== 'string' || !data.t.trim()) {
      throw new Error('Неверный код заметки')
    }
    return {
      kind: 'note',
      data: { text: data.t, title: data.h, kind: data.k, event: data.e },
    }
  }
  throw new Error('Ожидается код формата secondbrain://sync или secondbrain://note')
}
