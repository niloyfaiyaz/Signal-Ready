import { test, expect } from '@playwright/test'

// FAKE camera (Chromium synthetic pattern, no face): this proves tagging and persistence in a real browser,
// not head-turn accuracy. With no face there is no head-turn data, so checks must say they cannot be made.

test('tags maneuvers on a saved drive and keeps them after a reload', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /enable camera/i }).click()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: /start recording/i }).click()
  await expect(page.getByTestId('elapsed')).not.toHaveText('00:00', { timeout: 5000 })
  await page.getByRole('button', { name: /stop recording/i }).click()
  await expect(page.getByTestId('save-status')).toHaveText(/drive saved on this device/i)
  await page.getByRole('button', { name: /review in my drives/i }).click()

  await expect(page.getByTestId('drive-video')).toBeVisible()
  await expect(page.getByTestId('no-tags')).toBeVisible()
  await page.getByRole('button', { name: /^backing up$/i }).click()
  const item = page.getByTestId('maneuver-item')
  await expect(item).toHaveAttribute('data-status', 'no-head-data')
  await expect(item).toContainText(/backing up at 00:00/i)
  await expect(page.getByTestId('maneuver-summary')).toContainText(/no head-turn data, so none can be checked/i)

  await page.reload()
  await page.getByRole('button', { name: /my drives/i }).click()
  await expect(page.getByTestId('drive-item')).toContainText(/1 maneuver tagged/i)
  await page.getByRole('button', { name: /^open$/i }).click()
  await expect(page.getByTestId('maneuver-item')).toContainText(/backing up/i)
  await page.getByRole('button', { name: /remove tag/i }).click()
  await expect(page.getByTestId('no-tags')).toBeVisible()

  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: /delete this drive/i }).click()
  await expect(page.getByTestId('no-drives')).toBeVisible()
})
