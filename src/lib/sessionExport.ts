import type { Snapshot, TimelinePoint } from './observationSession'
import type { Calibration, TurnEvent } from './turnDetector'

/** Head-turn data for one recording, in the shape that is stored and exported. */
export interface HeadTurnSession {
  schema: 'driving-app.head-turn-session/1'
  note: string
  /** 'GPU' or 'CPU': what actually ran. */
  runtime: string | null
  calibration: Calibration
  events: TurnEvent[]
  timeline: TimelinePoint[]
}

const NOTE =
  'Measured yaw relative to calibrated neutral (+ = user left). Labels under "inferred" are heuristics, not proof of correct driving behaviour.'

/** Null when there is nothing meaningful to keep (experiment off or never calibrated). */
export function toHeadTurnSession(runtime: string | null, snapshot: Snapshot): HeadTurnSession | null {
  if (!snapshot.calibration) return null
  return {
    schema: 'driving-app.head-turn-session/1',
    note: NOTE,
    runtime,
    calibration: snapshot.calibration,
    events: snapshot.events,
    timeline: snapshot.timeline,
  }
}

/** `extra` adds fields to the export (e.g. maneuver tags) without changing the stored session. */
export function sessionExportJson(session: HeadTurnSession, extra: Record<string, unknown> = {}, now = new Date()): string {
  return JSON.stringify({ ...session, ...extra, exportedAt: now.toISOString() }, null, 2)
}

export function downloadSessionJson(
  session: HeadTurnSession,
  extra: Record<string, unknown> = {},
  filename = 'head-turn-session.json',
) {
  const url = URL.createObjectURL(new Blob([sessionExportJson(session, extra)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
