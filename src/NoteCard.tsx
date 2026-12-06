import { useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import CardPicker from './CardPicker'
import type { Picked } from './CardPicker'
import { calendarDateKey } from './calendarLogic'
import { ROLE_LABELS_LOWER } from './copy'
import { combineConflictTexts, diffWords } from './diffWords'
import { openFeedWithTag } from './feedFilters'
import { buildCompletion, pruneMentions, splitMentions } from './mentions'
import type { Picked as MentionPicked } from './mentions'
import MentionTextarea from './MentionTextarea'
import { isApproximate } from './noteFormat'
import { isNoteDone, isOverdueTask, isTaskLike, NOTE_KIND_LABELS, postponeEvent } from './planning'
import {
  completeNote,
  createCard,
  createNote,
  describeEvent,
  eventAt,
  linkNote,
  markReviewed,
  mergeConflictNotes,
  resolveConflict,
  toggleChecklistItem,
  toggleNoteDone,
  unmarkReviewed,
  updateNote,
  watchCardsOfNote,
  watchConflictCopies,
  watchNote,
} from './storage'
import type {
  CardOfNote,
  ConflictChoice,
  EventTime,
  Note,
  NoteColor,
  NoteKind,
  NotePriority,
} from './storage'
import { collectAllTags, noteTags } from './tags'
import { NOTE_COLOR_OPTIONS, NOTE_PRIORITY_LABELS, splitTextUrls } from './textLinks'
import TimeSheet from './TimeSheet'
import { useCards } from './useCards'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import './NoteCard.css'

// Полный текст для сравнения версий без обрезки
function DiffText({ text, other }: { text: string; other: string }) {
  return (
    <>
      {diffWords(text, other).map((part, i) =>
        part.changed ? (
          <mark key={i} className="conflict-diff">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </>
  )
}

// Назад в то место, откуда пришли, а если пришли по прямой ссылке, то в ленту
function goBack(e: MouseEvent<HTMLAnchorElement>) {
  if (window.history.length > 1) {
    e.preventDefault()
    window.history.back()
  }
}

export default function NoteCard({ id, onDelete }: { id: string; onDelete: (id: string) => void }) {
  // null: ещё читаем, undefined: такой записи нет
  const [note, setNote] = useState<Note | undefined | null>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [draftTitle, setDraftTitle] = useState('')
  const [draftKind, setDraftKind] = useState<NoteKind>('note')
  const [error, setError] = useState(false)
  const [timeOpen, setTimeOpen] = useState(false)
  const [markError, setMarkError] = useState(false)
  const [linked, setLinked] = useState<CardOfNote[]>([])
  const [mentions, setMentions] = useState<MentionPicked[]>([])
  // Если запись это копия при конфликте, здесь запись, из которой она получилась. И копии этой записи.
  const [original, setOriginal] = useState<Note | undefined>(undefined)
  const [copies, setCopies] = useState<Note[]>([])
  const [mergingConflict, setMergingConflict] = useState(false)
  const [mergedDraft, setMergedDraft] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [subtaskDraft, setSubtaskDraft] = useState('')
  const [duplicating, setDuplicating] = useState(false)
  const cards = useCards()
  const { notes: allNotes } = useNotes()
  const allTags = useMemo(() => collectAllTags(allNotes ?? []).map((t) => t.tag), [allNotes])
  const dialogRef = useRef<HTMLDialogElement>(null)
  const now = useNow()

  useEffect(() => watchNote(id, setNote, () => setNote(undefined)), [id])
  useEffect(() => watchCardsOfNote(id, setLinked), [id])
  useEffect(() => watchConflictCopies(id, setCopies), [id])
  const conflictOf = note?.conflictOf ?? null
  useEffect(() => {
    if (!conflictOf) return
    return watchNote(conflictOf, setOriginal)
  }, [conflictOf])

  if (note === null) return null

  const back = (
    <a className="back" href="#/feed" onClick={goBack}>
      ‹ Лента
    </a>
  )

  if (note === undefined) {
    return (
      <main className="card">
        {back}
        <p className="empty">Запись не найдена</p>
      </main>
    )
  }

  async function resolve(choice: ConflictChoice) {
    try {
      const { keptId } = await resolveConflict(id, choice)
      // Если эта копия убрана, переходим на оставшуюся запись
      if (keptId !== id) window.location.hash = `#/note/${encodeURIComponent(keptId)}`
    } catch {
      setError(true)
    }
  }

  async function submitConflictMerge() {
    if (!mergedDraft.trim()) return
    try {
      const { keptId } = await mergeConflictNotes(id, mergedDraft)
      setMergingConflict(false)
      if (keptId !== id) window.location.hash = `#/note/${encodeURIComponent(keptId)}`
    } catch {
      setError(true)
    }
  }

  async function quickPick(picked: Picked) {
    setPickerOpen(false)
    try {
      if ('cardId' in picked) {
        await linkNote(id, picked.cardId, picked.role)
      } else {
        const created = await createCard(picked.newCard)
        await linkNote(id, created.id, picked.role)
      }
    } catch {
      setError(true)
    }
  }

  async function copyNoteText(value: string) {
    try {
      await navigator.clipboard?.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // буфер обмена может быть недоступен в незащищённом контексте
    }
  }

  async function shareNoteText(value: string) {
    try {
      await navigator.share?.({ text: value })
    } catch {
      // пользователь отменил меню «Поделиться»
    }
  }

  async function duplicateCurrentNote(current: Note) {
    if (duplicating) return
    setDuplicating(true)
    try {
      const copy = await createNote(current.text, current.event, {
        title: current.title ? `${current.title} (копия)` : undefined,
        kind: current.kind,
        checklist: current.checklist?.map((c) => ({ ...c, id: crypto.randomUUID(), done: false })),
        repeat: current.repeat ?? null,
        remindMinutes: current.remindMinutes ?? null,
        priority: current.priority,
        color: current.color ?? null,
        markReviewed: current.reviewedAt !== null,
      })
      for (const entry of linked) {
        await linkNote(copy.id, entry.card.id, entry.role)
      }
      window.location.hash = `#/note/${encodeURIComponent(copy.id)}`
    } catch {
      setError(true)
    } finally {
      setDuplicating(false)
    }
  }

  async function addSubtask(current: Note) {
    const clean = subtaskDraft.trim()
    if (!clean) return
    const next = [
      ...(current.checklist ?? []),
      { id: crypto.randomUUID(), text: clean, done: false },
    ]
    setSubtaskDraft('')
    try {
      await updateNote(current.id, { checklist: next })
    } catch {
      setError(true)
    }
  }

  function startEdit(current: Note) {
    setDraft(current.text)
    setDraftTitle(current.title ?? '')
    setDraftKind(current.kind ?? 'note')
    setMentions([])
    setError(false)
    setEditing(true)
  }

  // Отметка «дополнено» ставится и снимается сразу
  async function toggleReviewed(current: Note) {
    try {
      if (current.reviewedAt === null) await markReviewed(id)
      else await unmarkReviewed(id)
      setMarkError(false)
    } catch {
      setMarkError(true)
    }
  }

  async function saveEdit(current: Note) {
    const value = draft.trim()
    if (!value) return
    const nextTitle = draftTitle.trim()
    const currentKind = current.kind ?? 'note'
    // Упоминания, которые из текста стёрли, не привязываем
    const picked = pruneMentions(draft, mentions, cards ?? [])
    if (
      value === current.text &&
      nextTitle === (current.title ?? '') &&
      draftKind === currentKind &&
      picked.length === 0
    ) {
      setEditing(false)
      return
    }
    try {
      await updateNote(id, {
        text: value,
        title: nextTitle,
        kind: draftKind,
      })
      if (picked.length > 0) {
        const base = linked.map((l) => ({ cardId: l.card.id, role: l.role }))
        await completeNote(id, { text: value, ...buildCompletion(base, picked) })
      }
      setEditing(false)
    } catch {
      setError(true)
    }
  }

  // Время меняется отдельным окном и сохраняется сразу, текст правится отдельно
  async function saveTime(event: EventTime) {
    setTimeOpen(false)
    try {
      await updateNote(id, { event })
      setError(false)
    } catch {
      setError(true)
    }
  }

  if (editing) {
    return (
      <main className="card">
        <div className="bar">
          <button type="button" className="link-button" onClick={() => setEditing(false)}>
            Отмена
          </button>
          <h1>Правка</h1>
          <button
            type="button"
            className="link-button strong"
            disabled={!draft.trim()}
            onClick={() => void saveEdit(note)}
          >
            Готово
          </button>
        </div>
        <div className="note-edit-meta">
          <div className="note-edit-kinds" role="group" aria-label="Тип записи">
            {(['note', 'event', 'task', 'agreement'] as const).map((k) => (
              <button
                key={k}
                type="button"
                className="note-tool"
                aria-pressed={draftKind === k}
                onClick={() => setDraftKind(k)}
              >
                {NOTE_KIND_LABELS[k]}
              </button>
            ))}
          </div>
          <input
            type="text"
            className="note-edit-title"
            placeholder="Заголовок (необязательно)"
            aria-label="Заголовок"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
          />
        </div>
        <label className="sr-only" htmlFor="note-draft">
          Текст записи
        </label>
        <MentionTextarea
          id="note-draft"
          cards={cards ?? []}
          tags={allTags}
          value={draft}
          onChange={setDraft}
          onPick={(p) => setMentions((list) => [...list, p])}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditing(false)
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              void saveEdit(note)
            }
          }}
          autoFocus
        />
        {error && <p className="empty">Не удалось сохранить. Текст остался в поле.</p>}
      </main>
    )
  }

  return (
    <main className="card">
      {back}
      <h1>Запись</h1>
      {note.conflictOf && (
        <section className="conflict" aria-labelledby="conflict-title">
          <h2 id="conflict-title">Копия при конфликте</h2>
          <p>Запись изменили на двух устройствах. Отличия подсвечены, ничего не потеряно.</p>
          {original && (
            <div className="conflict-compare">
              <div>
                <p className="conflict-label">Эта версия:</p>
                <div className="conflict-quote">
                  <DiffText text={note.text} other={original.text} />
                </div>
              </div>
              <div>
                <p className="conflict-label">Другая версия:</p>
                <a className="conflict-quote" href={`#/note/${encodeURIComponent(original.id)}`}>
                  <DiffText text={original.text} other={note.text} />
                </a>
              </div>
            </div>
          )}
          {mergingConflict ? (
            <div className="conflict-merge-box">
              <textarea
                className="conflict-merge-input"
                rows={4}
                aria-label="Итоговый текст"
                value={mergedDraft}
                onChange={(e) => setMergedDraft(e.target.value)}
              />
              <div className="conflict-actions">
                <button
                  type="button"
                  disabled={!mergedDraft.trim()}
                  onClick={() => void submitConflictMerge()}
                >
                  Сохранить объединённую
                </button>
                <button type="button" onClick={() => setMergingConflict(false)}>
                  Отмена
                </button>
              </div>
            </div>
          ) : (
            <div className="conflict-actions">
              <button type="button" onClick={() => void resolve('copy')}>
                Оставить эту
              </button>
              {original && (
                <button type="button" onClick={() => void resolve('original')}>
                  Оставить другую
                </button>
              )}
              <button type="button" onClick={() => void resolve('both')}>
                Оставить обе
              </button>
              {original && (
                <button
                  type="button"
                  onClick={() => {
                    setMergedDraft(combineConflictTexts(original.text, note.text))
                    setMergingConflict(true)
                  }}
                >
                  Объединить в одну
                </button>
              )}
            </div>
          )}
        </section>
      )}
      {copies.length > 0 && (
        <section className="conflict" aria-labelledby="copies-title">
          <h2 id="copies-title">Есть копия при конфликте</h2>
          <p>Запись изменили на двух устройствах. Нажмите на копию для сравнения и объединения.</p>
          {copies.map((copy) => (
            <a
              key={copy.id}
              className="conflict-quote"
              href={`#/note/${encodeURIComponent(copy.id)}`}
            >
              <DiffText text={copy.text} other={note.text} />
            </a>
          ))}
        </section>
      )}
      {note.kind && note.kind !== 'note' && (
        <span className="note-kind-badge">{NOTE_KIND_LABELS[note.kind]}</span>
      )}
      {note.title && <h2 className="note-heading">{note.title}</h2>}
      <p className={isNoteDone(note) ? 'card-text is-done' : 'card-text'}>
        {splitMentions(
          note.text,
          linked.map((l) => ({ id: l.card.id, name: l.card.name })),
        ).map((part, i) =>
          part.cardId ? (
            <a key={i} className="mention" href={`#/card/${encodeURIComponent(part.cardId)}`}>
              {part.text}
            </a>
          ) : (
            splitTextUrls(part.text).map((seg, j) =>
              seg.href ? (
                <a
                  key={`${i}-${j}`}
                  className="note-inline-link"
                  href={seg.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {seg.text}
                </a>
              ) : (
                seg.text
              ),
            )
          ),
        )}
      </p>

      {isTaskLike(note) && (
        <div className="note-task-bar">
          <button
            type="button"
            className={isNoteDone(note) ? 'note-tool active' : 'note-tool'}
            onClick={() => void toggleNoteDone(note.id)}
          >
            {isNoteDone(note) ? '✓ Выполнено' : 'Отметить выполненной'}
          </button>
          {isOverdueTask(note, now) && (
            <>
              <button
                type="button"
                className="note-tool"
                onClick={() => void saveTime(postponeEvent(note.event, 'today', now))}
              >
                На сегодня
              </button>
              <button
                type="button"
                className="note-tool"
                onClick={() => void saveTime(postponeEvent(note.event, 'tomorrow', now))}
              >
                На завтра
              </button>
              <button
                type="button"
                className="note-tool"
                onClick={() => void saveTime(postponeEvent(note.event, 'nextWeek', now))}
              >
                +7 дней
              </button>
            </>
          )}
        </div>
      )}

      {(isTaskLike(note) || (note.checklist && note.checklist.length > 0)) && (
        <section className="note-checklist" aria-label="Подзадачи">
          {note.checklist && note.checklist.length > 0 && (
            <>
              <p className="hint">
                Подзадачи: {note.checklist.filter((c) => c.done).length} из {note.checklist.length}
              </p>
              <div className="check-progress" aria-hidden="true">
                <div
                  className="check-progress-fill"
                  style={{
                    width: `${Math.round((note.checklist.filter((c) => c.done).length / note.checklist.length) * 100)}%`,
                  }}
                />
              </div>
              <ul>
                {note.checklist.map((item) => (
                  <li key={item.id}>
                    <label className={item.done ? 'note-check-item done' : 'note-check-item'}>
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() => void toggleChecklistItem(note.id, item.id)}
                      />
                      <span>{item.text}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
          <form
            className="note-subtask-form"
            onSubmit={(e) => {
              e.preventDefault()
              void addSubtask(note)
            }}
          >
            <input
              type="text"
              className="note-subtask-input"
              placeholder="Добавить подзадачу…"
              value={subtaskDraft}
              onChange={(e) => setSubtaskDraft(e.target.value)}
            />
            <button type="submit" className="note-tool" disabled={!subtaskDraft.trim()}>
              + Шаг
            </button>
          </form>
        </section>
      )}

      <div className="note-priority-bar">
        <select
          className="note-tool-select"
          aria-label="Приоритет записи"
          value={note.priority ?? 'normal'}
          onChange={(e) => void updateNote(note.id, { priority: e.target.value as NotePriority })}
        >
          {(['normal', 'high', 'low'] as const).map((p) => (
            <option key={p} value={p}>
              Приоритет: {NOTE_PRIORITY_LABELS[p]}
            </option>
          ))}
        </select>
        <div className="note-color-dots" role="group" aria-label="Цветная метка">
          {NOTE_COLOR_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className="note-color-dot"
              aria-label={opt.label}
              aria-pressed={note.color === opt.value}
              style={{ backgroundColor: opt.hex }}
              onClick={() =>
                void updateNote(note.id, {
                  color: note.color === opt.value ? null : (opt.value as NoteColor),
                })
              }
            />
          ))}
        </div>
      </div>

      <div className="note-tools">
        <button
          type="button"
          className={note.pinned ? 'note-tool active' : 'note-tool'}
          onClick={() => void updateNote(note.id, { pinned: !note.pinned })}
        >
          {note.pinned ? '📌 Закреплено' : '📌 Закрепить'}
        </button>
        <button
          type="button"
          className="note-tool"
          disabled={duplicating}
          onClick={() => void duplicateCurrentNote(note)}
        >
          Дублировать
        </button>
        <button type="button" className="note-tool" onClick={() => void copyNoteText(note.text)}>
          {copied ? 'Скопировано ✓' : 'Скопировать'}
        </button>
        <a className="note-tool" href={`#/calendar/${calendarDateKey(note.event)}`}>
          В календаре
        </a>
        {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
          <button type="button" className="note-tool" onClick={() => void shareNoteText(note.text)}>
            Поделиться
          </button>
        )}
      </div>

      <span className={isApproximate(note) ? 'when approx' : 'when'}>
        {describeEvent(note.event, now)}
      </span>
      <p className="hint">
        {note.timeIsAuto && 'Время поставлено само. '}
        <button type="button" className="inline-link" onClick={() => setTimeOpen(true)}>
          Уточнить
        </button>
      </p>
      {error && <p className="empty">Не удалось сохранить время</p>}

      {noteTags(note).length > 0 && (
        <div className="note-tags-row" aria-label="Теги">
          {noteTags(note).map((tag) => (
            <button
              key={tag}
              type="button"
              className="note-tag-chip"
              onClick={() => openFeedWithTag(tag)}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      <ul className="link-chips card-links" aria-label="Люди и места">
        {linked.map(({ card, role }) => (
          <li key={card.id}>
            <a className="link-chip" href={`#/card/${encodeURIComponent(card.id)}`}>
              <span className="link-chip-name">{card.name}</span>
              {card.kind === 'person' && role && (
                <span className="link-chip-role-text">{ROLE_LABELS_LOWER[role]}</span>
              )}
            </a>
          </li>
        ))}
        {cards && (
          <li>
            <button type="button" className="link-chip add" onClick={() => setPickerOpen(true)}>
              + Связать
            </button>
          </li>
        )}
      </ul>

      <p className="hint">Записано: {describeEvent(eventAt(new Date(note.createdAt)), now)}</p>
      {note.updatedAt - note.createdAt > 60_000 && (
        <p className="hint">Изменено: {describeEvent(eventAt(new Date(note.updatedAt)), now)}</p>
      )}
      {note.reviewedAt !== null && (
        <p className="hint reviewed">
          Дополнено: {describeEvent(eventAt(new Date(note.reviewedAt)), now)}
        </p>
      )}
      {markError && <p className="empty">Не удалось сохранить отметку</p>}

      <div className="actions">
        <a className="button primary" href={`#/complete/${encodeURIComponent(id)}`}>
          Дополнить
        </a>
        <button type="button" className="secondary" onClick={() => void toggleReviewed(note)}>
          {note.reviewedAt === null ? 'Отметить дополненной' : 'Снять отметку'}
        </button>
        <button type="button" className="secondary" onClick={() => startEdit(note)}>
          Изменить
        </button>
        <button type="button" className="danger" onClick={() => dialogRef.current?.showModal()}>
          Удалить
        </button>
      </div>

      {timeOpen && (
        <TimeSheet
          event={note.event}
          now={now}
          onSave={(event) => void saveTime(event)}
          onClose={() => setTimeOpen(false)}
        />
      )}

      {pickerOpen && cards && (
        <CardPicker
          cards={cards.filter((c) => !linked.some((l) => l.card.id === c.id))}
          onPick={(p) => void quickPick(p)}
          onClose={() => setPickerOpen(false)}
        />
      )}

      <dialog ref={dialogRef} className="confirm" aria-labelledby="confirm-title">
        <h2 id="confirm-title">Удалить запись?</h2>
        <p>Её можно будет вернуть сразу после удаления.</p>
        <div className="confirm-actions">
          <button type="button" onClick={() => dialogRef.current?.close()}>
            Отмена
          </button>
          <button
            type="button"
            className="danger-text"
            onClick={() => {
              dialogRef.current?.close()
              onDelete(id)
            }}
          >
            Удалить
          </button>
        </div>
      </dialog>
    </main>
  )
}
