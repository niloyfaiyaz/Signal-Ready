import type { HeadTurnSession } from './sessionExport'
import type { Side, TurnEvent } from './turnDetector'

/**
 * Maneuvers where California's drive test expects a mirror and over-the-shoulder check.
 * Source: CA DMV Driving Performance Evaluation scoring criteria (dmv.ca.gov), which lists not looking in
 * mirrors or over the shoulder when lane changing, merging, backing, pulling from the curb, or turning right
 * into a bike lane as a critical driving error.
 */
export type ManeuverKind =
  | 'lane-change-left'
  | 'lane-change-right'
  | 'merge-left'
  | 'pull-from-curb'
  | 'right-turn-bike-lane'
  | 'backing'

export interface ManeuverDef {
  label: string
  /** The side the head should turn toward. */
  side: Side
  /** How far before the tagged moment to look for a head turn (ms). */
  beforeMs: number
  /** How far after the tagged moment to look (ms): tags are placed by hand and are approximate. */
  afterMs: number
  /** What the examiner looks for, paraphrased from the DMV criteria. */
  expectation: string
}

export const MANEUVERS: Record<ManeuverKind, ManeuverDef> = {
  'lane-change-left': {
    label: 'Lane change left',
    side: 'left',
    beforeMs: 5000,
    afterMs: 1000,
    expectation: 'Check your left mirror and look over your left shoulder before moving over.',
  },
  'lane-change-right': {
    label: 'Lane change right',
    side: 'right',
    beforeMs: 5000,
    afterMs: 1000,
    expectation: 'Check your right mirror and look over your right shoulder before moving over.',
  },
  'merge-left': {
    label: 'Merge left',
    side: 'left',
    beforeMs: 5000,
    afterMs: 1000,
    expectation: 'Look over your left shoulder to check the blind spot before merging.',
  },
  'pull-from-curb': {
    label: 'Pull away from curb',
    side: 'left',
    beforeMs: 5000,
    afterMs: 1000,
    expectation: 'Check traffic behind you and look over your left shoulder before pulling away from the right-hand curb.',
  },
  'right-turn-bike-lane': {
    label: 'Right turn into bike lane',
    side: 'right',
    beforeMs: 5000,
    afterMs: 1000,
    expectation: 'Look over your right shoulder before moving into the bike lane to turn right.',
  },
  backing: {
    label: 'Backing up',
    side: 'right',
    beforeMs: 3000,
    afterMs: 5000,
    expectation:
      'Look over your right shoulder through the rear window while backing; mirrors or a camera alone are not enough.',
  },
}

export const MANEUVER_KINDS = Object.keys(MANEUVERS) as ManeuverKind[]

/** A maneuver the user marked on the video. `atMs` is ms since recording started. */
export interface ManeuverTag {
  id: string
  kind: ManeuverKind
  atMs: number
}

export type CheckResult =
  /** The drive was recorded without calibrated head tracking. */
  | { status: 'no-head-data' }
  /** A head turn toward the expected side overlaps the window. `offsetMs` < 0 means it started before the tag. */
  | { status: 'found'; event: TurnEvent; offsetMs: number }
  /** Only turns toward the other side overlap the window. */
  | { status: 'wrong-side'; event: TurnEvent; offsetMs: number }
  /**
   * No head turn in the window. `tracking`: 'ok' the face was tracked for most of it; 'gap' it was not;
   * 'unknown' no tracking samples cover this moment (e.g. past the ~10 min the timeline keeps).
   */
  | { status: 'not-found'; tracking: 'ok' | 'gap' | 'unknown' }

const overlaps = (e: TurnEvent, start: number, end: number) => e.endMs >= start && e.startMs <= end
const biggest = (events: TurnEvent[]) => events.reduce((a, b) => (b.peakDeg > a.peakDeg ? b : a))

/** Fraction of timeline samples in [start, end] with no face, or null if the timeline does not cover it. */
function missingFraction(session: HeadTurnSession, start: number, end: number): number | null {
  const pts = session.timeline.filter((p) => p.t >= start && p.t <= end)
  if (pts.length === 0) return null
  return pts.filter((p) => p.v === null).length / pts.length
}

/** Measured evidence only: was there a head turn toward the expected side around the tagged moment? */
export function checkManeuver(tag: ManeuverTag, session: HeadTurnSession | null): CheckResult {
  if (!session) return { status: 'no-head-data' }
  const def = MANEUVERS[tag.kind]
  const start = tag.atMs - def.beforeMs
  const end = tag.atMs + def.afterMs
  const near = session.events.filter((e) => overlaps(e, start, end))
  const same = near.filter((e) => e.side === def.side)
  if (same.length) {
    const event = biggest(same)
    return { status: 'found', event, offsetMs: event.startMs - tag.atMs }
  }
  if (near.length) {
    const event = biggest(near)
    return { status: 'wrong-side', event, offsetMs: event.startMs - tag.atMs }
  }
  const missing = missingFraction(session, start, end)
  return { status: 'not-found', tracking: missing === null ? 'unknown' : missing >= 0.5 ? 'gap' : 'ok' }
}

export function summarize(tags: ManeuverTag[], session: HeadTurnSession | null) {
  const results = tags.map((t) => checkManeuver(t, session))
  const checked = results.filter((r) => r.status !== 'no-head-data').length
  const found = results.filter((r) => r.status === 'found').length
  return { tagged: tags.length, checked, found }
}

/** "1.8 s before", "0.4 s after", "at the same moment". */
export function describeOffset(offsetMs: number): string {
  const s = Math.abs(offsetMs) / 1000
  if (s < 0.1) return 'at the tagged moment'
  return `${s.toFixed(1)} s ${offsetMs < 0 ? 'before' : 'after'}`
}
