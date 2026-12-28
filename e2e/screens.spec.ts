import { expect, type Page } from '@playwright/test'
import { button, newQuote, readQuote, saved, test } from './helpers.js'

/** Nothing may scroll sideways, and every control has to be big enough for a painter's thumb. */
async function fits(page: Page) {
  const problems = await page.evaluate(() => {
    const out: string[] = []
    if (document.documentElement.scrollWidth > window.innerWidth) out.push('page scrolls sideways')
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=file])')) {
      const box = el.getBoundingClientRect()
      if (box.width === 0 || el.closest('.sr-only')) continue
      if (box.height < 43.5) out.push(`${Math.round(box.height)}px tall: ${el.textContent || el.getAttribute('aria-label')}`)
      if (box.left < -1 || (box.right > window.innerWidth + 1 && !el.closest('ul'))) out.push(`off screen: ${el.textContent}`)
      if (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 1) out.push(`text cut off: ${el.textContent}`)
    }
    return out
  })
  expect(problems).toEqual([])
}

test('every screen fits', async ({ page }) => {
  await page.goto('/quotes')
  await expect(page.getByText('Quote your first job')).toBeVisible()
  await fits(page)
  await newQuote(page, 'A long job title that has to wrap somewhere sensible, upstairs')
  await fits(page)
  for (const [open, heading, close] of [
    ['Add work', 'Add work', 'Done'],
    [/Add room sizes/, 'Room sizes', 'Done'],
    ['Add the customer', 'Customer', 'Done'],
    ['Status and delete', /^Quote Q-/, 'Close'],
  ] as const) {
    await button(page, open).click()
    await expect(page.getByRole('heading', { name: heading })).toBeVisible()
    await page.waitForTimeout(350)
    await fits(page)
    await button(page, close).first().click()
  }
  await saved(page)
  await page.goto('/quotes')
  await expect(page.getByRole('link', { name: /A long job title/ })).toBeVisible()
  await fits(page)
  await page.goto('/settings')
  await expect(page.getByLabel('Company name')).toBeVisible()
  await fits(page)
  await page.goto('/signin')
  await expect(page.getByLabel('Email')).toBeVisible()
  await fits(page)
})

test('tax, the job minimum and the customer’s page agree', async ({ page }) => {
  await page.request.patch('/api/contractor', { data: { taxRateBps: 1300, jobMinimumCents: 40000 } })
  await newQuote(page, 'Small job')
  await button(page, 'Add work').click()
  await button(page, /^Doors/).click()
  await button(page, 'Done').click()
  await button(page, /^Finish 1 line/).click()
  await button(page, /^(Keep|Set) \$/).click()
  await saved(page)
  const quote = await readQuote(page)
  const shown = await (await page.request.get(`/api/public/${quote.publicToken}`)).json()
  // One door is under the minimum, so the minimum is charged, and taxed.
  expect(shown.totals.totalCents).toBe(45200)
  await expect(page.getByText('Your job minimum, with tax')).toBeVisible()
  await expect(page.getByText('$452.00').first()).toBeVisible()
})

test('deleting a quote asks first and ends its link', async ({ page }) => {
  await newQuote(page, 'Mistake')
  await saved(page)
  const { publicToken } = await readQuote(page)
  await button(page, 'Status and delete').click()
  await button(page, 'Delete quote').click()
  await button(page, 'Keep it').click()
  await button(page, 'Delete quote').click()
  await page.getByText(/can’t be undone/).waitFor()
  await button(page, 'Delete quote').click()
  await page.waitForURL('/quotes')
  await expect(page.getByRole('link', { name: /Mistake/ })).toHaveCount(0)
  expect((await page.request.get(`/api/public/${publicToken}`)).status()).toBe(404)
})

test('a sign-in link works once', async ({ page, browser }) => {
  const email = `twice-${crypto.randomUUID()}@example.com`
  const { devLink } = await (await page.request.post('/api/auth/request', { data: { email } })).json()
  const mine = await browser.newPage()
  await mine.goto(devLink)
  await expect(mine).toHaveURL(/\/quotes$/)
  const theirs = await browser.newPage()
  await theirs.goto(devLink)
  await expect(theirs).toHaveURL(/signin\?error=link/)
  await mine.close()
  await theirs.close()
})

test('a sign-in link still works once the app is installed', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test wait for the service worker')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await page.reload()
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
  await page.request.post('/api/auth/logout')
  const email = `installed-${crypto.randomUUID()}@example.com`
  const { devLink } = await (await page.request.post('/api/auth/request', { data: { email } })).json()
  await page.goto(devLink)
  expect(await (await page.request.get('/api/auth/me')).json()).toMatchObject({ demo: false, contractor: { email } })
})
