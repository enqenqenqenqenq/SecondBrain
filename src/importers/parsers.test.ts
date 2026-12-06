import { describe, expect, it } from 'vitest'
import { parseMarkdownFiles, parseTelegramExport, parseVcard } from './parsers'

describe('импорт Markdown / Obsidian', () => {
  it('читает frontmatter, wikilinks, теги и чек-листы', () => {
    const drafts = parseMarkdownFiles([
      {
        name: 'meeting.md',
        content:
          '---\ntitle: Встреча в офисе\ndate: 2026-12-01\ntags: [работа, команда]\n---\n\n' +
          'Обсудили [[План Q1|план на квартал]] с [[Анна]]. #срочно\n\n' +
          '- [ ] Отправить макет\n- [x] Согласовать бюджет\n',
      },
    ])
    expect(drafts).toHaveLength(1)
    expect(drafts[0].title).toBe('Встреча в офисе')
    expect(drafts[0].event?.from).toBe('2026-12-01T00:00')
    expect(drafts[0].text).toContain('план на квартал')
    expect(drafts[0].text).toContain('Анна')
    expect(drafts[0].text).not.toContain('[[')
    expect(drafts[0].tagIds).toEqual(['работа', 'команда', 'срочно'])
    expect(drafts[0].checklist).toHaveLength(2)
    expect(drafts[0].checklist[0].done).toBe(false)
    expect(drafts[0].checklist[1].done).toBe(true)
  })
})

describe('импорт Telegram result.json', () => {
  it('читает составные сообщения и дату', () => {
    const json = JSON.stringify({
      name: 'Избранное',
      messages: [
        { type: 'service', text: '' },
        {
          type: 'message',
          date: '2026-12-05T14:20:00',
          from: 'Тимофей',
          text: ['Идея по ', { type: 'bold', text: 'SecondBrain' }, ' #идея'],
        },
      ],
    })
    const drafts = parseTelegramExport(json)
    expect(drafts).toHaveLength(1)
    expect(drafts[0].title).toBe('Избранное')
    expect(drafts[0].text).toBe('Тимофей: Идея по SecondBrain #идея')
    expect(drafts[0].event?.from).toBe('2026-12-05T14:20')
    expect(drafts[0].tagIds).toEqual(['идея'])
  })
})

describe('импорт контактов vCard (.vcf)', () => {
  it('читает ФИО, Quoted-Printable, день рождения и телефон', () => {
    const vcf =
      'BEGIN:VCARD\r\n' +
      'VERSION:3.0\r\n' +
      'FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D0=98=D0=B2=D0=B0=D0=BD =D0=9F=D0=B5=D1=82=D1=80=D0=BE=D0=B2\r\n' +
      'NICKNAME:Ваня\r\n' +
      'BDAY:1998-04-15\r\n' +
      'TEL:+7 999 123-45-67\r\n' +
      'ADR:;;ул. Ленина 5;Москва\r\n' +
      'END:VCARD\r\n'
    const contacts = parseVcard(vcf)
    expect(contacts).toHaveLength(1)
    expect(contacts[0].name).toBe('Иван Петров')
    expect(contacts[0].aliases).toEqual(['Ваня'])
    expect(contacts[0].birthday).toEqual({ year: 1998, month: 4, day: 15 })
    expect(contacts[0].facts).toEqual([
      { label: 'Телефон', value: '+7 999 123-45-67' },
      { label: 'Адрес', value: 'ул. Ленина 5, Москва' },
    ])
    expect(contacts[0].address).toBe('')
  })
})
