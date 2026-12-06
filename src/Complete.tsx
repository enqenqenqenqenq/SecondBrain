import { useEffect, useMemo, useState } from 'react'
import type { MouseEvent } from 'react'
import CardPicker from './CardPicker'
import type { Picked } from './CardPicker'
import { ROLE_LABELS_LOWER } from './copy'
import MentionTextarea from './MentionTextarea'
import { isApproximate } from './noteFormat'
import { allUnreviewedNotes } from './review'
import { completeNote, describeEvent, getNote, listCards, listCardsOfNote } from './storage'
import { suggestCards, suggestTime } from './suggest'
import type { Card, CardKind, EventTime, LinkRole, Note } from './storage'
import { collectAllTags } from './tags'
import TimeSheet from './TimeSheet'
import { useNotes } from './useNotes'
import { useNow } from './useNow'
import './NoteCard.css'
import './Complete.css'

// Привязка в черновике: существующая карточка или новая, которая создастся при сохранении
interface Item {
  key: string
  cardId?: string
  newCard?: { kind: CardKind; name: string }
  role: LinkRole | null
}

const ROLE_LABEL: Record<LinkRole, string> = ROLE_LABELS_LOWER
// Роль по кругу: не указана, вместе, в тексте
const NEXT_ROLE: Record<string, LinkRole | null> = {
  none: 'with',
  with: 'mentioned',
  mentioned: null,
}

// Назад в то место, откуда пришли, а по прямой ссылке в карточку записи
function leave(id: string) {
  if (window.history.length > 1) window.history.back()
  else window.location.hash = `#/note/${encodeURIComponent(id)}`
}

export default function Complete({ id }: { id: string }) {
  const [phase, setPhase] = useState<'loading' | 'missing' | 'ready'>('loading')
  const [note, setNote] = useState<Note | null>(null)
  const [cards, setCards] = useState<Card[]>([])
  const [text, setText] = useState('')
  const [event, setEvent] = useState<EventTime | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [timeOpen, setTimeOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const now = useNow()
  const { notes: allNotes } = useNotes()
  const allTags = useMemo(() => collectAllTags(allNotes ?? []).map((t) => t.tag), [allNotes])
  const otherUnreviewed = useMemo(
    () => (allNotes ? allUnreviewedNotes(allNotes).filter((n) => n.id !== id) : []),
    [allNotes, id],
  )

  useEffect(() => {
    let alive = true
    void (async () => {
      const found = await getNote(id)
      if (!alive) return
      if (!found) {
        setPhase('missing')
        return
      }
      const [attached, all] = await Promise.all([listCardsOfNote(id), listCards()])
      if (!alive) return
      setNote(found)
      setText(found.text)
      setEvent(found.event)
      setItems(attached.map((a) => ({ key: a.card.id, cardId: a.card.id, role: a.role })))
      setCards(all)
      setPhase('ready')
    })().catch(() => alive && setPhase('missing'))
    return () => {
      alive = false
    }
  }, [id])

  const back = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    leave(id)
  }

  if (phase === 'loading') return null
  if (phase === 'missing' || !note || !event) {
    return (
      <main className="card">
        <a className="back" href="#/feed" onClick={back}>
          ‹ Лента
        </a>
        <p className="empty">Запись не найдена</p>
      </main>
    )
  }

  const byId = new Map(cards.map((c) => [c.id, c]))
  const describe = (item: Item) => {
    const card = item.cardId ? byId.get(item.cardId) : undefined
    return {
      name: card?.name ?? item.newCard?.name ?? '',
      kind: card?.kind ?? item.newCard?.kind ?? 'person',
    }
  }
  const attachedIds = new Set(items.map((i) => i.cardId))
  const free = cards.filter((c) => !attachedIds.has(c.id))

  function pick(picked: Picked) {
    setPickerOpen(false)
    // Карточка, которая уже привязана, второй раз не добавляется
    if ('cardId' in picked && items.some((i) => i.cardId === picked.cardId)) return
    if ('newCard' in picked) {
      const { kind, name } = picked.newCard
      // Одну и ту же новую карточку дважды не создаём
      if (items.some((i) => i.newCard?.kind === kind && i.newCard.name === name)) return
      setItems((list) => [
        ...list,
        { key: crypto.randomUUID(), newCard: picked.newCard, role: picked.role },
      ])
    } else {
      setItems((list) => [
        ...list,
        { key: picked.cardId, cardId: picked.cardId, role: picked.role },
      ])
    }
  }

  const cycleRole = (key: string) =>
    setItems((list) =>
      list.map((i) => (i.key === key ? { ...i, role: NEXT_ROLE[i.role ?? 'none'] } : i)),
    )

  async function save(markReviewed = false, nextId?: string) {
    if (saving || !text.trim() || !event) return
    setSaving(true)
    setError(false)
    const fresh = items.filter((i) => i.newCard)
    try {
      await completeNote(id, {
        text,
        event,
        markReviewed,
        newCards: fresh.map((i) => i.newCard!),
        links: items.map((i) =>
          i.cardId
            ? { cardId: i.cardId, role: i.role }
            : { newCard: fresh.indexOf(i), role: i.role },
        ),
      })
      if (nextId) {
        setSaving(false)
        window.location.hash = `#/complete/${encodeURIComponent(nextId)}`
      } else {
        leave(id)
      }
    } catch {
      setError(true)
      setSaving(false)
    }
  }

  // Подсказки по самому тексту: кого человек назвал и не привязал, и не сказал ли он время
  const attachedSet = new Set(items.flatMap((i) => (i.cardId ? [i.cardId] : [])))
  const cardHints = suggestCards(text, free, attachedSet)
  const timeHint = suggestTime(text, event, now)

  const approx = isApproximate({ ...note, event })

  return (
    <main className="card complete">
      <div className="bar">
        <button type="button" className="link-button" onClick={() => leave(id)}>
          Отмена
        </button>
        <h1>Дополнение</h1>
        <button
          type="button"
          className="link-button strong"
          disabled={saving || !text.trim()}
          onClick={() => void save()}
        >
          Готово
        </button>
      </div>

      <label className="sr-only" htmlFor="complete-text">
        Текст записи
      </label>
      <MentionTextarea
        id="complete-text"
        cards={cards}
        tags={allTags}
        value={text}
        onChange={setText}
        onPick={pick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            void save()
          }
        }}
      />

      {(cardHints.length > 0 || timeHint) && (
        <div className="suggestions">
          <p className="suggestions-title">Похоже, в записи</p>
          <div className="suggestions-row">
            {timeHint && (
              <button type="button" className="suggestion time" onClick={() => setEvent(timeHint)}>
                Время: {describeEvent(timeHint, now)}
              </button>
            )}
            {cardHints.map((hint) => (
              <button
                key={hint.card.id}
                type="button"
                className={`suggestion ${hint.card.kind}`}
                onClick={() => pick({ cardId: hint.card.id, role: hint.role })}
              >
                {hint.card.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <h2 className="field-title">Время</h2>
      <span className={approx ? 'when approx' : 'when'}>{describeEvent(event, now)}</span>
      <p className="hint">
        {note.timeIsAuto && event === note.event && 'Время поставлено само. '}
        <button type="button" className="inline-link" onClick={() => setTimeOpen(true)}>
          Уточнить
        </button>
      </p>

      <h2 className="field-title">Люди и места</h2>
      <ul className="link-chips">
        {items.map((item) => {
          const { name, kind } = describe(item)
          return (
            <li key={item.key} className={`link-chip ${kind}`}>
              <span className="link-chip-name">{name}</span>
              {kind === 'person' && (
                <button
                  type="button"
                  className="link-chip-role"
                  aria-label={`Роль: ${item.role ? ROLE_LABEL[item.role] : 'не выбрана'}. Нажмите, чтобы изменить`}
                  onClick={() => cycleRole(item.key)}
                >
                  {item.role ? ROLE_LABEL[item.role] : 'как связан'}
                </button>
              )}
              <button
                type="button"
                className="link-chip-remove"
                aria-label={`Убрать: ${name}`}
                onClick={() => setItems((list) => list.filter((i) => i.key !== item.key))}
              >
                ×
              </button>
            </li>
          )
        })}
        <li>
          <button type="button" className="link-chip add" onClick={() => setPickerOpen(true)}>
            + Добавить
          </button>
        </li>
      </ul>

      {error && <p className="empty">Не удалось сохранить. Всё введённое осталось на экране.</p>}

      {note.reviewedAt === null && (
        <div className="actions">
          {otherUnreviewed.length > 0 && (
            <button
              type="button"
              className="primary"
              disabled={saving || !text.trim()}
              onClick={() => void save(true, otherUnreviewed[0].id)}
            >
              Сохранить и следующая → (ещё {otherUnreviewed.length})
            </button>
          )}
          <button
            type="button"
            className={otherUnreviewed.length > 0 ? 'secondary' : 'primary'}
            disabled={saving || !text.trim()}
            onClick={() => void save(true)}
          >
            Сохранить и отметить дополненной
          </button>
        </div>
      )}

      {timeOpen && (
        <TimeSheet
          event={event}
          now={now}
          onSave={(next) => {
            setEvent(next)
            setTimeOpen(false)
          }}
          onClose={() => setTimeOpen(false)}
        />
      )}
      {pickerOpen && <CardPicker cards={free} onPick={pick} onClose={() => setPickerOpen(false)} />}
    </main>
  )
}
