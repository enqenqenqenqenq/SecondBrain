import { describe, expect, it } from 'vitest'
import { isSbrainPackage, openSbrainPackage, sealSbrainPackage } from './sbrainPackage'
import { VaultError } from './vault'
import { EXPORT_FORMAT, EXPORT_VERSION, dayEvent } from '../storage'
import type { ExportFile } from '../storage'

const sampleFile: ExportFile = {
  format: EXPORT_FORMAT,
  version: EXPORT_VERSION,
  exportedAt: '2026-12-06T00:00:00.000Z',
  notes: [
    {
      id: 'n1',
      text: 'Секретная заметка для переноса',
      event: dayEvent(2026, 12, 6),
      timeIsAuto: false,
      reviewedAt: null,
      tagIds: [],
      createdAt: 100,
      updatedAt: 100,
      rev: 1,
      deviceId: 'dev1',
      deletedAt: null,
    },
  ],
  cards: [],
  links: [],
}

describe('зашифрованный пакет .sbrain', () => {
  it('упаковывает и расшифровывает с тем же паролем', async () => {
    const raw = await sealSbrainPackage(sampleFile, 'длинный-надёжный-пароль', 1000)
    expect(isSbrainPackage(raw)).toBe(true)
    expect(raw).not.toContain('Секретная заметка')

    const opened = await openSbrainPackage(raw, 'длинный-надёжный-пароль', 1000)
    expect(opened.ok).toBe(true)
    if (opened.ok) {
      expect(opened.data.notes).toHaveLength(1)
      expect(opened.data.notes[0].text).toBe('Секретная заметка для переноса')
    }
  })

  it('отклоняет неверный пароль с VaultError wrong-password', async () => {
    const raw = await sealSbrainPackage(sampleFile, 'правильный-пароль-1', 1000)
    const err = await openSbrainPackage(raw, 'другой-пароль-2', 1000).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(VaultError)
    expect((err as VaultError).code).toBe('wrong-password')
  })

  it('не путает обычный JSON с .sbrain', () => {
    expect(isSbrainPackage('{"format":"secondbrain-export"}')).toBe(false)
    expect(isSbrainPackage('не-json')).toBe(false)
  })
})
