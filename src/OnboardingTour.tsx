import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icons'
import type { IconName } from './Icons'
import { markTourDone } from './preferences'
import './OnboardingTour.css'

interface TourStep {
  hash: string
  settingsTab?: 'appearance' | 'sync' | 'data' | 'about'
  targetSelector: string
  scrollTarget?: boolean
  icon: IconName
  badge: string
  title: string
  body: string
  tip: string
}

interface SpotlightRect {
  top: number
  left: number
  width: number
  height: number
}

const STEPS: TourStep[] = [
  {
    hash: '#/',
    targetSelector: '.entry-mode-switch',
    icon: 'zap',
    badge: 'Шаг 1 из 12 · Форматы записи',
    title: 'Два режима: Быстрая и Обычная',
    body: 'Сверху всегда доступен переключатель: «Быстрая» — для мысли за пару секунд, «Обычная» — когда нужны поля, чек-лист, фото или голосовая заметка.',
    tip: 'Набранный текст, дата и упоминания переносятся при переключении автоматически.',
  },
  {
    hash: '#/',
    targetSelector: '.mention-field',
    icon: 'mic',
    badge: 'Шаг 2 из 12 · Быстрая запись',
    title: 'Пишите как в чате — или диктуйте голосом',
    body: 'Просто напишите фразу вроде «Созвон с @Иван завтра в 18:00 #работа». Кнопка микрофона находится прямо в правом нижнем углу поля ввода.',
    tip: 'Кнопки «# Тег» и «@ Упомянуть» под полем подскажут существующие теги и людей.',
  },
  {
    hash: '#/',
    targetSelector: '.chip-row',
    icon: 'calendar',
    badge: 'Шаг 3 из 12 · Умное время',
    title: 'Точные и неточные даты',
    body: 'Нажмите на плашку времени, чтобы задать дату вручную — можно сохранить даже неточную дату: месяц, сезон («летом 2023») или год.',
    tip: 'Если написать дату словами в тексте, она подставится сюда сама.',
  },
  {
    hash: '#/compose',
    targetSelector: '.full-kinds',
    icon: 'file-text',
    badge: 'Шаг 4 из 12 · Обычная запись',
    title: 'Заметки, задачи, события и договорённости',
    body: 'Выберите тип записи — у задач появляется галочка выполнения и повторы, а о договорённостях приложение напомнит автоматически за сутки.',
    tip: 'Ниже можно добавить заголовок, приоритет, цвет карточки и чек-лист.',
  },
  {
    hash: '#/compose',
    targetSelector: '.media-controls',
    scrollTarget: true,
    icon: 'camera',
    badge: 'Шаг 5 из 12 · Медиавложения',
    title: 'Фото WebP и голосовые заметки',
    body: 'Прикрепляйте фото или скриншоты (они сами сожмутся в лёгкий WebP на вашем устройстве) и записывайте голосовые заметки со встроенным мини-плеером.',
    tip: 'На компьютере скриншот можно просто вставить через Ctrl+V прямо в блок медиа.',
  },
  {
    hash: '#/feed',
    targetSelector: '.search',
    icon: 'search',
    badge: 'Шаг 6 из 12 · Поиск в Ленте',
    title: 'Мгновенный поиск по всей базе',
    body: 'Лента ищет по словам, тегам и заголовкам даже на десятках тысяч записей, а ниже можно отфильтровать по периоду, людям, месту или неразобранным.',
    tip: 'На клавиатуре ПК поиск открывается одной клавишей «/».',
  },
  {
    hash: '#/feed',
    targetSelector: '.preset-bar',
    icon: 'check-square',
    badge: 'Шаг 7 из 12 · Свои категории',
    title: 'Готовые подборки и «+ Своя категория»',
    body: 'Кроме встроенных фильтров («Договорённости», «Без людей и мест»), нажмите «+ Своя категория», чтобы создать и закрепить собственную подборку по тегу или типу.',
    tip: 'Лишнюю запись в ленте можно быстро убрать в корзину крестиком «×» справа на карточке.',
  },
  {
    hash: '#/feed',
    targetSelector: '.feed-trash-fab',
    icon: 'trash',
    badge: 'Шаг 8 из 12 · Корзина',
    title: 'Корзина всегда под рукой',
    body: 'Удалённые записи не пропадают сразу — они 30 дней хранятся в корзине. Нажмите на эту круглую кнопку, чтобы восстановить или очистить удалённое.',
    tip: 'После удаления внизу на 5 секунд также появляется кнопка «Отменить».',
  },
  {
    hash: '#/calendar',
    targetSelector: '.cal-modes',
    icon: 'calendar',
    badge: 'Шаг 9 из 12 · Календарь',
    title: 'Месяц, Неделя, Год и Повестка',
    body: 'Смотрите расписание в удобном масштабе: по дням месяца, по часам недели, на тепловой карте года или списком. Дни рождения контактов подтягиваются сюда сами.',
    tip: 'Нажмите на любой день в календаре, чтобы увидеть его события или добавить новое.',
  },
  {
    hash: '#/review',
    targetSelector: '.review-stats',
    icon: 'check-square',
    badge: 'Шаг 10 из 12 · Итоги дня',
    title: 'Спокойный разбор дня',
    body: 'Вечером загляните сюда: видно, сколько записано за день, какие заметки ещё не разобраны и какие незакрытые задачи можно в один клик перенести на завтра.',
    tip: 'Стрелками сверху можно полистать итоги прошлых дней.',
  },
  {
    hash: '#/dossier',
    targetSelector: '.dossier-top-actions',
    icon: 'person',
    badge: 'Шаг 11 из 12 · Люди и места',
    title: 'Досье контактов и Граф связей',
    body: 'Создавайте карточки кнопкой «+ Человек / + Место» или просто пишите @Имя в заметке — история встреч соберётся сама. Кнопка «Граф» покажет карту связей.',
    tip: 'Внутри карточки можно указать день рождения, контакты и важные факты.',
  },
  {
    hash: '#/settings',
    settingsTab: 'sync',
    targetSelector: '.privacy-toggle',
    icon: 'bell',
    badge: 'Шаг 12 из 12 · Приватность и облако',
    title: '«Глазик» приватности и шифрование AES-256',
    body: 'Подсвеченная иконка глаза в правом верхнем углу любого экрана размывает тексты и имена, если рядом кто-то смотрит. А в «Синхронизации» можно подключить Google Диск, WebDAV, S3, QR-перенос и PIN-код.',
    tip: 'Пройти обучение заново и проверить обновления можно в Настройках → «О приложении».',
  },
]

const PAD = 6

export default function OnboardingTour({ onClose }: { onClose: () => void }) {
  const [stepIndex, setStepIndex] = useState(0)
  const [spot, setSpot] = useState<SpotlightRect | null>(null)
  const step = STEPS[stepIndex]

  useEffect(() => {
    if (window.location.hash !== step.hash) {
      window.location.hash = step.hash
    }
    const fireTab = () => {
      if (step.settingsTab) {
        window.dispatchEvent(
          new CustomEvent('secondbrain:settings-tab', { detail: step.settingsTab }),
        )
      }
    }
    let scrolledOnce = false
    const measure = () => {
      const el = document.querySelector<HTMLElement>(step.targetSelector)
      if (!el) {
        setSpot(null)
        return
      }
      if (step.scrollTarget && !scrolledOnce) {
        scrolledOnce = true
        el.scrollIntoView({ block: 'center', behavior: 'instant' })
      }
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) {
        setSpot(null)
        return
      }
      setSpot({
        top: Math.max(4, Math.round(r.top - PAD)),
        left: Math.max(4, Math.round(r.left - PAD)),
        width: Math.round(r.width + PAD * 2),
        height: Math.round(r.height + PAD * 2),
      })
    }

    fireTab()
    if (!step.scrollTarget) window.scrollTo({ top: 0 })
    const raf = requestAnimationFrame(measure)
    const t1 = window.setTimeout(() => {
      fireTab()
      measure()
    }, 120)
    const t2 = window.setTimeout(() => {
      fireTab()
      measure()
    }, 350)
    const t3 = window.setTimeout(measure, 700)

    const rootEl = document.getElementById('root')
    const mo =
      rootEl && typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => requestAnimationFrame(measure))
        : null
    if (mo && rootEl) mo.observe(rootEl, { childList: true, subtree: true })

    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      window.clearTimeout(t3)
      mo?.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure)
    }
  }, [step.hash, step.scrollTarget, step.settingsTab, step.targetSelector])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        markTourDone()
        window.location.hash = '#/'
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function finish() {
    markTourDone()
    window.location.hash = '#/'
    onClose()
  }

  // Если подсвеченный элемент находится в нижней половине экрана, поднимаем карточку наверх,
  // чтобы туториал никогда не перекрывал элемент взаимодействия
  const placeTop = Boolean(spot && spot.top + spot.height > window.innerHeight * 0.56)

  return createPortal(
    <>
      {spot && (
        <div
          className="tour-spotlight"
          aria-hidden="true"
          style={{
            top: spot.top,
            left: spot.left,
            width: spot.width,
            height: spot.height,
          }}
        />
      )}
      <div
        className={['tour-backdrop', spot ? 'has-spot' : '', placeTop ? 'place-top' : '']
          .filter(Boolean)
          .join(' ')}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
      >
        <div className="tour-card">
          <div className="tour-top">
            <span className="tour-badge">
              <Icon name={step.icon} size={14} /> {step.badge}
            </span>
            <button type="button" className="tour-skip" onClick={finish}>
              Пропустить
            </button>
          </div>

          <h2 id="tour-title" className="tour-title">
            {step.title}
          </h2>
          <p className="tour-body">{step.body}</p>
          <p className="tour-tip">{step.tip}</p>

          <div className="tour-dots" aria-hidden="true">
            {STEPS.map((s, i) => (
              <span
                key={`${s.hash}-${s.targetSelector}`}
                className={i === stepIndex ? 'tour-dot active' : 'tour-dot'}
              />
            ))}
          </div>

          <div className="tour-actions">
            {stepIndex > 0 ? (
              <button
                type="button"
                className="tour-btn secondary"
                onClick={() => {
                  setSpot(null)
                  setStepIndex((i) => Math.max(0, i - 1))
                }}
              >
                Назад
              </button>
            ) : (
              <span />
            )}
            {stepIndex < STEPS.length - 1 ? (
              <button
                type="button"
                className="tour-btn primary"
                onClick={() => {
                  setSpot(null)
                  setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))
                }}
              >
                Далее →
              </button>
            ) : (
              <button type="button" className="tour-btn primary" onClick={finish}>
                Начать работу
              </button>
            )}
          </div>
        </div>
      </div>
    </>,
    document.body,
  )
}
