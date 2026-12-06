import type { NoteColor, NotePriority } from './storage'

export const NOTE_PRIORITY_LABELS: Record<NotePriority, string> = {
  low: 'Низкий',
  normal: 'Обычный',
  high: 'Высокий',
}

export const NOTE_COLOR_OPTIONS: { value: NoteColor; label: string; hex: string }[] = [
  { value: 'blue', label: 'Синий', hex: '#3b6fd4' },
  { value: 'green', label: 'Зелёный', hex: '#1b9c6e' },
  { value: 'amber', label: 'Жёлтый', hex: '#d97706' },
  { value: 'red', label: 'Красный', hex: '#c0392b' },
  { value: 'violet', label: 'Фиолетовый', hex: '#7c4dff' },
]

export interface TextSegment {
  text: string
  href?: string
}

const URL_RE = /https?:\/\/[^\s<>"'`]+/g

// Делит фрагмент текста на обычный текст и безопасные https/http ссылки, не захватывая знаки препинания в конце
export function splitTextUrls(input: string): TextSegment[] {
  const out: TextSegment[] = []
  let cursor = 0
  URL_RE.lastIndex = 0
  let match = URL_RE.exec(input)
  while (match) {
    let raw = match[0]
    while (raw.length > 0 && /[.,;:!?)]/.test(raw.at(-1)!)) {
      raw = raw.slice(0, -1)
    }
    if (match.index > cursor) {
      out.push({ text: input.slice(cursor, match.index) })
    }
    if (raw) {
      out.push({ text: raw, href: raw })
    }
    cursor = match.index + raw.length
    match = URL_RE.exec(input)
  }
  if (cursor < input.length) {
    out.push({ text: input.slice(cursor) })
  }
  return out.length > 0 ? out : [{ text: input }]
}

// Подбирает безопасную ссылку (tel:, mailto:, https://t.me/..., https://...) для строки анкеты
export function factHref(label: string, value: string): string | null {
  const v = value.trim()
  if (!v) return null
  if (/^https?:\/\/\S+$/i.test(v)) return v
  if (/^t\.me\/[A-Za-z0-9_]{3,64}$/i.test(v)) return `https://${v}`
  const lowerLabel = label.toLowerCase()
  if (
    /^@[A-Za-z0-9_]{3,32}$/.test(v) ||
    ((lowerLabel.includes('telegram') || lowerLabel.includes('тг')) &&
      /^[A-Za-z0-9_]{3,32}$/.test(v))
  ) {
    return `https://t.me/${v.replace(/^@/, '')}`
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return `mailto:${v}`
  if (/^[\d+\-()\s]{7,25}$/.test(v)) {
    const cleaned = v.replace(/[\s()-]/g, '')
    if (cleaned.replace(/\D/g, '').length >= 7) return `tel:${cleaned}`
  }
  return null
}

export function mapsHref(address: string): string {
  return `https://maps.google.com/?q=${encodeURIComponent(address.trim())}`
}
