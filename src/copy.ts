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
