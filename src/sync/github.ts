import { recordSyncDiagnostic } from './diagnostics'
import { DriveError } from './drive'
import { withRetry } from './retry'
import type { RemoteFile, RemoteStore } from './types'

export interface GitHubSyncConfig {
  token: string
  gistId: string
}

const GITHUB_STORAGE_KEY = 'sbGithubSyncConfig'
const GIST_DESCRIPTION = 'SecondBrain encrypted sync vault'
const API_BASE = 'https://api.github.com'

export function loadGitHubSyncConfig(): GitHubSyncConfig {
  try {
    const raw = globalThis.localStorage?.getItem(GITHUB_STORAGE_KEY)
    if (!raw) return { token: '', gistId: '' }
    const parsed = JSON.parse(raw) as Partial<GitHubSyncConfig>
    return {
      token: typeof parsed.token === 'string' ? parsed.token.trim() : '',
      gistId: typeof parsed.gistId === 'string' ? parsed.gistId.trim() : '',
    }
  } catch {
    return { token: '', gistId: '' }
  }
}

export function saveGitHubSyncConfig(config: GitHubSyncConfig): void {
  try {
    globalThis.localStorage?.setItem(
      GITHUB_STORAGE_KEY,
      JSON.stringify({
        token: config.token.trim(),
        gistId: config.gistId.trim(),
      }),
    )
  } catch {
    // в приватном режиме хранилище может быть недоступно
  }
}

interface GistFileEntry {
  filename?: string
  content?: string
  truncated?: boolean
  raw_url?: string
}

interface GistPayload {
  id: string
  description?: string | null
  files?: Record<string, GistFileEntry | null>
}

function mapGitHubError(status: number): DriveError {
  recordSyncDiagnostic({
    stage: 'drive',
    status,
    code: 'github',
    message: `GitHub Gist ответил HTTP ${status}`,
  })
  if (status === 401 || status === 403) {
    return new DriveError('auth', `GitHub отклонил токен PAT (${status})`, status)
  }
  if (status === 429 || status >= 500) {
    return new DriveError('busy', `GitHub временно перегружен (${status})`, status)
  }
  return new DriveError('other', `GitHub Gist ответил ${status}`, status)
}

export interface GitHubGistOptions extends GitHubSyncConfig {
  fetch?: typeof fetch
  delays?: number[]
  sleep?: (ms: number) => Promise<void>
  onGistId?: (id: string) => void
}

export function githubGistStore(options: GitHubGistOptions): RemoteStore {
  const token = options.token.trim()
  let gistId = options.gistId.trim()
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const retryOpts = {
    ...(options.delays !== undefined && { delays: options.delays }),
    ...(options.sleep !== undefined && { sleep: options.sleep }),
  }

  async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
    if (!token) throw new DriveError('auth', 'Укажите GitHub Personal Access Token (scope: gist)')
    return withRetry(async () => {
      let res: Response
      try {
        res = await doFetch(url, {
          ...init,
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            ...(init.headers as Record<string, string>),
          },
        })
      } catch {
        recordSyncDiagnostic({
          stage: 'drive',
          code: 'network',
          message: 'Нет связи с GitHub',
        })
        throw new DriveError('network', 'Нет связи с GitHub')
      }
      if (res.status === 429 || res.status >= 500) throw mapGitHubError(res.status)
      return res
    }, retryOpts)
  }

  async function discoverGistId(): Promise<string> {
    if (gistId) return gistId
    const res = await apiFetch(`${API_BASE}/gists?per_page=100`)
    if (!res.ok) throw mapGitHubError(res.status)
    const list = (await res.json()) as GistPayload[]
    const existing = list.find((g) => g.description === GIST_DESCRIPTION)
    if (existing) {
      gistId = existing.id
      options.onGistId?.(gistId)
    }
    return gistId
  }

  async function loadGist(id: string): Promise<GistPayload> {
    const res = await apiFetch(`${API_BASE}/gists/${encodeURIComponent(id)}`)
    if (!res.ok) throw mapGitHubError(res.status)
    return (await res.json()) as GistPayload
  }

  return {
    async list(): Promise<RemoteFile[]> {
      const id = await discoverGistId()
      if (!id) return []
      const gist = await loadGist(id)
      const out: RemoteFile[] = []
      for (const [name, entry] of Object.entries(gist.files ?? {})) {
        if (!entry || name === '_placeholder.txt') continue
        out.push({ id: name, name })
      }
      return out
    },

    async read(id: string): Promise<string> {
      const resolvedId = await discoverGistId()
      if (!resolvedId) throw new DriveError('other', 'Приватный Gist не найден')
      const gist = await loadGist(resolvedId)
      const entry = gist.files?.[id]
      if (!entry) throw new DriveError('other', `Файл ${id} не найден в Gist`)
      if (entry.truncated && entry.raw_url) {
        const rawRes = await apiFetch(entry.raw_url)
        if (!rawRes.ok) throw mapGitHubError(rawRes.status)
        return rawRes.text()
      }
      return entry.content ?? ''
    },

    async create(name: string, content: string): Promise<RemoteFile> {
      const resolvedId = await discoverGistId()
      if (!resolvedId) {
        const res = await apiFetch(`${API_BASE}/gists`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            description: GIST_DESCRIPTION,
            public: false,
            files: { [name]: { content } },
          }),
        })
        if (!res.ok) throw mapGitHubError(res.status)
        const created = (await res.json()) as GistPayload
        gistId = created.id
        options.onGistId?.(gistId)
        return { id: name, name }
      }
      const res = await apiFetch(`${API_BASE}/gists/${encodeURIComponent(resolvedId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: { [name]: { content } } }),
      })
      if (!res.ok) throw mapGitHubError(res.status)
      return { id: name, name }
    },

    async delete(id: string): Promise<void> {
      const resolvedId = await discoverGistId()
      if (!resolvedId) return
      const res = await apiFetch(`${API_BASE}/gists/${encodeURIComponent(resolvedId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: { [id]: null } }),
      })
      if (res.status === 404 || res.status === 422) return
      if (!res.ok) throw mapGitHubError(res.status)
    },
  }
}
