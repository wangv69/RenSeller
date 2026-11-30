import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === 'http://127.0.0.1:4179'
      ? route.continue()
      : route.abort(),
  )
})

for (const mode of ['demo', 'pickup']) {
  test(`confirms the installed purchasing flow with ${mode} terms`, async ({ page }, testInfo) => {
    await page.goto(`/layout-tests/index.html?view=app&mode=${mode}`)
    await page.getByRole('heading', { name: 'Demo calculus book' }).click()
    await page.getByRole('button', { name: 'Buy item' }).click()
    const dialog = page.getByRole('dialog', { name: 'Confirm purchase' })
    await expect(dialog.getByRole('button', { name: 'Confirm purchase' })).toBeEnabled()
    if (mode === 'pickup') {
      await expect(dialog.getByText(/pay in person/i)).toBeVisible()
      await expect(dialog.getByText(/Current balance/)).toHaveCount(0)
    } else {
      await expect(dialog.getByText('$500.00')).toBeVisible()
      await expect(dialog.getByText('$488.00')).toBeVisible()
    }
    const bounds = await dialog.boundingBox()
    expect(bounds!.x).toBeGreaterThanOrEqual(12)
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(page.viewportSize()!.height - 12)
    await page.screenshot({ path: testInfo.outputPath(`checkout-${mode}.png`), fullPage: true })
    await dialog.getByRole('button', { name: 'Confirm purchase' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('status')).toContainText(
      mode === 'pickup' ? 'pay the seller in person' : 'automated direct message',
    )
    if (mode === 'pickup') {
      await page.getByRole('button', { name: /smoke/i }).click()
      await expect(page.getByRole('heading', { name: 'Profile', exact: true })).toBeVisible()
      await expect(page.getByText('Demo wallet balance')).toHaveCount(0)
    }
  })
}

test('blocks unknown terms and recovers after a settings retry', async ({ page }) => {
  await page.goto('/layout-tests/index.html?view=app&mode=retry')
  await page.getByRole('heading', { name: 'Demo calculus book' }).click()
  await page.getByRole('button', { name: 'Buy item' }).click()
  const dialog = page.getByRole('dialog', { name: 'Confirm purchase' })
  await expect(dialog.getByRole('button', { name: 'Confirm purchase' })).toBeDisabled()
  await expect(dialog.getByRole('alert')).toContainText('Synthetic settings read failure')
  await dialog.getByRole('button', { name: 'Retry checkout settings' }).click()
  await expect(dialog.getByText(/pay in person/i)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Confirm purchase' })).toBeEnabled()
})

test('requires a new confirmation when the server changes payment mode', async ({ page }) => {
  await page.goto('/layout-tests/index.html?view=app&mode=changing')
  await page.getByRole('heading', { name: 'Demo calculus book' }).click()
  await page.getByRole('button', { name: 'Buy item' }).click()
  const dialog = page.getByRole('dialog', { name: 'Confirm purchase' })
  await expect(dialog.getByText('$488.00')).toBeVisible()
  await dialog.getByRole('button', { name: 'Confirm purchase' }).click()
  await expect(dialog.getByRole('status')).toContainText('confirm again')
  await expect(dialog.getByText(/pay in person/i)).toBeVisible()
  await expect(dialog.getByText('$488.00')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Confirm purchase' }).click()
  await expect(dialog).toHaveCount(0)
})
