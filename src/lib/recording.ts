export type CameraErrorKind =
  | 'unsupported'
  | 'insecure'
  | 'denied'
  | 'no-device'
  | 'in-use'
  | 'recording-failed'
  | 'interrupted'
  | 'unknown'

export interface CameraError {
  kind: CameraErrorKind
  message: string
}

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4;codecs=avc1',
  'video/mp4',
]

/** First MIME type this browser's MediaRecorder reports as supported, or undefined to use the browser default. */
export function pickMimeType(candidates: string[] = MIME_CANDIDATES): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined
  }
  return candidates.find((type) => MediaRecorder.isTypeSupported(type))
}

export function checkSupport(): CameraError | null {
  if (!navigator.mediaDevices?.getUserMedia) {
    return window.isSecureContext === false
      ? {
          kind: 'insecure',
          message:
            'Camera access needs a secure (HTTPS) connection. Open this page over HTTPS or on localhost.',
        }
      : { kind: 'unsupported', message: 'This browser does not support camera access.' }
  }
  if (typeof MediaRecorder === 'undefined') {
    return {
      kind: 'unsupported',
      message: 'This browser cannot record video (MediaRecorder is unavailable). Try a current Chrome, Edge, Firefox or Safari.',
    }
  }
  return null
}

export function mapCameraError(err: unknown): CameraError {
  const name = err instanceof DOMException || err instanceof Error ? err.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return {
        kind: 'denied',
        message: 'Camera permission was denied. Allow camera access in your browser settings, then try again.',
      }
    case 'NotFoundError':
    case 'OverconstrainedError':
      return { kind: 'no-device', message: 'No camera was found on this device.' }
    case 'NotReadableError':
    case 'AbortError':
      return {
        kind: 'in-use',
        message: 'The camera could not be started. Another app may be using it.',
      }
    default:
      return { kind: 'unknown', message: 'Something went wrong while starting the camera.' }
  }
}

export function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
