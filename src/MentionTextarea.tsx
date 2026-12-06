import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode, RefObject, TextareaHTMLAttributes } from 'react'
import { hasExactCard, matchCards } from './cardSearch'
import { applyMention, findMention, mentionRole } from './mentions'
import type { Picked } from './mentions'
import type { Card, CardKind } from './storage'
import { applyTag, findTagTrigger, isValidNewTag } from './tags'
import './MentionTextarea.css'

type Option =
  | { type: 'card'; card: Card }
  | { type: 'new'; kind: CardKind }
  | { type: 'tag'; tag: string; isNew: boolean }

const MAX_MATCHES = 6

// Поле текста с подсказкой при вводе «@». Под полем появляются подходящие люди и места, а если такого имени
// ещё нет, можно создать нового человека или место, не выходя из записи. Выбор вставляет «@Имя» в текст.
export default function MentionTextarea({
  cards,
  tags = [],
  value,
  onChange,
  onPick,
  inputRef,
  onKeyDown,
  autoGrow = false,
  inlineAction,
  ...rest
}: {
  cards: Card[]
  tags?: string[]
  value: string
  onChange: (value: string) => void
  onPick: (picked: Picked) => void
  inputRef?: RefObject<HTMLTextAreaElement | null>
  autoGrow?: boolean
  inlineAction?: ReactNode
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const ownRef = useRef<HTMLTextAreaElement>(null)
  const ref = inputRef ?? ownRef
  const listId = useId()
  const [caret, setCaret] = useState(value.length)
  // Закрытое Escape упоминание узнаём по тексту до него: другое упоминание на том же месте подсказку откроет
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const [openUp, setOpenUp] = useState(false)

  const mention = findMention(value, caret)
  const tagTrigger = mention ? null : findTagTrigger(value, caret)
  const name = mention?.query ?? ''
  const tagQuery = tagTrigger?.query ?? ''
  const lowerTagQuery = tagQuery.toLowerCase()

  const options: Option[] = mention
    ? [
        ...matchCards(cards, name)
          .slice(0, MAX_MATCHES)
          .map((card): Option => ({ type: 'card', card })),
        ...(name !== '' && !hasExactCard(cards, name)
          ? (['person', 'place'] as const).map((kind): Option => ({ type: 'new', kind }))
          : []),
      ]
    : tagTrigger
      ? [
          ...tags
            .filter((t) => lowerTagQuery === '' || t.includes(lowerTagQuery))
            .slice(0, MAX_MATCHES)
            .map((tag): Option => ({ type: 'tag', tag, isNew: false })),
          ...(isValidNewTag(lowerTagQuery) && !tags.includes(lowerTagQuery)
            ? [{ type: 'tag' as const, tag: lowerTagQuery, isNew: true }]
            : []),
        ]
      : []
  const mentionKey = mention
    ? value.slice(0, mention.start + 1)
    : tagTrigger
      ? value.slice(0, tagTrigger.start + 1)
      : null
  const visible =
    (mention !== null || tagTrigger !== null) && dismissed !== mentionKey && options.length > 0
  const current = Math.min(active, Math.max(options.length - 1, 0))

  useLayoutEffect(() => {
    if (!autoGrow || value.length < 0) return
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 420)}px`
  }, [autoGrow, value, ref])

  // Если под полем мало места (например, экран узкий или прокручен вниз), раскрываем список вверх
  useEffect(() => {
    if (!visible) return
    const updatePosition = () => {
      const rect = ref.current?.getBoundingClientRect()
      if (!rect) return
      const spaceBelow = window.innerHeight - rect.bottom
      const spaceAbove = rect.top
      setOpenUp(spaceBelow < 250 && spaceAbove > 180)
    }
    const raf = requestAnimationFrame(updatePosition)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [visible, ref])

  // Курсор сдвинулся. Если упоминания под ним больше нет, закрытое Escape забывается:
  // следующее упоминание откроет подсказку, даже если оно на том же месте
  function moveCaret(nextValue: string, nextCaret: number) {
    setCaret(nextCaret)
    if (
      findMention(nextValue, nextCaret) === null &&
      findTagTrigger(nextValue, nextCaret) === null
    ) {
      setDismissed(null)
    }
  }

  function choose(option: Option) {
    if (option.type === 'tag' && tagTrigger) {
      const result = applyTag(value, tagTrigger, caret, option.tag)
      setCaret(result.caret)
      window.setTimeout(() => ref.current?.setSelectionRange(result.caret, result.caret), 0)
      setActive(0)
      onChange(result.text)
      return
    }
    if (!mention || option.type === 'tag') return
    const chosen = option.type === 'card' ? option.card.name : name
    const result = applyMention(value, mention, caret, chosen)
    setCaret(result.caret)
    // Когда текст в поле уже обновился, ставим курсор сразу за вставленным именем
    window.setTimeout(() => ref.current?.setSelectionRange(result.caret, result.caret), 0)
    setActive(0)
    onChange(result.text)
    if (option.type === 'card') {
      onPick({ cardId: option.card.id, role: mentionRole(option.card.kind) })
    } else {
      onPick({ newCard: { kind: option.kind, name }, role: mentionRole(option.kind) })
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (visible && (mention || tagTrigger)) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const step = e.key === 'ArrowDown' ? 1 : options.length - 1
        setActive((current + step) % options.length)
        return
      }
      if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || e.key === 'Tab') {
        e.preventDefault()
        choose(options[current])
        return
      }
      if (e.key === 'Escape') {
        // Закрывает подсказку, а не весь экран
        e.preventDefault()
        e.stopPropagation()
        setDismissed(mentionKey)
        return
      }
    }
    onKeyDown?.(e)
  }

  function insertTrigger(symbol: '@' | '#') {
    const el = ref.current
    const pos = el ? (el.selectionStart ?? value.length) : value.length
    const before = value.slice(0, pos)
    const after = value.slice(el ? (el.selectionEnd ?? pos) : pos)
    const prefix = before === '' || /\s$/.test(before) ? symbol : ` ${symbol}`
    const nextValue = `${before}${prefix}${after}`
    const nextCaret = before.length + prefix.length
    setDismissed(null)
    setActive(0)
    setCaret(nextCaret)
    onChange(nextValue)
    window.setTimeout(() => {
      ref.current?.focus()
      ref.current?.setSelectionRange(nextCaret, nextCaret)
    }, 0)
  }

  return (
    <div className="mention-wrap">
      <div className={inlineAction ? 'mention-field has-inline-action' : 'mention-field'}>
        <textarea
          {...rest}
          ref={ref}
          value={value}
          onChange={(e) => {
            moveCaret(e.target.value, e.target.selectionStart)
            setActive(0)
            onChange(e.target.value)
          }}
          onSelect={(e) => moveCaret(value, e.currentTarget.selectionStart)}
          onKeyDown={handleKeyDown}
          aria-autocomplete="list"
          aria-controls={visible ? listId : undefined}
          aria-activedescendant={visible ? `${listId}-${current}` : undefined}
        />
        {inlineAction && <div className="mention-inline-action">{inlineAction}</div>}
      </div>
      <div className="mention-toolbar">
        <button
          type="button"
          className="mention-trigger"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => insertTrigger('#')}
        >
          # Тег
        </button>
        <button
          type="button"
          className="mention-trigger"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => insertTrigger('@')}
        >
          @ Упомянуть
        </button>
      </div>
      {visible && (
        <ul
          id={listId}
          className={visible && openUp ? 'mention-list mention-list-up' : 'mention-list'}
          role="listbox"
          aria-label={tagTrigger ? 'Теги' : 'Люди и места'}
        >
          {options.map((option, i) => {
            const key =
              option.type === 'card'
                ? option.card.id
                : option.type === 'tag'
                  ? `tag-${option.tag}-${option.isNew}`
                  : `new-${option.kind}`
            const title =
              option.type === 'card'
                ? option.card.name
                : option.type === 'tag'
                  ? `#${option.tag}`
                  : name
            const sub =
              option.type === 'card'
                ? `${option.card.kind === 'person' ? 'Человек' : 'Место'}${
                    option.card.aliases.length > 0 ? `, ${option.card.aliases.join(', ')}` : ''
                  }`
                : option.type === 'tag'
                  ? option.isNew
                    ? 'Новый тег'
                    : 'Тег'
                  : option.kind === 'person'
                    ? 'Новый человек'
                    : 'Новое место'
            return (
              <li
                key={key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === current}
                className="mention-option"
                // Нажатие не должно отнимать фокус у поля, иначе курсор потеряется
                onMouseDown={(e) => {
                  e.preventDefault()
                  choose(option)
                }}
              >
                <span className="mention-title">{title}</span>
                <span className="mention-sub">{sub}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
