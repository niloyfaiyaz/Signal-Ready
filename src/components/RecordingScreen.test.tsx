import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import RecordingScreen from './RecordingScreen'
import { createMemoryDriveStore } from '../test/memoryDriveStore'

class FakeTrack extends EventTarget {
  stop = vi.fn()
}
class FakeStream {
  track = new FakeTrack()
  getTracks() { return [this.track] }
  getVideoTracks() { return [this.track] }
}
let recorders: FakeRecorder[] = []
class FakeRecorder {
  static isTypeSupported = () => true
  state: 'inactive' | 'recording' = 'inactive'
  mimeType = 'video/webm'
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  onerror: (() => void) | null = null
  emitData = true
  constructor() { recorders.push(this) }
  start() { this.state = 'recording' }
  stop() {
    if (this.emitData) this.ondataavailable?.({ data: new Blob(['abc'], { type: 'video/webm' }) })
    this.state = 'inactive'
    this.onstop?.()
  }
}

let stream: FakeStream
let store: ReturnType<typeof createMemoryDriveStore>
let getUserMedia: ReturnType<typeof vi.fn>

beforeEach(() => {
  recorders = []
  store = createMemoryDriveStore()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  stream = new FakeStream()
  getUserMedia = vi.fn().mockResolvedValue(stream)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal('MediaRecorder', FakeRecorder)
  URL.createObjectURL = vi.fn(() => 'blob:fake')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function openCamera() {
  fireEvent.click(screen.getByRole('button', { name: /enable camera/i }))
  await screen.findByTestId('camera-preview')
}

describe('RecordingScreen', () => {
  it('always shows safety guidance and the manual-framing label', async () => {
    render(<RecordingScreen store={store} />)
    expect(screen.getByText(/never interact with the app while driving/i)).toBeInTheDocument()
    expect(screen.getByText(/not the official dmv test/i)).toBeInTheDocument()
    await openCamera()
    expect(screen.getByText(/does not check your framing/i)).toBeInTheDocument()
  })

  it('requires the framing check before recording', async () => {
    render(<RecordingScreen store={store} />)
    await openCamera()
    const start = screen.getByRole('button', { name: /start recording/i })
    expect(start).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox'))
    expect(start).toBeEnabled()
  })

  async function recordOnce() {
    await openCamera()
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /start recording/i }))
    expect(screen.getByRole('status')).toHaveTextContent(/recording/i)
    fireEvent.click(screen.getByRole('button', { name: /stop recording/i }))
  }

  it('records, plays back, and saves the drive on the device automatically', async () => {
    const onOpenDrive = vi.fn()
    render(<RecordingScreen store={store} onOpenDrive={onOpenDrive} />)
    await recordOnce()
    expect(await screen.findByTestId('playback')).toHaveAttribute('src', 'blob:fake')
    expect(await screen.findByText(/drive saved on this device/i)).toBeInTheDocument()
    expect(store.save).toHaveBeenCalledTimes(1)
    const [drive, blob] = store.save.mock.calls[0]
    expect(drive).toMatchObject({ mimeType: 'video/webm', sizeBytes: 3, session: null })
    expect(blob).toBeInstanceOf(Blob)
    fireEvent.click(screen.getByRole('button', { name: /review in my drives/i }))
    expect(onOpenDrive).toHaveBeenCalledWith('drive-1')
  })

  it('keeps the saved drive when recording another', async () => {
    render(<RecordingScreen store={store} />)
    await recordOnce()
    await screen.findByText(/drive saved on this device/i)
    fireEvent.click(screen.getByRole('button', { name: /record another drive/i }))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake')
    expect(screen.queryByTestId('playback')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /start recording/i })).toBeInTheDocument()
    expect(await store.list()).toHaveLength(1)
  })

  it('deletes the just-saved drive after confirmation', async () => {
    render(<RecordingScreen store={store} />)
    await recordOnce()
    await screen.findByText(/drive saved on this device/i)
    fireEvent.click(screen.getByRole('button', { name: /delete this drive/i }))
    await waitFor(() => expect(store.remove).toHaveBeenCalledWith('drive-1'))
    expect(window.confirm).toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByTestId('playback')).not.toBeInTheDocument())
    expect(await store.list()).toEqual([])
  })

  it('reports a failed save, keeps the video viewable, and can retry', async () => {
    store.failNextSave = new DOMException('full', 'QuotaExceededError')
    render(<RecordingScreen store={store} />)
    await recordOnce()
    expect(await screen.findByRole('alert')).toHaveTextContent(/not enough storage space/i)
    expect(screen.getByTestId('playback')).toBeInTheDocument()
    expect(screen.queryByText(/drive saved on this device/i)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /try saving again/i }))
    expect(await screen.findByText(/drive saved on this device/i)).toBeInTheDocument()
    expect(store.save).toHaveBeenCalledTimes(2)
  })

  it('locks navigation while recording and until the drive is saved', async () => {
    const onBusyChange = vi.fn()
    store.failNextSave = new DOMException('full', 'QuotaExceededError')
    render(<RecordingScreen store={store} onBusyChange={onBusyChange} />)
    await openCamera()
    expect(onBusyChange).toHaveBeenLastCalledWith(false)
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /start recording/i }))
    expect(onBusyChange).toHaveBeenLastCalledWith(true)
    fireEvent.click(screen.getByRole('button', { name: /stop recording/i }))
    await screen.findByRole('alert')
    expect(onBusyChange).toHaveBeenLastCalledWith(true) // unsaved: leaving would lose it
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /try saving again/i }))
    await screen.findByText(/drive saved on this device/i)
    expect(onBusyChange).toHaveBeenLastCalledWith(false)
    const after = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
  })

  it('reports a failed delete without offering to save a duplicate', async () => {
    render(<RecordingScreen store={store} />)
    await recordOnce()
    await screen.findByText(/drive saved on this device/i)
    store.remove.mockRejectedValueOnce(new Error('nope'))
    fireEvent.click(screen.getByRole('button', { name: /delete this drive/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be deleted/i)
    expect(screen.getByText(/drive saved on this device/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /try saving again/i })).not.toBeInTheDocument()
    expect(store.save).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['NotAllowedError', /permission was denied/i],
    ['NotFoundError', /no camera was found/i],
  ])('shows a clear error for %s', async (name, text) => {
    getUserMedia.mockRejectedValue(new DOMException('x', name))
    render(<RecordingScreen store={store} />)
    fireEvent.click(screen.getByRole('button', { name: /enable camera/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
  })

  it('shows unsupported-browser message when MediaRecorder is missing', () => {
    vi.stubGlobal('MediaRecorder', undefined)
    render(<RecordingScreen store={store} />)
    fireEvent.click(screen.getByRole('button', { name: /enable camera/i }))
    expect(screen.getByRole('alert')).toHaveTextContent(/cannot record video/i)
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it('does not report success when the recording is empty', async () => {
    render(<RecordingScreen store={store} />)
    await openCamera()
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /start recording/i }))
    recorders[0].emitData = false
    fireEvent.click(screen.getByRole('button', { name: /stop recording/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/empty/i)
    expect(screen.queryByTestId('playback')).not.toBeInTheDocument()
    expect(stream.track.stop).toHaveBeenCalled()
    expect(store.save).not.toHaveBeenCalled()
  })

  it('reports an interruption instead of saving a partial recording', async () => {
    render(<RecordingScreen store={store} />)
    await openCamera()
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /start recording/i }))
    act(() => { stream.track.dispatchEvent(new Event('ended')) })
    expect(await screen.findByRole('alert')).toHaveTextContent(/interrupted/i)
    expect(screen.queryByTestId('playback')).not.toBeInTheDocument()
  })

  it('stops camera tracks on unmount', async () => {
    const { unmount } = render(<RecordingScreen store={store} />)
    await openCamera()
    unmount()
    expect(stream.track.stop).toHaveBeenCalled()
  })

  it('stops tracks when permission resolves after unmount', async () => {
    let resolve!: (s: FakeStream) => void
    getUserMedia.mockReturnValue(new Promise((r) => { resolve = r }))
    const { unmount } = render(<RecordingScreen store={store} />)
    fireEvent.click(screen.getByRole('button', { name: /enable camera/i }))
    unmount()
    await act(async () => { resolve(stream) })
    await waitFor(() => expect(stream.track.stop).toHaveBeenCalled())
  })

  describe('head-turn experiment', () => {
    const makeEstimator = () => ({ delegate: 'CPU', estimate: vi.fn(() => null), close: vi.fn() })

    it('loads the estimator on demand, and closes it when turned off or unmounted', async () => {
      const est = makeEstimator()
      const create = vi.fn().mockResolvedValue(est)
      const { unmount } = render(<RecordingScreen store={store} createEstimator={create} />)
      await openCamera()
      expect(create).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: /enable head-turn experiment/i }))
      expect(await screen.findByTestId('face-status')).toHaveTextContent(/not detected/i)
      expect(create).toHaveBeenCalledTimes(1)
      fireEvent.click(screen.getByRole('button', { name: /^turn off$/i }))
      await waitFor(() => expect(est.close).toHaveBeenCalledTimes(1))
      fireEvent.click(screen.getByRole('button', { name: /enable head-turn experiment/i }))
      await screen.findByTestId('face-status')
      unmount()
      expect(create).toHaveBeenCalledTimes(2)
    })

    it('surfaces a model-load failure without breaking recording', async () => {
      const create = vi.fn().mockRejectedValue(new Error('model failed to load'))
      render(<RecordingScreen store={store} createEstimator={create} />)
      await openCamera()
      fireEvent.click(screen.getByRole('button', { name: /enable head-turn experiment/i }))
      expect(await screen.findByText(/model failed to load/i)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('checkbox'))
      expect(screen.getByRole('button', { name: /start recording/i })).toBeEnabled()
    })

    it('releases the estimator when the camera session ends', async () => {
      const est = makeEstimator()
      render(<RecordingScreen store={store} createEstimator={() => Promise.resolve(est)} />)
      await openCamera()
      fireEvent.click(screen.getByRole('button', { name: /enable head-turn experiment/i }))
      await screen.findByTestId('face-status')
      fireEvent.click(screen.getByRole('button', { name: /turn camera off/i }))
      await waitFor(() => expect(est.close).toHaveBeenCalled())
      expect(stream.track.stop).toHaveBeenCalled()
    })
  })
})
