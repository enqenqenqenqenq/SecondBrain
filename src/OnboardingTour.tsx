import { useEffect, useState } from 'react'
import { Icon } from './Icons'
import type { IconName } from './Icons'
import { markTourDone } from './preferences'
import './OnboardingTour.css'

interface TourStep {
  hash: string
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
    badge: 'Шаг 1 из 5 · Запись',
    title: 'Записывайте как в обычном чате',
    body: 'В «Быстрой» заметке просто напишите мысль — дата и время («завтра в 18:00»), теги (#работа) и люди (@Иван) распознаются сами. Кнопка голоса прямо внутри поля.',
    tip: 'Нужны фото, голосовая заметка или чек-лист? Переключитесь на «Обычную» вверху.',
  },
  {
    hash: '#/feed',
    icon: 'search',
    badge: 'Шаг 2 из 5 · Лента',
    title: 'Все записи и свои категории',
    body: 'Здесь хранится весь поток заметок с поиском, тегами и фильтрами. Лишнюю запись можно сразу убрать в корзину крестиком справа.',
    tip: 'Нажмите «+ Своя категория», чтобы собрать личную подборку под учёбу, работу или идеи.',
  },
  {
    hash: '#/calendar',
    icon: 'calendar',
    badge: 'Шаг 3 из 5 · Календарь',
    title: 'Планы, события и история дней',
    body: 'Переключайтесь между месяцем, неделей, тепловой картой года и списком дел. Дни рождения людей из досье появляются здесь автоматически.',
    tip: 'Нажмите на любой день, чтобы посмотреть записи или добавить дело сразу на эту дату.',
  },
  {
    hash: '#/dossier',
    icon: 'person',
    badge: 'Шаг 4 из 5 · Люди и места',
    title: 'Досье контактов и граф связей',
    body: 'Создавайте карточки кнопкой «+ Человек» или просто пишите @Имя в заметке — вся история встреч, подарки и связи соберутся сами.',
    tip: 'Кнопка «Граф» вверху покажет наглядную карту связей между людьми и местами.',
  },
  {
    hash: '#/settings',
    icon: 'settings',
    badge: 'Шаг 5 из 5 · Настройки',
    title: 'Работает офлайн и шифруется у вас',
    body: 'Данные хранятся на этом устройстве без чужих серверов. Настройки разбиты по 4 вкладкам: внешний вид, синхронизация, данные и справка.',
    tip: 'В «Синхронизации» можно включить Google Диск с шифрованием AES-256 или PIN-код.',
  },
]

export default function OnboardingTour({ onClose }: { onClose: () => void }) {
  const [stepIndex, setStepIndex] = useState(0)
  const step = STEPS[stepIndex]

  useEffect(() => {
    if (window.location.hash !== step.hash) {
      window.location.hash = step.hash
    }
  }, [step.hash])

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
            <span key={s.hash} className={i === stepIndex ? 'tour-dot active' : 'tour-dot'} />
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
