import { describe, expect, it, vi } from 'vitest'
import { DriveError } from './drive'
import { githubGistStore } from './github'

describe('синхронизация через приватный GitHub Gist', () => {
  it('создаёт приватный Gist при первой записи, читает и удаляет файлы', async () => {
    const onGistId = vi.fn()
    const fetchMock = vi
      .fn<typeof fetch>()
      // discoverGistId: пустой список
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      // create POST /gists
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'gist-42' }), { status: 201 }))
      // list GET /gists/gist-42
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'gist-42',
            files: {
              'meta.json': { content: '{"v":1}' },
              '_placeholder.txt': { content: 'keep' },
            },
          }),
          { status: 200 },
        ),
      )
      // read GET /gists/gist-42
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'gist-42',
            files: { 'meta.json': { content: '{"v":1}', truncated: false } },
          }),
          { status: 200 },
        ),
      )
      // delete PATCH /gists/gist-42
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'gist-42' }), { status: 200 }))

    const store = githubGistStore({
      token: 'ghp_test',
      gistId: '',
      onGistId,
      fetch: fetchMock,
      delays: [0],
    })

    expect(await store.create('meta.json', '{"v":1}')).toEqual({
      id: 'meta.json',
      name: 'meta.json',
    })
    expect(onGistId).toHaveBeenCalledWith('gist-42')
    expect(await store.list()).toEqual([{ id: 'meta.json', name: 'meta.json' }])
    expect(await store.read('meta.json')).toBe('{"v":1}')
    await expect(store.delete('meta.json')).resolves.toBeUndefined()
  })

  it('загружает raw_url при truncated: true и маппит 401 в auth', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'gist-1',
            files: {
              'snap.sb': {
                truncated: true,
                raw_url: 'https://gist.githubusercontent.com/raw/snap.sb',
              },
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response('FULL_PAYLOAD', { status: 200 }))
      .mockResolvedValueOnce(new Response('Bad credentials', { status: 401 }))

    const store = githubGistStore({
      token: 'ghp_test',
      gistId: 'gist-1',
      fetch: fetchMock,
      delays: [0],
    })

    expect(await store.read('snap.sb')).toBe('FULL_PAYLOAD')
    await expect(store.list()).rejects.toThrow(DriveError)
  })
})
