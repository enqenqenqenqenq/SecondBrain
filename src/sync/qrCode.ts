// Чистый ISO/IEC 18004 QR-кодер (Byte mode, EC Level L, версии 1–10) без внешних зависимостей

interface VersionSpec {
  version: number
  size: number
  dataCodewords: number
  ecPerBlock: number
  blocks: [number, number][] // [count, dataPerBlock]
  align: number[]
}

const VERSIONS: VersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 19, ecPerBlock: 7, blocks: [[1, 19]], align: [] },
  { version: 2, size: 25, dataCodewords: 34, ecPerBlock: 10, blocks: [[1, 34]], align: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, ecPerBlock: 15, blocks: [[1, 55]], align: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, ecPerBlock: 20, blocks: [[1, 80]], align: [6, 26] },
  { version: 5, size: 37, dataCodewords: 108, ecPerBlock: 26, blocks: [[1, 108]], align: [6, 30] },
  { version: 6, size: 41, dataCodewords: 136, ecPerBlock: 18, blocks: [[2, 68]], align: [6, 34] },
  {
    version: 7,
    size: 45,
    dataCodewords: 156,
    ecPerBlock: 20,
    blocks: [[2, 78]],
    align: [6, 22, 38],
  },
  {
    version: 8,
    size: 49,
    dataCodewords: 194,
    ecPerBlock: 24,
    blocks: [[2, 97]],
    align: [6, 24, 42],
  },
  {
    version: 9,
    size: 53,
    dataCodewords: 232,
    ecPerBlock: 30,
    blocks: [[2, 116]],
    align: [6, 26, 46],
  },
  {
    version: 10,
    size: 57,
    dataCodewords: 274,
    ecPerBlock: 18,
    blocks: [
      [2, 68],
      [2, 69],
    ],
    align: [6, 28, 50],
  },
]

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]
}

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function rsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1])
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1)
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i])
    }
    poly = next
  }
  return poly.slice(1)
}

function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGenerator(ecCount)
  const ec = new Uint8Array(ecCount)
  for (const byte of data) {
    const factor = byte ^ ec[0]
    ec.copyWithin(0, 1)
    ec[ecCount - 1] = 0
    for (let i = 0; i < ecCount; i++) {
      ec[i] ^= gfMul(gen[i], factor)
    }
  }
  return ec
}

function bchEncode(data: number, poly: number, dataBits: number, totalBits: number): number {
  const shift = totalBits - dataBits
  let rem = data << shift
  for (let i = totalBits - 1; i >= shift; i--) {
    if ((rem >>> i) & 1) rem ^= poly << (i - shift)
  }
  return (data << shift) | rem
}

export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text)
  const spec = VERSIONS.find((v) => {
    const overheadBytes = v.version >= 10 ? 3 : 2
    return bytes.length + overheadBytes <= v.dataCodewords
  })
  if (!spec) {
    throw new Error('Данные слишком длинные для QR-кода (максимум ~270 байт)')
  }

  // Битовый поток Byte mode
  const bits: number[] = []
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1)
  }
  pushBits(0b0100, 4)
  pushBits(bytes.length, spec.version >= 10 ? 16 : 8)
  for (const b of bytes) pushBits(b, 8)

  const maxBits = spec.dataCodewords * 8
  const terminator = Math.min(4, maxBits - bits.length)
  pushBits(0, terminator)
  while (bits.length % 8 !== 0) bits.push(0)

  const padBytes = [0xec, 0x11]
  let padIdx = 0
  while (bits.length < maxBits) {
    pushBits(padBytes[padIdx++ % 2], 8)
  }

  const dataCw = new Uint8Array(spec.dataCodewords)
  for (let i = 0; i < dataCw.length; i++) {
    let val = 0
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b]
    dataCw[i] = val
  }

  // Блоки и EC
  const dataBlocks: Uint8Array[] = []
  const ecBlocks: Uint8Array[] = []
  let cursor = 0
  for (const [count, len] of spec.blocks) {
    for (let i = 0; i < count; i++) {
      const slice = dataCw.slice(cursor, cursor + len)
      cursor += len
      dataBlocks.push(slice)
      ecBlocks.push(rsComputeEc(slice, spec.ecPerBlock))
    }
  }

  const interleaved: number[] = []
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length))
  for (let col = 0; col < maxDataLen; col++) {
    for (const b of dataBlocks) if (col < b.length) interleaved.push(b[col])
  }
  for (let col = 0; col < spec.ecPerBlock; col++) {
    for (const b of ecBlocks) interleaved.push(b[col])
  }

  const size = spec.size
  const modules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false))
  const reserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false))

  const setFixed = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return
    modules[r][c] = dark
    reserved[r][c] = true
  }

  const drawFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const outer = dr === -1 || dr === 7 || dc === -1 || dc === 7
        const ring = dr === 0 || dr === 6 || dc === 0 || dc === 6
        const center = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4
        setFixed(r0 + dr, c0 + dc, !outer && (ring || center))
      }
    }
  }

  drawFinder(0, 0)
  drawFinder(0, size - 7)
  drawFinder(size - 7, 0)

  for (const ar of spec.align) {
    for (const ac of spec.align) {
      if (reserved[ar][ac]) continue
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1
          setFixed(ar + dr, ac + dc, dark)
        }
      }
    }
  }

  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0
    if (!reserved[6][i]) setFixed(6, i, dark)
    if (!reserved[i][6]) setFixed(i, 6, dark)
  }

  setFixed(4 * spec.version + 9, 8, true) // dark module

  // Format bits (EC L = 01, Mask 0 = 000)
  const formatVal = bchEncode(0b01000, 0x537, 5, 15) ^ 0x5412
  for (let i = 0; i < 15; i++) {
    const bit = ((formatVal >>> i) & 1) === 1
    if (i < 6) setFixed(i, 8, bit)
    else if (i < 8) setFixed(i + 1, 8, bit)
    else setFixed(size - 15 + i, 8, bit)

    if (i < 8) setFixed(8, size - i - 1, bit)
    else if (i < 9) setFixed(8, 7, bit)
    else setFixed(8, 14 - i, bit)
  }

  if (spec.version >= 7) {
    const verVal = bchEncode(spec.version, 0x1f25, 6, 18)
    for (let i = 0; i < 18; i++) {
      const bit = ((verVal >>> i) & 1) === 1
      const a = Math.floor(i / 3)
      const b = size - 11 + (i % 3)
      setFixed(a, b, bit)
      setFixed(b, a, bit)
    }
  }

  // Zigzag placement + Mask 0 ((r + c) % 2 === 0)
  let bitIndex = 0
  const totalStreamBits = interleaved.length * 8
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const col = right - j
        const upward = ((right + 1) & 2) === 0
        const row = upward ? size - 1 - vert : vert
        if (reserved[row][col]) continue
        let dark = false
        if (bitIndex < totalStreamBits) {
          const byte = interleaved[bitIndex >>> 3]
          dark = ((byte >>> (7 - (bitIndex & 7))) & 1) === 1
          bitIndex++
        }
        modules[row][col] = dark !== ((row + col) % 2 === 0)
      }
    }
  }

  return modules
}
