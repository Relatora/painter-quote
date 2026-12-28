import { expect, test as base, type Page } from '@playwright/test'

export const PHOTOS = ['tub', 'ceiling', 'door'].map((name) => `e2e/fixtures/${name}.jpg`)

/** Fails any test whose page logs an error or throws, even if everything looked right. */
export const test = base.extend<{ allowErrors: RegExp[]; watch: void }>({
  allowErrors: [[], { option: true }],
  watch: [
    async ({ page, allowErrors }, use) => {
      const seen: string[] = []
      page.on('pageerror', (e) => seen.push(e.message))
      page.on('console', (m) => m.type() === 'error' && seen.push(m.text()))
      // Every test is its own painter, signed in the way a real one is. A price confirmed in
      // one test is saved to that painter's price book, so sharing one would leak between them.
      const email = `painter-${crypto.randomUUID()}@example.com`
      const { devLink } = await (await page.request.post('/api/auth/request', { data: { email } })).json()
      await page.goto(devLink)
      const { signedIn, demo } = await (await page.request.get('/api/auth/me')).json()
      expect({ signedIn, demo }).toEqual({ signedIn: true, demo: false })
      await use()
      expect(seen.filter((text) => !allowErrors.some((ok) => ok.test(text)))).toEqual([])
    },
    { auto: true },
  ],
})

export const isTablet = (page: Page) => page.viewportSize()!.width >= 704
export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

/** The bar under the work: its total is what the customer will be asked to pay. */
export const total = (page: Page) => page.locator('footer', { hasText: /Finish|Send quote/ })

export async function newQuote(page: Page, title: string) {
  await page.goto('/quotes')
  await button(page, 'New quote').click()
  await page.waitForURL(/\/quote\//)
  await page.getByLabel('Job title').fill(title)
}

export async function saved(page: Page) {
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
}

/** Presses keys on the sheet's own number pad. */
export async function type(page: Page, digits: string) {
  for (const key of digits)
    await page.getByRole('button', { name: key === '.' ? 'Decimal point' : key, exact: true }).click()
}

export const quoteId = (page: Page) => page.url().split('/quote/')[1]
export const readQuote = async (page: Page) => (await page.request.get(`/api/quotes/${quoteId(page)}`)).json()
