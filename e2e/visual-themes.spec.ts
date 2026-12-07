import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

test.describe('Визуальные скриншот-тесты светлой и тёмной темы', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`рендер основных экранов в теме ${theme}`, async ({ page }, testInfo) => {
      await page.addInitScript((mode: 'light' | 'dark') => {
        window.localStorage.setItem('secondbrain.lastSeenVersion', '2.5.1')
        window.localStorage.setItem('secondbrain.tourDone', '1')
        window.localStorage.setItem('secondbrain.theme', mode)
      }, theme)

      const bgLuminances: number[] = []
      for (const screen of [
        { hash: '#/', name: 'entry' },
        { hash: '#/feed', name: 'feed' },
        { hash: '#/settings', name: 'settings' },
      ]) {
        await page.goto(`/${screen.hash}`)
        await expect(page.locator('.top-bar-title')).toBeVisible()

        const metrics = await page.evaluate(() => {
          const bg = getComputedStyle(document.documentElement).backgroundColor
          const m = /\d+/g
          const rgb = (bg.match(m) ?? ['0', '0', '0']).slice(0, 3).map(Number)
          const luma = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
          return {
            luma,
            overflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
          }
        })

        expect(metrics.overflow, `${theme}/${screen.name} overflow`).toBe(true)
        bgLuminances.push(metrics.luma)

        const screenshotPath = testInfo.outputPath(`${theme}-${screen.name}.png`)
        await page.screenshot({ path: screenshotPath, fullPage: true })
        const bytes = readFileSync(screenshotPath)
        expect(bytes.subarray(0, 8).equals(PNG_HEADER)).toBe(true)
        expect(bytes.length).toBeGreaterThan(2_000)

        await testInfo.attach(`${theme}-${screen.name}`, {
          path: screenshotPath,
          contentType: 'image/png',
        })

        if (process.env.PLAYWRIGHT_VISUAL_SNAPSHOTS === '1') {
          await expect(page).toHaveScreenshot(`${theme}-${screen.name}.png`, {
            maxDiffPixelRatio: 0.02,
          })
        }
      }

      if (theme === 'light') {
        expect(bgLuminances[0]).toBeGreaterThan(180)
      } else {
        expect(bgLuminances[0]).toBeLessThan(70)
      }
    })
  }
})
