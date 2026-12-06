// Скачивание бинарных данных (например, ZIP-архива) как файла
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

// Скачивание текста как файла
export function download(content: string, name: string, type: string) {
  downloadBlob(new Blob([content], { type }), name)
}
