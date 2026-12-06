import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function assertNoLayoutOverlaps(page: Page, screenName: string) {
  const report = await page.evaluate(() => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const scrollW = document.documentElement.scrollWidth

    const titleEl = document.querySelector<HTMLElement>('.top-bar-title')
    const rightEl = document.querySelector<HTMLElement>('.top-bar-right')
    const navEl = document.querySelector<HTMLElement>('.nav')
    const navLinks = Array.from(document.querySelectorAll<HTMLElement>('.nav a'))

    const titleRect = titleEl?.getBoundingClientRect()
    const rightRect = rightEl?.getBoundingClientRect()
    const topBarOverlap = Boolean(
      titleRect &&
      rightRect &&
      rightRect.width > 0 &&
      titleRect.right > rightRect.left + 2 &&
      titleRect.bottom > rightRect.top &&
      titleRect.top < rightRect.bottom,
    )

    const navRect = navEl?.getBoundingClientRect()
    const navOverflows = Boolean(navRect && (navRect.left < -1 || navRect.right > vw + 1))

    let navItemOverlap = false
    for (let i = 1; i < navLinks.length; i++) {
      const a = navLinks[i - 1].getBoundingClientRect()
      const b = navLinks[i].getBoundingClientRect()
      if (a.right > b.left + 2 && Math.abs(a.top - b.top) < 20) {
        navItemOverlap = true
      }
    }

    const saveBtn = document.querySelector<HTMLElement>('.save')
    const saveRect = saveBtn?.getBoundingClientRect()
    const saveCoveredByNav = Boolean(
      saveRect &&
      navRect &&
      navRect.height > 0 &&
      saveRect.bottom > navRect.top + 2 &&
      saveRect.top < vh,
    )

    const listRows = Array.from(document.querySelectorAll<HTMLElement>('.list .row'))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.height > 0)
      .sort((a, b) => a.top - b.top)
    let listRowOverlap = false
    for (let i = 1; i < listRows.length; i++) {
      if (listRows[i - 1].bottom > listRows[i].top + 1) {
        listRowOverlap = true
      }
    }

    return {
      vw,
      scrollW,
      topBarOverlap,
      navOverflows,
      navItemOverlap,
      saveCoveredByNav,
      listRowOverlap,
    }
  })

  expect(report.scrollW, `${screenName}: horizontal overflow`).toBeLessThanOrEqual(report.vw + 1)
  expect(report.topBarOverlap, `${screenName}: TopBar title overlaps right controls`).toBe(false)
  expect(report.navOverflows, `${screenName}: BottomNav overflows viewport`).toBe(false)
  expect(report.navItemOverlap, `${screenName}: BottomNav links overlap`).toBe(false)
  expect(report.saveCoveredByNav, `${screenName}: save button covered by BottomNav`).toBe(false)
  expect(report.listRowOverlap, `${screenName}: NoteList rows overlap`).toBe(false)
}

test.describe('Мобильная вёрстка 360×800 без наложений', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('secondbrain.whatsNewVersion', '2.4.0')
      window.localStorage.setItem('secondbrain.tourDone', '1')
    })
  })

  test('создание заметки и проверка всех экранов на 360×800', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    await page.goto('/#/')
    await expect(page.locator('#quick-text')).toBeVisible()
    await assertNoLayoutOverlaps(page, 'Быстрая заметка')

    await page.fill('#quick-text', 'Мобильная проверка вёрстки на 360px #тест')
    await page.click('button.save')
    await expect(page.locator('.notice')).toContainText('Сохранили')

    for (const [hash, label] of [
      ['#/feed', 'Лента'],
      ['#/calendar', 'Календарь'],
      ['#/review', 'Итоги'],
      ['#/dossier', 'Досье'],
      ['#/settings', 'Настройки'],
    ] as const) {
      await page.goto(`/${hash}`)
      await expect(page.locator('.top-bar-title')).toBeVisible()
      await assertNoLayoutOverlaps(page, label)
    }

    await page.goto('/#/feed')
    await page.locator('a.row[href^="#/note/"]').first().click()
    await expect(page.locator('.note-tools')).toBeVisible()
    await assertNoLayoutOverlaps(page, 'Карточка записи')
    expect(errors).toEqual([])
  })
})
