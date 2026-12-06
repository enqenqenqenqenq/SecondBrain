import { useEffect, useRef, useState } from 'react'
import { describeEvent } from './storage'
import type { EventTime, Precision } from './storage'
import {
  MONTH_NAMES,
  PRECISIONS,
  SEASONS,
  changePrecision,
  draftFromEvent,
  eventFromDraft,
  timePresets,
} from './timeDraft'
import type { TimeDraft } from './timeDraft'
import './TimeSheet.css'

function YearField({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (year: number) => void
}) {
  return (
    <div>
      <span className="field-label">{label}</span>
      <div className="stepper">
        <button type="button" aria-label="Меньше" onClick={() => onChange(value - 1)}>
          −
        </button>
        <input
          type="number"
          inputMode="numeric"
          aria-label={label}
          value={value || ''}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <button type="button" aria-label="Больше" onClick={() => onChange(value + 1)}>
          +
        </button>
      </div>
    </div>
  )
}

// Окно «Время и точность»: выбрать точность, ввести значение, нажать «Готово»
export default function TimeSheet({
  event,
  now,
  onSave,
  onClose,
  title = 'Время и точность',
  precisions,
}: {
  event: EventTime
  now: Date
  onSave: (event: EventTime) => void
  onClose: () => void
  title?: string
  // Какие точности можно выбрать. Для фильтра по периоду минута не нужна.
  precisions?: Precision[]
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState<TimeDraft>(() => draftFromEvent(event))

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])

  const set = (patch: Partial<TimeDraft>) => setDraft((d) => ({ ...d, ...patch }))
  const built = eventFromDraft(draft)
  const presets = timePresets(now, precisions)

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="sheet-title"
      onClose={onClose}
      // Escape и нажатие на затемнённый фон закрывают окно через родителя, а не только средствами браузера
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        // Нажатие вне границ окна это нажатие на затемнённый фон. Нажатия на кнопки внутри не в счёт:
        // у них при управлении клавишей координаты нулевые, и окно закрывалось бы само.
        if (e.target !== ref.current) return
        const box = ref.current?.getBoundingClientRect()
        if (!box) return
        const outside =
          e.clientX < box.left ||
          e.clientX > box.right ||
          e.clientY < box.top ||
          e.clientY > box.bottom
        if (outside) onClose()
      }}
    >
      <div className="sheet-head">
        <h2 id="sheet-title">{title}</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Отмена
        </button>
      </div>

      {presets.length > 0 && (
        <div className="presets" role="group" aria-label="Быстрый выбор">
          {presets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="preset"
              onClick={() => setDraft(draftFromEvent(preset.event))}
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}

      <div className="chips" role="group" aria-label="Точность">
        {PRECISIONS.filter((p) => !precisions || precisions.includes(p.value)).map((p) => (
          <button
            key={p.value}
            type="button"
            className="choice"
            aria-pressed={draft.precision === p.value}
            onClick={() => setDraft((d) => changePrecision(d, p.value))}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="fields">
        {(draft.precision === 'minute' || draft.precision === 'day') && (
          <div className="row-fields">
            <label>
              <span className="field-label">Дата</span>
              <input
                type="date"
                value={draft.date}
                onChange={(e) => set({ date: e.target.value })}
              />
            </label>
            {draft.precision === 'minute' && (
              <label>
                <span className="field-label">Время</span>
                <input
                  type="time"
                  value={draft.time}
                  onChange={(e) => set({ time: e.target.value })}
                />
              </label>
            )}
          </div>
        )}

        {draft.precision === 'span' && (
          <>
            <div className="row-fields">
              <label>
                <span className="field-label">С даты</span>
                <input
                  type="date"
                  value={draft.date}
                  onChange={(e) =>
                    set({
                      date: e.target.value,
                      ...(e.target.value > draft.toDate ? { toDate: e.target.value } : {}),
                    })
                  }
                />
              </label>
              <label>
                <span className="field-label">По дату</span>
                <input
                  type="date"
                  value={draft.toDate}
                  onChange={(e) => set({ toDate: e.target.value })}
                />
              </label>
            </div>
            <label className="sync-check">
              <input
                type="checkbox"
                checked={draft.spanTimed}
                onChange={(e) => set({ spanTimed: e.target.checked })}
              />
              Указать точные часы
            </label>
            {draft.spanTimed && (
              <div className="row-fields">
                <label>
                  <span className="field-label">С времени</span>
                  <input
                    type="time"
                    value={draft.time}
                    onChange={(e) => set({ time: e.target.value })}
                  />
                </label>
                <label>
                  <span className="field-label">По время</span>
                  <input
                    type="time"
                    value={draft.toTime}
                    onChange={(e) => set({ toTime: e.target.value })}
                  />
                </label>
              </div>
            )}
          </>
        )}

        {draft.precision === 'month' && (
          <>
            <label>
              <span className="field-label">Месяц</span>
              <select value={draft.month} onChange={(e) => set({ month: Number(e.target.value) })}>
                {MONTH_NAMES.map((name, i) => (
                  <option key={name} value={i + 1}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <YearField label="Год" value={draft.year} onChange={(year) => set({ year })} />
          </>
        )}

        {draft.precision === 'season' && (
          <>
            <div>
              <span className="field-label">Сезон</span>
              <div className="chips" role="group" aria-label="Сезон">
                {SEASONS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    className="choice"
                    aria-pressed={draft.season === s.value}
                    onClick={() => set({ season: s.value })}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
            <YearField label="Год" value={draft.year} onChange={(year) => set({ year })} />
          </>
        )}

        {draft.precision === 'year' && (
          <YearField label="Год" value={draft.year} onChange={(year) => set({ year })} />
        )}

        {draft.precision === 'range' && (
          <div className="row-fields">
            <YearField
              label="С года"
              value={draft.fromYear}
              onChange={(fromYear) => set({ fromYear })}
            />
            <YearField label="По год" value={draft.toYear} onChange={(toYear) => set({ toYear })} />
          </div>
        )}
      </div>

      <p className="preview" role="status">
        {built ? describeEvent(built, now) : 'Проверь значения'}
      </p>
      <button
        type="button"
        className="primary done"
        disabled={!built}
        onClick={() => built && onSave(built)}
      >
        Готово
      </button>
    </dialog>
  )
}
