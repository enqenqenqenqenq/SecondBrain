import { useEffect, useRef, useState } from 'react'
import type { Birthday, Card, CardPatch, Fact } from './storage'
import { updateCard } from './storage'
import { MONTH_NAMES } from './timeDraft'
import './TimeSheet.css'
import './EditCardSheet.css'

// Правка карточки: имя, прозвища, описание, день рождения, адрес и анкета. Человек и место
// правятся одной формой, лишние поля просто не показываются. Проверку значений делает хранилище,
// поэтому сообщение об ошибке показывается как есть.

interface FactDraft {
  label: string
  value: string
}

const PERSON_PRESETS = ['Телефон', 'Telegram', 'Работа', 'Откуда знакомы', 'Интересы']
const PLACE_PRESETS = ['Часы работы', 'Как добраться', 'Любимое', 'Заметка']

const toFacts = (facts: Fact[]): FactDraft[] =>
  facts.length > 0 ? facts.map((f) => ({ ...f })) : []

// Пустая строка года значит «год неизвестен»
function toBirthday(day: string, month: string, year: string): Birthday | null {
  if (!day.trim() || !month) return null
  const d = Number(day)
  const m = Number(month)
  const y = year.trim() ? Number(year) : undefined
  return y === undefined ? { month: m, day: d } : { month: m, day: d, year: y }
}

export default function EditCardSheet({ card, onClose }: { card: Card; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(card.name)
  const [aliases, setAliases] = useState(card.aliases.join(', '))
  const [description, setDescription] = useState(card.description)
  const [address, setAddress] = useState(card.address)
  const [day, setDay] = useState(card.birthday ? String(card.birthday.day) : '')
  const [month, setMonth] = useState(card.birthday ? String(card.birthday.month) : '')
  const [year, setYear] = useState(
    card.birthday?.year === undefined ? '' : String(card.birthday.year),
  )
  const [facts, setFacts] = useState<FactDraft[]>(toFacts(card.facts))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])

  const initialDay = card.birthday ? String(card.birthday.day) : ''
  const initialMonth = card.birthday ? String(card.birthday.month) : ''
  const initialYear = card.birthday?.year === undefined ? '' : String(card.birthday.year)
  const isDirty =
    name !== card.name ||
    aliases !== card.aliases.join(', ') ||
    description !== card.description ||
    address !== card.address ||
    day !== initialDay ||
    month !== initialMonth ||
    year !== initialYear ||
    JSON.stringify(facts) !== JSON.stringify(toFacts(card.facts))

  const requestClose = () => {
    if (isDirty) setConfirmDiscard(true)
    else onClose()
  }

  async function save() {
    if (saving) return
    setSaving(true)
    setError('')
    const patch: CardPatch = {
      name: name.trim(),
      aliases: aliases
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      description: description.trim(),
      // Пустые строки анкеты хранилище не принимает, поэтому незаполненные просто отбрасываем
      facts: facts
        .map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
        .filter((f) => f.label && f.value),
    }
    if (card.kind === 'person') patch.birthday = toBirthday(day, month, year)
    else patch.address = address.trim()
    try {
      await updateCard(card.id, patch)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить')
      setSaving(false)
    }
  }

  const setFact = (index: number, change: Partial<FactDraft>) =>
    setFacts((list) => list.map((f, i) => (i === index ? { ...f, ...change } : f)))

  const usedLabels = new Set(facts.map((f) => f.label.trim().toLowerCase()).filter(Boolean))
  const presets = (card.kind === 'person' ? PERSON_PRESETS : PLACE_PRESETS).filter(
    (p) => !usedLabels.has(p.toLowerCase()),
  )

  return (
    <dialog
      ref={ref}
      className="sheet edit-card"
      aria-labelledby="edit-card-title"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        requestClose()
      }}
      onClick={(e) => {
        if (e.target !== ref.current) return
        const box = ref.current?.getBoundingClientRect()
        if (!box) return
        const outside =
          e.clientX < box.left ||
          e.clientX > box.right ||
          e.clientY < box.top ||
          e.clientY > box.bottom
        if (outside) requestClose()
      }}
    >
      <div className="sheet-head">
        <h2 id="edit-card-title">Изменить карточку</h2>
        <button type="button" className="link-button" onClick={requestClose}>
          Закрыть
        </button>
      </div>

      <div className="fields">
        <label>
          <span className="field-label">Имя</span>
          <input
            className="edit-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </label>

        <label>
          <span className="field-label">Прозвища</span>
          <input
            className="edit-input"
            value={aliases}
            onChange={(e) => setAliases(e.target.value)}
            placeholder="через запятую"
          />
        </label>

        {card.kind === 'person' ? (
          <div>
            <span className="field-label">День рождения</span>
            <div className="edit-birthday">
              <input
                className="edit-input"
                inputMode="numeric"
                value={day}
                onChange={(e) => setDay(e.target.value)}
                placeholder="день"
                aria-label="День рождения, день"
              />
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                aria-label="День рождения, месяц"
              >
                <option value="">месяц</option>
                {MONTH_NAMES.map((title, i) => (
                  <option key={title} value={i + 1}>
                    {title}
                  </option>
                ))}
              </select>
              <input
                className="edit-input"
                inputMode="numeric"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="год"
                aria-label="День рождения, год"
              />
            </div>
            <p className="hint">Год можно не указывать: тогда возраст не считается.</p>
          </div>
        ) : (
          <label>
            <span className="field-label">Адрес</span>
            <input
              className="edit-input"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
        )}

        <label>
          <span className="field-label">Описание</span>
          <textarea
            className="edit-textarea"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
          />
        </label>

        <div>
          <span className="field-label">Анкета</span>
          <ul className="edit-facts">
            {facts.map((fact, i) => (
              <li key={i}>
                <input
                  className="edit-input fact-label"
                  value={fact.label}
                  onChange={(e) => setFact(i, { label: e.target.value })}
                  placeholder="вопрос"
                  aria-label={`Вопрос ${i + 1}`}
                />
                <input
                  className="edit-input"
                  value={fact.value}
                  onChange={(e) => setFact(i, { value: e.target.value })}
                  placeholder="ответ"
                  aria-label={`Ответ ${i + 1}`}
                />
                <button
                  type="button"
                  className="link-button"
                  aria-label={`Убрать строку ${i + 1}`}
                  onClick={() => setFacts((list) => list.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="link-button"
            onClick={() => setFacts((list) => [...list, { label: '', value: '' }])}
          >
            + Добавить строку
          </button>
          {presets.length > 0 && (
            <div className="fact-presets" role="group" aria-label="Быстрые поля анкеты">
              {presets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="fact-preset"
                  onClick={() => setFacts((list) => [...list, { label: preset, value: '' }])}
                >
                  + {preset}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && <p className="settings-error">{error}</p>}
      </div>

      {confirmDiscard ? (
        <div className="dirty-confirm" role="alert">
          <p>Есть несохранённые правки. Закрыть без сохранения?</p>
          <div className="settings-buttons">
            <button type="button" className="settings-button danger" onClick={onClose}>
              Закрыть
            </button>
            <button
              type="button"
              className="settings-button secondary"
              onClick={() => setConfirmDiscard(false)}
            >
              Остаться
            </button>
          </div>
        </div>
      ) : (
        <div className="settings-buttons">
          <button
            type="button"
            className="settings-button"
            onClick={() => void save()}
            disabled={saving || !name.trim()}
          >
            {saving ? 'Сохраняю…' : 'Сохранить'}
          </button>
          <button type="button" className="settings-button secondary" onClick={requestClose}>
            Отмена
          </button>
        </div>
      )}
    </dialog>
  )
}
