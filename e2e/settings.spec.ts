import { expect, type Page } from '@playwright/test'
import { button, newQuote, PHOTOS, readQuote, saved, test, total, type } from './helpers.js'

/** Every piece of visible text must reach 4.5:1 against whatever is really behind it. */
async function readable(page: Page, where: string) {
  // Colours fade between states, and a colour halfway through a fade is not the one to judge.
  await page.waitForTimeout(400)
  const problems = await page.evaluate(() => {
    const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const light = (c: number[]) => {
      const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const out = new Set<string>()
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement!
      const text = walker.currentNode.textContent!.trim()
      if (!text || el.closest('.sr-only, script, style, option, :disabled') || !el.checkVisibility()) continue
      let behind: Element | null = el
      let back = [255, 255, 255]
      for (; behind; behind = behind.parentElement) {
        const c = parse(getComputedStyle(behind).backgroundColor)
        if (c.length === 3 || c[3] === 1) {
          back = c.slice(0, 3)
          break
        }
      }
      const a = light(parse(getComputedStyle(el).color).slice(0, 3))
      const b = light(back)
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      if (ratio < 4.5) out.add(`${ratio.toFixed(2)} "${text.slice(0, 40)}"`)
    }
    return [...out]
  })
  expect(problems, where).toEqual([])
}

/** A quote with one finished $125 line. */
async function quoted(page: Page, title: string) {
  await newQuote(page, title)
  await button(page, 'Add work').click()
  await page.getByLabel('Search your price book').fill('Odd job')
  await button(page, /Add “Odd job”/).click()
  await button(page, /^Finish 1 line/).click()
  await type(page, '125')
  await button(page, 'Set $125.00').click()
  await expect(button(page, 'Send quote')).toBeVisible()
  await saved(page)
}

const canvas = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
const LIGHT = 'rgb(255, 255, 255)'
const DARK = 'rgb(21, 24, 23)'

for (const theme of ['light', 'dark'] as const) {
  test(`every screen is readable in ${theme}`, async ({ page }) => {
    await page.goto('/settings')
    await page.getByRole('radio', { name: 'Dark' }).check()
    if (theme === 'light') await page.getByRole('radio', { name: 'Light' }).check()
    expect(await canvas(page)).toBe(theme === 'dark' ? DARK : LIGHT)
    // Appearance is not part of the form, so there is nothing to save.
    await expect(button(page, 'Saved')).toBeDisabled()
    await readable(page, 'settings')

    await page.goto('/quotes')
    await readable(page, 'empty home')
    await newQuote(page, 'Bathroom')
    await readable(page, 'empty quote')
    await page.locator('input[type=file][multiple]').first().setInputFiles(PHOTOS)
    await button(page, 'Find the work').click()
    await expect(page.getByRole('heading', { name: 'What we found' })).toBeVisible()
    await readable(page, 'findings')
    await button(page, /^Add \d+ line/).click()
    await readable(page, 'taped quote')
    await button(page, /^Finish \d+ line/).click()
    await readable(page, 'number pad')
    await button(page, 'Close').first().click()
    for (const [open, close] of [
      ['Add work', 'Done'],
      [/Add room sizes/, 'Done'],
      ['Add the customer', 'Done'],
      ['Status and delete', 'Close'],
    ] as const) {
      await button(page, open).click()
      await readable(page, String(open))
      await button(page, close).first().click()
    }
    await saved(page)
    await page.goto('/quotes')
    await expect(page.getByRole('link', { name: /Bathroom/ })).toBeVisible()
    await readable(page, 'home')
    await page.goto('/signin')
    await expect(page.getByLabel('Email')).toBeVisible()
    await readable(page, 'sign in')
  })
}

test('dark is remembered, and paper and customers stay light', async ({ page }) => {
  await page.goto('/settings')
  await expect(page.getByRole('radio', { name: 'Light' })).toBeChecked()
  await page.getByRole('radio', { name: 'Dark' }).check()
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked()
  expect(await canvas(page)).toBe(DARK)
  expect(await page.locator('meta[name=theme-color]').getAttribute('content')).toBe('#151817')
  await page.emulateMedia({ media: 'print' })
  expect(await canvas(page)).toBe(LIGHT)
  await page.emulateMedia({ media: 'screen' })

  await quoted(page, 'Hall')
  const { publicToken } = await readQuote(page)
  await page.goto(`/q/${publicToken}`)
  await expect(page.getByText('Hall').first()).toBeVisible()
  expect(await canvas(page)).toBe(LIGHT)
  await readable(page, 'customer')
})

test('a new currency reaches unsent quotes and leaves sent ones alone', async ({ page }) => {
  test.slow() // Two whole quotes and two trips to settings.
  await quoted(page, 'Sent in dollars')
  await button(page, 'Status and delete').click()
  await page.getByRole('radio', { name: /Sent, waiting/ }).click()
  await saved(page)
  const sent = await readQuote(page)
  await quoted(page, 'Not sent')
  const draft = page.url()

  await page.goto('/settings')
  await page.getByLabel('Currency').selectOption('CAD')
  await button(page, 'Save changes').click()
  await expect(button(page, 'Saved')).toBeVisible()
  await page.goto('/quotes')
  await expect(page.getByRole('link', { name: /Sent in dollars/ })).toContainText('$125.00 USD')
  await expect(page.getByRole('link', { name: /Not sent/ })).not.toContainText('USD')

  await page.goto('/settings')
  await page.getByLabel('Currency').selectOption('EUR')
  await button(page, 'Save changes').click()
  await expect(button(page, 'Saved')).toBeVisible()
  await page.goto(draft)
  await expect(total(page)).toContainText('€125.00')
  await button(page, /^Odd job/).click()
  await type(page, '80')
  await expect(page.getByText('€80.00').first()).toBeVisible()
  await button(page, 'Done').first().click()
  await saved(page)
  const { publicToken } = await readQuote(page)
  await page.goto(`/q/${publicToken}`)
  await expect(page.getByText('€80.00').first()).toBeVisible()
  await page.goto(`/q/${sent.publicToken}`)
  await expect(page.getByText('$125.00').first()).toBeVisible()
  await expect(page.getByText('€')).toHaveCount(0)

  // Taken back to edit, it is still in dollars. Saving some other setting must not change that.
  await page.request.patch(`/api/quotes/${sent.id}`, { data: { status: 'draft' } })
  await page.goto('/settings')
  await page.getByLabel('Phone').fill('555 0100')
  await button(page, 'Save changes').click()
  await expect(button(page, 'Saved')).toBeVisible()
  expect((await (await page.request.get(`/api/quotes/${sent.id}`)).json()).currency).toBe('USD')
})

test('an unknown currency is refused', async ({ page }) => {
  const reply = await page.request.patch('/api/contractor', { data: { currency: 'JPY' } })
  expect(reply.status()).toBe(400)
})
