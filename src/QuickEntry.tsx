import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { buildCompletion, pruneMentions } from './mentions'
import type { Picked } from './mentions'
import MentionTextarea from './MentionTextarea'
import { takeQuickEntryPrefill } from './quickEntryPrefill'
import { setComposePrefill } from './composePrefill'
import {
  ONBOARDING_EXAMPLES,
  ROLE_LABELS_LOWER,
  SCREEN_TITLES,
  TOAST_COPY,
  TOOLTIPS,
  timeOfDayGreeting,
} from './copy'
import { formatClockTime, triggerHaptic } from './preferences'
import TopBar from './TopBar'
import { completeNote, createNote, deleteNote, describeEvent, eventAt } from './storage'
import type { EventTime, LinkRole } from './storage'
import { parseTimeFromText } from './timeFromText'
import TimeSheet from './TimeSheet'
import { collectAllTags } from './tags'
import { useCards } from './useCards'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import { isVoiceInputSupported, startVoiceDictation } from './voiceInput'
import { Icon } from './Icons'
import './QuickEntry.css'

type Notice =
  | { kind: 'saved'; id: string; text: string; picked: Picked[]; unlinked: boolean }
  | { kind: 'error' }
  | null

const DRAFT_KEY = 'secondbrain:quick-draft'
const clock = (d: Date) => formatClockTime(d.getHours(), d.getMinutes())

function readDraft(): string {
  try {
    return window.localStorage.getItem(DRAFT_KEY) ?? ''
  } catch {
    return ''
  }
}

function writeDraft(value: string) {
  try {
    if (value) window.localStorage.setItem(DRAFT_KEY, value)
    else window.localStorage.removeItem(DRAFT_KEY)
  } catch {
    // в приватном режиме хранилище может быть недоступно
  }
}

const nextRole = (role: LinkRole | null): LinkRole | null =>
  role === 'with' ? 'mentioned' : role === 'mentioned' ? null : 'with'

const roleLabel = (role: LinkRole | null): string => (role ? ROLE_LABELS_LOWER[role] : 'как связан')

export default function QuickEntry() {
  const [initial] = useState<{ text: string; picked: Picked[] }>(() => {
    const card = takeQuickEntryPrefill()
    if (!card) return { text: readDraft(), picked: [] }
    return {
      text: `@${card.name} `,
      picked: [{ cardId: card.id, role: card.kind === 'person' ? 'with' : null }],
    }
  })
  const [text, setText] = useState(initial.text)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<Notice>(null)
  const [picked, setPicked] = useState<Picked[]>(initial.picked)
  const [manualEvent, setManualEvent] = useState<EventTime | null>(null)
  const [timeOpen, setTimeOpen] = useState(false)
  const [dismissedKey, setDismissedKey] = useState<string | null>(null)
  const cards = useCards()
  const { notes: allNotes } = useNotes()
  const allTags = useMemo(() => collectAllTags(allNotes ?? []).map((t) => t.tag), [allNotes])
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const voiceStopRef = useRef<(() => void) | null>(null)
  const [dictating, setDictating] = useState(false)
  const voiceSupported = useMemo(() => isVoiceInputSupported(), [])
  const now = useNow()

  useEffect(() => () => voiceStopRef.current?.(), [])

  // Время из самого текста: «вчера в 14:30», «12 ноября», «прошлым летом»
  const fromText = useMemo(() => parseTimeFromText(text, now), [text, now])
  const fromTextKey = fromText ? `${fromText.from}|${fromText.to}` : null
  const activeFromText = fromText && fromTextKey !== dismissedKey ? fromText : null
  const activeEvent = manualEvent ?? activeFromText

  useEffect(() => {
    writeDraft(text)
  }, [text])

  // Сообщение «Записано» гаснет само
  useEffect(() => {
    if (notice?.kind !== 'saved') return
    const timer = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(timer)
  }, [notice])

  const cardMap = useMemo(() => new Map((cards ?? []).map((c) => [c.id, c])), [cards])
  const activeMentions = useMemo(
    () => pruneMentions(text, picked, cards ?? []),
    [text, picked, cards],
  )

  async function save() {
    const value = text.trim()
    if (!value || saving) return
    setSaving(true)
    const mentions = pruneMentions(text, picked, cards ?? [])
    const chosenEvent = activeEvent
    // Поле очищается сразу: то, что человек успеет набрать дальше, не потеряется
    setText('')
    setPicked([])
    setManualEvent(null)
    setDismissedKey(null)
    try {
      const note = await createNote(value, chosenEvent ?? undefined)
      let unlinked = false
      if (mentions.length > 0) {
        try {
          await completeNote(note.id, buildCompletion([], mentions))
        } catch {
          unlinked = true
        }
      }
      setNotice({ kind: 'saved', id: note.id, text: note.text, picked: mentions, unlinked })
      triggerHaptic('success')
    } catch {
      setText((current) => (current.trim() ? `${value}\n${current}` : value))
      setPicked((current) => [...mentions, ...current])
      setManualEvent(chosenEvent)
      setNotice({ kind: 'error' })
    } finally {
      setSaving(false)
      inputRef.current?.focus()
    }
  }

  // Отмена: запись удаляется, а текст возвращается в поле, чтобы мысль не пропала
  async function undo() {
    if (notice?.kind !== 'saved') return
    const { id, text: savedText, picked: savedPicked } = notice
    await deleteNote(id)
    setText((current) => (current.trim() ? `${savedText}\n${current}` : savedText))
    setPicked((current) => [...savedPicked, ...current])
    setNotice(null)
    inputRef.current?.focus()
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      void save()
    }
  }

  function clearTime() {
    if (manualEvent) {
      setManualEvent(null)
    } else if (fromTextKey) {
      setDismissedKey(fromTextKey)
    }
  }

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

  function clearDraft() {
    setText('')
    setPicked([])
    setManualEvent(null)
    setDismissedKey(null)
    inputRef.current?.focus()
  }

  function expandToFull() {
    setComposePrefill({
      text,
      picked: activeMentions,
      event: activeEvent,
    })
    writeDraft('')
    setText('')
    setPicked([])
    setManualEvent(null)
    setDismissedKey(null)
    window.location.hash = '#/compose'
  }

  return (
    <main className="quick">
      <TopBar title={SCREEN_TITLES.quickEntry} />

      <div className="entry-mode-switch" role="navigation" aria-label="Формат записи">
        <button type="button" className="entry-mode-btn" aria-current="page">
          <strong>
            <Icon name="zap" size={14} /> Быстрая
          </strong>
          <span>Мысль за секунду</span>
        </button>
        <button
          type="button"
          className="entry-mode-btn"
          onClick={expandToFull}
          title={TOOLTIPS.expandFull}
        >
          <strong>
            <Icon name="file-text" size={14} /> Обычная
          </strong>
          <span>Поля, чек-лист, фото</span>
        </button>
      </div>

      <p className="quick-greeting">{timeOfDayGreeting(now, 'entry')}</p>

      <label className="sr-only" htmlFor="quick-text">
        Текст заметки
      </label>
      <MentionTextarea
        id="quick-text"
        inputRef={inputRef}
        cards={cards ?? []}
        tags={allTags}
        value={text}
        onChange={setText}
        onPick={(p) => setPicked((list) => [...list, p])}
        onKeyDown={onKeyDown}
        autoGrow
        placeholder="Запишите мысль… (@ человек, # тег)"
        autoFocus
        inlineAction={
          voiceSupported ? (
            <button
              type="button"
              className={dictating ? 'voice-btn active' : 'voice-btn'}
              aria-pressed={dictating}
              title={dictating ? TOOLTIPS.voiceStop : TOOLTIPS.voiceStart}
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

      {allNotes && allNotes.length === 0 && text === '' && (
        <section className="quick-examples" aria-label="Примеры записей">
          <p className="quick-examples-label">Попробуйте записать как в жизни:</p>
          <div className="quick-examples-list">
            {ONBOARDING_EXAMPLES.map((sample) => (
              <button
                key={sample}
                type="button"
                className="quick-example-btn"
                onClick={() => {
                  setText(sample)
                  inputRef.current?.focus()
                }}
              >
                {sample}
              </button>
            ))}
          </div>
        </section>
      )}

      {activeMentions.length > 0 && (
        <ul className="quick-mentions" aria-label="Привязанные упоминания">
          {activeMentions.map((item, idx) => {
            const existing = 'cardId' in item ? cardMap.get(item.cardId) : undefined
            const label = existing?.name ?? ('newCard' in item ? item.newCard.name : '')
            const kind = existing?.kind ?? ('newCard' in item ? item.newCard.kind : 'person')
            if (!label) return null
            return (
              <li key={idx} className={`quick-mention-chip ${kind}`}>
                <span>{label}</span>
                {kind === 'person' && (
                  <button
                    type="button"
                    className="quick-mention-role"
                    onClick={() =>
                      setPicked((list) =>
                        list.map((entry) =>
                          entry === item ? { ...entry, role: nextRole(entry.role) } : entry,
                        ),
                      )
                    }
                  >
                    {roleLabel(item.role)}
                  </button>
                )}
                <button
                  type="button"
                  className="quick-mention-remove"
                  aria-label={`Убрать упоминание ${label}`}
                  onClick={() => setPicked((list) => list.filter((entry) => entry !== item))}
                >
                  ×
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <div className="quick-meta-row">
        <div className="chip-row">
          <button
            type="button"
            className={activeEvent ? 'chip from-text' : 'chip'}
            onClick={() => setTimeOpen(true)}
            title="Нажмите, чтобы выбрать другое время"
          >
            {manualEvent
              ? describeEvent(manualEvent, now)
              : activeFromText
                ? `Из текста: ${describeEvent(activeFromText, now)}`
                : `Сегодня, ${clock(now)}`}
          </button>
          {activeEvent && (
            <button
              type="button"
              className="chip-clear"
              aria-label="Сбросить выбранное время"
              onClick={clearTime}
            >
              ×
            </button>
          )}
        </div>
        {text.length > 300 && (
          <div className="quick-counter">
            <span>{text.length} зн.</span>
            <button type="button" className="quick-clear-text" onClick={clearDraft}>
              Очистить
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        className="save"
        onClick={() => void save()}
        disabled={!text.trim() || saving}
        title={TOOLTIPS.saveQuick}
      >
        Сохранить
      </button>

      <div className="notice" role="status" aria-live="polite">
        {notice?.kind === 'saved' && (
          <>
            <span>{notice.unlinked ? TOAST_COPY.savedUnlinked : TOAST_COPY.saved}</span>
            <div className="notice-actions">
              <a className="notice-link" href={`#/complete/${encodeURIComponent(notice.id)}`}>
                Дополнить
              </a>
              <button type="button" onClick={() => void undo()}>
                {TOAST_COPY.undo}
              </button>
            </div>
          </>
        )}
        {notice?.kind === 'error' && <span>Не удалось сохранить. Текст остался в поле.</span>}
      </div>

      {timeOpen && (
        <TimeSheet
          event={activeEvent ?? eventAt(now)}
          now={now}
          onSave={(ev) => {
            setManualEvent(ev)
            setTimeOpen(false)
          }}
          onClose={() => setTimeOpen(false)}
        />
      )}
    </main>
  )
}
