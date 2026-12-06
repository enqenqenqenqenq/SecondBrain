import type { LinkRole } from './storage'

// Единый словарь живых, человечных текстов интерфейса (без канцелярита и машинных формулировок)

export const ROLE_LABELS: Record<LinkRole, string> = {
  with: 'Вместе',
  mentioned: 'В тексте',
}

export const ROLE_LABELS_LOWER: Record<LinkRole, string> = {
  with: 'вместе',
  mentioned: 'в тексте',
}

export const SCREEN_TITLES = {
  quickEntry: 'Быстрая заметка',
  feed: 'Лента',
  review: 'Разбор дня',
  dossier: 'Люди и места',
  settings: 'Настройки',
} as const

export const EMPTY_COPY = {
  feedNoResults: 'По этим фильтрам ничего не нашлось. Попробуйте сбросить часть условий.',
  feedAllReviewed: 'Неразобранных заметок не осталось — всё в порядке.',
  dossierEmpty: 'Пока никого нет. Нажмите +, чтобы добавить человека или место.',
  dossierSearchEmpty: 'Никто не нашёлся по такому запросу.',
  cardNotesEmpty: 'Связанных заметок пока нет.',
  reviewDayEmpty: 'За этот день заметок нет.',
  reviewAppEmpty: 'Здесь появятся заметки и планы. Запишите первую мысль — это займёт пару секунд.',
  pickerEmpty: 'Подходящих карточек нет — введите имя выше, чтобы создать новую.',
} as const

export const TOAST_COPY = {
  saved: 'Сохранили',
  savedUnlinked: 'Сохранили, но упоминания не привязались',
  deleted: 'Удалили — можно вернуть',
  copied: 'Скопировано в буфер',
  error: 'Не получилось выполнить действие',
  undo: 'Отменить',
} as const

export const LOCK_COPY = {
  title: 'Введите код',
  hint: 'Чтобы открыть записи',
  wrongPin: 'Код не подошёл',
  biometricBtn: 'Войти по отпечатку / Face ID',
  biometricFailed: 'Не удалось подтвердить биометрию — введите код',
  helpSummary: 'Забыли код?',
  helpBody:
    'Код хранится только на этом устройстве в виде отпечатка. Восстановить его нельзя — доступ вернётся только после очистки данных.',
} as const

export const CONFIRM_COPY = {
  deleteNoteTitle: 'Удалить запись?',
  deleteNoteBody: 'Её можно будет вернуть из тоста или корзины.',
  deleteNoteAction: 'Удалить',
  mergeTitle: 'Объединить карточки?',
  mergeAction: 'Объединить',
  disconnectTitle: 'Отключить облако?',
  disconnectBody:
    'Локальные записи и файлы в облаке останутся, но новые правки перестанут отправляться.',
  disconnectAction: 'Отключить',
  wipeBody: 'Удалятся все записи, карточки и настройки на этом устройстве. Отменить это нельзя.',
  wipeAction: 'Удалить навсегда',
} as const

export const SORT_COPY = {
  feed: {
    newest: 'Сначала свежие',
    oldest: 'Сначала старые',
    updated: 'Недавно правили',
    priority: 'Важные и срочные',
  },
  dossier: {
    alpha: 'По имени',
    freq: 'Чаще всего',
    recent: 'Недавние',
    stale: 'Давно не виделись',
  },
} as const

export const TOOLTIPS = {
  nav: {
    entry: 'Быстрая заметка (Alt+1)',
    feed: 'Лента записей (Alt+2)',
    calendar: 'Календарь (Alt+3)',
    review: 'Разбор дня (Alt+4)',
    dossier: 'Люди и места (Alt+5)',
    settings: 'Настройки (Alt+6)',
  },
  search: 'Поиск по записям (/)',
  saveQuick: 'Сохранить заметку (Ctrl+Enter)',
  expandFull: 'Обычная запись с заголовком, типом и чек-листом',
  voiceStart: 'Голосовой ввод',
  voiceStop: 'Остановить диктовку',
  privacyOn: 'Показать тексты на экране',
  privacyOff: 'Скрыть тексты на экране (приватность)',
  shortcuts: 'Справка по горячим клавишам (?)',
} as const

export const ONBOARDING_EXAMPLES: readonly string[] = [
  'Кофе с @Аней завтра в 18:30 обсудить диплом #учёба',
  'Идея: подарить маме электронную книгу на день рождения #идеи',
  'Забрать справку в поликлинике до пятницы #дела',
]

export function timeOfDayGreeting(
  now: Date = new Date(),
  screen: 'entry' | 'review' = 'entry',
): string {
  const hour = now.getHours()
  if (hour >= 5 && hour <= 11) {
    return screen === 'entry'
      ? 'Доброе утро — что в планах?'
      : 'Доброе утро · посмотрим, что на сегодня'
  }
  if (hour >= 12 && hour <= 17) {
    return screen === 'entry' ? 'Добрый день — что записать?' : 'Добрый день · как идут дела?'
  }
  if (hour >= 18 && hour <= 22) {
    return screen === 'entry' ? 'Добрый вечер — как прошёл день?' : 'Как прошёл день?'
  }
  return screen === 'entry' ? 'Тихой ночи — запишем мысль перед сном?' : 'Спокойный разбор дня'
}
