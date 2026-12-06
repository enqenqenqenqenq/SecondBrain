import { describe, expect, it } from 'vitest'
import { folderStore } from './folderStore'
import type { FileEntryHandleLike, FolderHandleLike } from './folderStore'

function fakeFolder(): FolderHandleLike {
  const map = new Map<string, string>()

  const makeFileHandle = (name: string): FileEntryHandleLike => ({
    kind: 'file',
    async getFile() {
      const content = map.get(name)
      if (content === undefined) throw new Error('NotFound')
      return {
        async text() {
          return content
        },
      }
    },
    async createWritable() {
      let buffer = ''
      return {
        async write(data: string) {
          buffer = data
        },
        async close() {
          map.set(name, buffer)
        },
      }
    },
  })

  return {
    name: 'SecondBrainSync',
    async *entries() {
      for (const name of map.keys()) {
        yield [name, { kind: 'file' }]
      }
      yield ['subfolder', { kind: 'directory' }]
    },
    async getFileHandle(name, opts) {
      if (!map.has(name) && !opts?.create) {
        const err = new Error('Not found')
        err.name = 'NotFoundError'
        throw err
      }
      return makeFileHandle(name)
    },
    async removeEntry(name) {
      if (!map.delete(name)) {
        const err = new Error('Not found')
        err.name = 'NotFoundError'
        throw err
      }
    },
  }
}

describe('синхронизация через локальную папку', () => {
  it('читает, создаёт, перечисляет только файлы и удаляет без ошибок', async () => {
    const store = folderStore(fakeFolder())
    expect(await store.list()).toEqual([])

    const created = await store.create('meta.json', '{"v":1}')
    expect(created).toEqual({ id: 'meta.json', name: 'meta.json' })
    expect(await store.read('meta.json')).toBe('{"v":1}')
    expect(await store.list()).toEqual([{ id: 'meta.json', name: 'meta.json' }])

    await store.delete('meta.json')
    await store.delete('missing.json')
    expect(await store.list()).toEqual([])
  })
})
