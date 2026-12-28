import { expect, type Page } from '@playwright/test'
import { button, test } from './helpers.js'

const hunt = (page: Page) => page.getByRole('region', { name: 'What did this quote miss?' })
const peel = (page: Page, place: string) => button(page, `What’s missing here? Show the work at the ${place}`)
const spill = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

test.describe('with less motion', () => {
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }))

  test('the prep is found in photos, at the reader’s own pace', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.wall[data-stage="bare"]')).toBeVisible()
    await expect(page.locator('canvas.walk-canvas')).toHaveCount(0)
    await expect(hunt(page).getByText('$503.00')).toBeVisible()
    await expect(hunt(page).getByText('Re-caulk the tub')).toHaveCount(0)
    for (const place of ['tub', 'ceiling', 'wall']) await peel(page, place).click()
    await expect(hunt(page).getByText('$622.00')).toBeVisible()
    await expect(hunt(page).getByText('$119.00 of prep')).toBeVisible()
    await button(page, 'Start over').click()
    await expect(hunt(page).getByText('$503.00')).toBeVisible()
  })

  test('the website fits, and leads into the app', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'Get paid for the prep' })).toBeVisible()
    expect(await spill(page)).toBeLessThanOrEqual(0)
    // Every picture is really there, including the ones further down.
    for (const image of await page.locator('img').all()) {
      await image.scrollIntoViewIfNeeded()
      await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
    }
    await page.getByRole('link', { name: 'Quote a job' }).first().click()
    await page.waitForURL('/quotes')
    await expect(page.getByText('Quote your first job')).toBeVisible()
  })
})

test('the wall is taped, painted and peeled, then takes another colour', async ({ page }) => {
  await page.goto('/')
  // Safari once showed the back of the tape, upside down, before anything had been peeled.
  await expect(page.locator('.wall[data-stage="painting"]')).toBeVisible({ timeout: 15_000 })
  expect(await page.locator('.glyph-back').first().evaluate((el) => getComputedStyle(el).opacity)).toBe('0')
  await expect(page.locator('.wall[data-stage="bare"]')).toBeVisible({ timeout: 15_000 })
  // The lettering has to fit the wall it was masked on.
  const lettering = await page.locator('h1 .glyph').evaluateAll((all) =>
    Math.max(...all.map((el) => el.getBoundingClientRect().right)) - window.innerWidth)
  expect(lettering).toBeLessThanOrEqual(0)
  await button(page, 'Bottle').click()
  await expect(button(page, 'Bottle')).toHaveAttribute('aria-pressed', 'true')
  const corner = () => page.locator('.wall canvas').evaluate((el: HTMLCanvasElement) => {
    const [r, g] = el.getContext('2d')!.getImageData(el.width - 12, el.height - 12, 1, 1).data
    return g > r
  })
  await expect.poll(corner).toBe(true)
  expect(await spill(page)).toBeLessThanOrEqual(0)
})

test('walking through the room finds the prep, and walking back undoes it', async ({ page }, info) => {
  test.skip(info.project.name !== 'android-tablet', 'Drawing in software is slow; one browser is enough')
  test.setTimeout(60_000)
  await page.goto('/')
  await hunt(page).scrollIntoViewIfNeeded()
  await expect(page.locator('.walk-canvas[data-ready]')).toBeAttached({ timeout: 20_000 })
  await expect(hunt(page).getByText('$503.00')).toBeVisible()
  await peel(page, 'ceiling').click()
  await expect(hunt(page).getByText('$557.00')).toBeVisible({ timeout: 15_000 })
  await expect(peel(page, 'wall')).toBeVisible()
  await peel(page, 'wall').click()
  await expect(hunt(page).getByText('$622.00')).toBeVisible({ timeout: 15_000 })
  await button(page, 'Start over').click()
  await expect(hunt(page).getByText('$503.00')).toBeVisible({ timeout: 15_000 })
})

test('only the website carries the sales preview, never a customer’s quote', async ({ page }) => {
  const site = await (await page.request.get('/')).text()
  expect(site).toContain('og:title')
  expect(site).toContain('get paid for the prep')
  expect((await page.request.get('/preview.png')).headers()['content-type']).toBe('image/png')
  const quote = await (await page.request.get('/q/some-token')).text()
  expect(quote).not.toMatch(/og:|prep/)
})
