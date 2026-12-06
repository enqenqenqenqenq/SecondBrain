import type { Clock } from './clock'

export type Precision = 'minute' | 'day' | 'month' | 'season' | 'year' | 'range' | 'span'

export type NoteKind = 'note' | 'event' | 'task' | 'agreement'

export type RepeatRule = 'daily' | 'weekly' | 'monthly' | 'yearly'

export type NotePriority = 'low' | 'normal' | 'high'

export type NoteColor = 'blue' | 'green' | 'amber' | 'red' | 'violet'

export interface ChecklistItem {
  id: string
  text: string
  done: boolean
}

export interface NoteAttachment {
  id: string
  kind: 'image' | 'audio'
  mime: string
  name?: string
  dataUrl: string
  size: number
  durationSec?: number
  createdAt: number
}

// Время события: период от from до to, строки вида 2024-06-01T00:00
export interface EventTime {
  precision: Precision
  from: string
  to: string
}

export interface Note {
  id: string
  text: string
  title?: string
  kind?: NoteKind
  doneAt?: number | null
  checklist?: ChecklistItem[]
  repeat?: RepeatRule | null
  remindMinutes?: number | null
  pinned?: boolean
  priority?: NotePriority
  color?: NoteColor | null
  archivedAt?: number | null
  attachments?: NoteAttachment[]
  event: EventTime
  timeIsAuto: boolean
  reviewedAt: number | null
  tagIds: string[]
  createdAt: number
  updatedAt: number
  rev: number
  clock?: Clock // версии для разбора конфликтов, у старых записей нет
  deviceId: string
  deletedAt: number | null
  conflictOf?: string | null // id записи, копией которой эта запись стала при конфликте
}

export interface NotePatch {
  text?: string
  title?: string
  kind?: NoteKind
  doneAt?: number | null
  checklist?: ChecklistItem[]
  repeat?: RepeatRule | null
  remindMinutes?: number | null
  pinned?: boolean
  priority?: NotePriority
  color?: NoteColor | null
  archivedAt?: number | null
  attachments?: NoteAttachment[]
  event?: EventTime
  tagIds?: string[]
  reviewedAt?: number | null
  conflictOf?: string | null
}

export type CardKind = 'person' | 'place'

// День рождения: год может быть неизвестен
export interface Birthday {
  month: number
  day: number
  year?: number
}

// Строка анкеты: свободная пара, поэтому новые вопросы не меняют схему
export interface Fact {
  label: string
  value: string
}

// Карточка человека или места. Поля birthday и facts только у человека, address только у места
export interface Card {
  id: string
  kind: CardKind
  name: string
  aliases: string[]
  description: string
  birthday: Birthday | null
  facts: Fact[]
  address: string
  pinned?: boolean
  group?: string
  contactGoalDays?: number | null
  giftIdeas?: string[]
  rating?: number | null
  directions?: string
  avatar?: string
  mergedInto: string | null
  createdAt: number
  updatedAt: number
  rev: number
  clock?: Clock
  deviceId: string
  deletedAt: number | null
}

export interface NewCard {
  kind: CardKind
  name: string
  aliases?: string[]
  description?: string
  birthday?: Birthday | null
  facts?: Fact[]
  address?: string
  group?: string
  contactGoalDays?: number | null
  giftIdeas?: string[]
  rating?: number | null
  directions?: string
  avatar?: string
}

export interface CardPatch {
  name?: string
  aliases?: string[]
  description?: string
  birthday?: Birthday | null
  facts?: Fact[]
  address?: string
  pinned?: boolean
  group?: string
  contactGoalDays?: number | null
  giftIdeas?: string[]
  rating?: number | null
  directions?: string
  avatar?: string
}

// with значит «был со мной», mentioned значит «упомянут». Для места роли нет
export type LinkRole = 'with' | 'mentioned'

// Связь записи (позже и задачи) с карточкой
export interface Link {
  id: string
  ownerType: 'note' | 'task'
  ownerId: string
  cardId: string
  role: LinkRole | null
  createdAt: number
  updatedAt: number
  rev: number
  clock?: Clock
  deviceId: string
  deletedAt: number | null
}

export interface ListOptions {
  limit?: number
  offset?: number
}
