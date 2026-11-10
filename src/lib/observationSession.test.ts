import { ObservationSession, LEFT_MS, NEUTRAL_MS } from './observationSession'
import { buildCalibration, TurnDetector } from './turnDetector'
import type { PoseReading } from './headPose'

const STEP = 66
const pose = (yaw: number, nose = 0): PoseReading => ({ yaw, pitch: 0, noseOffset: nose })

/** Feed `fn(tSinceStart)` as yaw for `ms` milliseconds, starting at `*t`. null = no face. */
function run(s: ObservationSession, t: { v: number }, ms: number, fn: (dt: number) => PoseReading | null) {
  for (let dt = 0; dt < ms; dt += STEP) s.ingest(t.v + dt, fn(dt))
  s.ingest(t.v + ms, fn(ms))
  t.v += ms + STEP
}

// Simulated world: user's LEFT is NEGATIVE library yaw (so calibration must flip the sign).
const L = (deg: number) => pose(-deg, deg / 100)

function calibrated(): { s: ObservationSession; t: { v: number } } {
  const s = new ObservationSession()
  const t = { v: 1000 }
  s.beginNeutralCapture()
  run(s, t, NEUTRAL_MS, () => pose(2 + Math.sin(t.v) * 0.5))
  expect(s.getSnapshot().phase).toBe('neutral-done')
  s.beginLeftCapture()
  run(s, t, LEFT_MS, (dt) => (dt < 600 ? L(dt / 20) : L(35)))
  expect(s.getSnapshot().phase).toBe('tracking')
  return { s, t }
}

describe('calibration', () => {
  it('learns the left direction and thresholds from the guided turn', () => {
    const { s } = calibrated()
    const c = s.getSnapshot().calibration!
    expect(c.leftSign).toBe(-1)
    expect(c.leftPeakDeg).toBeGreaterThan(30)
    expect(c.enterDeg).toBeGreaterThanOrEqual(15)
    expect(c.enterDeg).toBeLessThanOrEqual(25)
    expect(c.directionCheck).toBe('agree')
  })

  it('rejects calibration when the nose landmark says the user turned the other way', () => {
    const neutral = Array.from({ length: 20 }, () => pose(0))
    const left = Array.from({ length: 20 }, () => pose(35, -0.2))
    const r = buildCalibration(neutral, left)
    expect(!r.ok && r.reason).toMatch(/turned to your right/i)
  })

  it('fails when the face was not visible during neutral capture', () => {
    const s = new ObservationSession()
    const t = { v: 0 }
    s.beginNeutralCapture()
    run(s, t, NEUTRAL_MS, () => null)
    const snap = s.getSnapshot()
    expect(snap.phase).toBe('uncalibrated')
    expect(snap.message).toMatch(/not visible/i)
  })

  it('rejects a head-turn that is too small', () => {
    const neutral = Array.from({ length: 20 }, () => pose(0))
    const left = Array.from({ length: 20 }, () => pose(8))
    const r = buildCalibration(neutral, left)
    expect(r.ok).toBe(false)
    expect(!r.ok && r.reason).toMatch(/turn further/i)
  })

  it('rejects an unsteady neutral', () => {
    const neutral = Array.from({ length: 20 }, (_, i) => pose(i % 2 ? 20 : -20))
    const r = buildCalibration(neutral, neutral)
    expect(!r.ok && r.reason).toMatch(/hold still/i)
  })
})

describe('turn detection after calibration', () => {
  it('records a left glance as measured data plus a labelled inference', () => {
    const { s, t } = calibrated()
    s.markLogStart(t.v)
    run(s, t, 1000, () => pose(2))
    run(s, t, 700, () => L(25))
    run(s, t, 1000, () => pose(2))
    const ev = s.getSnapshot().events
    expect(ev).toHaveLength(1)
    expect(ev[0].side).toBe('left')
    expect(ev[0].peakDeg).toBeGreaterThan(20)
    expect(ev[0].peakDeg).toBeLessThan(30)
    expect(ev[0].durationMs).toBeGreaterThan(500)
    expect(ev[0].startMs).toBeGreaterThan(900)
    expect(ev[0].inferred.label).toBe('possible-mirror-glance')
    expect(ev[0].endedBy).toBe('returned')
  })

  it('labels a large right turn as a possible shoulder check', () => {
    const { s, t } = calibrated()
    s.markLogStart(t.v)
    run(s, t, 500, () => pose(2))
    run(s, t, 900, () => pose(50)) // library +yaw = user's right here
    run(s, t, 800, () => pose(2))
    const ev = s.getSnapshot().events
    expect(ev).toHaveLength(1)
    expect(ev[0].side).toBe('right')
    expect(ev[0].inferred.label).toBe('possible-shoulder-check')
  })

  it('treats tracking loss during a turn as evidence of a large turn', () => {
    const { s, t } = calibrated()
    s.markLogStart(t.v)
    run(s, t, 300, () => pose(2))
    run(s, t, 400, () => pose(30))
    run(s, t, 600, () => null)
    run(s, t, 500, () => pose(2))
    const ev = s.getSnapshot().events
    expect(ev).toHaveLength(1)
    expect(ev[0].trackingLostDuringTurn).toBe(true)
    expect(ev[0].inferred.label).toBe('possible-shoulder-check')
  })

  it('does not call a single dropped frame "tracking lost"', () => {
    const { s, t } = calibrated()
    s.markLogStart(t.v)
    run(s, t, 300, () => pose(2))
    run(s, t, 800, (dt) => (dt >= 300 && dt < 300 + STEP ? null : L(25)))
    run(s, t, 600, () => pose(2))
    const [e] = s.getSnapshot().events
    expect(e.trackingLostDuringTurn).toBe(false)
    expect(e.inferred.label).toBe('possible-mirror-glance')
  })

  it('keeps a turn that is lost before the dwell time', () => {
    const { s, t } = calibrated()
    s.markLogStart(t.v)
    run(s, t, 300, () => pose(2))
    s.ingest(t.v, L(30))
    s.ingest(t.v + STEP, L(30)) // crosses the threshold, but lost before the 150 ms dwell
    t.v += 2 * STEP
    run(s, t, 3000, () => null) // gone for good
    const [e] = s.getSnapshot().events
    expect(e.endedBy).toBe('tracking-lost')
    expect(e.trackingLostDuringTurn).toBe(true)
  })

  it('does not allow a recording-alignment reset: markLogStart keeps calibration', () => {
    const { s, t } = calibrated()
    s.markLogStart(t.v)
    expect(s.getSnapshot().calibration).not.toBeNull()
  })

  it('ignores jitter, brief spikes and small movements', () => {
    const { s, t } = calibrated()
    s.markLogStart(t.v)
    run(s, t, 2000, (dt) => pose(2 + Math.sin(dt / 50) * 4))
    run(s, t, STEP, () => L(40)) // single-frame spike
    run(s, t, 1000, () => pose(2))
    run(s, t, 1000, () => L(8)) // too small
    expect(s.getSnapshot().events).toHaveLength(0)
  })

  it('closes a turn as tracking-lost if frames stop (e.g. hidden tab)', () => {
    const { s, t } = calibrated()
    s.markLogStart(t.v)
    run(s, t, 300, () => pose(2))
    run(s, t, 600, () => L(30))
    t.v += 5000
    run(s, t, 300, () => pose(2))
    const ev = s.getSnapshot().events
    expect(ev).toHaveLength(1)
    expect(ev[0].endedBy).toBe('tracking-lost')
  })

  it('keeps event times relative to the log start', () => {
    const { s, t } = calibrated()
    s.markLogStart(t.v)
    run(s, t, 2000, () => pose(2))
    run(s, t, 600, () => L(25))
    run(s, t, 600, () => pose(2))
    const [e] = s.getSnapshot().events
    expect(e.startMs).toBeGreaterThan(1800)
    expect(e.startMs).toBeLessThan(2500)
  })
})

describe('TurnDetector', () => {
  it('splits a direct left-to-right swing into two events', () => {
    const d = new TurnDetector(15, 9, { emaAlpha: 1 })
    for (let t = 0; t < 600; t += 66) d.feed(t, 25)
    for (let t = 600; t < 1200; t += 66) d.feed(t, -25)
    d.feed(1300, 0)
    expect(d.events.map((e) => e.side)).toEqual(['left', 'right'])
  })
})
