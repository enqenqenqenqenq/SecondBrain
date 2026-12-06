import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, getDeviceId } from './db'
import {
  countNotes,
  createNote,
  deleteNote,
  emptyTrash,
  getNote,
  listDeletedNotes,
  listNotes,
  permanentlyDeleteNote,
  restoreNote,
  TRASH_RETENTION_DAYS,
  archiveNote,
  unarchiveNote,
  updateNote,
  watchNotes,
  watchNote,
  isUnreviewed,
  markReviewed,
  unmarkReviewed,
  toggleNoteDone,
  dayEvent,
  yearEvent,
  advanceRepeatEvent,
} from './index'
import type { EventTime } from './types'

const minute = (from: string): EventTime => ({ precision: 'minute', from, to: from })

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('создание', () => {
  it('ставит все обязательные поля', async () => {
    const note = await createNote('Позвонить')
    expect(note.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(note.text).toBe('Позвонить')
    expect(note.rev).toBe(1)
    expect(note.deletedAt).toBeNull()
    expect(note.reviewedAt).toBeNull()
    expect(note.tagIds).toEqual([])
    expect(note.timeIsAuto).toBe(true)
    expect(note.event.precision).toBe('minute')
    expect(note.event.from).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    expect(note.event.to).toBe(note.event.from)
    expect(note.createdAt).toBe(note.updatedAt)
  })

  it('время события совпадает с моментом сохранения с точностью до минуты', async () => {
    const moment = new Date(2026, 5, 1, 7, 3, 59).getTime()
    vi.spyOn(Date, 'now').mockReturnValue(moment)
    const note = await createNote('утром')
    expect(note.createdAt).toBe(moment)
    expect(note.event).toEqual({
      precision: 'minute',
      from: '2026-06-01T07:03',
      to: '2026-06-01T07:03',
    })
  })

  it('запись на границе минуты получает следующую минуту', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(new Date(2026, 5, 1, 7, 4, 0).getTime())
    expect((await createNote('на границе')).event.from).toBe('2026-06-01T07:04')
  })

  it('обрезает пробелы по краям', async () => {
    expect((await createNote('  текст \n')).text).toBe('текст')
  })

  it('не принимает пустой и пробельный текст', async () => {
    await expect(createNote('')).rejects.toThrow()
    await expect(createNote('   \n ')).rejects.toThrow()
    expect(await countNotes()).toBe(0)
  })

  it('время, заданное вручную, помечает запись как уточнённую', async () => {
    const note = await createNote('летом', {
      precision: 'season',
      from: '2024-06-01T00:00',
      to: '2024-08-31T23:59',
    })
    expect(note.timeIsAuto).toBe(false)
    expect(note.event.precision).toBe('season')
  })
})

describe('чтение', () => {
  it('находит запись по номеру, а неизвестный номер даёт пусто', async () => {
    const note = await createNote('одна')
    expect(await getNote(note.id)).toEqual(note)
    expect(await getNote('нет-такой')).toBeUndefined()
  })

  it('десять записей читаются от новых к старым', async () => {
    const times = Array.from(
      { length: 10 },
      (_, i) => `2026-11-${String(10 + i).padStart(2, '0')}T12:00`,
    )
    for (let i = 0; i < 10; i++) await createNote(`запись ${i}`, minute(times[i]))
    const list = await listNotes()
    expect(list).toHaveLength(10)
    expect(list.map((n) => n.text)).toEqual(Array.from({ length: 10 }, (_, i) => `запись ${9 - i}`))
    expect(await countNotes()).toBe(10)
  })

  it('порядок идёт по времени события, а не по времени создания', async () => {
    await createNote('позднее по событию', minute('2026-05-01T10:00'))
    await createNote('раньше по событию', minute('2020-01-01T10:00'))
    const list = await listNotes()
    expect(list.map((n) => n.text)).toEqual(['позднее по событию', 'раньше по событию'])
  })

  it('при одинаковом времени события новее та, что сохранена позже', async () => {
    const same = minute('2026-11-17T09:00')
    const now = vi.spyOn(Date, 'now')
    now.mockReturnValue(1000)
    await createNote('первая', same)
    now.mockReturnValue(2000)
    await createNote('вторая', same)
    expect((await listNotes()).map((n) => n.text)).toEqual(['вторая', 'первая'])
  })

  it('постраничное чтение', async () => {
    for (let i = 0; i < 5; i++) await createNote(`n${i}`, minute(`2026-11-1${i}T08:00`))
    expect((await listNotes({ limit: 2 })).map((n) => n.text)).toEqual(['n4', 'n3'])
    expect((await listNotes({ limit: 2, offset: 2 })).map((n) => n.text)).toEqual(['n2', 'n1'])
    expect((await listNotes({ offset: 4 })).map((n) => n.text)).toEqual(['n0'])
  })

  it('пустое хранилище даёт пустой список', async () => {
    expect(await listNotes()).toEqual([])
    expect(await countNotes()).toBe(0)
  })
})

describe('изменение', () => {
  it('меняет текст, увеличивает номер правки и время изменения', async () => {
    const now = vi.spyOn(Date, 'now')
    now.mockReturnValue(1000)
    const note = await createNote('до')
    now.mockReturnValue(5000)
    const changed = await updateNote(note.id, { text: ' после ' })
    expect(changed?.text).toBe('после')
    expect(changed?.rev).toBe(2)
    expect(changed?.updatedAt).toBe(5000)
    expect(changed?.createdAt).toBe(1000)
    expect((await getNote(note.id))?.text).toBe('после')
  })

  it('уточнение времени сбрасывает отметку автоматического времени', async () => {
    const note = await createNote('весной')
    const changed = await updateNote(note.id, {
      event: { precision: 'season', from: '2025-03-01T00:00', to: '2025-05-31T23:59' },
    })
    expect(changed?.timeIsAuto).toBe(false)
    expect(changed?.event.precision).toBe('season')
    expect(changed?.text).toBe('весной')
  })

  it('отметка «дополнено» и теги сохраняются', async () => {
    const note = await createNote('что-то')
    const changed = await updateNote(note.id, { reviewedAt: 777, tagIds: ['a', 'b'] })
    expect(changed?.reviewedAt).toBe(777)
    expect(changed?.tagIds).toEqual(['a', 'b'])
  })

  it('пустой текст отклоняется, запись не меняется', async () => {
    const note = await createNote('осталось')
    await expect(updateNote(note.id, { text: '  ' })).rejects.toThrow()
    expect((await getNote(note.id))?.rev).toBe(1)
  })

  it('неизвестная запись даёт пусто', async () => {
    expect(await updateNote('нет-такой', { text: 'x' })).toBeUndefined()
  })
})

describe('удаление', () => {
  it('удалённая запись пропадает из чтения и счёта, но остаётся в базе', async () => {
    const a = await createNote('остаётся', minute('2026-11-10T10:00'))
    const b = await createNote('удаляется', minute('2026-11-11T10:00'))
    expect(await deleteNote(b.id)).toBe(true)
    expect((await listNotes()).map((n) => n.id)).toEqual([a.id])
    expect(await countNotes()).toBe(1)
    expect(await getNote(b.id)).toBeUndefined()
    const raw = await db.notes.get(b.id)
    expect(raw?.deletedAt).not.toBeNull()
    expect(raw?.rev).toBe(2)
  })

  it('повторное удаление и удаление неизвестной записи ничего не делают', async () => {
    const note = await createNote('x')
    expect(await deleteNote(note.id)).toBe(true)
    expect(await deleteNote(note.id)).toBe(false)
    expect(await deleteNote('нет-такой')).toBe(false)
  })

  it('удалённую запись нельзя изменить', async () => {
    const note = await createNote('x')
    await deleteNote(note.id)
    expect(await updateNote(note.id, { text: 'y' })).toBeUndefined()
  })

  it('отмена удаления возвращает запись на место', async () => {
    const note = await createNote('вернуть')
    await deleteNote(note.id)
    expect(await restoreNote(note.id)).toBe(true)
    expect((await getNote(note.id))?.text).toBe('вернуть')
    expect(await countNotes()).toBe(1)
    expect(await restoreNote(note.id)).toBe(false)
  })
})

describe('устройство и сохранность', () => {
  it('номер устройства создаётся один раз и ставится в записи', async () => {
    const id = await getDeviceId()
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(await getDeviceId()).toBe(id)
    expect((await createNote('a')).deviceId).toBe(id)
  })

  it('после закрытия и повторного открытия базы записи на месте', async () => {
    const note = await createNote('переживёт перезапуск')
    db.close()
    await db.open()
    expect((await getNote(note.id))?.text).toBe('переживёт перезапуск')
    expect(await countNotes()).toBe(1)
  })
})

describe('наблюдение', () => {
  it('сообщает список сразу и после каждого изменения', async () => {
    const seen: string[][] = []
    const stop = watchNotes((notes) => seen.push(notes.map((n) => n.text)))
    await vi.waitFor(() => expect(seen.at(-1)).toEqual([]))
    const note = await createNote('первая')
    await vi.waitFor(() => expect(seen.at(-1)).toEqual(['первая']))
    await deleteNote(note.id)
    await vi.waitFor(() => expect(seen.at(-1)).toEqual([]))
    stop()
  })

  it('после остановки больше не сообщает', async () => {
    let calls = 0
    const stop = watchNotes(() => calls++)
    await vi.waitFor(() => expect(calls).toBeGreaterThan(0))
    stop()
    const before = calls
    await createNote('после остановки')
    await new Promise((r) => setTimeout(r, 50))
    expect(calls).toBe(before)
  })
})

describe('неразобранные записи', () => {
  it('новая запись неразобранная, после отметки «дополнено» уходит из этого списка', async () => {
    const a = await createNote('быстрая')
    const b = await createNote('другая')
    expect((await listNotes()).filter(isUnreviewed)).toHaveLength(2)
    await updateNote(a.id, { reviewedAt: Date.now() })
    const notes = await listNotes()
    expect(notes.filter(isUnreviewed).map((n) => n.id)).toEqual([b.id])
    // в ленте разобранная запись остаётся
    expect(notes).toHaveLength(2)
  })

  it('удалённая запись в неразобранных не показывается', async () => {
    const a = await createNote('лишняя')
    await deleteNote(a.id)
    expect((await listNotes()).filter(isUnreviewed)).toHaveLength(0)
  })

  it('отметку можно снять, запись снова неразобранная', async () => {
    const a = await createNote('вернуть')
    await updateNote(a.id, { reviewedAt: 123 })
    expect(isUnreviewed((await getNote(a.id))!)).toBe(false)
    await updateNote(a.id, { reviewedAt: null })
    expect(isUnreviewed((await getNote(a.id))!)).toBe(true)
  })
})

describe('наблюдение за одной записью', () => {
  it('сообщает запись, её изменения и удаление', async () => {
    const note = await createNote('до правки')
    const seen: (string | undefined)[] = []
    const stop = watchNote(note.id, (n) => seen.push(n?.text))
    await vi.waitFor(() => expect(seen.at(-1)).toBe('до правки'))
    await updateNote(note.id, { text: 'после правки' })
    await vi.waitFor(() => expect(seen.at(-1)).toBe('после правки'))
    await deleteNote(note.id)
    await vi.waitFor(() => expect(seen.at(-1)).toBeUndefined())
    await restoreNote(note.id)
    await vi.waitFor(() => expect(seen.at(-1)).toBe('после правки'))
    stop()
  })

  it('для неизвестной записи сообщает пусто, чужие правки не мешают', async () => {
    const other = await createNote('чужая')
    const seen: (string | undefined)[] = []
    const stop = watchNote('нет-такой', (n) => seen.push(n?.text))
    await vi.waitFor(() => expect(seen).toEqual([undefined]))
    await updateNote(other.id, { text: 'чужая изменена' })
    await new Promise((r) => setTimeout(r, 50))
    expect(seen.every((x) => x === undefined)).toBe(true)
    stop()
  })
})

describe('отметка «дополнено»', () => {
  it('ставит время отметки, запись уходит из неразобранных и остаётся в ленте', async () => {
    const a = await createNote('быстрая')
    const b = await createNote('другая')
    const done = (await markReviewed(a.id))!
    expect(done.reviewedAt).toBeGreaterThan(0)
    expect(done.text).toBe('быстрая')
    expect(done.rev).toBe(a.rev + 1)
    const notes = await listNotes()
    expect(notes).toHaveLength(2)
    expect(notes.filter(isUnreviewed).map((n) => n.id)).toEqual([b.id])
  })

  it('повторная отметка ничего не меняет: время и номер правки прежние', async () => {
    const a = await createNote('раз')
    const first = (await markReviewed(a.id))!
    const second = (await markReviewed(a.id))!
    expect(second).toEqual(first)
    expect((await db.notes.get(a.id))?.rev).toBe(first.rev)
  })

  it('двойное нажатие подряд даёт одну правку', async () => {
    const a = await createNote('раз')
    await Promise.all([markReviewed(a.id), markReviewed(a.id)])
    expect((await db.notes.get(a.id))?.rev).toBe(a.rev + 1)
  })

  it('снятие отметки возвращает запись в неразобранные, повторное снятие ничего не меняет', async () => {
    const a = await createNote('вернуть')
    await markReviewed(a.id)
    const back = (await unmarkReviewed(a.id))!
    expect(back.reviewedAt).toBeNull()
    expect(isUnreviewed(back)).toBe(true)
    expect(back.rev).toBe(a.rev + 2)
    await unmarkReviewed(a.id)
    expect((await db.notes.get(a.id))?.rev).toBe(a.rev + 2)
  })

  it('неразобранную запись снимать нечего: номер правки не растёт', async () => {
    const a = await createNote('новая')
    expect(await unmarkReviewed(a.id)).toEqual(a)
  })

  it('нет такой записи или она удалена: undefined, ничего не меняется', async () => {
    expect(await markReviewed('нет')).toBeUndefined()
    expect(await unmarkReviewed('нет')).toBeUndefined()
    const a = await createNote('лишняя')
    await deleteNote(a.id)
    const before = await db.notes.get(a.id)
    expect(await markReviewed(a.id)).toBeUndefined()
    expect(await unmarkReviewed(a.id)).toBeUndefined()
    expect(await db.notes.get(a.id)).toEqual(before)
  })

  it('отметка переживает правку текста и возвращение удалённой записи', async () => {
    const a = await createNote('до')
    await markReviewed(a.id)
    const stamp = (await getNote(a.id))!.reviewedAt
    await updateNote(a.id, { text: 'после' })
    await deleteNote(a.id)
    await restoreNote(a.id)
    expect((await getNote(a.id))?.reviewedAt).toBe(stamp)
  })

  it('слежение за записью сообщает о смене отметки', async () => {
    const a = await createNote('смотрим')
    const seen: (number | null | undefined)[] = []
    const stop = watchNote(a.id, (n) => seen.push(n?.reviewedAt))
    await vi.waitFor(() => expect(seen).toEqual([null]))
    await markReviewed(a.id)
    await vi.waitFor(() => expect(seen.at(-1)).toEqual(expect.any(Number)))
    await unmarkReviewed(a.id)
    await vi.waitFor(() => expect(seen.at(-1)).toBeNull())
    stop()
  })
})

describe('выполнение и повтор задач', () => {
  it('при выполнении повторяющейся задачи автоматически создаётся следующая открытая копия', async () => {
    const first = await createNote('Зарядка', dayEvent(2026, 12, 6), {
      kind: 'task',
      repeat: 'daily',
      remindMinutes: 15,
      checklist: [{ id: 'c1', text: 'Разминка', done: true }],
    })
    const done = await toggleNoteDone(first.id)
    expect(done?.doneAt).toEqual(expect.any(Number))

    const all = await listNotes()
    expect(all).toHaveLength(2)
    const nextCopy = all.find((n) => n.id !== first.id)!
    expect(nextCopy.text).toBe('Зарядка')
    expect(nextCopy.doneAt).toBeUndefined()
    expect(nextCopy.event).toEqual(dayEvent(2026, 12, 7))
    expect(nextCopy.repeat).toBe('daily')
    expect(nextCopy.remindMinutes).toBe(15)
    expect(nextCopy.checklist?.[0].done).toBe(false)
  })

  it('снять и снова отметить выполнение не плодит копии повтора', async () => {
    const first = await createNote('Зарядка', dayEvent(2026, 12, 6), {
      kind: 'task',
      repeat: 'daily',
    })
    await toggleNoteDone(first.id)
    await toggleNoteDone(first.id)
    await toggleNoteDone(first.id)
    expect(await listNotes()).toHaveLength(2)
  })

  it('годовое событие с повтором переходит на следующий год, а не на один день', () => {
    expect(advanceRepeatEvent(yearEvent(2026), 'yearly')).toEqual(yearEvent(2027))
  })
})

describe('архив и корзина', () => {
  it('переносит запись в архив и возвращает обратно с ростом rev', async () => {
    const n = await createNote('Архивная заметка')
    const archived = await archiveNote(n.id)
    expect(archived?.archivedAt).toEqual(expect.any(Number))
    expect(archived?.rev).toBe(2)

    const again = await archiveNote(n.id)
    expect(again?.rev).toBe(2)

    const restored = await unarchiveNote(n.id)
    expect(restored?.archivedAt).toBeNull()
    expect(restored?.rev).toBe(3)
  })

  it('фильтрует корзину по сроку 30 дней и поддерживает окончательное удаление', async () => {
    const nowSpy = vi.spyOn(Date, 'now')
    const t0 = new Date(2026, 10, 1, 10, 0).getTime()
    nowSpy.mockReturnValue(t0)
    const oldNote = await createNote('Старая удалённая')
    await deleteNote(oldNote.id)

    const tFresh = t0 + (TRASH_RETENTION_DAYS - 2) * 86_400_000
    nowSpy.mockReturnValue(tFresh)
    const freshNote = await createNote('Недавно удалённая')
    await deleteNote(freshNote.id)

    const checkTime = t0 + (TRASH_RETENTION_DAYS + 1) * 86_400_000
    const trash = await listDeletedNotes(checkTime)
    expect(trash.map((n) => n.id)).toEqual([freshNote.id])

    expect(await permanentlyDeleteNote(freshNote.id)).toBe(true)
    expect(await db.notes.get(freshNote.id)).toBeUndefined()

    const countCleared = await emptyTrash()
    expect(countCleared).toBe(1)
    expect(await db.notes.get(oldNote.id)).toBeUndefined()
  })
})
