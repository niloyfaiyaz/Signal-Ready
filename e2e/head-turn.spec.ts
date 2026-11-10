import { test, expect } from '@playwright/test'

// Uses Chromium's FAKE camera (no human face in the frame). This verifies that the real MediaPipe
// WASM + model load locally and the pipeline runs, and that "no face" is handled honestly.
// It cannot validate head-orientation accuracy: that needs a physical camera and a person.

test('loads the local head-tracking model and reports no face on the fake camera', async ({ page }) => {
  const external: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.hostname !== 'localhost' && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) external.push(r.url())
  })
  await page.goto('/')
  await page.getByRole('button', { name: /enable camera/i }).click()
  await expect(page.getByTestId('camera-preview')).toBeVisible()
  await page.getByRole('button', { name: /enable head-turn experiment/i }).click()
  await expect(page.getByTestId('live-readout')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('live-readout')).toContainText(/GPU|CPU/)
  await expect(page.getByTestId('face-status')).toHaveText(/not detected/i)

  // Calibration cannot succeed without a face: it must say so rather than invent data.
  await page.getByRole('button', { name: /capture neutral/i }).click()
  await expect(page.getByRole('alert')).toContainText(/not visible enough/i, { timeout: 10_000 })
  await expect(page.getByTestId('calibration-summary')).toHaveCount(0)
  expect(external).toEqual([]) // everything local: no CDN, no uploads
})
