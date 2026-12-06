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

describe('Maneuver checks', () => {
  async function openDrive(store: ReturnType<typeof createMemoryDriveStore>) {
    render(<App store={store} />)
    fireEvent.click(screen.getByRole('button', { name: /my drives/i }))
    fireEvent.click(await screen.findByRole('button', { name: /^open$/i }))
    return (await screen.findByTestId('drive-video')) as HTMLVideoElement
  }
  const seek = (video: HTMLVideoElement, s: number) => {
    video.currentTime = s
    fireEvent.timeUpdate(video)
  }

  it('tags a maneuver at the video position and reports the measured head turn', async () => {
    const store = createMemoryDriveStore([{ drive: drive({ session }), video: new Blob(['v']) }])
    const video = await openDrive(store)
    expect(screen.getByTestId('no-tags')).toBeInTheDocument()
    seek(video, 7)
    expect(screen.getByTestId('tag-time')).toHaveTextContent('Tag at 00:07.0')
    fireEvent.click(screen.getByRole('button', { name: /^lane change left$/i }))
    const item = await screen.findByTestId('maneuver-item')
    expect(store.setManeuvers).toHaveBeenCalledWith('d1', [expect.objectContaining({ kind: 'lane-change-left', atMs: 7000 })])
    expect(item).toHaveAttribute('data-status', 'found')
    expect(item).toHaveTextContent(/lane change left at 00:07\.0/i)
    expect(item).toHaveTextContent(/measured: head turned left, peak 45°, starting 2\.0 s before/i)
    expect(item).toHaveTextContent(/dmv expects: check your left mirror and look over your left shoulder/i)
    expect(screen.getByTestId('maneuver-summary')).toHaveTextContent(/measured for 1 of 1 tagged maneuver\b/i)
    expect(screen.getByText(/this is not a test score/i)).toBeInTheDocument()
  })

  it('reports a missing or wrong-side head turn without calling it a fail', async () => {
    const store = createMemoryDriveStore([{ drive: drive({ session }), video: new Blob(['v']) }])
    const video = await openDrive(store)
    seek(video, 7)
    fireEvent.click(screen.getByRole('button', { name: /^lane change right$/i }))
    const wrong = await screen.findByTestId('maneuver-item')
    expect(wrong).toHaveAttribute('data-status', 'wrong-side')
    expect(wrong).toHaveTextContent(/no head turn to the right\. the head turned left instead/i)
    seek(video, 60)
    fireEvent.click(screen.getByRole('button', { name: /^backing up$/i }))
    await waitFor(() => expect(screen.getAllByTestId('maneuver-item')).toHaveLength(2))
    const missing = screen.getAllByTestId('maneuver-item')[1]
    expect(missing).toHaveAttribute('data-status', 'not-found')
    expect(missing).toHaveTextContent(/no head turn to the right between 3 s before and 5 s after/i)
    expect(missing).toHaveTextContent(/tracking samples for this moment were not kept/i)
    expect(screen.getByTestId('maneuver-summary')).toHaveTextContent(/measured for 0 of 2/i)
    expect(document.body).not.toHaveTextContent(/\bfail(ed)?\b/i)
  })

  it('says a maneuver cannot be checked when the drive has no head-turn data', async () => {
    const store = createMemoryDriveStore([{ drive: drive({}), video: new Blob(['v']) }])
    await openDrive(store)
    fireEvent.click(screen.getByRole('button', { name: /^pull away from curb$/i }))
    const item = await screen.findByTestId('maneuver-item')
    expect(item).toHaveAttribute('data-status', 'no-head-data')
    expect(screen.getByTestId('maneuver-summary')).toHaveTextContent(/no head-turn data, so none can be checked/i)
  })

  it('removes a tag, and lists tag counts on My drives', async () => {
    const tagged = drive({ session, maneuvers: [{ id: 'x', kind: 'backing', atMs: 5000 }] })
    const store = createMemoryDriveStore([{ drive: tagged, video: new Blob(['v']) }])
    render(<App store={store} />)
    fireEvent.click(screen.getByRole('button', { name: /my drives/i }))
    expect(await screen.findByTestId('drive-item')).toHaveTextContent(/1 maneuver tagged/i)
    fireEvent.click(screen.getByRole('button', { name: /^open$/i }))
    await screen.findByTestId('maneuver-item')
    fireEvent.click(screen.getByRole('button', { name: /remove tag/i }))
    expect(await screen.findByTestId('no-tags')).toBeInTheDocument()
    expect(store.setManeuvers).toHaveBeenLastCalledWith('d1', [])
  })

  it('shows an error if a tag cannot be saved', async () => {
    const store = createMemoryDriveStore([{ drive: drive({ session }), video: new Blob(['v']) }])
    store.setManeuvers.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
    await openDrive(store)
    fireEvent.click(screen.getByRole('button', { name: /^merge left$/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/tag could not be saved.*not enough storage/i)
    expect(screen.getByTestId('no-tags')).toBeInTheDocument()
  })
})
