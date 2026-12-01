import { expect, test, type Locator, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === 'http://127.0.0.1:4179'
      ? route.continue()
      : route.abort(),
  )
})

async function bounds(locator: Locator) {
  await expect(locator).toBeVisible()
  const value = await locator.boundingBox()
  expect(value).not.toBeNull()
  return value!
}

async function fitsViewport(page: Page, locator: Locator) {
  const value = await bounds(locator)
  const viewport = page.viewportSize()!
  expect(value.y).toBeGreaterThanOrEqual(12)
  expect(value.y + value.height).toBeLessThanOrEqual(viewport.height - 12)
  expect(value.x).toBeGreaterThanOrEqual(12)
  expect(value.x + value.width).toBeLessThanOrEqual(viewport.width - 12)
  expect(
    await locator.evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBeLessThanOrEqual(1)
}

async function separated(first: Locator, second: Locator) {
  const a = await bounds(first)
  const b = await bounds(second)
  expect(Math.max(b.x - a.x - a.width, b.y - a.y - a.height)).toBeGreaterThanOrEqual(10)
}

async function styledAlert(page: Page) {
  const border = await page
    .getByRole('alert')
    .evaluate((element) => parseFloat(getComputedStyle(element.parentElement!).borderLeftWidth))
  expect(border).toBeGreaterThanOrEqual(3)
}

test('lays out listing filters and the empty state consistently', async ({ page }, testInfo) => {
  await page.goto('/layout-tests/index.html?view=app')
  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  await page.getByRole('textbox', { name: 'Search listings' }).fill('no-matching-fixture')
  await expect(page.getByText('No listings found')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('filters.png'), fullPage: true })
  for (const name of ['Item condition', 'Sort listings']) {
    const control = page.getByRole('combobox', { name, exact: true })
    expect((await bounds(control)).height).toBeGreaterThanOrEqual(44)
    const label = await bounds(control.locator('..'))
    expect((await bounds(control)).y - label.y).toBeGreaterThanOrEqual(20)
  }
  const panel = page.locator('#listing-filters')
  expect(
    await panel.evaluate((element) => parseFloat(getComputedStyle(element).paddingTop)),
  ).toBeGreaterThanOrEqual(12)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  )
})

test('keeps an applied smart-search price beside the listing filters', async ({
  page,
}, testInfo) => {
  await page.route('**/api/search/interpret', (route) =>
    route.fulfill({
      json: {
        keywords: '',
        categories: [],
        condition: null,
        max_price: 25,
      },
    }),
  )
  await page.goto('/layout-tests/index.html?view=app')
  await page.getByRole('textbox', { name: 'Search listings' }).fill('under 25 dollars')
  await page.getByRole('button', { name: 'Smart search', exact: true }).click()
  const price = await bounds(page.getByText('Under $25', { exact: false }))
  const heading = await bounds(page.getByRole('heading', { name: 'Freshly listed', exact: true }))
  await page.screenshot({ path: testInfo.outputPath('active-filters.png'), fullPage: true })
  expect(price.y).toBeGreaterThan(heading.y)
  const clear = page.getByRole('button', { name: 'Clear price limit' })
  expect((await bounds(clear)).height).toBeGreaterThanOrEqual(32)
  await clear.click()
  await expect(page.getByText('Under $25', { exact: false })).toHaveCount(0)
})

test('keeps the sell form reachable and styles validation feedback', async ({ page }, testInfo) => {
  await page.goto('/layout-tests/index.html?view=app')
  await page.getByRole('button', { name: /Sell an item/ }).click()
  const dialog = page.getByRole('dialog', { name: 'What are you selling?' })
  await page.screenshot({ path: testInfo.outputPath('sell-form.png'), fullPage: true })
  await fitsViewport(page, dialog)
  await dialog.getByRole('button', { name: 'Post listing' }).click()
  await styledAlert(page)
  await page.screenshot({ path: testInfo.outputPath('sell-validation.png'), fullPage: true })
})

test('matches purchase dialog actions and failure feedback', async ({ page }, testInfo) => {
  await page.goto('/layout-tests/index.html?view=purchase')
  const dialog = page.getByRole('dialog', { name: 'Confirm purchase' })
  await page.screenshot({ path: testInfo.outputPath('purchase.png'), fullPage: true })
  await fitsViewport(page, dialog)
  const cancel = await bounds(dialog.getByRole('button', { name: 'Cancel', exact: true }))
  const confirm = await bounds(dialog.getByRole('button', { name: 'Confirm purchase' }))
  expect(cancel.height).toBeGreaterThanOrEqual(44)
  expect(Math.abs(cancel.height - confirm.height)).toBeLessThan(2)
  await styledAlert(page)
})

test('makes rating actions consistent and easy to target', async ({ page }, testInfo) => {
  await page.goto('/layout-tests/index.html?view=rating')
  const dialog = page.getByRole('dialog')
  await page.screenshot({ path: testInfo.outputPath('rating.png'), fullPage: true })
  await fitsViewport(page, dialog)
  for (const star of await dialog.getByRole('button', { name: /Rate seller/ }).all()) {
    const value = await bounds(star)
    expect(value.width).toBeGreaterThanOrEqual(44)
    expect(value.height).toBeGreaterThanOrEqual(44)
  }
  expect(
    (await bounds(dialog.getByRole('button', { name: 'Maybe later' }))).height,
  ).toBeGreaterThanOrEqual(44)
})

test('groups report form actions and feedback inside listing details', async ({
  page,
}, testInfo) => {
  await page.goto('/layout-tests/index.html?view=app')
  await page.getByRole('heading', { name: 'Demo calculus book' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Report user' }).click()
  await dialog.getByRole('button', { name: 'Submit report' }).click()
  await page.screenshot({ path: testInfo.outputPath('listing-report.png'), fullPage: true })
  await styledAlert(page)
  await separated(
    dialog.getByRole('button', { name: 'Submit report' }),
    dialog.getByRole('button', { name: 'Cancel report' }),
  )
  await fitsViewport(page, dialog)
})

test('separates administrator report actions and review fields', async ({ page }, testInfo) => {
  await page.goto('/layout-tests/index.html?view=reports&reports=populated')
  await page.screenshot({ path: testInfo.outputPath('report-queue.png'), fullPage: true })
  await separated(
    page.getByRole('button', { name: 'Issue strike' }),
    page.getByRole('button', { name: 'Dismiss report' }),
  )
  await page.getByRole('button', { name: 'Issue strike' }).click()
  expect((await bounds(page.getByLabel('Review reason'))).height).toBeGreaterThanOrEqual(96)
  await page.screenshot({ path: testInfo.outputPath('report-decision.png'), fullPage: true })
})

test('separates listing moderation confirmation actions', async ({ page }, testInfo) => {
  await page.goto('/layout-tests/index.html?view=moderation')
  await page.getByRole('button', { name: 'Review Demo review listing' }).click()
  await page.getByLabel('Moderation reason').fill('Synthetic layout review')
  await page.getByRole('button', { name: 'Approve', exact: true }).click()
  await page.screenshot({ path: testInfo.outputPath('moderation-decision.png'), fullPage: true })
  await separated(
    page.getByRole('button', { name: 'Confirm approve' }),
    page.getByRole('button', { name: 'Cancel decision' }),
  )
})

test('keeps profile purchase actions within the content width', async ({ page }, testInfo) => {
  await page.goto('/layout-tests/index.html?view=profile&history=populated')
  await page.getByRole('button', { name: 'Purchase & listing history' }).click()
  await page.screenshot({ path: testInfo.outputPath('profile-history.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  )
  expect(
    (await bounds(page.getByRole('button', { name: 'Rate seller 5 stars' }))).width,
  ).toBeGreaterThanOrEqual(44)
})

test('uses consistent controls in authentication forms', async ({ page }, testInfo) => {
  await page.goto('/layout-tests/index.html?view=app&session=signed-out')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Create your account' })
  await page.screenshot({ path: testInfo.outputPath('auth-signup.png'), fullPage: true })
  await fitsViewport(page, dialog)
  for (const input of await dialog.locator('input').all())
    expect((await bounds(input)).height).toBeGreaterThanOrEqual(44)
})

test('keeps messaging and pickup controls usable at each viewport', async ({ page }, testInfo) => {
  await page.goto('/layout-tests/index.html?view=app')
  await page.getByRole('heading', { name: 'Demo calculus book' }).click()
  await page.getByRole('button', { name: /Message seller/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Messages' })
  await expect(page.getByRole('region', { name: 'Conversation with Demo Seller' })).toBeVisible()
  await page.getByRole('textbox', { name: 'Message about pickup' }).fill('Synthetic pickup message')
  await page.screenshot({ path: testInfo.outputPath('messages.png'), fullPage: true })
  await fitsViewport(page, dialog)
  const send = await bounds(page.getByRole('button', { name: 'Send message' }))
  expect(send.height).toBeGreaterThanOrEqual(44)
  expect(send.y + send.height).toBeLessThanOrEqual(page.viewportSize()!.height - 12)
})

test('aligns the conversation report control and expanded form with the composer', async ({
  page,
}, testInfo) => {
  await page.goto('/layout-tests/index.html?view=app')
  await page.getByRole('heading', { name: 'Demo calculus book' }).click()
  await page.getByRole('button', { name: /Message seller/ }).click()
  const thread = page.getByRole('region', { name: 'Conversation with Demo Seller' })
  const composer = await bounds(thread.getByRole('textbox', { name: 'Message about pickup' }))
  const trigger = thread.getByRole('button', { name: 'Report user' })
  expect(Math.abs((await bounds(trigger)).x - composer.x)).toBeLessThan(2)
  await trigger.click()
  const reason = thread.getByRole('textbox', { name: 'Reason for report' })
  const reasonBounds = await bounds(reason)
  expect(Math.abs(reasonBounds.x - composer.x)).toBeLessThan(2)
  const send = await bounds(thread.getByRole('button', { name: 'Send message' }))
  expect(Math.abs(reasonBounds.x + reasonBounds.width - send.x - send.width)).toBeLessThan(2)
  const submit = thread.getByRole('button', { name: 'Submit report' })
  expect(Math.abs((await bounds(submit)).x - composer.x)).toBeLessThan(2)
  await separated(submit, thread.getByRole('button', { name: 'Cancel report' }))
  await submit.click()
  await styledAlert(page)
  await fitsViewport(page, page.getByRole('dialog', { name: 'Messages' }))
  await page.screenshot({ path: testInfo.outputPath('messages-report.png'), fullPage: true })
  await thread.getByRole('button', { name: 'Cancel report' }).click()
  await expect(reason).toHaveCount(0)
  await expect(thread.getByRole('textbox', { name: 'Message about pickup' })).toBeVisible()
})

test('separates owner deletion confirmation controls', async ({ page }, testInfo) => {
  await page.goto('/layout-tests/index.html?view=owned-details')
  await page.getByRole('button', { name: 'Delete listing' }).click()
  await page.screenshot({ path: testInfo.outputPath('delete-confirmation.png'), fullPage: true })
  await separated(
    page.getByRole('button', { name: 'Keep listing' }),
    page.getByRole('button', { name: 'Yes, delete it' }),
  )
  await fitsViewport(page, page.getByRole('dialog'))
})

test('uses the shared feedback style for smart-search errors', async ({ page }, testInfo) => {
  await page.route('**/api/search/interpret', (route) => route.fulfill({ status: 503, json: {} }))
  await page.goto('/layout-tests/index.html?view=app')
  await page.getByRole('textbox', { name: 'Search listings' }).fill('a desk')
  await page.getByRole('button', { name: 'Smart search', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('unavailable')
  await page.screenshot({ path: testInfo.outputPath('smart-search-error.png'), fullPage: true })
  await styledAlert(page)
})
