import { useCallback, useEffect, useRef, useState } from 'react'
import { checkSupport, mapCameraError, pickMimeType, type CameraError } from '../lib/recording'

export type RecorderStatus = 'idle' | 'requesting' | 'ready' | 'recording' | 'recorded' | 'error'

export interface RecordedVideo {
  blob: Blob
  url: string
  mimeType: string
  sizeBytes: number
  durationMs: number
}

/** Owns the camera stream and MediaRecorder. Everything stays in memory in this browser tab. */
export function useRecorder() {
  const [status, setStatus] = useState<RecorderStatus>('idle')
  const [error, setError] = useState<CameraError | null>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [video, setVideo] = useState<RecordedVideo | null>(null)
  const [mimeType, setMimeType] = useState<string | null>(null)

  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const urlRef = useRef<string | null>(null)
  const timerRef = useRef<number | null>(null)
  const startedAtRef = useRef(0)
  const requestRef = useRef(0)
  const failureRef = useRef<CameraError | null>(null)

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const releaseUrl = useCallback(() => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    }
  }, [])

  const releaseStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setStream(null)
  }, [])

  /** Stop everything without reporting any result. Used for session end and unmount. */
  const teardown = useCallback(() => {
    requestRef.current += 1
    stopTimer()
    const rec = recorderRef.current
    recorderRef.current = null
    if (rec) {
      rec.ondataavailable = null
      rec.onstop = null
      rec.onerror = null
      try {
        if (rec.state !== 'inactive') rec.stop()
      } catch {
        /* already stopped */
      }
    }
    chunksRef.current = []
    releaseStream()
    releaseUrl()
  }, [releaseStream, releaseUrl, stopTimer])

  const fail = useCallback(
    (err: CameraError) => {
      teardown()
      setVideo(null)
      setError(err)
      setStatus('error')
    },
    [teardown],
  )

  const startCamera = useCallback(async () => {
    const unsupported = checkSupport()
    if (unsupported) {
      fail(unsupported)
      return
    }
    setError(null)
    setVideo(null)
    setStatus('requesting')
    const id = ++requestRef.current
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: false,
      })
      if (id !== requestRef.current) {
        media.getTracks().forEach((t) => t.stop())
        return
      }
      media.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (streamRef.current !== media) return
        const rec = recorderRef.current
        const interrupted: CameraError = {
          kind: 'interrupted',
          message: 'The camera was interrupted, so the recording was not saved. Start again.',
        }
        if (rec && rec.state !== 'inactive') {
          failureRef.current = interrupted
          rec.stop()
        } else {
          fail(interrupted)
        }
      })
      streamRef.current = media
      setStream(media)
      setStatus('ready')
    } catch (err) {
      if (id === requestRef.current) fail(mapCameraError(err))
    }
  }, [fail])

  const startRecording = useCallback(() => {
    const media = streamRef.current
    if (!media || recorderRef.current) return
    chunksRef.current = []
    failureRef.current = null
    let rec: MediaRecorder
    const wanted = pickMimeType()
    try {
      rec = new MediaRecorder(media, wanted ? { mimeType: wanted } : undefined)
    } catch {
      fail({ kind: 'recording-failed', message: 'This browser could not start recording.' })
      return
    }
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunksRef.current.push(e.data)
    }
    rec.onerror = () => {
      failureRef.current = { kind: 'recording-failed', message: 'Recording failed, so nothing was saved.' }
      try {
        if (rec.state !== 'inactive') rec.stop()
      } catch {
        /* ignore */
      }
    }
    rec.onstop = () => {
      stopTimer()
      recorderRef.current = null
      if (failureRef.current) {
        fail(failureRef.current)
        return
      }
      const type = rec.mimeType || wanted || 'video/webm'
      const blob = new Blob(chunksRef.current, { type })
      chunksRef.current = []
      if (blob.size === 0) {
        fail({ kind: 'recording-failed', message: 'The recording was empty, so nothing was saved.' })
        return
      }
      releaseUrl()
      urlRef.current = URL.createObjectURL(blob)
      setVideo({
        blob,
        url: urlRef.current,
        mimeType: type,
        sizeBytes: blob.size,
        durationMs: Date.now() - startedAtRef.current,
      })
      setStatus('recorded')
    }
    try {
      rec.start(1000)
    } catch {
      fail({ kind: 'recording-failed', message: 'This browser could not start recording.' })
      return
    }
    recorderRef.current = rec
    setMimeType(rec.mimeType || wanted || null)
    startedAtRef.current = Date.now()
    setElapsedMs(0)
    timerRef.current = window.setInterval(() => setElapsedMs(Date.now() - startedAtRef.current), 250)
    setStatus('recording')
  }, [fail, releaseUrl, stopTimer])

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current
    if (rec && rec.state !== 'inactive') rec.stop()
  }, [])

  const discard = useCallback(() => {
    releaseUrl()
    setVideo(null)
    setElapsedMs(0)
    setStatus(streamRef.current ? 'ready' : 'idle')
  }, [releaseUrl])

  const endSession = useCallback(() => {
    teardown()
    setVideo(null)
    setError(null)
    setElapsedMs(0)
    setStatus('idle')
  }, [teardown])

  useEffect(() => teardown, [teardown])

  return { status, error, stream, elapsedMs, video, mimeType, startCamera, startRecording, stopRecording, discard, endSession }
}
