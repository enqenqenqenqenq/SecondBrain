import { describe, expect, it, vi } from 'vitest'
import { DriveError } from './drive'
import { parseS3ListXml, s3Store, signS3Request } from './s3'

describe('S3-совместимое хранилище', () => {
  it('извлекает файлы только нужного префикса из ListObjectsV2 XML', () => {
    const xml = `
      <ListBucketResult>
        <Contents><Key>vault/</Key></Contents>
        <Contents><Key>vault/meta.json</Key></Contents>
        <Contents><Key>vault/seg-dev1-000001.sb</Key></Contents>
        <Contents><Key>vault/nested/skip.sb</Key></Contents>
        <Contents><Key>other/meta.json</Key></Contents>
      </ListBucketResult>`
    expect(parseS3ListXml(xml, 'vault/')).toEqual([
      { id: 'meta.json', name: 'meta.json' },
      { id: 'seg-dev1-000001.sb', name: 'seg-dev1-000001.sb' },
    ])
  })

  it('формирует валидные заголовки AWS SigV4 и выполняет list/read/create/delete', async () => {
    const signed = await signS3Request({
      method: 'PUT',
      url: 'https://storage.yandexcloud.net/my-bucket/vault/meta.json',
      region: 'ru-central1',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'SECRETKEY',
      body: '{"v":1}',
      date: new Date('2026-12-06T10:00:00Z'),
    })
    expect(signed.Authorization).toContain(
      'AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE/20261206/ru-central1/s3/aws4_request',
    )
    expect(signed['x-amz-date']).toBe('20261206T100000Z')
    expect(signed['x-amz-content-sha256']).toMatch(/^[0-9a-f]{64}$/)

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          '<ListBucketResult><Contents><Key>vault/meta.json</Key></Contents></ListBucketResult>',
          {
            status: 200,
          },
        ),
      )
      .mockResolvedValueOnce(new Response('{"v":1}', { status: 200 }))
      .mockResolvedValueOnce(new Response('', { status: 200 }))
      .mockResolvedValueOnce(new Response('', { status: 404 }))

    const store = s3Store({
      endpoint: 'https://storage.yandexcloud.net',
      region: 'ru-central1',
      bucket: 'my-bucket',
      prefix: 'vault',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'SECRETKEY',
      fetch: fetchMock,
      delays: [0],
    })

    expect(await store.list()).toEqual([{ id: 'meta.json', name: 'meta.json' }])
    expect(await store.read('meta.json')).toBe('{"v":1}')
    expect(await store.create('seg.sb', 'cipher')).toEqual({ id: 'seg.sb', name: 'seg.sb' })
    await expect(store.delete('seg.sb')).resolves.toBeUndefined()
  })

  it('ошибки 403 переводит в auth', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('Forbidden', { status: 403 }))
    const store = s3Store({
      endpoint: 'https://storage.yandexcloud.net',
      region: 'ru-central1',
      bucket: 'b',
      prefix: '',
      accessKeyId: 'k',
      secretAccessKey: 's',
      fetch: fetchMock,
      delays: [0],
    })
    await expect(store.list()).rejects.toThrow(DriveError)
  })
})
