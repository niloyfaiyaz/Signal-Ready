import { useCallback, useEffect, useRef, useState } from 'react'
import { useRecorder } from '../hooks/useRecorder'
import { formatElapsed } from '../lib/recording'
import CameraPreview from './CameraPreview'
import ObservationPanel from './ObservationPanel'
import { useHeadTurnExperiment } from '../hooks/useHeadTurnExperiment'
import { createMediaPipeEstimator, type PoseEstimator } from '../lib/faceLandmarker'
import SafetyNotice from './SafetyNotice'
import { seekTo } from './EventList'
import { requestPersistentStorage, storageErrorMessage, type DriveStore } from '../lib/driveStore'
import { downloadSessionJson, toHeadTurnSession, type HeadTurnSession } from '../lib/sessionExport'
import type { RecordedVideo } from '../hooks/useRecorder'

type SaveState =
  | { state: 'idle' }
  | { state: 'saving' }
  | { state: 'saved'; id: string }
  | { state: 'error'; message: string }

const btn = 'rounded-lg px-4 py-2 font-medium disabled:opacity-50'
const primary = `${btn} bg-slate-900 text-white`
const secondary = `${btn} border border-slate-300 bg-white text-slate-900`

export default function RecordingScreen({
  store,
  createEstimator = createMediaPipeEstimator,
  onBusyChange,
  onOpenDrive,
}: {
  store: DriveStore
  createEstimator?: () => Promise<PoseEstimator>
  /** True while leaving would lose a recording (in progress, saving, or unsaved), so the app can lock navigation. */
  onBusyChange?: (busy: boolean) => void
  onOpenDrive?: (id: string) => void
}) {
  const r = useRecorder()
  const [framingOk, setFramingOk] = useState(false)
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null)
  const playbackRef = useRef<HTMLVideoElement>(null)
  const exp = useHeadTurnExperiment(videoEl, createEstimator)
  const { enabled, disable } = exp

  const [save, setSave] = useState<SaveState>({ state: 'idle' })
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const savedFor = useRef<string | null>(null)
  /** Head-turn data captured when the recording finished, reused if the save is retried. */
  const pendingSession = useRef<HeadTurnSession | null>(null)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const end = () => {
    setSave({ state: 'idle' })
    setDeleteError(null)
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

  const busy = r.status === 'recording' || (r.status === 'recorded' && save.state !== 'saved')
  useEffect(() => {
    onBusyChange?.(busy)
  }, [busy, onBusyChange])
  useEffect(() => () => onBusyChange?.(false), [onBusyChange])

  // Warn before a reload or tab close would throw away a recording that is not safely saved.
  useEffect(() => {
    if (!busy) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

  const jumpTo = useCallback((ms: number) => seekTo(playbackRef.current, ms), [])

  const runtime = exp.load.state === 'ready' ? exp.load.delegate : null
  const { currentSnapshot } = exp

  /** Save the finished recording (and its head-turn data, if calibrated) on this device. */
  const saveRecording = useCallback(
    (video: RecordedVideo) => {
      setSave({ state: 'saving' })
      const drive = {
        createdAt: Date.now() - video.durationMs,
        durationMs: video.durationMs,
        mimeType: video.mimeType,
        sizeBytes: video.sizeBytes,
        session: pendingSession.current,
      }
      store.save(drive, video.blob).then(
        (saved) => {
          if (mounted.current) setSave({ state: 'saved', id: saved.id })
          void requestPersistentStorage()
        },
        (err) => {
          if (mounted.current) setSave({ state: 'error', message: storageErrorMessage(err) })
        },
      )
    },
    [store],
  )

  // Save automatically once per finished recording: the driver should not have to remember to.
  useEffect(() => {
    const v = r.video
    if (r.status !== 'recorded' || !v || savedFor.current === v.url) return
    savedFor.current = v.url
    pendingSession.current = toHeadTurnSession(runtime, currentSnapshot())
    saveRecording(v)
  }, [r.status, r.video, saveRecording, runtime, currentSnapshot])

  const recordAnother = () => {
    setSave({ state: 'idle' })
    setDeleteError(null)
    r.discard()
  }

  const deleteThisDrive = async () => {
    if (save.state !== 'saved') return
    if (!window.confirm('Delete this drive from this device? This cannot be undone.')) return
    setDeleteError(null)
    try {
      await store.remove(save.id)
    } catch {
      // The drive is still saved: report the delete failure without touching the save state.
      if (mounted.current) setDeleteError('This drive could not be deleted. Try again, or delete it from My drives.')
      return
    }
    recordAnother()
  }

  const downloadSession = () => {
    const session = toHeadTurnSession(runtime, currentSnapshot())
    if (session) downloadSessionJson(session)
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 p-4">
      <p className="text-sm text-slate-600">
        Record a practice drive with the phone mounted facing you, then review it once you are parked.
      </p>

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
                self-check only: the app does not check your framing for you.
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
        <section className="flex flex-col gap-3" aria-label="Finished recording">
          <h2 className="font-semibold text-slate-900" data-testid="save-status">
            {save.state === 'saved' ? 'Drive saved on this device' : save.state === 'error' ? 'Drive not saved' : 'Saving drive…'}
          </h2>
          {save.state === 'error' && (
            <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
              <p>{save.message}</p>
              <p>You can still watch it below until you leave this page.</p>
              <button className={`${secondary} mt-2`} onClick={() => r.video && saveRecording(r.video)}>
                Try saving again
              </button>
            </div>
          )}
          {deleteError && (
            <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">{deleteError}</p>
          )}
          <video ref={playbackRef} data-testid="playback" src={r.video.url} controls playsInline className="w-full rounded-lg bg-black" />
          <p className="text-sm text-slate-600">
            {formatElapsed(r.video.durationMs)} · {(r.video.sizeBytes / 1024).toFixed(0)} KB · {r.video.mimeType}.{' '}
            {save.state === 'saved'
              ? 'Stored only in this browser on this device. Never uploaded.'
              : 'Never uploaded.'}
          </p>
          {save.state === 'saved' ? (
            <div className="flex flex-wrap gap-2">
              {onOpenDrive && (
                <button className={primary} onClick={() => onOpenDrive(save.id)}>Review in My drives</button>
              )}
              <button className={secondary} onClick={recordAnother}>Record another drive</button>
              <button className={secondary} onClick={() => void deleteThisDrive()}>Delete this drive</button>
              <button className={secondary} onClick={end}>Turn camera off</button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button className={secondary} disabled={save.state === 'saving'} onClick={recordAnother}>Discard and record again</button>
              <button className={secondary} disabled={save.state === 'saving'} onClick={end}>Discard and turn camera off</button>
            </div>
          )}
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
          onDownload={downloadSession}
        />
      )}
    </div>
  )
}
