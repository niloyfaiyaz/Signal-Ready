import { formatElapsed } from '../lib/recording'
import type { TurnEvent } from '../lib/turnDetector'

const LABELS = {
  'possible-mirror-glance': 'possible mirror glance',
  'possible-shoulder-check': 'possible shoulder check',
  'prolonged-turn': 'prolonged turn',
} as const

const clock = (ms: number) => `${formatElapsed(ms)}.${String(Math.floor((ms % 1000) / 100))}`

export default function EventList({ events, onJumpTo }: { events: TurnEvent[]; onJumpTo?: (ms: number) => void }) {
  if (events.length === 0) return <p className="text-sm text-slate-600" data-testid="no-events">No head turns detected yet.</p>
  return (
    <ul className="flex flex-col gap-2" data-testid="event-list">
      {events.map((e) => (
        <li key={e.id} className="rounded-md bg-white p-3 text-sm" data-testid="turn-event">
          <p>
            <strong>Measured:</strong> {clock(e.startMs)} → {clock(e.endMs)} ({(e.durationMs / 1000).toFixed(1)} s), turned{' '}
            <strong>{e.side}</strong>, peak {e.peakDeg.toFixed(0)}°
            {e.trackingLostDuringTurn && ', face tracking lost during turn'}.
          </p>
          <p className="text-slate-700">
            <strong>Inferred (heuristic):</strong> {LABELS[e.inferred.label]}. {e.inferred.basis}
          </p>
          {onJumpTo && (
            <button className="mt-1 text-violet-700 underline" onClick={() => onJumpTo(e.startMs)}>
              Jump to this moment in the video
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

/** The honesty note shown wherever head-turn results appear. */
export function MeasuredVsInferredNote() {
  return (
    <p className="text-xs text-slate-600">
      <strong>Measured:</strong> head yaw relative to your neutral, and when it crossed the threshold.{' '}
      <strong>Inferred:</strong> the “possible…” labels are guesses from turn size alone. A head turn does not prove a
      correct mirror check or shoulder check, and eye-only glances are invisible to this method. Very large turns can
      lose face tracking.
    </p>
  )
}

/** Seek a video to just before an event (event times are ms since recording started). */
export function seekTo(video: HTMLVideoElement | null, ms: number) {
  if (video) video.currentTime = Math.max(0, ms / 1000 - 1)
}
