import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'

function findCachedChromium(): string | undefined {
  if (process.env.CI) return undefined
  const base = process.env.LOCALAPPDATA
  if (!base) return undefined
  const msPlaywright = join(base, 'ms-playwright')
  if (!existsSync(msPlaywright)) return undefined
  try {
    const dirs = readdirSync(msPlaywright).filter((d) => d.startsWith('chromium-'))
    for (const dir of dirs) {
      for (const rel of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) {
        const candidate = join(msPlaywright, dir, rel)
        if (existsSync(candidate)) return candidate
      }
    }
  } catch {
    return undefined
  }
  return undefined
}

const executablePath = findCachedChromium()

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 360, height: 800 },
    locale: 'ru-RU',
    reducedMotion: 'reduce',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  webServer: {
    command: 'npm run preview -- --port 4173 --host 127.0.0.1',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [
    {
      name: 'mobile-chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 360, height: 800 },
      },
    },
  ],
})
