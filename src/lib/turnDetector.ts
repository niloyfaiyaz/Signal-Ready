import { wrapDeg, type PoseReading } from './headPose'

export type Side = 'left' | 'right'
export type InferredLabel = 'possible-mirror-glance' | 'possible-shoulder-check' | 'prolonged-turn'

export interface Calibration {
  neutralYaw: number
  neutralPitch: number
  neutralNose: number
  /** +1 or -1: multiply (yaw - neutralYaw) by this so positive = the user's LEFT. Learned from the guided left turn. */
  leftSign: 1 | -1
  leftPeakDeg: number
  enterDeg: number
  exitDeg: number
  /** Does the independent nose-landmark proxy agree the user turned toward their left (unmirrored frame)? */
  directionCheck: 'agree' | 'disagree' | 'unknown'
}

export interface TurnEvent {
  id: number
  // Measured
  side: Side
  startMs: number
  endMs: number
  durationMs: number
  peakDeg: number
  trackingLostDuringTurn: boolean
  endedBy: 'returned' | 'tracking-lost'
  // Inferred (heuristic, from turn size and tracking loss only)
  inferred: { label: InferredLabel; basis: string }
}

export const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y)
  const n = s.length
  return n === 0 ? NaN : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2
}
const percentile = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]
}
const stdev = (a: number[]) => {
  const m = a.reduce((x, y) => x + y, 0) / a.length
  return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length)
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export const MIN_CAL_SAMPLES = 10
export const MIN_LEFT_PEAK_DEG = 20
export const MAX_NEUTRAL_SPREAD_DEG = 6

export function buildCalibration(
  neutral: PoseReading[],
  left: PoseReading[],
): { ok: true; calibration: Calibration } | { ok: false; reason: string } {
  if (neutral.length < MIN_CAL_SAMPLES) {
    return { ok: false, reason: 'Your face was not visible enough during the neutral capture. Check lighting and framing.' }
  }
  if (left.length < MIN_CAL_SAMPLES) {
    return { ok: false, reason: 'Your face was not visible enough during the left turn. Turn less far, or capture again.' }
  }
  const spread = stdev(neutral.map((r) => r.yaw))
  if (spread > MAX_NEUTRAL_SPREAD_DEG) {
    return { ok: false, reason: `Head moved during the neutral capture (spread ${spread.toFixed(1)}°). Hold still and retry.` }
  }
  const neutralYaw = median(neutral.map((r) => r.yaw))
  const neutralPitch = median(neutral.map((r) => r.pitch))
  const neutralNose = median(neutral.map((r) => r.noseOffset))
  const deltas = left.map((r) => wrapDeg(r.yaw - neutralYaw))
  const peak = percentile(deltas.map(Math.abs), 0.9)
  if (peak < MIN_LEFT_PEAK_DEG) {
    return { ok: false, reason: `Turn measured only ${peak.toFixed(0)}°; turn further to your left (at least ${MIN_LEFT_PEAK_DEG}°) and hold.` }
  }
  const strong = left.map((r, i) => ({ r, d: deltas[i] })).filter((x) => Math.abs(x.d) >= 0.7 * peak)
  const leftSign: 1 | -1 = median(strong.map((x) => x.d)) >= 0 ? 1 : -1
  const noseMove = median(strong.map((x) => x.r.noseOffset - neutralNose))
  const directionCheck = Math.abs(noseMove) < 0.03 ? 'unknown' : noseMove > 0 ? 'agree' : 'disagree'
  if (directionCheck === 'disagree') {
    return {
      ok: false,
      reason:
        'The face landmarks say you turned to your right (or this camera image is mirrored). Turn to your left and capture again. If it keeps failing, report it: left/right would be swapped.',
    }
  }
  const enterDeg = clamp(0.5 * peak, 15, 25)
  return {
    ok: true,
    calibration: {
      neutralYaw,
      neutralPitch,
      neutralNose,
      leftSign,
      leftPeakDeg: peak,
      enterDeg,
      exitDeg: 0.6 * enterDeg,
      directionCheck,
    },
  }
}

export function leftDegrees(c: Calibration, yaw: number): number {
  return c.leftSign * wrapDeg(yaw - c.neutralYaw)
}

export interface DetectorOptions {
  minDwellMs: number
  lostGraceMs: number
  /** Face must be missing at least this long to count as tracking loss (ignores single dropped frames). */
  minLossMs: number
  shoulderPeakDeg: number
  prolongedMs: number
  emaAlpha: number
}
export const DEFAULT_DETECTOR_OPTIONS: DetectorOptions = {
  minDwellMs: 150,
  lostGraceMs: 2000,
  minLossMs: 300,
  shoulderPeakDeg: 40,
  prolongedMs: 4000,
  emaAlpha: 0.5,
}

export function classify(peakDeg: number, durationMs: number, trackingLost: boolean, o: DetectorOptions) {
  if (trackingLost || peakDeg >= o.shoulderPeakDeg) {
    return {
      label: 'possible-shoulder-check' as const,
      basis: trackingLost
        ? `Face tracking was lost for 0.3 s or more during the turn, which often happens at large head angles. This is a guess.`
        : `Peak turn ${peakDeg.toFixed(0)}° is at or above ${o.shoulderPeakDeg}°.`,
    }
  }
  if (durationMs >= o.prolongedMs) {
    return { label: 'prolonged-turn' as const, basis: `Head stayed turned for ${(durationMs / 1000).toFixed(1)} s.` }
  }
  return {
    label: 'possible-mirror-glance' as const,
    basis: `Moderate turn (peak ${peakDeg.toFixed(0)}°, below ${o.shoulderPeakDeg}°). Eye-only glances cannot be seen.`,
  }
}

interface Open {
  side: Side
  startMs: number
  peak: number
  confirmed: boolean
  trackingLost: boolean
  lostSince: number | null
}

/** Turns a stream of signed "degrees toward the user's left" values into discrete turn events. */
export class TurnDetector {
  events: TurnEvent[] = []
  private open: Open | null = null
  private ema: number | null = null
  private lastValidMs: number | null = null
  private nextId = 1
  private readonly o: DetectorOptions

  constructor(
    private readonly enterDeg: number,
    private readonly exitDeg: number,
    options: Partial<DetectorOptions> = {},
  ) {
    this.o = { ...DEFAULT_DETECTOR_OPTIONS, ...options }
  }

  get current(): { side: Side; startMs: number; peakDeg: number; confirmed: boolean } | null {
    return this.open && { side: this.open.side, startMs: this.open.startMs, peakDeg: this.open.peak, confirmed: this.open.confirmed }
  }

  /** `leftDeg` null means no face this frame. Returns an event if one just closed. */
  feed(tMs: number, leftDeg: number | null): TurnEvent | null {
    const cur = this.open
    if (leftDeg === null) {
      if (cur) {
        if (cur.lostSince === null) cur.lostSince = tMs
        const lostFor = tMs - cur.lostSince
        if (lostFor >= this.o.minLossMs) cur.trackingLost = true
        if (lostFor >= this.o.lostGraceMs) return this.close(cur.lostSince, 'tracking-lost')
      }
      return null
    }
    if (this.ema === null || (this.lastValidMs !== null && tMs - this.lastValidMs > 300)) this.ema = leftDeg
    else this.ema = this.o.emaAlpha * leftDeg + (1 - this.o.emaAlpha) * this.ema
    this.lastValidMs = tMs
    if (cur) {
      if (cur.lostSince !== null && tMs - cur.lostSince >= this.o.minLossMs) cur.trackingLost = true
      cur.lostSince = null
    }

    const s = this.ema
    const mag = Math.abs(s)
    const side: Side = s >= 0 ? 'left' : 'right'
    let closed: TurnEvent | null = null
    if (this.open && (side !== this.open.side || mag < this.exitDeg)) {
      closed = this.close(tMs, 'returned')
    }
    if (this.open) {
      this.open.peak = Math.max(this.open.peak, mag)
      if (!this.open.confirmed && tMs - this.open.startMs >= this.o.minDwellMs) this.open.confirmed = true
    } else if (mag >= this.enterDeg) {
      this.open = { side, startMs: tMs, peak: mag, confirmed: false, trackingLost: false, lostSince: null }
    }
    return closed
  }

  /** Time passed with no frames (e.g. tab hidden). Ends any open turn as tracking-lost. */
  interrupt(tMs: number): TurnEvent | null {
    const cur = this.open
    if (!cur) return null
    cur.trackingLost = true
    return this.close(cur.lostSince ?? tMs, 'tracking-lost')
  }

  private close(endMs: number, endedBy: TurnEvent['endedBy']): TurnEvent | null {
    const cur = this.open
    this.open = null
    // A turn that vanished into tracking loss is kept even if it never reached the dwell time: that is
    // exactly what a large shoulder-check looks like. Brief spikes that simply return are discarded.
    if (!cur || (!cur.confirmed && !(endedBy === 'tracking-lost' && cur.trackingLost))) return null
    const durationMs = Math.max(0, endMs - cur.startMs)
    const ev: TurnEvent = {
      id: this.nextId++,
      side: cur.side,
      startMs: cur.startMs,
      endMs,
      durationMs,
      peakDeg: cur.peak,
      trackingLostDuringTurn: cur.trackingLost,
      endedBy,
      inferred: classify(cur.peak, durationMs, cur.trackingLost, this.o),
    }
    this.events.push(ev)
    return ev
  }
}
