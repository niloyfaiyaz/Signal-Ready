import { type PoseReading } from './headPose'
import { buildCalibration, leftDegrees, TurnDetector, type Calibration, type TurnEvent } from './turnDetector'

export type Phase = 'uncalibrated' | 'capturing-neutral' | 'neutral-done' | 'capturing-left' | 'tracking'

export interface Reading {
  faceVisible: boolean
  yaw: number | null
  pitch: number | null
  noseOffset: number | null
  /** Degrees toward the user's left (negative = right), relative to calibrated neutral. */
  leftDeg: number | null
}
export interface TimelinePoint {
  t: number
  v: number | null
}
export interface Snapshot {
  phase: Phase
  calibration: Calibration | null
  message: string | null
  captureProgress: number
  reading: Reading
  events: TurnEvent[]
  openTurn: { side: 'left' | 'right'; peakDeg: number; confirmed: boolean } | null
  timeline: TimelinePoint[]
}

export const NEUTRAL_MS = 2000
export const LEFT_MS = 3000
const GAP_MS = 1000
const TIMELINE_STEP_MS = 100
const TIMELINE_MAX = 6000

/** Calibration + turn detection driven by timestamped pose readings. No React, no camera. */
export class ObservationSession {
  private phase: Phase = 'uncalibrated'
  private calibration: Calibration | null = null
  private message: string | null = null
  private neutral: PoseReading[] = []
  private left: PoseReading[] = []
  private captureStart: number | null = null
  private captureProgress = 0
  private origin: number | null = null
  private detector: TurnDetector | null = null
  private lastT: number | null = null
  private lastTimelineT = -Infinity
  private reading: Reading = { faceVisible: false, yaw: null, pitch: null, noseOffset: null, leftDeg: null }
  private events: TurnEvent[] = []
  private timeline: TimelinePoint[] = []

  beginNeutralCapture() {
    this.phase = 'capturing-neutral'
    this.neutral = []
    this.captureStart = null
    this.captureProgress = 0
    this.message = null
    this.calibration = null
    this.detector = null
    this.events = []
    this.timeline = []
  }

  beginLeftCapture() {
    if (this.neutral.length === 0) return
    this.phase = 'capturing-left'
    this.left = []
    this.captureStart = null
    this.captureProgress = 0
    this.message = null
  }

  /** Start a fresh event log at time `tMs` (e.g. when recording starts). Keeps calibration. */
  markLogStart(tMs: number) {
    this.origin = tMs
    this.events = []
    this.timeline = []
    this.lastTimelineT = -Infinity
    this.detector = this.calibration && new TurnDetector(this.calibration.enterDeg, this.calibration.exitDeg)
  }

  ingest(tMs: number, pose: PoseReading | null) {
    const prevT = this.lastT
    const gap = prevT !== null && tMs - prevT > GAP_MS
    this.lastT = tMs
    this.reading = {
      faceVisible: !!pose,
      yaw: pose?.yaw ?? null,
      pitch: pose?.pitch ?? null,
      noseOffset: pose?.noseOffset ?? null,
      leftDeg: pose && this.calibration ? leftDegrees(this.calibration, pose.yaw) : null,
    }

    if (this.phase === 'capturing-neutral' || this.phase === 'capturing-left') {
      const neutralPhase = this.phase === 'capturing-neutral'
      if (this.captureStart === null) this.captureStart = tMs
      const total = neutralPhase ? NEUTRAL_MS : LEFT_MS
      if (pose) (neutralPhase ? this.neutral : this.left).push(pose)
      this.captureProgress = Math.min(1, (tMs - this.captureStart) / total)
      if (tMs - this.captureStart >= total) this.finishCapture(neutralPhase, tMs)
      return
    }

    if (this.phase === 'tracking' && this.detector) {
      if (this.origin === null) this.origin = tMs
      const rel = tMs - this.origin
      if (gap && prevT !== null) {
        this.collect(this.detector.interrupt(prevT - this.origin))
        this.timeline.push({ t: prevT - this.origin + TIMELINE_STEP_MS, v: null }) // break the plotted line
      }
      this.collect(this.detector.feed(rel, this.reading.leftDeg))
      if (rel - this.lastTimelineT >= TIMELINE_STEP_MS) {
        this.lastTimelineT = rel
        this.timeline.push({ t: rel, v: this.reading.leftDeg })
        if (this.timeline.length > TIMELINE_MAX) this.timeline.splice(0, this.timeline.length - TIMELINE_MAX)
      }
    }
  }

  private collect(ev: TurnEvent | null) {
    if (ev) this.events.push(ev)
  }

  private finishCapture(neutralPhase: boolean, tMs: number) {
    if (neutralPhase) {
      if (this.neutral.length < 10) {
        this.message = 'Your face was not visible enough during the neutral capture. Check lighting and framing.'
        this.phase = 'uncalibrated'
      } else {
        this.phase = 'neutral-done'
      }
      return
    }
    const result = buildCalibration(this.neutral, this.left)
    if (!result.ok) {
      this.message = result.reason
      this.phase = 'neutral-done'
      return
    }
    this.calibration = result.calibration
    this.phase = 'tracking'
    this.markLogStart(tMs)
  }

  getSnapshot(): Snapshot {
    const open = this.detector?.current
    return {
      phase: this.phase,
      calibration: this.calibration,
      message: this.message,
      captureProgress: this.captureProgress,
      reading: this.reading,
      events: [...this.events],
      openTurn: open && open.confirmed ? { side: open.side, peakDeg: open.peakDeg, confirmed: true } : null,
      timeline: this.timeline.slice(),
    }
  }
}
