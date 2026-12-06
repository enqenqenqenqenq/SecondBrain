import { describe, expect, it } from 'vitest'
import { encodeQrMatrix } from './qrCode'

describe('encodeQrMatrix', () => {
  it('строит матрицу нужного размера с поисковыми квадратами', () => {
    const small = encodeQrMatrix('secondbrain://note?test=1')
    expect(small.length).toBeGreaterThanOrEqual(21)
    expect(small.length).toBe(small[0].length)
    // Левый верхний поисковый квадрат 7x7: углы тёмные
    expect(small[0][0]).toBe(true)
    expect(small[0][6]).toBe(true)
    expect(small[6][0]).toBe(true)
    expect(small[3][3]).toBe(true)
    expect(small[1][1]).toBe(false)
  })

  it('отклоняет слишком длинные строки свыше лимита версий 1–10', () => {
    expect(() => encodeQrMatrix('x'.repeat(400))).toThrow()
  })
})
