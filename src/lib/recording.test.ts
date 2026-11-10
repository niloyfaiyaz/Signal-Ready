import { afterEach, vi } from 'vitest'
import { checkSupport, formatElapsed, mapCameraError, pickMimeType } from './recording'

afterEach(() => vi.unstubAllGlobals())

describe('pickMimeType', () => {
  it('returns the first supported candidate', () => {
    vi.stubGlobal('MediaRecorder', { isTypeSupported: (t: string) => t === 'video/mp4' })
    expect(pickMimeType(['video/webm', 'video/mp4'])).toBe('video/mp4')
  })
  it('returns undefined when none are supported or MediaRecorder is missing', () => {
    vi.stubGlobal('MediaRecorder', { isTypeSupported: () => false })
    expect(pickMimeType(['video/webm'])).toBeUndefined()
    vi.stubGlobal('MediaRecorder', undefined)
    expect(pickMimeType()).toBeUndefined()
  })
})

describe('mapCameraError', () => {
  it.each([
    ['NotAllowedError', 'denied'],
    ['NotFoundError', 'no-device'],
    ['NotReadableError', 'in-use'],
    ['WeirdError', 'unknown'],
  ])('%s -> %s', (name, kind) => {
    expect(mapCameraError(new DOMException('x', name)).kind).toBe(kind)
  })
})

describe('checkSupport', () => {
  it('reports unsupported when getUserMedia is missing', () => {
    vi.stubGlobal('navigator', { mediaDevices: undefined })
    expect(checkSupport()?.kind).toBe('unsupported')
  })
  it('reports insecure context separately', () => {
    vi.stubGlobal('navigator', { mediaDevices: undefined })
    vi.stubGlobal('isSecureContext', false)
    expect(checkSupport()?.kind).toBe('insecure')
  })
  it('reports unsupported when MediaRecorder is missing', () => {
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn() } })
    vi.stubGlobal('MediaRecorder', undefined)
    expect(checkSupport()?.kind).toBe('unsupported')
  })
})

describe('formatElapsed', () => {
  it('formats mm:ss', () => {
    expect(formatElapsed(0)).toBe('00:00')
    expect(formatElapsed(65_900)).toBe('01:05')
  })
})
