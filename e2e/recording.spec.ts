import { test, expect } from '@playwright/test'

// MOCKED/FAKE-DEVICE tests: Chromium's synthetic camera, not a real phone camera.

test('records with a fake camera, saves the drive, and keeps it after a reload', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText(/never interact with the app while driving/i)).toBeVisible()
  await page.getByRole('button', { name: /enable camera/i }).click()
  await expect(page.getByTestId('camera-preview')).toBeVisible()
  await expect(page.getByRole('button', { name: /start recording/i })).toBeDisabled()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: /start recording/i }).click()
  await expect(page.getByRole('status')).toContainText(/recording/i)
  await expect(page.getByRole('button', { name: /my drives/i })).toBeDisabled()
  await expect(page.getByTestId('elapsed')).not.toHaveText('00:00', { timeout: 5000 })
  await page.getByRole('button', { name: /stop recording/i }).click()
  const playback = page.getByTestId('playback')
  await expect(playback).toBeVisible()
  await expect(playback).toHaveAttribute('src', /^blob:/)
  await expect(page.getByTestId('save-status')).toHaveText(/drive saved on this device/i)
  await page.getByRole('button', { name: /record another drive/i }).click()
  await expect(playback).toHaveCount(0)

  // Real IndexedDB in Chromium: the drive must survive a reload.
  await page.reload()
  await page.getByRole('button', { name: /my drives/i }).click()
  await expect(page.getByTestId('drive-item')).toHaveCount(1)
  await expect(page.getByTestId('drive-item')).toContainText(/no head-turn data/i)
  await page.getByRole('button', { name: /^open$/i }).click()
  const video = page.getByTestId('drive-video')
  await expect(video).toHaveAttribute('src', /^blob:/)
  // The stored video actually decodes (the fake camera stream was really recorded).
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 10_000 }).toBeGreaterThanOrEqual(1)

  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: /delete this drive/i }).click()
  await expect(page.getByTestId('no-drives')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: /my drives/i }).click()
  await expect(page.getByTestId('no-drives')).toBeVisible()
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
