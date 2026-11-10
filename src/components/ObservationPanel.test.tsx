import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import ObservationPanel, { type ObservationPanelProps } from './ObservationPanel'
import type { Snapshot } from '../lib/observationSession'
import type { Calibration, TurnEvent } from '../lib/turnDetector'

const calibration: Calibration = {
  neutralYaw: 2, neutralPitch: 0, neutralNose: 0, leftSign: -1, leftPeakDeg: 35,
  enterDeg: 17.5, exitDeg: 10.5, directionCheck: 'agree',
}
const event: TurnEvent = {
  id: 1, side: 'left', startMs: 12_300, endMs: 13_100, durationMs: 800, peakDeg: 28,
  trackingLostDuringTurn: false, endedBy: 'returned',
  inferred: { label: 'possible-mirror-glance', basis: 'Moderate turn.' },
}
const snap = (over: Partial<Snapshot> = {}): Snapshot => ({
  phase: 'tracking', calibration, message: null, captureProgress: 0,
  reading: { faceVisible: true, yaw: -20, pitch: 1, noseOffset: 0.1, leftDeg: 22 },
  events: [event], openTurn: null, timeline: [{ t: 0, v: 0 }, { t: 100, v: 22 }], ...over,
})
const props = (over: Partial<ObservationPanelProps> = {}): ObservationPanelProps => ({
  load: { state: 'ready', delegate: 'CPU' }, snapshot: snap(), recording: false, live: true,
  onEnable: vi.fn(), onDisable: vi.fn(), onCaptureNeutral: vi.fn(), onCaptureLeft: vi.fn(),
  sessionJson: () => '{}', ...over,
})

describe('ObservationPanel', () => {
  it('separates measured data from inferred labels and disclaims proof', () => {
    render(<ObservationPanel {...props()} />)
    const item = screen.getByTestId('turn-event')
    expect(item).toHaveTextContent(/measured:.*turned left, peak 28°/i)
    expect(item).toHaveTextContent(/inferred \(heuristic\): possible mirror glance/i)
    expect(screen.getByText(/does not prove a correct mirror check/i)).toBeInTheDocument()
    expect(screen.getByTestId('timeline-event')).toBeInTheDocument()
  })

  it('shows tracking-loss evidence and offers jump-to when playback exists', () => {
    const onJumpTo = vi.fn()
    const lost = { ...event, trackingLostDuringTurn: true }
    render(<ObservationPanel {...props({ snapshot: snap({ events: [lost] }), onJumpTo, live: false })} />)
    expect(screen.getByTestId('turn-event')).toHaveTextContent(/face tracking lost/i)
    fireEvent.click(screen.getByRole('button', { name: /jump to this moment/i }))
    expect(onJumpTo).toHaveBeenCalledWith(12_300)
    expect(screen.queryByTestId('live-readout')).not.toBeInTheDocument()
  })

  it('says when the direction could not be cross-checked', () => {
    const s = snap({ calibration: { ...calibration, directionCheck: 'unknown' } })
    render(<ObservationPanel {...props({ snapshot: s })} />)
    expect(screen.getByTestId('calibration-summary')).toHaveTextContent(/could not be cross-checked/i)
  })

  it('locks calibration while recording', () => {
    render(<ObservationPanel {...props({ recording: true })} />)
    expect(screen.getByRole('button', { name: /capture neutral/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /capture left turn/i })).toBeDisabled()
  })

  it('guides calibration and reports a failed capture', () => {
    const s = snap({ phase: 'neutral-done', calibration: null, events: [], message: 'Turn further to your left' })
    const p = props({ snapshot: s })
    render(<ObservationPanel {...p} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/turn further/i)
    fireEvent.click(screen.getByRole('button', { name: /capture left turn/i }))
    expect(p.onCaptureLeft).toHaveBeenCalled()
    expect(screen.getByTestId('left-deg')).toHaveTextContent(/calibrate first/i)
  })

  it('shows an error state without crashing', () => {
    render(<ObservationPanel {...props({ load: { state: 'error', message: 'model failed' } })} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/model failed/i)
  })
})
