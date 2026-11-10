import { useCallback, useEffect, useRef, useState } from 'react'
import { useRecorder } from '../hooks/useRecorder'
import { formatElapsed } from '../lib/recording'
import CameraPreview from './CameraPreview'
import ObservationPanel from './ObservationPanel'
import { useHeadTurnExperiment } from '../hooks/useHeadTurnExperiment'
import { createMediaPipeEstimator, type PoseEstimator } from '../lib/faceLandmarker'
import SafetyNotice from './SafetyNotice'

const btn = 'rounded-lg px-4 py-2 font-medium disabled:opacity-50'
const primary = `${btn} bg-slate-900 text-white`
const secondary = `${btn} border border-slate-300 bg-white text-slate-900`

export default function RecordingScreen({
  createEstimator = createMediaPipeEstimator,
}: {
  createEstimator?: () => Promise<PoseEstimator>
}) {
  const r = useRecorder()
  const [framingOk, setFramingOk] = useState(false)
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null)
  const playbackRef = useRef<HTMLVideoElement>(null)
  const exp = useHeadTurnExperiment(videoEl, createEstimator)
  const { enabled, disable } = exp

  const end = () => {
    setFramingOk(false)
    disable()
    r.endSession()
  }

  // Camera gone (error or session ended): drop the head-tracking model too.
  useEffect(() => {
    if ((r.status === 'error' || r.status === 'idle') && enabled) disable()
  }, [r.status, enabled, disable])

  // Anchor the event clock to the moment the recorder has actually started.
  const { markLogStart } = exp
  useEffect(() => {
    if (r.status === 'recording') markLogStart()
  }, [r.status, markLogStart])

  const jumpTo = useCallback((ms: number) => {
    const el = playbackRef.current
    if (el) el.currentTime = Math.max(0, ms / 1000 - 1)
  }, [])

  const sessionJson = () =>
    JSON.stringify(
      {
        schema: 'driving-app.head-turn-session/1',
        exportedAt: new Date().toISOString(),
        note: 'Measured yaw relative to calibrated neutral (+ = user left). Labels under "inferred" are heuristics, not proof of correct driving behaviour.',
        runtime: exp.load.state === 'ready' ? exp.load.delegate : null,
        calibration: exp.snapshot.calibration,
        events: exp.snapshot.events,
        timeline: exp.snapshot.timeline,
      },
      null,
      2,
    )

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 p-4">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Road Test Practice Coach</h1>
        <p className="text-sm text-slate-600">Recording check (Stage 1). This only tests that your phone can record.</p>
      </header>

      <SafetyNotice />

      {r.status === 'error' && r.error && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          <p className="font-semibold">Could not continue</p>
          <p>{r.error.message}</p>
          {r.error.kind !== 'unsupported' && r.error.kind !== 'insecure' && (
            <button className={`${secondary} mt-3`} onClick={() => { setFramingOk(false); void r.startCamera() }}>
              Try again
            </button>
          )}
        </div>
      )}

      {(r.status === 'idle' || r.status === 'requesting') && (
        <button className={primary} onClick={() => void r.startCamera()} disabled={r.status === 'requesting'}>
          {r.status === 'requesting' ? 'Waiting for camera permission…' : 'Enable camera'}
        </button>
      )}

      {r.stream && (r.status === 'ready' || r.status === 'recording') && (
        <>
          <CameraPreview stream={r.stream} showGuide={r.status === 'ready'} onVideo={setVideoEl} />

          {r.status === 'ready' && (
            <section className="rounded-lg border border-slate-200 p-4">
              <h2 className="font-semibold text-slate-900">Framing check (manual)</h2>
              <p className="mt-1 text-sm text-slate-600">
                Face the road with a neutral posture. Fit your head and shoulders inside the oval. This is a
                self-check only. The app does not detect your face or head position.
              </p>
              <label className="mt-3 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={framingOk} onChange={(e) => setFramingOk(e.target.checked)} />
                My head and shoulders are framed and I am parked
              </label>
            </section>
          )}

          {r.status === 'recording' && (
            <p role="status" className="flex items-center gap-2 font-medium text-red-700">
              <span className="inline-block h-3 w-3 animate-pulse rounded-full bg-red-600" aria-hidden />
              Recording <span data-testid="elapsed">{formatElapsed(r.elapsedMs)}</span>
            </p>
          )}

          <div className="flex gap-2">
            {r.status === 'ready' ? (
              <button className={primary} disabled={!framingOk} onClick={r.startRecording}>
                Start recording
              </button>
            ) : (
              <button className={primary} onClick={r.stopRecording}>
                Stop recording
              </button>
            )}
            {r.status === 'ready' && (
              <button className={secondary} onClick={end}>
                Turn camera off
              </button>
            )}
          </div>
          {r.status === 'recording' && (
            <p className="text-sm text-slate-600">Do not touch the app while driving. Stop only when parked.</p>
          )}
        </>
      )}

      {r.status === 'recorded' && r.video && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold text-slate-900">Recording saved in this tab</h2>
          <video ref={playbackRef} data-testid="playback" src={r.video.url} controls playsInline className="w-full rounded-lg bg-black" />
          <p className="text-sm text-slate-600">
            {formatElapsed(r.video.durationMs)} · {(r.video.sizeBytes / 1024).toFixed(0)} KB · {r.video.mimeType}. Not
            uploaded and not kept after you close or reload this page.
          </p>
          <div className="flex gap-2">
            <button className={secondary} onClick={r.discard}>Discard and record again</button>
            <button className={secondary} onClick={end}>Discard and turn camera off</button>
          </div>
        </section>
      )}
    
      {(r.status === 'ready' || r.status === 'recording' || (r.status === 'recorded' && enabled)) && (
        <ObservationPanel
          load={exp.load}
          snapshot={exp.snapshot}
          recording={r.status === 'recording'}
          live={r.status !== 'recorded'}
          onEnable={exp.enable}
          onDisable={exp.disable}
          onCaptureNeutral={exp.beginNeutral}
          onCaptureLeft={exp.beginLeft}
          onJumpTo={r.status === 'recorded' ? jumpTo : undefined}
          sessionJson={sessionJson}
        />
      )}
    </div>
  )
}
