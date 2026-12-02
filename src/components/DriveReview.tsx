import { useEffect, useRef, useState } from 'react'
import type { Drive, DriveStore } from '../lib/driveStore'
import { formatElapsed } from '../lib/recording'
import { downloadSessionJson } from '../lib/sessionExport'
import EventList, { MeasuredVsInferredNote, seekTo } from './EventList'
import TurnTimeline from './TurnTimeline'
import { formatSize, formatWhen } from './DrivesScreen'

const btn = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900'

type Load =
  | { state: 'loading' }
  | { state: 'missing' }
  | { state: 'error' }
  | { state: 'ready'; drive: Drive; url: string | null }

/** Review one saved drive: the video plus the head-turn events measured while it was recorded. */
export default function DriveReview({ store, id, onBack }: { store: DriveStore; id: string; onBack: () => void }) {
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    let cancelled = false
    let url: string | null = null
    Promise.all([store.get(id), store.getVideo(id)]).then(
      ([drive, video]) => {
        if (cancelled) return
        if (!drive) return setLoad({ state: 'missing' })
        url = video ? URL.createObjectURL(video) : null
        setLoad({ state: 'ready', drive, url })
      },
      () => {
        if (!cancelled) setLoad({ state: 'error' })
      },
    )
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [store, id])

  const remove = async () => {
    if (!window.confirm('Delete this drive from this device? This cannot be undone.')) return
    try {
      await store.remove(id)
      onBack()
    } catch {
      window.alert('This drive could not be deleted. Try again.')
    }
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 p-4">
      <button className="self-start text-sm text-violet-700 underline" onClick={onBack}>← All drives</button>
      {load.state === 'loading' && <p role="status" className="text-sm text-slate-600">Loading drive…</p>}
      {load.state === 'missing' && <p role="alert" className="text-sm text-red-800">This drive is no longer on this device.</p>}
      {load.state === 'error' && <p role="alert" className="text-sm text-red-800">This drive could not be read in this browser.</p>}
      {load.state === 'ready' && (
        <>
          <h2 className="text-lg font-semibold text-slate-900">Drive on {formatWhen(load.drive.createdAt)}</h2>
          {load.url ? (
            <video ref={videoRef} data-testid="drive-video" src={load.url} controls playsInline className="w-full rounded-lg bg-black" />
          ) : (
            <p role="alert" className="text-sm text-red-800">The video for this drive is missing.</p>
          )}
          <p className="text-sm text-slate-600">
            {formatElapsed(load.drive.durationMs)} · {formatSize(load.drive.sizeBytes)} · {load.drive.mimeType}
          </p>

          <section className="flex flex-col gap-3 rounded-lg border border-violet-200 bg-violet-50 p-4" aria-label="Head turns">
            <h3 className="font-semibold text-slate-900">Head turns (experimental)</h3>
            {load.drive.session ? (
              <>
                <p className="text-xs text-slate-600">
                  Times are seconds since recording started. Calibrated left turn{' '}
                  {load.drive.session.calibration.leftPeakDeg.toFixed(0)}°; turns counted beyond{' '}
                  {load.drive.session.calibration.enterDeg.toFixed(0)}°.
                </p>
                <TurnTimeline
                  timeline={load.drive.session.timeline}
                  events={load.drive.session.events}
                  calibration={load.drive.session.calibration}
                />
                <EventList
                  events={load.drive.session.events}
                  onJumpTo={load.url ? (ms) => seekTo(videoRef.current, ms) : undefined}
                />
                <button className={`${btn} self-start`} onClick={() => load.drive.session && downloadSessionJson(load.drive.session)}>
                  Download session data (JSON)
                </button>
                <MeasuredVsInferredNote />
              </>
            ) : (
              <p className="text-sm text-slate-700" data-testid="no-session">
                No head-turn data for this drive. Enable and calibrate the head-turn experiment before recording to
                measure head turns.
              </p>
            )}
          </section>

          <button className={`${btn} self-start text-red-800`} onClick={() => void remove()}>Delete this drive</button>
        </>
      )}
    </div>
  )
}
