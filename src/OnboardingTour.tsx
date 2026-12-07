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
    targetSelector: '.mention-field',
    icon: 'zap',
    badge: 'Шаг 1 из 8 · Быстрая запись',
    title: 'Пишите как в обычном чате',
    body: 'В «Быстрой» заметке просто напишите мысль — дата и время («завтра в 18:00», «летом 2023»), теги (#работа) и люди (@Иван) распознаются сами. Кнопка голоса находится прямо внутри поля ввода.',
    tip: 'Попробуйте один из готовых примеров под полем, чтобы сразу увидеть авторазбор.',
  },
  {
    hash: '#/compose',
    targetSelector: '.entry-mode-switch',
    icon: 'file-text',
    badge: 'Шаг 2 из 8 · Обычная запись',
    title: 'Задачи, чек-листы, фото и голос',
    body: 'В режиме «Обычная» можно задать тип (задача, событие, договорённость), заголовок, приоритет, цвет, чек-лист, повтор, прикрепить фото со сжатием в WebP и записать голосовую заметку.',
    tip: 'Переключаться между «Быстрой» и «Обычной» можно в любой момент переключателем сверху.',
  },
  {
    hash: '#/feed',
    targetSelector: '.preset-bar',
    icon: 'search',
    badge: 'Шаг 3 из 8 · Лента',
    title: 'Поиск, свои категории и быстрая корзина',
    body: 'В ленте собраны все записи с поиском, фильтрами по людям, местам и тегам. Кнопка «×» справа быстро убирает запись в корзину с возможностью отмены, а иконка корзины всегда под рукой справа снизу.',
    tip: 'Нажмите «+ Своя категория», чтобы собрать личную подборку под учёбу, работу или идеи.',
  },
  {
    hash: '#/calendar',
    targetSelector: '.cal-modes',
    icon: 'calendar',
    badge: 'Шаг 4 из 8 · Календарь',
    title: 'Планы, дни рождения и история',
    body: 'Переключайтесь между месяцем, неделей, тепловой картой года и списком дел. Дни рождения людей из досье появляются в календаре автоматически.',
    tip: 'Нажмите на любой день, чтобы посмотреть события или сразу добавить запись на эту дату.',
  },
  {
    hash: '#/review',
    targetSelector: '.review-stats',
    icon: 'check-square',
    badge: 'Шаг 5 из 8 · Итоги дня',
    title: 'Спокойный разбор дня',
    body: 'Отдельный экран показывает, сколько записано за день, какие заметки ещё не разобраны и какие задачи на сегодня не закрыты — их можно одним нажатием перенести на завтра.',
    tip: 'Здесь же отображаются планы на ближайшие 7 дней и воспоминания «В этот день в прошлые годы».',
  },
  {
    hash: '#/dossier',
    targetSelector: '.dossier-top-actions',
    icon: 'person',
    badge: 'Шаг 6 из 8 · Люди и места',
    title: 'Досье контактов и граф связей',
    body: 'Добавляйте карточки кнопкой «+ Человек» или «+ Место» вверху, либо просто пишите @Имя в тексте — вся история встреч и статистика соберутся автоматически.',
    tip: 'Кнопка «Граф» рядом покажет наглядную карту связей между людьми и местами.',
  },
  {
    hash: '#/settings',
    settingsTab: 'appearance',
    targetSelector: '.settings-tabs',
    icon: 'settings',
    badge: 'Шаг 7 из 8 · Внешний вид',
    title: 'Темы, цвета и размер шрифта',
    body: 'Настройки разделены на 4 удобные вкладки. Во «Внешнем виде» настраиваются светлая и тёмная темы, акцентный цвет, размер шрифта, плотность списков и видимые вкладки.',
    tip: 'Любой параметр применяется сразу и сохраняется локально на устройстве.',
  },
  {
    hash: '#/settings',
    settingsTab: 'sync',
    targetSelector: '.privacy-toggle',
    icon: 'bell',
    badge: 'Шаг 8 из 8 · Синхронизация и приватность',
    title: 'Офлайн-работа, шифрование и «глазик»',
    body: 'Данные живут на устройстве; здесь можно подключить Google Диск, WebDAV, S3, GitHub или QR-перенос с шифрованием AES-256 и PIN-кодом. А подсвеченная иконка глаза в правом верхнем углу включает режим приватности — размывает тексты и имена, если рядом кто-то смотрит.',
    tip: 'Пройти это обучение заново можно в любой момент в Настройках → «О приложении».',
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
    const measure = () => {
      const el = document.querySelector<HTMLElement>(step.targetSelector)
      if (!el) {
        setSpot(null)
        return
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
    window.scrollTo({ top: 0 })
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
  }, [step.hash, step.settingsTab, step.targetSelector])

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
                key={`${s.hash}-${s.settingsTab ?? i}`}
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
