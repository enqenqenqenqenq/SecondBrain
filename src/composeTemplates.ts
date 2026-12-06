import type { ChecklistItem, NoteColor, NoteKind, NotePriority, RepeatRule } from './storage'

export interface ComposeTemplate {
  id: string
  label: string
  kind: NoteKind
  title?: string
  text: string
  priority?: NotePriority
  color?: NoteColor | null
  checklist?: string[]
  remindMinutes?: number | null
  builtin?: boolean
}

export interface ComposeDraft {
  kind: NoteKind
  title: string
  text: string
  priority: NotePriority
  color: NoteColor | null
  checklist: ChecklistItem[]
  repeat: RepeatRule | null
  remindMinutes: number | null
}

const TEMPLATES_KEY = 'secondbrain.composeTemplates'
const DRAFT_KEY = 'secondbrain.composeDraft'
const memStore = new Map<string, string>()

function readStorage(key: string): string | null {
  try {
    const ls = globalThis.localStorage
    if (ls && typeof ls.getItem === 'function') return ls.getItem(key)
  } catch {
    // игнорируем ошибки приватного режима
  }
  return memStore.get(key) ?? null
}

function writeStorage(key: string, value: string | null): void {
  if (value === null) memStore.delete(key)
  else memStore.set(key, value)
  try {
    const ls = globalThis.localStorage
    if (ls && typeof ls.setItem === 'function') {
      if (value === null) ls.removeItem(key)
      else ls.setItem(key, value)
    }
  } catch {
    // игнорируем ошибки приватного режима
  }
}

export const BUILTIN_TEMPLATES: ComposeTemplate[] = [
  {
    id: 'tpl:meeting',
    label: 'Встреча',
    kind: 'event',
    title: 'Встреча с ',
    text: 'Повестка:\n- Главная тема\n- Итоги и следующие шаги',
    priority: 'normal',
    color: 'blue',
    remindMinutes: 60,
    builtin: true,
  },
  {
    id: 'tpl:task',
    label: 'Задача',
    kind: 'task',
    title: '',
    text: 'Что нужно сделать:',
    priority: 'high',
    color: 'amber',
    checklist: ['Первый шаг', 'Проверить результат'],
    remindMinutes: 60,
    builtin: true,
  },
  {
    id: 'tpl:agreement',
    label: 'Договорённость',
    kind: 'agreement',
    title: 'Договорились с ',
    text: 'Кто что делает и к какому сроку:',
    priority: 'high',
    color: 'green',
    remindMinutes: 1440,
    builtin: true,
  },
  {
    id: 'tpl:idea',
    label: 'Идея',
    kind: 'note',
    title: 'Идея: ',
    text: 'Суть мысли и почему это полезно:',
    priority: 'normal',
    color: 'violet',
    builtin: true,
  },
]

export function getCustomTemplates(): ComposeTemplate[] {
  const raw = readStorage(TEMPLATES_KEY)
  if (!raw) return []
  try {
    const arr = JSON.parse(raw)
    return Array.isArray(arr)
      ? arr.filter((t): t is ComposeTemplate =>
          Boolean(t && typeof t.id === 'string' && typeof t.label === 'string'),
        )
      : []
  } catch {
    return []
  }
}

export function saveCustomTemplate(
  tpl: Omit<ComposeTemplate, 'id' | 'builtin'>,
): ComposeTemplate[] {
  const created: ComposeTemplate = { ...tpl, id: crypto.randomUUID(), builtin: false }
  const next = [created, ...getCustomTemplates()].slice(0, 12)
  writeStorage(TEMPLATES_KEY, JSON.stringify(next))
  return next
}

export function deleteCustomTemplate(id: string): ComposeTemplate[] {
  const next = getCustomTemplates().filter((t) => t.id !== id)
  writeStorage(TEMPLATES_KEY, JSON.stringify(next))
  return next
}

export function readComposeDraft(): ComposeDraft | null {
  const raw = readStorage(DRAFT_KEY)
  if (!raw) return null
  try {
    const d = JSON.parse(raw) as Partial<ComposeDraft>
    if (!d || typeof d.text !== 'string') return null
    return {
      kind: d.kind === 'event' || d.kind === 'task' || d.kind === 'agreement' ? d.kind : 'note',
      title: typeof d.title === 'string' ? d.title : '',
      text: d.text,
      priority: d.priority === 'low' || d.priority === 'high' ? d.priority : 'normal',
      color:
        d.color === 'blue' ||
        d.color === 'green' ||
        d.color === 'amber' ||
        d.color === 'red' ||
        d.color === 'violet'
          ? d.color
          : null,
      checklist: Array.isArray(d.checklist) ? d.checklist : [],
      repeat:
        d.repeat === 'daily' ||
        d.repeat === 'weekly' ||
        d.repeat === 'monthly' ||
        d.repeat === 'yearly'
          ? d.repeat
          : null,
      remindMinutes: typeof d.remindMinutes === 'number' ? d.remindMinutes : null,
    }
  } catch {
    return null
  }
}

export function writeComposeDraft(draft: ComposeDraft): void {
  if (!draft.title.trim() && !draft.text.trim() && draft.checklist.length === 0) {
    clearComposeDraft()
    return
  }
  writeStorage(DRAFT_KEY, JSON.stringify(draft))
}

export function clearComposeDraft(): void {
  writeStorage(DRAFT_KEY, null)
}
