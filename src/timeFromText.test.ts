import { describe, expect, it } from 'vitest'
import { dayEvent, daySpanEvent, minuteEvent, monthEvent, seasonEvent, yearEvent } from './storage'
import { parseTimeFromText } from './timeFromText'

// 20 ноября 2026, 15:00 — от этого дня считаются «вчера» и «прошлым летом»
const now = new Date(2026, 10, 20, 15, 0)

describe('относительные дни', () => {
  it('вчера, сегодня, позавчера, завтра, послезавтра', () => {
    expect(parseTimeFromText('вчера ходил в кино', now)).toEqual(dayEvent(2026, 11, 19))
    expect(parseTimeFromText('сегодня созвон', now)).toEqual(dayEvent(2026, 11, 20))
    expect(parseTimeFromText('позавчера был у врача', now)).toEqual(dayEvent(2026, 11, 18))
    expect(parseTimeFromText('завтра встреча', now)).toEqual(dayEvent(2026, 11, 21))
    expect(parseTimeFromText('послезавтра поездка', now)).toEqual(dayEvent(2026, 11, 22))
  })

  it('будущие сдвиги: через N дней, через неделю, день недели, через месяц', () => {
    // 20 ноя 2026 — пятница
    expect(parseTimeFromText('через день сдать отчёт', now)).toEqual(dayEvent(2026, 11, 21))
    expect(parseTimeFromText('через 3 дня к стоматологу в 10:00', now)).toEqual(
      minuteEvent(2026, 11, 23, 10, 0),
    )
    expect(parseTimeFromText('через неделю созвон', now)).toEqual(dayEvent(2026, 11, 27))
    expect(parseTimeFromText('через 2 недели поездка', now)).toEqual(dayEvent(2026, 12, 4))
    expect(parseTimeFromText('в понедельник защита', now)).toEqual(dayEvent(2026, 11, 23))
    expect(parseTimeFromText('в следующую субботу на дачу', now)).toEqual(dayEvent(2026, 11, 28))
    expect(parseTimeFromText('через месяц подвести итоги', now)).toEqual(monthEvent(2026, 12))
  })

  it('вчера и точное время вместе дают минуту', () => {
    expect(parseTimeFromText('вчера в 14:30 звонил Дима', now)).toEqual(
      minuteEvent(2026, 11, 19, 14, 30),
    )
  })

  it('часть суток без числа значит сегодня', () => {
    expect(parseTimeFromText('вечером гулял', now)).toEqual(dayEvent(2026, 11, 20))
  })

  it('переход через начало месяца и года', () => {
    const first = new Date(2026, 0, 1, 9, 0)
    expect(parseTimeFromText('вчера', first)).toEqual(dayEvent(2025, 12, 31))
  })
})

describe('время суток', () => {
  it('часы с минутами', () => {
    expect(parseTimeFromText('созвон 09:05', now)).toEqual(minuteEvent(2026, 11, 20, 9, 5))
    expect(parseTimeFromText('созвон в 18.40', now)).toEqual(minuteEvent(2026, 11, 20, 18, 40))
  })

  it('часы со словом «час» и частью суток', () => {
    expect(parseTimeFromText('в 9 часов утра', now)).toEqual(minuteEvent(2026, 11, 20, 9, 0))
    expect(parseTimeFromText('в 9 вечера', now)).toEqual(minuteEvent(2026, 11, 20, 21, 0))
    expect(parseTimeFromText('в 10 часов вечера', now)).toEqual(minuteEvent(2026, 11, 20, 22, 0))
  })

  it('одинокое число без «час» временем не считается', () => {
    expect(parseTimeFromText('в 9', now)).toBeNull()
    expect(parseTimeFromText('купил 9 яблок', now)).toBeNull()
  })

  it('невозможное время не разбирается', () => {
    expect(parseTimeFromText('в 25:00', now)).toBeNull()
    expect(parseTimeFromText('в 12:75', now)).toBeNull()
  })
})

describe('дата числом и месяцем', () => {
  it('день и месяц', () => {
    expect(parseTimeFromText('12 ноября был на конференции', now)).toEqual(dayEvent(2026, 11, 12))
  })

  it('день, месяц и год', () => {
    expect(parseTimeFromText('12 ноября 2019', now)).toEqual(dayEvent(2019, 11, 12))
  })

  it('день, месяц и время', () => {
    expect(parseTimeFromText('3 марта в 10:15', now)).toEqual(minuteEvent(2026, 3, 3, 10, 15))
  })

  it('месяц без числа берётся ближайший прошедший', () => {
    expect(parseTimeFromText('в ноябре много работал', now)).toEqual(monthEvent(2026, 11))
    expect(parseTimeFromText('в марте много работал', now)).toEqual(monthEvent(2026, 3))
    expect(parseTimeFromText('в декабре было холодно', now)).toEqual(monthEvent(2025, 12))
  })

  it('невозможная дата не разбирается', () => {
    expect(parseTimeFromText('31 апреля', now)).toBeNull()
  })
})

describe('сезоны и годы', () => {
  it('сезон текущего года', () => {
    expect(parseTimeFromText('летом жил на даче', now)).toEqual(seasonEvent(2026, 'summer'))
  })

  it('прошлый и позапрошлый сезон', () => {
    expect(parseTimeFromText('прошлым летом жил на даче', now)).toEqual(seasonEvent(2025, 'summer'))
    expect(parseTimeFromText('позапрошлой осенью', now)).toEqual(seasonEvent(2024, 'autumn'))
  })

  it('зима в ноябре значит ближайшую, а в январе текущую', () => {
    expect(parseTimeFromText('зимой катались на лыжах', now)).toEqual(seasonEvent(2027, 'winter'))
    const january = new Date(2026, 0, 15, 12, 0)
    expect(parseTimeFromText('зимой катались на лыжах', january)).toEqual(
      seasonEvent(2026, 'winter'),
    )
  })

  it('год числом и словами', () => {
    expect(parseTimeFromText('в 2019 году переехал', now)).toEqual(yearEvent(2019))
    expect(parseTimeFromText('в прошлом году переехал', now)).toEqual(yearEvent(2025))
    expect(parseTimeFromText('в позапрошлом году переехал', now)).toEqual(yearEvent(2024))
    expect(parseTimeFromText('в следующем году отпуск', now)).toEqual(yearEvent(2027))
    expect(parseTimeFromText('следующим летом поездка', now)).toEqual(seasonEvent(2027, 'summer'))
  })
})

describe('когда времени нет', () => {
  it('обычный текст и пустая строка', () => {
    expect(parseTimeFromText('', now)).toBeNull()
    expect(parseTimeFromText('   ', now)).toBeNull()
    expect(parseTimeFromText('Купил хлеб и молоко', now)).toBeNull()
    expect(parseTimeFromText('Позвонить маме', now)).toBeNull()
  })

  it('регистр и «ё» не мешают', () => {
    expect(parseTimeFromText('ВЧЕРА В 9 ВЕЧЕРА', now)).toEqual(minuteEvent(2026, 11, 19, 21, 0))
    expect(parseTimeFromText('днём спал', now)).toEqual(dayEvent(2026, 11, 20))
  })
})

describe('ночь, числовые даты и диапазоны', () => {
  it('«в 12 ночи» это полночь, «в 3 ночи» остаётся тремя часами', () => {
    expect(parseTimeFromText('вчера в 12 ночи', now)).toEqual(minuteEvent(2026, 11, 19, 0, 0))
    expect(parseTimeFromText('вчера в 3 ночи', now)).toEqual(minuteEvent(2026, 11, 19, 3, 0))
    expect(parseTimeFromText('вчера в 11 ночи', now)).toEqual(minuteEvent(2026, 11, 19, 23, 0))
    expect(parseTimeFromText('вчера в 12 дня', now)).toEqual(minuteEvent(2026, 11, 19, 12, 0))
  })

  it('числовая дата с годом не превращается во время', () => {
    expect(parseTimeFromText('экзамен 15.03.2027', now)).toEqual(dayEvent(2027, 3, 15))
    expect(parseTimeFromText('экзамен 15.03.27 в 18:00', now)).toEqual(
      minuteEvent(2027, 3, 15, 18, 0),
    )
    expect(parseTimeFromText('созвон в 18.40', now)).toEqual(minuteEvent(2026, 11, 20, 18, 40))
  })

  it('диапазон дней: «с 3 по 5 марта», «1 мая - 5 мая»', () => {
    expect(parseTimeFromText('отпуск с 3 по 5 марта', now)).toEqual(
      daySpanEvent(2026, 3, 3, 2026, 3, 5),
    )
    expect(parseTimeFromText('поездка 1 мая - 5 мая', now)).toEqual(
      daySpanEvent(2026, 5, 1, 2026, 5, 5),
    )
    expect(parseTimeFromText('с 20 декабря по 5 января', now)).toEqual(
      daySpanEvent(2025, 12, 20, 2026, 1, 5),
    )
  })
})
