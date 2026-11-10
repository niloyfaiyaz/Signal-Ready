import type { Calibration, TurnEvent } from '../lib/turnDetector'
import type { TimelinePoint } from '../lib/observationSession'

const W = 300
const H = 90
const RANGE = 60 // degrees shown either side of neutral
const WINDOW_MS = 60_000

/** Measured head angle over time (up = user's left). Shaded bands are detected turn events. */
export default function TurnTimeline({
  timeline,
  events,
  calibration,
}: {
  timeline: TimelinePoint[]
  events: TurnEvent[]
  calibration: Calibration
}) {
  const end = timeline.length ? timeline[timeline.length - 1].t : 0
  const start = Math.max(0, end - WINDOW_MS)
  const x = (t: number) => ((t - start) / WINDOW_MS) * W
  const y = (deg: number) => H / 2 - (Math.max(-RANGE, Math.min(RANGE, deg)) / RANGE) * (H / 2)

  const segments: string[] = []
  let cur: string[] = []
  for (const p of timeline) {
    if (p.t < start) continue
    if (p.v === null) {
      if (cur.length) segments.push(cur.join(' '))
      cur = []
    } else cur.push(`${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`)
  }
  if (cur.length) segments.push(cur.join(' '))

  return (
    <svg
      role="img"
      aria-label="Head turn timeline"
      viewBox={`0 0 ${W} ${H}`}
      className="w-full rounded-lg border border-slate-200 bg-white"
    >
      <text x="3" y="10" fontSize="7" fill="#64748b">your left</text>
      <text x="3" y={H - 3} fontSize="7" fill="#64748b">your right</text>
      {events.filter((e) => e.endMs >= start).map((e) => (
        <rect key={e.id} data-testid="timeline-event" x={x(Math.max(e.startMs, start))} y="0"
          width={Math.max(1.5, x(e.endMs) - x(Math.max(e.startMs, start)))} height={H}
          fill={e.side === 'left' ? '#3b82f6' : '#f59e0b'} opacity="0.25" />
      ))}
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#94a3b8" strokeWidth="0.5" />
      {[calibration.enterDeg, -calibration.enterDeg].map((d) => (
        <line key={d} x1="0" x2={W} y1={y(d)} y2={y(d)} stroke="#ef4444" strokeWidth="0.5" strokeDasharray="3 2" />
      ))}
      {segments.map((pts, i) => (
        <polyline key={i} points={pts} fill="none" stroke="#0f172a" strokeWidth="1" />
      ))}
    </svg>
  )
}
