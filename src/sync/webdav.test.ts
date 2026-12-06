import { describe, expect, it } from 'vitest'
import { DriveError } from './drive'
import { parsePropfindXml, webdavStore } from './webdav'

function fakeWebDav() {
  const files = new Map<string, string>()
  let folderCreated = false

  const fetcher = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input))
    const method = init.method ?? 'GET'
    const auth = (init.headers as Record<string, string>)?.Authorization
    if (!auth?.startsWith('Basic ')) return new Response('Unauthorized', { status: 401 })

    if (method === 'MKCOL') {
      folderCreated = true
      return new Response(null, { status: 201 })
    }
    if (method === 'PROPFIND') {
      if (!folderCreated) return new Response('Not Found', { status: 404 })
      const entries = [...files.keys()]
        .map(
          (name) =>
            `<D:response><D:href>${url.pathname}${encodeURIComponent(name)}</D:href></D:response>`,
        )
        .join('')
      return new Response(
        `<?xml version="1.0"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>${url.pathname}</D:href></D:response>${entries}</D:multistatus>`,
        { status: 207 },
      )
    }
    const name = decodeURIComponent(url.pathname.split('/').pop() ?? '')
    if (method === 'PUT') {
      files.set(name, String(init.body ?? ''))
      return new Response(null, { status: 201 })
    }
    if (method === 'GET') {
      if (!files.has(name)) return new Response('Not Found', { status: 404 })
      return new Response(files.get(name)!)
    }
    if (method === 'DELETE') {
      if (!files.delete(name)) return new Response('Not Found', { status: 404 })
      return new Response(null, { status: 204 })
    }
    return new Response('Method Not Allowed', { status: 405 })
  }) as typeof fetch

  return { files, fetcher, createdFolder: () => folderCreated }
}

describe('WebDAV хранилище', () => {
  it('разбирает XML ответа PROPFIND, пропуская саму папку и подкаталоги', () => {
    const xml = `
      <d:multistatus xmlns:d="DAV:">
        <d:response><d:href>/SecondBrain/</d:href></d:response>
        <d:response><d:href>/SecondBrain/meta.json</d:href></d:response>
        <d:response><d:href>/SecondBrain/seg-a-1.sb</d:href></d:response>
        <d:response><d:href>/SecondBrain/nested/skip.txt</d:href></d:response>
      </d:multistatus>`
    expect(parsePropfindXml(xml, 'https://webdav.yandex.ru/SecondBrain/')).toEqual([
      { id: 'meta.json', name: 'meta.json' },
      { id: 'seg-a-1.sb', name: 'seg-a-1.sb' },
    ])
  })

  it('автоматически создаёт папку MKCOL и выполняет CRUD операции', async () => {
    const dav = fakeWebDav()
    const store = webdavStore({
      url: 'https://webdav.yandex.ru/SecondBrain',
      username: 'user@ya.ru',
      password: 'app-password',
      fetch: dav.fetcher,
      delays: [],
    })

    expect(await store.list()).toEqual([])
    expect(dav.createdFolder()).toBe(true)

    const created = await store.create('meta.json', '{"v":1}')
    expect(created).toEqual({ id: 'meta.json', name: 'meta.json' })
    expect(await store.read('meta.json')).toBe('{"v":1}')
    expect(await store.list()).toEqual([{ id: 'meta.json', name: 'meta.json' }])

    await store.delete('meta.json')
    await store.delete('missing.json')
    expect(await store.list()).toEqual([])
  })

  it('возвращает DriveError auth при отказе 401', async () => {
    const store = webdavStore({
      url: 'https://webdav.yandex.ru/SecondBrain/',
      username: 'u',
      password: 'p',
      fetch: (async () => new Response('Denied', { status: 401 })) as typeof fetch,
      delays: [],
    })
    await expect(store.list()).rejects.toMatchObject({ failure: 'auth', name: DriveError.name })
  })
})
