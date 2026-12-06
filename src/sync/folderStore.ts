import type { RemoteFile, RemoteStore } from './types'

export interface FileEntryHandleLike {
  kind: 'file' | 'directory'
  getFile(): Promise<{ text(): Promise<string> }>
  createWritable(): Promise<{
    write(data: string): Promise<void>
    close(): Promise<void>
  }>
}

export interface FolderHandleLike {
  name: string
  entries(): AsyncIterable<[string, { kind: 'file' | 'directory' }]>
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileEntryHandleLike>
  removeEntry(name: string): Promise<void>
}

let activeFolder: FolderHandleLike | null = null

export function setSelectedFolderHandle(handle: FolderHandleLike | null): void {
  activeFolder = handle
}

export function getSelectedFolderHandle(): FolderHandleLike | null {
  return activeFolder
}

export function isFolderSyncSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window
}

export async function pickSyncFolder(): Promise<FolderHandleLike> {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts: { mode: 'readwrite' }) => Promise<FolderHandleLike>
    }
  ).showDirectoryPicker
  if (!picker) {
    throw new Error('Этот браузер не поддерживает прямой доступ к папке')
  }
  const handle = await picker({ mode: 'readwrite' })
  setSelectedFolderHandle(handle)
  return handle
}

// Хранилище синхронизации в выбранной локальной папке (для Yandex.Диск / Dropbox / Syncthing папок на ПК)
export function folderStore(dir: FolderHandleLike): RemoteStore {
  return {
    async list(): Promise<RemoteFile[]> {
      const files: RemoteFile[] = []
      for await (const [name, entry] of dir.entries()) {
        if (entry.kind === 'file') {
          files.push({ id: name, name })
        }
      }
      return files
    },

    async read(id: string): Promise<string> {
      const fh = await dir.getFileHandle(id)
      const file = await fh.getFile()
      return file.text()
    },

    async create(name: string, content: string): Promise<RemoteFile> {
      const fh = await dir.getFileHandle(name, { create: true })
      const writable = await fh.createWritable()
      await writable.write(content)
      await writable.close()
      return { id: name, name }
    },

    async delete(id: string): Promise<void> {
      try {
        await dir.removeEntry(id)
      } catch (err) {
        if ((err as { name?: string })?.name === 'NotFoundError') return
        throw err
      }
    },
  }
}
