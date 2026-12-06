export interface DiffSegment {
  text: string
  changed: boolean
}

// Сравнивает два текста по токенам (слова и пробелы) с помощью LCS для наглядной подсветки
// отличий при разборе конфликта синхронизации.
export function diffWords(baseText: string, otherText: string): DiffSegment[] {
  const a = baseText.split(/(\s+)/)
  const b = otherText.split(/(\s+)/)
  const m = a.length
  const n = b.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0))

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }

  const out: DiffSegment[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ text: a[i], changed: false })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ text: a[i], changed: true })
      i++
    } else {
      j++
    }
  }
  while (i < m) {
    out.push({ text: a[i], changed: true })
    i++
  }

  const merged: DiffSegment[] = []
  for (const seg of out) {
    const prev = merged.at(-1)
    if (prev && prev.changed === seg.changed) prev.text += seg.text
    else if (seg.text) merged.push({ ...seg })
  }
  return merged
}

export function combineConflictTexts(first: string, second: string): string {
  const a = first.trim()
  const b = second.trim()
  if (!a) return b
  if (!b || a === b) return a
  return `${a}\n\n---\n${b}`
}
