import { describe, expect, it } from 'vitest'
import { buildZip } from './zip'

describe('buildZip', () => {
  it('формирует валидный PKZIP-контейнер с UTF-8 именами файлов', () => {
    const bytes = buildZip([
      { path: 'README.md', content: 'Привет, мир' },
      { path: 'notes/заметка.md', content: 'Текст заметки' },
    ])
    const view = new DataView(bytes.buffer)
    expect(view.getUint32(0, true)).toBe(0x04034b50)

    const eocdOffset = bytes.length - 22
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50)
    expect(view.getUint16(eocdOffset + 8, true)).toBe(2)
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2)

    const decoded = new TextDecoder().decode(bytes)
    expect(decoded).toContain('notes/заметка.md')
    expect(decoded).toContain('Привет, мир')
  })
})
