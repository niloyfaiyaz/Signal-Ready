import { checkManeuver, describeOffset, summarize, type ManeuverTag } from './maneuverCheck'
import type { HeadTurnSession } from './sessionExport'
import type { TurnEvent } from './turnDetector'

let nextId = 1
const ev = (side: 'left' | 'right', startMs: number, endMs: number, peakDeg = 45): TurnEvent => ({
  id: nextId++, side, startMs, endMs, durationMs: endMs - startMs, peakDeg,
  trackingLostDuringTurn: false, endedBy: 'returned',
  inferred: { label: peakDeg >= 40 ? 'possible-shoulder-check' : 'possible-mirror-glance', basis: '' },
})
const session = (events: TurnEvent[], timeline: HeadTurnSession['timeline'] = []): HeadTurnSession => ({
  schema: 'driving-app.head-turn-session/1', note: '', runtime: 'CPU',
  calibration: { neutralYaw: 0, neutralPitch: 0, neutralNose: 0, leftSign: 1, leftPeakDeg: 40, enterDeg: 20, exitDeg: 12, directionCheck: 'agree' },
  events, timeline,
})
const tag = (kind: ManeuverTag['kind'], atMs: number): ManeuverTag => ({ id: 't', kind, atMs })
/** Timeline samples every 100 ms from `from` to `to`, all with value `v`. */
const samples = (from: number, to: number, v: number | null) =>
  Array.from({ length: (to - from) / 100 + 1 }, (_, i) => ({ t: from + i * 100, v }))

describe('checkManeuver', () => {
  it('finds a head turn to the expected side shortly before the tag', () => {
    const left = ev('left', 8_000, 9_000)
    const r = checkManeuver(tag('lane-change-left', 10_000), session([left]))
    expect(r).toEqual({ status: 'found', event: left, offsetMs: -2_000 })
  })

  it('ignores turns outside the window', () => {
    const early = ev('left', 1_000, 2_000)
    const late = ev('left', 12_000, 13_000)
    expect(checkManeuver(tag('lane-change-left', 10_000), session([early, late])).status).toBe('not-found')
  })

  it('counts a turn that started before the window but was still going', () => {
    const long = ev('left', 3_000, 6_000)
    expect(checkManeuver(tag('lane-change-left', 10_000), session([long])).status).toBe('found')
  })

  it('reports a turn to the wrong side separately', () => {
    const right = ev('right', 9_000, 9_500)
    const r = checkManeuver(tag('lane-change-left', 10_000), session([right]))
    expect(r).toMatchObject({ status: 'wrong-side', event: right })
  })

  it('prefers the expected side, then the biggest turn', () => {
    const smallLeft = ev('left', 6_000, 6_500, 25)
    const bigLeft = ev('left', 8_000, 8_800, 55)
    const right = ev('right', 9_000, 9_500, 60)
    const r = checkManeuver(tag('lane-change-left', 10_000), session([smallLeft, bigLeft, right]))
    expect(r).toMatchObject({ status: 'found', event: bigLeft })
  })

  it('expects a right turn of the head while backing, and looks after the tag too', () => {
    const right = ev('right', 13_000, 15_000)
    expect(checkManeuver(tag('backing', 10_000), session([right]))).toMatchObject({ status: 'found', offsetMs: 3_000 })
    expect(checkManeuver(tag('backing', 10_000), session([ev('left', 9_000, 9_500)])).status).toBe('wrong-side')
  })

  it('expects the left shoulder when pulling away from the curb', () => {
    expect(checkManeuver(tag('pull-from-curb', 10_000), session([ev('left', 7_000, 8_000)])).status).toBe('found')
  })

  it('flags a tracking gap when the face was missing for most of the window', () => {
    const lost = session([], [...samples(5_000, 8_000, null), ...samples(8_100, 11_000, 0)])
    expect(checkManeuver(tag('lane-change-left', 10_000), lost)).toEqual({ status: 'not-found', tracking: 'gap' })
    const tracked = session([], samples(5_000, 11_000, 0))
    expect(checkManeuver(tag('lane-change-left', 10_000), tracked)).toEqual({ status: 'not-found', tracking: 'ok' })
  })

  it('says tracking is unknown when the timeline does not cover the moment', () => {
    expect(checkManeuver(tag('lane-change-left', 10_000), session([]))).toEqual({ status: 'not-found', tracking: 'unknown' })
  })

  it('says when there is no head-turn data at all', () => {
    expect(checkManeuver(tag('lane-change-left', 10_000), null)).toEqual({ status: 'no-head-data' })
  })
})

describe('summarize', () => {
  it('counts tagged, checkable and found maneuvers', () => {
    const s = session([ev('left', 8_000, 9_000)])
    const tags = [tag('lane-change-left', 10_000), tag('lane-change-right', 10_000), tag('backing', 50_000)]
    expect(summarize(tags, s)).toEqual({ tagged: 3, checked: 3, found: 1 })
    expect(summarize(tags, null)).toEqual({ tagged: 3, checked: 0, found: 0 })
  })
})

describe('describeOffset', () => {
  it('describes timing relative to the tag', () => {
    expect(describeOffset(-1_840)).toBe('1.8 s before')
    expect(describeOffset(400)).toBe('0.4 s after')
    expect(describeOffset(20)).toBe('at the tagged moment')
  })
})
