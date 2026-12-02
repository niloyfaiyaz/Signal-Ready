import { useCallback, useEffect, useRef, useState } from 'react'
import type { PoseEstimator } from '../lib/faceLandmarker'
import { ObservationSession, type Snapshot } from '../lib/observationSession'

export type LoadState =
  | { state: 'off' }
  | { state: 'loading' }
  | { state: 'ready'; delegate: string }
  | { state: 'error'; message: string }

const MIN_FRAME_INTERVAL_MS = 66 // ~15 fps is enough for head turns and keeps phones cool

/** Runs the pose estimator on the live preview and feeds an ObservationSession. All local. */
export function useHeadTurnExperiment(
  video: HTMLVideoElement | null,
  createEstimator: () => Promise<PoseEstimator>,
) {
  const [enabled, setEnabled] = useState(false)
  const [load, setLoad] = useState<LoadState>({ state: 'off' })
  const sessionRef = useRef(new ObservationSession())
  const [snapshot, setSnapshot] = useState<Snapshot>(() => sessionRef.current.getSnapshot())
  const [estimator, setEstimator] = useState<{ est: PoseEstimator; closed: boolean } | null>(null)

  const refresh = useCallback(() => setSnapshot(sessionRef.current.getSnapshot()), [])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let created: { est: PoseEstimator; closed: boolean } | null = null
    setLoad({ state: 'loading' })
    createEstimator().then(
      (est) => {
        if (cancelled) return est.close()
        created = { est, closed: false }
        setEstimator(created)
        setLoad({ state: 'ready', delegate: est.delegate })
      },
      (err) => {
        if (!cancelled) {
          setLoad({ state: 'error', message: err instanceof Error ? err.message : 'Could not load the head-tracking model.' })
        }
      },
    )
    return () => {
      cancelled = true
      if (created) {
        created.closed = true // the frame loop checks this before every call
        created.est.close()
      }
      setEstimator(null)
    }
  }, [enabled, createEstimator])

  useEffect(() => {
    if (!estimator || !video) return
    let stopped = false
    let raf = 0
    let last = 0
    let lastUi = 0
    const tick = () => {
      if (stopped) return
      raf = requestAnimationFrame(tick)
      const now = performance.now()
      if (estimator.closed || now - last < MIN_FRAME_INTERVAL_MS || video.readyState < 2 || video.videoWidth === 0) return
      last = now
      try {
        sessionRef.current.ingest(now, estimator.est.estimate(video, now))
      } catch (e) {
        stopped = true
        cancelAnimationFrame(raf)
        setLoad({ state: 'error', message: e instanceof Error ? e.message : 'Head tracking stopped unexpectedly.' })
        return
      }
      if (now - lastUi >= 100) {
        lastUi = now
        refresh()
      }
    }
    raf = requestAnimationFrame(tick)
    return () => {
      stopped = true
      cancelAnimationFrame(raf)
    }
  }, [estimator, video, refresh])

  const act = useCallback(
    (fn: (s: ObservationSession) => void) => {
      fn(sessionRef.current)
      refresh()
    },
    [refresh],
  )

  const disable = useCallback(() => {
    setEnabled(false)
    setLoad({ state: 'off' })
    sessionRef.current = new ObservationSession()
    setSnapshot(sessionRef.current.getSnapshot())
  }, [])

  const markLogStart = useCallback(() => act((s) => s.markLogStart(performance.now())), [act])
  /** Latest state, not the throttled UI snapshot: use when saving. */
  const currentSnapshot = useCallback(() => sessionRef.current.getSnapshot(), [])

  return {
    enabled,
    enable: () => setEnabled(true),
    disable,
    load,
    snapshot,
    beginNeutral: () => act((s) => s.beginNeutralCapture()),
    beginLeft: () => act((s) => s.beginLeftCapture()),
    markLogStart,
    currentSnapshot,
  }
}
