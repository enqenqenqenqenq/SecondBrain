import { useEffect, useMemo, useRef, useState } from 'react'
import CardPicker from './CardPicker'
import { takeComposePrefill } from './composePrefill'
import {
  BUILTIN_TEMPLATES,
  clearComposeDraft,
  deleteCustomTemplate,
  getCustomTemplates,
  readComposeDraft,
  saveCustomTemplate,
  writeComposeDraft,
} from './composeTemplates'
import type { ComposeTemplate } from './composeTemplates'
import { ROLE_LABELS_LOWER } from './copy'
import FormatToolbar from './FormatToolbar'
import { buildCompletion, pruneMentions } from './mentions'
import type { Picked } from './mentions'
import MentionTextarea from './MentionTextarea'
import NoteMediaSection from './NoteMediaSection'
import { isApproximate } from './noteFormat'
import { NOTE_KIND_LABELS } from './planning'
import { triggerHaptic } from './preferences'
import { REMIND_OPTIONS, REPEAT_LABELS } from './reminders'
import { isVoiceInputSupported, startVoiceDictation } from './voiceInput'
import { completeNote, createNote, dayEvent, describeEvent, eventAt } from './storage'
import type {
  ChecklistItem,
  EventTime,
  LinkRole,
  NoteAttachment,
  NoteColor,
  NoteKind,
  NotePriority,
  RepeatRule,
} from './storage'
import { NOTE_COLOR_OPTIONS, NOTE_PRIORITY_LABELS } from './textLinks'
import { parseTimeFromText } from './timeFromText'
import TimeSheet from './TimeSheet'
import TopBar from './TopBar'
import { collectAllTags, extractTags } from './tags'
import { useCards } from './useCards'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import { Icon } from './Icons'
import './QuickEntry.css'
import './NoteCard.css'
import './Complete.css'
import './FullEntry.css'

const KINDS: NoteKind[] = ['note', 'event', 'task', 'agreement']

const nextRole = (role: LinkRole | null): LinkRole | null =>
  role === 'with' ? 'mentioned' : role === 'mentioned' ? null : 'with'

export default function FullEntry({ initialKind }: { initialKind?: NoteKind } = {}) {
  const [initial] = useState(() => takeComposePrefill())
  const [savedDraft] = useState(() => (initial ? null : readComposeDraft()))
  const [kind, setKind] = useState<NoteKind>(
    initial?.kind ?? initialKind ?? savedDraft?.kind ?? 'note',
  )
  const [title, setTitle] = useState(initial?.title ?? savedDraft?.title ?? '')
  const [text, setText] = useState(initial?.text ?? savedDraft?.text ?? '')
  const [picked, setPicked] = useState<Picked[]>(initial?.picked ?? [])
  const [manualEvent, setManualEvent] = useState<EventTime | null>(initial?.event ?? null)
  const [dismissedKey, setDismissedKey] = useState<string | null>(null)
  const [timeOpen, setTimeOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [checklist, setChecklist] = useState<ChecklistItem[]>(savedDraft?.checklist ?? [])
  const [attachments, setAttachments] = useState<NoteAttachment[]>([])
  const [newCheckText, setNewCheckText] = useState('')
  const [repeat, setRepeat] = useState<RepeatRule | null>(savedDraft?.repeat ?? null)
  const [remindMinutes, setRemindMinutes] = useState<number | null>(
    savedDraft?.remindMinutes ?? null,
  )
  const [priority, setPriority] = useState<NotePriority>(savedDraft?.priority ?? 'normal')
  const [color, setColor] = useState<NoteColor | null>(savedDraft?.color ?? null)
  const [customTemplates, setCustomTemplates] = useState<ComposeTemplate[]>(getCustomTemplates)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    writeComposeDraft({
      kind,
      title,
      text,
      priority,
      color,
      checklist,
      repeat,
      remindMinutes,
    })
  }, [kind, title, text, priority, color, checklist, repeat, remindMinutes])

  function applyTemplate(tpl: ComposeTemplate) {
    setKind(tpl.kind)
    setTitle(tpl.title ?? '')
    setText(tpl.text)
    if (tpl.priority) setPriority(tpl.priority)
    if (tpl.color !== undefined) setColor(tpl.color)
    if (tpl.remindMinutes !== undefined) setRemindMinutes(tpl.remindMinutes)
    if (tpl.checklist) {
      setChecklist(
        tpl.checklist.map((item) => ({ id: crypto.randomUUID(), text: item, done: false })),
      )
    }
  }

  function saveCurrentAsTemplate() {
    const cleanText = text.trim() || title.trim()
    if (!cleanText) return
    const label = (title.trim() || cleanText).slice(0, 26)
    setCustomTemplates(
      saveCustomTemplate({
        label,
        kind,
        title: title.trim() || undefined,
        text: cleanText,
        priority,
        color,
        checklist: checklist.map((c) => c.text),
        remindMinutes,
      }),
    )
  }

  function resetDraft() {
    clearComposeDraft()
    setKind('note')
    setTitle('')
    setText('')
    setPriority('normal')
    setColor(null)
    setChecklist([])
    setRepeat(null)
    setRemindMinutes(null)
    setManualEvent(null)
  }

  const cards = useCards()
  const { notes: allNotes } = useNotes()
  const allTags = useMemo(() => collectAllTags(allNotes ?? []).map((t) => t.tag), [allNotes])
  const detectedTags = useMemo(() => extractTags(text), [text])
  const now = useNow()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const voiceStopRef = useRef<(() => void) | null>(null)
  const [dictating, setDictating] = useState(false)
  const voiceSupported = useMemo(() => isVoiceInputSupported(), [])

  useEffect(() => () => voiceStopRef.current?.(), [])

  function toggleVoice() {
    if (dictating) {
      voiceStopRef.current?.()
      voiceStopRef.current = null
      setDictating(false)
      return
    }
    setDictating(true)
    voiceStopRef.current = startVoiceDictation({
      onResult: (chunk) =>
        setText((prev) => `${prev}${prev === '' || /\s$/.test(prev) ? '' : ' '}${chunk}`),
      onEnd: () => {
        voiceStopRef.current = null
        setDictating(false)
      },
    })
  }

  const fromText = useMemo(() => parseTimeFromText(text, now), [text, now])
  const fromTextKey = fromText ? `${fromText.from}|${fromText.to}` : null
  const activeFromText = fromText && fromTextKey !== dismissedKey ? fromText : null
  const activeEvent = manualEvent ?? activeFromText ?? eventAt(now)
  const isCustomTime = manualEvent !== null || activeFromText !== null

  const cardMap = useMemo(() => new Map((cards ?? []).map((c) => [c.id, c])), [cards])
  const activeMentions = useMemo(
    () => pruneMentions(text, picked, cards ?? []),
    [text, picked, cards],
  )
  // Отдельная привязка из CardPicker хранится в picked, даже если в тексте нет @Имя:
  // оставляем и активные @-упоминания, и карточки, добавленные вручную кнопкой «+ Связать».
  const [explicitPicked, setExplicitPicked] = useState<Picked[]>([])
  const allLinked = useMemo(() => {
    const result: Picked[] = [...activeMentions]
    for (const item of explicitPicked) {
      if ('cardId' in item && result.some((r) => 'cardId' in r && r.cardId === item.cardId)) {
        continue
      }
      result.push(item)
    }
    return result
  }, [activeMentions, explicitPicked])

  const linkedIds = useMemo(
    () =>
      new Set(
        allLinked
          .filter((i): i is Extract<Picked, { cardId: string }> => 'cardId' in i)
          .map((i) => i.cardId),
      ),
    [allLinked],
  )
  const freeCards = useMemo(
    () => (cards ?? []).filter((c) => !linkedIds.has(c.id)),
    [cards, linkedIds],
  )

  function addChecklistItem() {
    const clean = newCheckText.trim()
    if (!clean) return
    setChecklist((list) => [...list, { id: crypto.randomUUID(), text: clean, done: false }])
    setNewCheckText('')
  }

  function shiftDay(offset: number) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
    setManualEvent(dayEvent(d.getFullYear(), d.getMonth() + 1, d.getDate()))
  }

  async function save() {
    const cleanBody = text.trim() || title.trim()
    if (!cleanBody || saving) return
    setSaving(true)
    setError(false)
    try {
      const note = await createNote(cleanBody, isCustomTime ? activeEvent : undefined, {
        title: title.trim() || undefined,
        kind,
        priority,
        color,
        checklist: checklist.filter((i) => i.text.trim() !== ''),
        attachments,
        repeat,
        remindMinutes,
        markReviewed: true,
      })
      if (allLinked.length > 0) {
        await completeNote(note.id, buildCompletion([], allLinked))
      }
      clearComposeDraft()
      triggerHaptic('success')
      window.location.hash = '#/feed'
    } catch {
      setError(true)
      setSaving(false)
    }
  }

  return (
    <main className="full-entry">
      <TopBar
        title="Обычная запись"
        left={
          <a className="back" href="#/feed">
            ‹ Лента
          </a>
        }
      />

      <div className="entry-mode-switch" role="navigation" aria-label="Формат записи">
        <a className="entry-mode-btn" href="#/">
          <strong>
            <Icon name="zap" size={14} /> Быстрая
          </strong>
          <span>Мысль за секунду</span>
        </a>
        <button type="button" className="entry-mode-btn" aria-current="page">
          <strong>
            <Icon name="file-text" size={14} /> Обычная
          </strong>
          <span>Поля, чек-лист, фото</span>
        </button>
      </div>

      <div className="full-templates" role="group" aria-label="Шаблоны записи">
        {[...BUILTIN_TEMPLATES, ...customTemplates].map((tpl) => (
          <span key={tpl.id} className="full-tpl-group">
            <button type="button" className="full-tpl-btn" onClick={() => applyTemplate(tpl)}>
              {tpl.label}
            </button>
            {!tpl.builtin && (
              <button
                type="button"
                className="full-tpl-del"
                aria-label={`Удалить шаблон ${tpl.label}`}
                onClick={() => setCustomTemplates(deleteCustomTemplate(tpl.id))}
              >
                ×
              </button>
            )}
          </span>
        ))}
        {(text.trim() || title.trim()) && (
          <>
            <button type="button" className="full-tpl-save" onClick={saveCurrentAsTemplate}>
              + Шаблон
            </button>
            <button type="button" className="full-tpl-save" onClick={resetDraft}>
              Очистить
            </button>
          </>
        )}
      </div>

      <div className="full-kinds" role="group" aria-label="Тип записи">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            className="full-kind-btn"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            {NOTE_KIND_LABELS[k]}
          </button>
        ))}
      </div>

      <label className="full-field">
        <span className="field-title">Заголовок (необязательно)</span>
        <input
          type="text"
          className="full-title-input"
          placeholder={
            kind === 'task'
              ? 'Например: Подготовить документы'
              : kind === 'agreement'
                ? 'Например: Договорились созвониться в четверг'
                : 'Короткое название для ленты и календаря'
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>

      <div className="full-field">
        <label className="field-title" htmlFor="full-text">
          Подробности
        </label>
        <FormatToolbar textareaRef={inputRef} value={text} onChange={setText} />
        <MentionTextarea
          id="full-text"
          inputRef={inputRef}
          cards={cards ?? []}
          tags={allTags}
          value={text}
          onChange={setText}
          onPick={(p) => setPicked((list) => [...list, p])}
          autoGrow
          placeholder="Опишите детали… Можно упомянуть человека через @, добавить #тег или указать дату словами"
          inlineAction={
            voiceSupported ? (
              <button
                type="button"
                className={dictating ? 'voice-btn active' : 'voice-btn'}
                aria-pressed={dictating}
                onMouseDown={(e) => e.preventDefault()}
                onClick={toggleVoice}
              >
                {dictating ? (
                  <>
                    <Icon name="stop" size={14} /> Стоп
                  </>
                ) : (
                  <>
                    <Icon name="mic" size={14} /> Голос
                  </>
                )}
              </button>
            ) : undefined
          }
        />
      </div>

      {(detectedTags.length > 0 || allTags.length > 0) && (
        <section className="full-section" aria-label="Теги">
          <span className="field-title">Теги</span>
          <div className="full-tags-row">
            {detectedTags.map((tag) => (
              <span key={tag} className="full-tag-chip active">
                #{tag}
              </span>
            ))}
            {allTags
              .filter((t) => !detectedTags.includes(t))
              .slice(0, 6)
              .map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="full-tag-chip"
                  onClick={() =>
                    setText(
                      (prev) => `${prev}${prev === '' || /\s$/.test(prev) ? '' : ' '}#${tag} `,
                    )
                  }
                >
                  +#{tag}
                </button>
              ))}
          </div>
        </section>
      )}

      <section className="full-section" aria-label="Дата, время или промежуток">
        <span className="field-title">Когда</span>
        <div className="full-time-presets">
          <button type="button" className="chip" onClick={() => shiftDay(0)}>
            Сегодня
          </button>
          <button type="button" className="chip" onClick={() => shiftDay(1)}>
            Завтра
          </button>
          <button type="button" className="chip" onClick={() => shiftDay(7)}>
            Через неделю
          </button>
          <button
            type="button"
            className={isCustomTime ? 'chip from-text' : 'chip'}
            onClick={() => setTimeOpen(true)}
          >
            Промежуток / выбрать…
          </button>
        </div>
        <div className="full-time-current">
          <span className={isApproximate({ event: activeEvent } as never) ? 'when approx' : 'when'}>
            {describeEvent(activeEvent, now)}
          </span>
          {isCustomTime && (
            <button
              type="button"
              className="chip-clear"
              aria-label="Сбросить выбранное время"
              onClick={() => {
                setManualEvent(null)
                if (fromTextKey) setDismissedKey(fromTextKey)
              }}
            >
              ×
            </button>
          )}
        </div>
        <div className="full-schedule-row">
          <label className="full-select-label">
            <span>Напоминание</span>
            <select
              value={remindMinutes === null ? '' : String(remindMinutes)}
              onChange={(e) =>
                setRemindMinutes(e.target.value === '' ? null : Number(e.target.value))
              }
            >
              {REMIND_OPTIONS.map((opt) => (
                <option key={String(opt.value)} value={opt.value === null ? '' : String(opt.value)}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="full-select-label">
            <span>Повтор</span>
            <select
              value={repeat ?? ''}
              onChange={(e) => setRepeat((e.target.value || null) as RepeatRule | null)}
            >
              <option value="">Не повторять</option>
              {(Object.keys(REPEAT_LABELS) as RepeatRule[]).map((rule) => (
                <option key={rule} value={rule}>
                  {REPEAT_LABELS[rule]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="full-priority-row">
          <div className="full-priority-group" role="group" aria-label="Приоритет">
            {(['normal', 'high', 'low'] as const).map((p) => (
              <button
                key={p}
                type="button"
                className="full-tag-chip"
                aria-pressed={priority === p}
                onClick={() => setPriority(p)}
              >
                {NOTE_PRIORITY_LABELS[p]}
              </button>
            ))}
          </div>
          <div className="full-color-dots" role="group" aria-label="Цветная метка">
            {NOTE_COLOR_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className="full-color-dot"
                aria-label={opt.label}
                aria-pressed={color === opt.value}
                style={{ backgroundColor: opt.hex }}
                onClick={() => setColor(color === opt.value ? null : opt.value)}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="full-section" aria-label="Чек-лист">
        <span className="field-title">Чек-лист</span>
        {checklist.length > 0 && (
          <ul className="full-checklist">
            {checklist.map((item) => (
              <li key={item.id} className="full-check-row">
                <input
                  type="checkbox"
                  checked={item.done}
                  aria-label={`Отметить: ${item.text}`}
                  onChange={() =>
                    setChecklist((list) =>
                      list.map((entry) =>
                        entry.id === item.id ? { ...entry, done: !entry.done } : entry,
                      ),
                    )
                  }
                />
                <input
                  type="text"
                  className={item.done ? 'full-check-text done' : 'full-check-text'}
                  value={item.text}
                  onChange={(e) =>
                    setChecklist((list) =>
                      list.map((entry) =>
                        entry.id === item.id ? { ...entry, text: e.target.value } : entry,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  className="full-check-del"
                  aria-label={`Удалить пункт ${item.text}`}
                  onClick={() => setChecklist((list) => list.filter((e) => e.id !== item.id))}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="full-check-add">
          <input
            type="text"
            className="full-check-input"
            placeholder="Добавить пункт списка…"
            value={newCheckText}
            onChange={(e) => setNewCheckText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addChecklistItem()
              }
            }}
          />
          <button
            type="button"
            className="chip"
            disabled={!newCheckText.trim()}
            onClick={addChecklistItem}
          >
            + Пункт
          </button>
        </div>
      </section>

      <section className="full-section" aria-label="Люди и места">
        <span className="field-title">Люди и места</span>
        <ul className="link-chips">
          {allLinked.map((item, idx) => {
            const existing = 'cardId' in item ? cardMap.get(item.cardId) : undefined
            const name = existing?.name ?? ('newCard' in item ? item.newCard.name : '')
            const itemKind = existing?.kind ?? ('newCard' in item ? item.newCard.kind : 'person')
            if (!name) return null
            const isExplicit = explicitPicked.includes(item)
            return (
              <li key={idx} className={`link-chip ${itemKind}`}>
                <span className="link-chip-name">{name}</span>
                {itemKind === 'person' && (
                  <button
                    type="button"
                    className="link-chip-role"
                    onClick={() => {
                      const setter = isExplicit ? setExplicitPicked : setPicked
                      setter((list) =>
                        list.map((e) => (e === item ? { ...e, role: nextRole(e.role) } : e)),
                      )
                    }}
                  >
                    {item.role ? ROLE_LABELS_LOWER[item.role] : 'как связан'}
                  </button>
                )}
                <button
                  type="button"
                  className="link-chip-remove"
                  aria-label={`Убрать: ${name}`}
                  onClick={() => {
                    const setter = isExplicit ? setExplicitPicked : setPicked
                    setter((list) => list.filter((e) => e !== item))
                  }}
                >
                  ×
                </button>
              </li>
            )
          })}
          <li>
            <button type="button" className="link-chip add" onClick={() => setPickerOpen(true)}>
              + Добавить человека или место
            </button>
          </li>
        </ul>
      </section>

      <section className="full-section" aria-label="Вложения">
        <span className="field-title">Фото и аудио</span>
        <NoteMediaSection attachments={attachments} onChange={setAttachments} compact />
      </section>

      {error && <p className="empty">Не удалось сохранить запись. Текст остался на экране.</p>}

      <button
        type="button"
        className="save full-save"
        disabled={(!text.trim() && !title.trim()) || saving}
        onClick={() => void save()}
      >
        {saving ? 'Сохраняем…' : 'Сохранить запись'}
      </button>

      {timeOpen && (
        <TimeSheet
          event={activeEvent}
          now={now}
          onSave={(ev) => {
            setManualEvent(ev)
            setTimeOpen(false)
          }}
          onClose={() => setTimeOpen(false)}
        />
      )}

      {pickerOpen && (
        <CardPicker
          cards={freeCards}
          onPick={(p) => {
            setExplicitPicked((list) => [...list, p])
            setPickerOpen(false)
          }}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </main>
  )
}
