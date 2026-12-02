import type { Snapshot } from '../lib/observationSession'
import type { LoadState } from '../hooks/useHeadTurnExperiment'
import TurnTimeline from './TurnTimeline'
import EventList, { MeasuredVsInferredNote } from './EventList'

const btn = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 disabled:opacity-50'
const deg = (v: number | null) => (v === null ? '–' : `${v.toFixed(0)}°`)

export interface ObservationPanelProps {
  load: LoadState
  snapshot: Snapshot
  recording: boolean
  /** False once the preview is gone (e.g. viewing a finished recording): no live readout or calibration. */
  live: boolean
  onEnable: () => void
  onDisable: () => void
  onCaptureNeutral: () => void
  onCaptureLeft: () => void
  onJumpTo?: (ms: number) => void
  onDownload: () => void
}

export default function ObservationPanel(p: ObservationPanelProps) {
  const { load, snapshot: s } = p

  if (load.state === 'off') {
    return (
      <section className="rounded-lg border border-violet-200 bg-violet-50 p-4">
        <h2 className="font-semibold text-slate-900">Head-turn experiment (experimental)</h2>
        <p className="mt-1 text-sm text-slate-700">
          Measures how far your head turns left or right, on this device only. Nothing is uploaded. It cannot tell
          whether you looked at a mirror or checked your blind spot correctly.
        </p>
        <button className={`${btn} mt-3`} onClick={p.onEnable}>Enable head-turn experiment</button>
      </section>
    )
  }

  if (load.state === 'loading') return <p role="status" className="text-sm text-slate-600">Loading head-tracking model…</p>

  if (load.state === 'error') {
    return (
      <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900">
        <p className="font-semibold">Head tracking is unavailable</p>
        <p>{load.message}</p>
        <button className={`${btn} mt-3`} onClick={p.onDisable}>Dismiss</button>
      </div>
    )
  }

  const r = s.reading
  const cal = s.calibration
  const capturing = s.phase === 'capturing-neutral' || s.phase === 'capturing-left'

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-violet-200 bg-violet-50 p-4" aria-label="Head-turn experiment">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-900">Head-turn experiment (experimental)</h2>
        <button className={btn} onClick={p.onDisable}>Turn off</button>
      </div>

      {p.live && (
      <>
      <dl className="grid grid-cols-2 gap-x-4 text-sm" data-testid="live-readout">
        <dt className="text-slate-600">Face</dt>
        <dd data-testid="face-status">{r.faceVisible ? 'detected' : 'not detected'}</dd>
        <dt className="text-slate-600">Raw yaw / pitch</dt>
        <dd>{deg(r.yaw)} / {deg(r.pitch)}</dd>
        <dt className="text-slate-600">Turn from neutral (+ = your left)</dt>
        <dd data-testid="left-deg">{cal ? deg(r.leftDeg) : 'calibrate first'}</dd>
        <dt className="text-slate-600">Runtime</dt>
        <dd>{load.delegate}</dd>
      </dl>

      <div className="rounded-md bg-white p-3 text-sm">
        <h3 className="font-medium text-slate-900">Calibration (guided, you do the movements)</h3>
        <ol className="mt-1 list-decimal space-y-2 pl-5">
          <li>
            Sit parked, face the road, head neutral.{' '}
            <button className={btn} disabled={capturing || p.recording} onClick={p.onCaptureNeutral}>Capture neutral (2 s)</button>
          </li>
          <li>
            Then turn your head to your <strong>left</strong> as far as you would for a left-mirror check and hold.{' '}
            <button className={btn} disabled={capturing || p.recording || s.phase === 'uncalibrated'} onClick={p.onCaptureLeft}>
              Capture left turn (3 s)
            </button>
          </li>
        </ol>
        {p.recording && <p className="mt-2 text-slate-600">Calibration is locked while recording so event times stay aligned with the video.</p>}
        {capturing && (
          <progress className="mt-2 w-full" value={s.captureProgress} max={1} aria-label="Capture progress" />
        )}
        {s.message && <p role="alert" className="mt-2 text-red-700">{s.message}</p>}
        {cal && (
          <p className="mt-2 text-slate-700" data-testid="calibration-summary">
            Calibrated. Neutral yaw {cal.neutralYaw.toFixed(0)}°, left turn {cal.leftPeakDeg.toFixed(0)}°. Turns are
            counted beyond {cal.enterDeg.toFixed(0)}°.{' '}
            {cal.directionCheck === 'unknown' && 'Direction could not be cross-checked.'}
          </p>
        )}
      </div>
      </>
      )}

      {cal && (
        <>
          <p className="text-xs text-slate-600">
            Event times are seconds since {p.recording || !p.live ? 'recording started' : 'calibration finished (they restart when you start recording)'}.
          </p>
          {s.openTurn && <p role="status" className="text-sm font-medium">Turning {s.openTurn.side}… peak {s.openTurn.peakDeg.toFixed(0)}°</p>}
          <TurnTimeline timeline={s.timeline} events={s.events} calibration={cal} />
          <EventList events={s.events} onJumpTo={p.onJumpTo} />
          <div className="flex items-center gap-2">
            <button className={btn} onClick={p.onDownload}>
              Download session data (JSON)
            </button>
          </div>
        </>
      )}

      <MeasuredVsInferredNote />
    </section>
  )
}
