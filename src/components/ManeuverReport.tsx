import {
  checkManeuver,
  describeOffset,
  MANEUVER_KINDS,
  MANEUVERS,
  summarize,
  type CheckResult,
  type ManeuverKind,
  type ManeuverTag,
} from '../lib/maneuverCheck'
import { formatElapsed } from '../lib/recording'
import type { HeadTurnSession } from '../lib/sessionExport'

const btn = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 disabled:opacity-50'
const clock = (ms: number) => `${formatElapsed(ms)}.${String(Math.floor((ms % 1000) / 100))}`

export interface ManeuverReportProps {
  tags: ManeuverTag[]
  session: HeadTurnSession | null
  /** Current video position (ms since recording started), or null when there is no video. */
  nowMs: number | null
  busy: boolean
  error: string | null
  onTag: (kind: ManeuverKind) => void
  onRemove: (id: string) => void
  onJumpTo?: (ms: number) => void
}

/** Tag maneuvers on the video and show, for each, whether a head turn toward the expected side was measured. */
export default function ManeuverReport(p: ManeuverReportProps) {
  const tags = [...p.tags].sort((a, b) => a.atMs - b.atMs)
  const sum = summarize(tags, p.session)

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4" aria-label="Maneuver checks">
      <h3 className="font-semibold text-slate-900">Maneuver checks</h3>
      <p className="text-sm text-slate-700">
        Play the video and pause where you changed lanes, merged, pulled away from the curb, turned right into a bike
        lane, or backed up. Then tag it. The app looks for a head turn toward the side the examiner expects.
      </p>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-slate-900" data-testid="tag-time">
          {p.nowMs === null ? 'Video unavailable: tagging is off.' : `Tag at ${clock(p.nowMs)}`}
        </p>
        <div className="flex flex-wrap gap-2">
          {MANEUVER_KINDS.map((k) => (
            <button key={k} className={btn} disabled={p.nowMs === null || p.busy} onClick={() => p.onTag(k)}>
              {MANEUVERS[k].label}
            </button>
          ))}
        </div>
        {p.error && <p role="alert" className="text-sm text-red-800">{p.error}</p>}
      </div>

      {tags.length === 0 ? (
        <p className="text-sm text-slate-600" data-testid="no-tags">No maneuvers tagged yet.</p>
      ) : (
        <>
          <p className="text-sm font-medium text-slate-900" data-testid="maneuver-summary">
            {sum.checked === 0
              ? `${sum.tagged} maneuver${sum.tagged === 1 ? '' : 's'} tagged. No head-turn data, so none can be checked.`
              : `Head turn toward the expected side measured for ${sum.found} of ${sum.checked} tagged maneuver${sum.checked === 1 ? '' : 's'}.`}
          </p>
          <ul className="flex flex-col gap-2" data-testid="maneuver-list">
            {tags.map((t) => (
              <ManeuverItem key={t.id} tag={t} result={checkManeuver(t, p.session)} {...p} />
            ))}
          </ul>
        </>
      )}

      <p className="text-xs text-slate-600">
        This is not a test score. A head turn does not prove you checked properly, eye-only glances cannot be seen, and
        tags you place by hand are approximate. Right-side turns are judged with thresholds from your left-turn
        calibration. Expectations are paraphrased from the California DMV drive test scoring criteria.
      </p>
    </section>
  )
}

const BADGE: Record<CheckResult['status'], { text: string; cls: string }> = {
  found: { text: 'Head turn found', cls: 'bg-emerald-100 text-emerald-900' },
  'wrong-side': { text: 'Turn to the other side only', cls: 'bg-amber-100 text-amber-900' },
  'not-found': { text: 'No head turn found', cls: 'bg-amber-100 text-amber-900' },
  'no-head-data': { text: 'Cannot check', cls: 'bg-slate-100 text-slate-700' },
}

function ManeuverItem({
  tag,
  result,
  busy,
  onRemove,
  onJumpTo,
}: { tag: ManeuverTag; result: CheckResult } & Pick<ManeuverReportProps, 'busy' | 'onRemove' | 'onJumpTo'>) {
  const def = MANEUVERS[tag.kind]
  const badge = BADGE[result.status]
  return (
    <li className="rounded-md border border-slate-200 p-3 text-sm" data-testid="maneuver-item" data-status={result.status}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-slate-900">
          {def.label} at {clock(tag.atMs)}
        </p>
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${badge.cls}`}>{badge.text}</span>
      </div>
      <p className="mt-1 text-slate-800">
        <strong>Measured:</strong> <ResultText result={result} side={def.side} before={def.beforeMs} after={def.afterMs} />
      </p>
      <p className="mt-1 text-slate-600">
        <strong>DMV expects:</strong> {def.expectation}
      </p>
      <div className="mt-1 flex gap-3">
        {onJumpTo && (
          <button className="text-violet-700 underline" onClick={() => onJumpTo(tag.atMs)}>
            Jump to this moment
          </button>
        )}
        <button className="text-slate-600 underline disabled:opacity-50" disabled={busy} onClick={() => onRemove(tag.id)}>
          Remove tag
        </button>
      </div>
    </li>
  )
}

function ResultText({ result, side, before, after }: { result: CheckResult; side: string; before: number; after: number }) {
  switch (result.status) {
    case 'no-head-data':
      return <>head-turn data was not recorded for this drive, so this cannot be checked.</>
    case 'found': {
      const e = result.event
      return (
        <>
          head turned {e.side}, peak {e.peakDeg.toFixed(0)}°, starting {describeOffset(result.offsetMs)}
          {e.trackingLostDuringTurn && ' (face tracking was lost during the turn)'}.
          {e.inferred.label === 'possible-mirror-glance' &&
            ' This turn was smaller than a typical shoulder check, so it may have been a mirror glance only.'}
        </>
      )
    }
    case 'wrong-side': {
      const e = result.event
      return (
        <>
          no head turn to the {side}. The head turned {e.side} instead, peak {e.peakDeg.toFixed(0)}°, starting{' '}
          {describeOffset(result.offsetMs)}.
        </>
      )
    }
    case 'not-found':
      return (
        <>
          no head turn to the {side} between {(before / 1000).toFixed(0)} s before and {(after / 1000).toFixed(0)} s
          after this moment.
          {result.tracking === 'gap' && ' Your face was not tracked for most of that time, so a turn may have been missed.'}
          {result.tracking === 'unknown' &&
            ' Tracking samples for this moment were not kept, so the app cannot tell whether your face was visible.'}
        </>
      )
  }
}
