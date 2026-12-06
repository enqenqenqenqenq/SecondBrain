import { describe, expect, it, vi } from 'vitest'
import { DriveError } from './drive'
import { withRetry } from './retry'

describe('повтор при сбоях сети', () => {
  it('повторяет временную ошибку и возвращает успех', async () => {
    const work = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new DriveError('network', 'Нет сети'))
      .mockResolvedValueOnce('готово')
    const sleeps: number[] = []

    const res = await withRetry(work, {
      delays: [50, 100],
      sleep: async (ms) => {
        sleeps.push(ms)
      },
    })

    expect(res).toBe('готово')
    expect(work).toHaveBeenCalledTimes(2)
    expect(sleeps).toEqual([50])
  })

  it('не повторяет постоянную ошибку авторизации', async () => {
    const work = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(new DriveError('auth', 'Неверный пароль', 401))

    await expect(withRetry(work, { delays: [50], sleep: async () => {} })).rejects.toThrow(
      'Неверный пароль',
    )
    expect(work).toHaveBeenCalledTimes(1)
  })
})
