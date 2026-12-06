import type { Picked } from './mentions'
import type { EventTime, NoteKind } from './storage'

export interface ComposePrefill {
  text: string
  picked: Picked[]
  event: EventTime | null
  title?: string
  kind?: NoteKind
}

let pendingDraft: ComposePrefill | null = null

export function setComposePrefill(draft: ComposePrefill) {
  pendingDraft = draft
}

export function takeComposePrefill(): ComposePrefill | null {
  const value = pendingDraft
  pendingDraft = null
  return value
}
