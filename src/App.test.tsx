import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import App from './App'
import { createMemoryDriveStore } from './test/memoryDriveStore'
import type { Drive } from './lib/driveStore'
import type { HeadTurnSession } from './lib/sessionExport'

const session: HeadTurnSession = {
  schema: 'driving-app.head-turn-session/1',
  note: 'n',
  runtime: 'CPU',
  calibration: {
    neutralYaw: 0, neutralPitch: 0, neutralNose: 0, leftSign: 1, leftPeakDeg: 40,
    enterDeg: 20, exitDeg: 12, directionCheck: 'agree',
  },
  events: [{
    id: 1, side: 'left', startMs: 5_000, endMs: 6_000, durationMs: 1000, peakDeg: 45,
    trackingLostDuringTurn: false, endedBy: 'returned',
    inferred: { label: 'possible-shoulder-check', basis: 'Peak turn 45° is at or above 40°.' },
  }],
  timeline: [{ t: 0, v: 0 }, { t: 5_000, v: 45 }],
}
const drive = (over: Partial<Drive>): Drive => ({
  id: 'd1', createdAt: Date.UTC(2026, 10, 1, 17), durationMs: 65_000, mimeType: 'video/webm', sizeBytes: 2_500_000,
  session: null, ...over,
})

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:saved')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => vi.restoreAllMocks())

describe('My drives', () => {
  it('shows an empty state', async () => {
    render(<App store={createMemoryDriveStore()} />)
    fireEvent.click(screen.getByRole('button', { name: /my drives/i }))
    expect(await screen.findByTestId('no-drives')).toBeInTheDocument()
  })

  it('lists saved drives newest first with a head-turn summary', async () => {
    const store = createMemoryDriveStore([
      { drive: drive({ id: 'old', createdAt: 1 }), video: new Blob(['a']) },
      { drive: drive({ id: 'new', createdAt: 2, session }), video: new Blob(['b']) },
    ])
    render(<App store={store} />)
    fireEvent.click(screen.getByRole('button', { name: /my drives/i }))
    const items = await screen.findAllByTestId('drive-item')
    expect(items[0]).toHaveTextContent(/01:05 · 2\.4 MB · 1 head turn measured/)
    expect(items[1]).toHaveTextContent(/no head-turn data/i)
  })

  it('opens a drive with its video, events and jump-to', async () => {
    const store = createMemoryDriveStore([{ drive: drive({ session }), video: new Blob(['v']) }])
    render(<App store={store} />)
    fireEvent.click(screen.getByRole('button', { name: /my drives/i }))
    fireEvent.click(await screen.findByRole('button', { name: /^open$/i }))
    const video = (await screen.findByTestId('drive-video')) as HTMLVideoElement
    expect(video).toHaveAttribute('src', 'blob:saved')
    const event = screen.getByTestId('turn-event')
    expect(event).toHaveTextContent(/measured:.*turned left, peak 45°/i)
    expect(event).toHaveTextContent(/inferred \(heuristic\): possible shoulder check/i)
    expect(screen.getByText(/does not prove a correct mirror check/i)).toBeInTheDocument()
    fireEvent.click(within(event).getByRole('button', { name: /jump to this moment/i }))
    expect(video.currentTime).toBe(4)
  })

  it('says when a drive has no head-turn data', async () => {
    const store = createMemoryDriveStore([{ drive: drive({}), video: new Blob(['v']) }])
    render(<App store={store} />)
    fireEvent.click(screen.getByRole('button', { name: /my drives/i }))
    fireEvent.click(await screen.findByRole('button', { name: /^open$/i }))
    expect(await screen.findByTestId('no-session')).toBeInTheDocument()
  })

  it('deletes a drive from the review screen and returns to the list', async () => {
    const store = createMemoryDriveStore([{ drive: drive({}), video: new Blob(['v']) }])
    const { unmount } = render(<App store={store} />)
    fireEvent.click(screen.getByRole('button', { name: /my drives/i }))
    fireEvent.click(await screen.findByRole('button', { name: /^open$/i }))
    await screen.findByTestId('drive-video')
    fireEvent.click(screen.getByRole('button', { name: /delete this drive/i }))
    expect(await screen.findByTestId('no-drives')).toBeInTheDocument()
    expect(store.remove).toHaveBeenCalledWith('d1')
    unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:saved')
  })

  it('does not delete when the confirmation is cancelled', async () => {
    vi.mocked(window.confirm).mockReturnValue(false)
    const store = createMemoryDriveStore([{ drive: drive({}), video: new Blob(['v']) }])
    render(<App store={store} />)
    fireEvent.click(screen.getByRole('button', { name: /my drives/i }))
    fireEvent.click(await screen.findByRole('button', { name: /delete drive from/i }))
    await waitFor(() => expect(window.confirm).toHaveBeenCalled())
    expect(store.remove).not.toHaveBeenCalled()
    expect(screen.getAllByTestId('drive-item')).toHaveLength(1)
  })

  it('reports a drive that no longer exists', async () => {
    const store = createMemoryDriveStore([{ drive: drive({}), video: new Blob(['v']) }])
    render(<App store={store} />)
    fireEvent.click(screen.getByRole('button', { name: /my drives/i }))
    const open = await screen.findByRole('button', { name: /^open$/i })
    await store.remove('d1')
    fireEvent.click(open)
    expect(await screen.findByRole('alert')).toHaveTextContent(/no longer on this device/i)
  })
})
