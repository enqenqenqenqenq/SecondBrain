import { useEffect, useState } from 'react'
import { Icon } from './Icons'
import type { IconName } from './Icons'
import { markTourDone } from './preferences'
import './OnboardingTour.css'

interface TourStep {
  hash: string
  settingsTab?: 'appearance' | 'sync' | 'data' | 'about'
  icon: IconName
  badge: string
  title: string
  body: string
  tip: string
}

const STEPS: TourStep[] = [
  {
    hash: '#/',
    icon: 'zap',
    badge: 'Шаг 1 из 8 · Быстрая запись',
    title: 'Пишите как в обычном чате',
    body: 'В «Быстрой» заметке просто напишите мысль — дата и время («завтра в 18:00», «летом 2023»), теги (#работа) и люди (@Иван) распознаются сами. Кнопка голоса находится прямо внутри поля ввода.',
    tip: 'Попробуйте один из готовых примеров под полем, чтобы сразу увидеть авторазбор.',
  },
  {
    hash: '#/compose',
    icon: 'file-text',
    badge: 'Шаг 2 из 8 · Обычная запись',
    title: 'Задачи, чек-листы, фото и голос',
    body: 'В режиме «Обычная» можно задать тип (задача, событие, договорённость), заголовок, приоритет, цвет, чек-лист, повтор, прикрепить фото со сжатием в WebP и записать голосовую заметку.',
    tip: 'Переключаться между «Быстрой» и «Обычной» можно в любой момент кнопкой сверху.',
  },
  {
    hash: '#/feed',
    icon: 'search',
    badge: 'Шаг 3 из 8 · Лента',
    title: 'Поиск, свои категории и быстрая корзина',
    body: 'В ленте собраны все записи с поиском, фильтрами по людям, местам и тегам. Кнопка «×» справа быстро убирает запись в корзину с возможностью отмены, а иконка корзины всегда под рукой справа снизу.',
    tip: 'Нажмите «+ Своя категория», чтобы собрать личную подборку под учёбу, работу или идеи.',
  },
  {
    hash: '#/calendar',
    icon: 'calendar',
    badge: 'Шаг 4 из 8 · Календарь',
    title: 'Планы, дни рождения и история',
    body: 'Переключайтесь между месяцем, неделей, тепловой картой года и списком дел. Дни рождения людей из досье появляются в календаре автоматически.',
    tip: 'Нажмите на любой день, чтобы посмотреть события или сразу добавить запись на эту дату.',
  },
  {
    hash: '#/review',
    icon: 'check-square',
    badge: 'Шаг 5 из 8 · Итоги дня',
    title: 'Спокойный разбор дня',
    body: 'Отдельный экран показывает, сколько записано за день, какие заметки ещё не разобраны и какие задачи на сегодня не закрыты — их можно одним нажатием перенести на завтра.',
    tip: 'Здесь же отображаются планы на ближайшие 7 дней и воспоминания «В этот день в прошлые годы».',
  },
  {
    hash: '#/dossier',
    icon: 'person',
    badge: 'Шаг 6 из 8 · Люди и места',
    title: 'Досье контактов и граф связей',
    body: 'Добавляйте карточки кнопкой «+ Человек» или «+ Место» вверху, либо просто пишите @Имя в тексте — вся история встреч, подарки и статистика соберутся автоматически.',
    tip: 'Кнопка «Граф» справа вверху покажет наглядную карту связей между людьми и местами.',
  },
  {
    hash: '#/settings',
    settingsTab: 'appearance',
    icon: 'settings',
    badge: 'Шаг 7 из 8 · Внешний вид',
    title: 'Темы, цвета и размер шрифта',
    body: 'Настройки разделены на 4 удобные вкладки. Во «Внешнем виде» настраиваются светлая и тёмная темы, акцентный цвет, размер шрифта, плотность списков и видимые вкладки.',
    tip: 'Любой параметр применяется сразу и сохраняется локально на устройстве.',
  },
  {
    hash: '#/settings',
    settingsTab: 'sync',
    icon: 'bell',
    badge: 'Шаг 8 из 8 · Синхронизация и приватность',
    title: 'Офлайн-работа, шифрование и «глазик»',
    body: 'Данные живут на устройстве; здесь можно подключить Google Диск, WebDAV, S3, GitHub или QR-перенос с шифрованием AES-256 и PIN-кодом. А иконка глаза в правом верхнем углу любого экрана включает режим приватности — размывает тексты и имена, если рядом кто-то смотрит.',
    tip: 'Пройти это обучение заново можно в любой момент в Настройках → «О приложении».',
  },
]

export default function OnboardingTour({ onClose }: { onClose: () => void }) {
  const [stepIndex, setStepIndex] = useState(0)
  const step = STEPS[stepIndex]

  useEffect(() => {
    if (window.location.hash !== step.hash) {
      window.location.hash = step.hash
    }
    if (!step.settingsTab) return
    const tab = step.settingsTab
    const fire = () =>
      window.dispatchEvent(new CustomEvent('secondbrain:settings-tab', { detail: tab }))
    fire()
    // На случай если ленивый экран Settings только монтируется после смены hash
    const t1 = window.setTimeout(fire, 120)
    const t2 = window.setTimeout(fire, 350)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [step.hash, step.settingsTab])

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

  return (
    <div className="tour-backdrop" role="dialog" aria-modal="true" aria-labelledby="tour-title">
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
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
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
              onClick={() => setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))}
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
  )
}
