import { expect, test, type Locator } from '@playwright/test'

async function box(locator: Locator) {
  await expect(locator).toBeVisible()
  const bounds = await locator.boundingBox()
  expect(bounds).not.toBeNull()
  return bounds!
}

test.beforeEach(async ({ page }) => {
  // No external services, fonts, credentials, or real student data are used.
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === 'http://127.0.0.1:4179') await route.continue()
    else await route.abort()
  })
})

test('uses the brand for home navigation across account, seller and admin pages', async ({
  page,
}) => {
  await page.goto('/layout-tests/index.html?view=app')
  const header = page.getByRole('banner')
  await expect(page.getByRole('contentinfo')).toHaveCount(0)
  await expect(
    header.getByRole('button', { name: 'Review user reports', exact: true }),
  ).toBeVisible()
  for (const view of ['Manage users', 'Moderate listings', 'Review user reports']) {
    await header.getByRole('button', { name: view, exact: true }).click()
    await expect(page.getByRole('button', { name: /Back to listings/i })).toHaveCount(0)
    await header.getByRole('button', { name: /smoke/i }).click()
    await expect(page.getByRole('heading', { name: /^Profile$/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /Back to listings/i })).toHaveCount(0)
    await header.getByRole('button', { name: view, exact: true }).click()
    await header.getByRole('link', { name: 'RenSeller home' }).click()
    await expect(page.getByRole('heading', { name: /^Freshly listed$/i })).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  }
  await page
    .getByRole('button', { name: /^D Listed by Demo Seller$/ })
    .first()
    .click()
  await expect(page.getByRole('region', { name: 'Demo Seller' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Back to listings/i })).toHaveCount(0)
  await header.getByRole('link', { name: 'RenSeller home' }).click()
  await expect(page.getByRole('heading', { name: /^Freshly listed$/i })).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
})

test('aligns account search controls and uses compact account rows', async ({ page }, testInfo) => {
  await page.goto('/layout-tests/index.html?view=users')
  const row = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: /^alex@rpi\.edu$/i }) })
  const bounds = await box(row)
  const input = await box(page.getByLabel('Search accounts by email'))
  const search = await box(page.getByRole('button', { name: 'Search accounts', exact: true }))
  const refresh = await box(page.getByRole('button', { name: 'Refresh accounts' }))
  const action = await box(row.getByRole('button', { name: 'Make admin alex@rpi.edu' }))
  const width = await page.evaluate(() => document.documentElement.clientWidth)
  const section = await box(page.getByRole('region', { name: 'Manage users' }))
  const mobile = testInfo.project.name === 'mobile'
  expect(section.width).toBeLessThanOrEqual(960)
  expect(Math.abs(section.x + section.width / 2 - width / 2)).toBeLessThan(2)
  expect(Math.abs(input.height - search.height)).toBeLessThan(2)
  expect(Math.abs(search.height - refresh.height)).toBeLessThan(2)
  if (!mobile) expect(Math.abs(input.y - search.y)).toBeLessThan(2)
  expect(bounds.height).toBeLessThanOrEqual(mobile ? 120 : 96)
  expect(Math.abs(bounds.x + bounds.width - action.x - action.width)).toBeLessThanOrEqual(22)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  await page.screenshot({ path: testInfo.outputPath('users.png'), fullPage: true })
})

for (const standing of ['healthy', 'error']) {
  test(`centers a compact profile with ${standing} account standing`, async ({
    page,
  }, testInfo) => {
    await page.goto(`/layout-tests/index.html?view=profile&standing=${standing}`)
    const name = await box(page.getByRole('heading', { name: /^Demo Student$/i }))
    const avatar = await box(page.getByText('D', { exact: true }))
    const upload = await box(page.getByText('Change picture', { exact: true }))
    const wallet = await box(page.getByText('$500', { exact: true }))
    if (standing === 'error')
      await expect(page.getByRole('alert')).toHaveText('Unable to load account standing.')
    else await expect(page.getByText('Account strikes: 0 / 3')).toBeVisible()
    const section = await box(page.getByRole('region', { name: /^Profile$/i }))
    const width = await page.evaluate(() => document.documentElement.clientWidth)
    const navigation = page.getByRole('complementary', { name: 'Profile sections' })
    const saved = navigation.getByRole('button', { name: /^Saved listings/i })
    const savedBounds = await box(saved)
    const count = await box(saved.getByText('0', { exact: true }))
    expect(section.width).toBeLessThanOrEqual(1040)
    expect(Math.abs(section.x + section.width / 2 - width / 2)).toBeLessThan(2)
    expect(Math.abs(avatar.y - name.y)).toBeLessThan(28)
    expect(upload.height).toBeLessThan(20)
    expect(Math.abs(upload.x + upload.width / 2 - avatar.x - avatar.width / 2)).toBeLessThan(2)
    expect(
      Math.abs(count.y + count.height / 2 - savedBounds.y - savedBounds.height / 2),
    ).toBeLessThan(2)
    for (const tab of await navigation.getByRole('button').all()) {
      const bounds = await box(tab)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
    }
    expect(wallet.y + wallet.height - Math.min(avatar.y, name.y)).toBeLessThan(
      testInfo.project.name === 'mobile' ? 260 : 190,
    )
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    )
    await page.screenshot({ path: testInfo.outputPath(`profile-${standing}.png`), fullPage: true })
    if (standing === 'error') {
      await page.getByRole('button', { name: 'Retry account standing' }).click()
      await expect(page.getByText('Account strikes: 0 / 3')).toBeVisible()
    }
  })
}

for (const state of ['empty', 'error']) {
  test(`renders separated, consistent report pagination in the ${state} state`, async ({
    page,
  }, testInfo) => {
    await page.goto(`/layout-tests/index.html?view=reports&reports=${state}`)
    if (state === 'error') await expect(page.getByRole('alert')).toContainText('schema cache')
    else await expect(page.getByText('No pending reports.')).toBeVisible()
    const previous = page.getByRole('button', { name: 'Previous reports' })
    const next = page.getByRole('button', { name: 'Next reports' })
    const previousBounds = await box(previous)
    const nextBounds = await box(next)
    expect(previousBounds.height).toBeGreaterThanOrEqual(44)
    expect(nextBounds.x - previousBounds.x - previousBounds.width).toBeGreaterThanOrEqual(12)
    expect(Math.abs(nextBounds.y - previousBounds.y)).toBeLessThan(2)
    const border = await previous.evaluate((element) => getComputedStyle(element).borderTopWidth)
    expect(parseFloat(border)).toBeGreaterThanOrEqual(1)
    const navigation = page.getByRole('navigation', { name: 'Reports pagination' })
    await expect(navigation.getByText('Page 1')).toBeVisible()
    await expect(previous).toBeDisabled()
    await expect(next).toBeDisabled()
    const width = await page.evaluate(() => document.documentElement.clientWidth)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    )
    await page.screenshot({ path: testInfo.outputPath(`reports-${state}.png`), fullPage: true })
  })
}
