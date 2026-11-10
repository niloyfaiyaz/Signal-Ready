import { test, expect } from '@playwright/test'

// MOCKED/FAKE-DEVICE tests: Chromium's synthetic camera, not a real phone camera.

test('records with a fake camera, plays back, and discards', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText(/never interact with the app while driving/i)).toBeVisible()
  await page.getByRole('button', { name: /enable camera/i }).click()
  await expect(page.getByTestId('camera-preview')).toBeVisible()
  await expect(page.getByRole('button', { name: /start recording/i })).toBeDisabled()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: /start recording/i }).click()
  await expect(page.getByRole('status')).toContainText(/recording/i)
  await expect(page.getByTestId('elapsed')).not.toHaveText('00:00', { timeout: 5000 })
  await page.getByRole('button', { name: /stop recording/i }).click()
  const playback = page.getByTestId('playback')
  await expect(playback).toBeVisible()
  await expect(playback).toHaveAttribute('src', /^blob:/)
  await page.getByRole('button', { name: /discard and record again/i }).click()
  await expect(playback).toHaveCount(0)
})

test('shows a clear message when permission is denied', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'))
  })
  await page.goto('/')
  await page.getByRole('button', { name: /enable camera/i }).click()
  await expect(page.getByRole('alert')).toContainText(/permission was denied/i)
})

test('shows a clear message when no camera exists', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotFoundError'))
  })
  await page.goto('/')
  await page.getByRole('button', { name: /enable camera/i }).click()
  await expect(page.getByRole('alert')).toContainText(/no camera was found/i)
})

test('shows an unsupported message when MediaRecorder is missing', async ({ page }) => {
  await page.addInitScript(() => {
    // @ts-expect-error simulate unsupported browser
    delete window.MediaRecorder
  })
  await page.goto('/')
  await page.getByRole('button', { name: /enable camera/i }).click()
  await expect(page.getByRole('alert')).toContainText(/cannot record video/i)
})
