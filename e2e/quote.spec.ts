import { expect } from '@playwright/test'
import { PHOTOS, button, isTablet, newQuote, quoteId, readQuote, saved, test, total, type } from './helpers.js'

async function findWork(page: Parameters<typeof newQuote>[0]) {
  await page.locator('input[type=file][multiple]').first().setInputFiles(PHOTOS)
  await expect(button(page, /Open job photo/)).toHaveCount(3)
  await button(page, 'Find the work').click()
  await expect(page.getByRole('heading', { name: 'What we found' })).toBeVisible()
}

async function readQuoteWhenSaved(page: Parameters<typeof newQuote>[0]) {
  await saved(page)
  return readQuote(page)
}

async function addBathroom(page: Parameters<typeof newQuote>[0]) {
  await button(page, /Add room sizes/).click()
  await button(page, /Bathroom 5 × 8/).click()
}

test('photos to a sent quote, with the same total all the way through', async ({ page, context }) => {
  test.slow()
  await newQuote(page, 'Guest bathroom')
  await findWork(page)

  // Nothing uncertain is ticked for the painter.
  const stain = page.getByRole('checkbox', { name: /water stain/ })
  await expect(stain).not.toBeChecked()
  await stain.click()
  await button(page, 'Add 6 lines').click()

  await addBathroom(page)
  // Walls only. Caulking and priming could be sized from the room, and must not be.
  await button(page, 'Fill in 1 line').click()
  const work = page.getByRole('region', { name: 'Work' })
  await expect(work.getByRole('button', { name: /Interior walls/ })).toContainText('380 sq ft')
  await expect(work.getByRole('button', { name: /Priming/ })).toContainText('How much?')
  await expect(work.getByRole('button', { name: /Caulking/ })).toContainText('How much?')

  await button(page, /^Finish 6 lines/).click()
  for (let step = 1; step <= 6; step++) {
    await expect(page.getByText(`${step} of 6`)).toBeVisible()
    const name = await page.getByRole('heading', { level: 2, name: /Patch|Caulking|Priming|Masking|Interior walls|Doors/ }).last().textContent()
    if (name === 'Caulking') {
      await button(page, 'Use 26 lin ft from rooms').click()
      await button(page, 'Set 26 lin ft').click()
      await type(page, '2.10')
      await button(page, 'Set $2.10').click()
    } else if (name === 'Priming') {
      await expect(button(page, 'Enter the sq ft')).toBeDisabled()
      await type(page, '10')
      await button(page, 'Set 10 sq ft').click()
      await button(page, /^Keep/).click()
    } else await button(page, /^(Keep|Set) \$/).click()
  }

  await expect(button(page, 'Send quote')).toBeVisible()
  await saved(page)
  const quote = await readQuote(page)
  const priming = quote.lineItems.find((i: { name: string }) => i.name === 'Priming')
  expect(priming.quantity).toBe(10)
  expect(quote.lineItems.every((i: { isPriceUnconfirmed: boolean }) => !i.isPriceUnconfirmed)).toBe(true)
  const amount = (await total(page).locator('.sr-only').textContent())!

  await button(page, 'Send quote').click()
  await expect(page.getByText(amount, { exact: true }).last()).toBeVisible()
  const [customer] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: /See what they/ }).click(),
  ])
  await expect(customer.getByRole('heading', { name: 'Guest bathroom' })).toBeVisible()
  await expect(customer.getByText(amount, { exact: true }).first()).toBeVisible()
  await expect(customer.locator('dl')).toContainText(`Total${amount}`)
  await expect(customer.getByText(/on-site verification/i)).toBeVisible()
  await customer.close()

  // The price set by hand is remembered, so the next quote does not ask again.
  const book = await (await page.request.get('/api/pricebook')).json()
  expect(book.find((p: { name: string }) => p.name === 'Caulking')).toMatchObject({ unitPriceCents: 210, isDefault: false })
})

test('removing a line mid-run carries on, and undo brings it back', async ({ page }) => {
  await newQuote(page, 'Hallway')
  await findWork(page)
  await button(page, 'Add 5 lines').click()
  await button(page, /^Finish 5 lines/).click()
  await expect(page.getByText('1 of 5')).toBeVisible()
  await button(page, 'Remove line').click()
  await expect(page.getByText('1 of 4')).toBeVisible()
  await button(page, 'Close').click()
  await expect(button(page, /^Finish 4 lines/)).toBeVisible()
  await button(page, 'Undo').click()
  await expect(button(page, /^Finish 5 lines/)).toBeVisible()
})

test('checking again for missed prep adds nothing twice', async ({ page }) => {
  await newQuote(page, 'Second look')
  await findWork(page)
  for (const name of [/Repaint the ceiling/, /water stain/]) await page.getByRole('checkbox', { name }).click()
  await button(page, /^Add \d lines/).click()
  const before = (await readQuoteWhenSaved(page)).lineItems.length
  await button(page, 'Check for missed prep').click()
  await expect(page.getByRole('heading', { name: 'What we found' })).toBeVisible()
  await button(page, 'Nothing new to add. Close').click()
  expect((await readQuoteWhenSaved(page)).lineItems).toHaveLength(before)
})

test('a customer never sees an unfinished quote', async ({ page, context }) => {
  await newQuote(page, 'Living room')
  await button(page, 'Add work').click()
  await button(page, /^Trip and setup/).click()
  await button(page, 'Done').click()
  await button(page, /^Finish 1 line/).click()
  await button(page, /^(Keep|Set) \$/).click()
  await expect(button(page, 'Send quote')).toBeVisible()

  await button(page, 'Status and delete').click()
  await page.getByRole('radio', { name: /Sent, waiting/ }).click()
  await expect(page.getByText(/Changes show up there right away/)).toBeVisible()
  await saved(page)

  const { publicToken } = await readQuote(page)
  expect((await page.request.get(`/api/public/${publicToken}`)).status()).toBe(200)

  await button(page, 'Add work').click()
  await button(page, /^Priming/).click()
  await button(page, 'Done').click()
  await expect(page.getByText(/updating the quote until every line is finished/)).toBeVisible()
  await expect.poll(async () => (await page.request.get(`/api/public/${publicToken}`)).status()).toBe(409)
  const customer = await context.newPage()
  await customer.goto(`/q/${publicToken}`)
  await expect(customer.getByText(/Your painter is updating this quote/)).toBeVisible()
})

test('work with no price book entry becomes one flat price', async ({ page }) => {
  await newQuote(page, 'Odd job')
  await button(page, 'Add work').click()
  await page.getByLabel('Search your price book').fill('Move the piano')
  await button(page, /Add “Move the piano”/).click()
  await button(page, /^Finish 1 line/).click()
  await expect(button(page, 'Enter your price')).toBeDisabled()
  await type(page, '125')
  await button(page, 'Set $125.00').click()
  await expect(button(page, 'Send quote')).toBeVisible()
  await expect(total(page)).toContainText('$')
})

test('edits survive leaving straight away', async ({ page }) => {
  await newQuote(page, 'Quick exit')
  await button(page, 'Add work').click()
  await button(page, /^Doors/).click()
  await button(page, 'Done').click()
  await page.getByRole('link', { name: 'Back to quotes' }).click()
  await page.getByRole('link', { name: /Quick exit/ }).click()
  await expect(page.getByLabel('Job title')).toHaveValue('Quick exit')
  await expect(button(page, /^Doors/)).toBeVisible()
})

test.describe('offline', () => {
  // The browser reports its own failed requests, which are the point here.
  test.use({ allowErrors: [/Failed to load|access control|offline|ERR_INTERNET|Could not connect|WebKit encountered/i] })

test('an edit made with no signal is saved when it comes back', async ({ page, context }) => {
  await newQuote(page, 'Basement')
  await saved(page)
  const url = page.url()
  const id = quoteId(page)
  await context.setOffline(true)
  await page.getByLabel('Job title').fill('Basement suite')
  await page.getByRole('link', { name: 'Back to quotes' }).click()
  await expect(page.getByText(/No connection/)).toBeVisible()
  await context.setOffline(false)
  await expect.poll(async () => (await (await page.request.get(`/api/quotes/${id}`)).json()).title).toBe('Basement suite')
  await page.goto(url)
  await expect(page.getByLabel('Job title')).toHaveValue('Basement suite')
})
})

test('rooms count coats, and changing them offers to update the lines', async ({ page }) => {
  await newQuote(page, 'Bedroom')
  await button(page, 'Add work').click()
  await button(page, /^Interior walls/).click()
  await button(page, /^Popcorn ceiling/).click()
  await button(page, 'Done').click()
  await addBathroom(page)
  await button(page, '1 coat').click()
  await button(page, 'Fill in 1 line').click()
  const walls = page.getByRole('region', { name: 'Work' }).getByRole('button', { name: /Interior walls/ })
  await expect(walls).toContainText('190 sq ft')
  await button(page, /190 sq ft walls/).click()
  await button(page, '3 coats').click()
  await button(page, 'Fill in 1 line').click()
  await expect(walls).toContainText('570 sq ft')
  await button(page, 'Undo').click()
  await expect(walls).toContainText('190 sq ft')
})

test('the quote stays in view beside the number pad on a tablet', async ({ page }) => {
  test.skip(!isTablet(page), 'Phones show one thing at a time')
  await newQuote(page, 'Side by side')
  await button(page, 'Add work').click()
  await button(page, /^Doors/).click()
  await button(page, /^Windows/).click()
  await button(page, 'Done').click()

  const work = page.getByRole('region', { name: 'Work' })
  await button(page, /^Finish 2 lines/).click()
  await expect(work.locator('[aria-current=true]')).toContainText('Doors')

  // Everything needed to settle a line fits without scrolling.
  for (const name of ['1', 'Decimal point']) await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
  await expect(button(page, /^(Keep|Set) \$/)).toBeInViewport({ ratio: 1 })

  // Tapping another line while the tape is still coming off the first wins.
  await button(page, /^(Keep|Set) \$/).click()
  await work.getByRole('button', { name: /Windows/ }).click()
  await page.waitForTimeout(900)
  await expect(work.locator('[aria-current=true]')).toContainText('Windows')
  await expect(page.getByRole('heading', { name: 'Windows' })).toBeVisible()

  // Digits typed into the title are the title's, not the number pad's.
  await page.getByLabel('Job title').fill('Unit 42')
  await page.getByLabel('Job title').press('End')
  await page.keyboard.type('7')
  await expect(page.getByLabel('Job title')).toHaveValue('Unit 427')
})
