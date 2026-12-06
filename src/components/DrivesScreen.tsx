import { useCallback, useEffect, useState } from 'react'
import type { Drive, DriveStore } from '../lib/driveStore'
import { formatElapsed } from '../lib/recording'

const btn = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900'

export const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

export const formatWhen = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function headTurnSummary(d: Drive) {
  const tags = d.maneuvers?.length ?? 0
  const tagText = tags ? ` · ${tags} maneuver${tags === 1 ? '' : 's'} tagged` : ''
  if (!d.session) return `No head-turn data${tagText}`
  const n = d.session.events.length
  return `${n} head turn${n === 1 ? '' : 's'} measured${tagText}`
}

type Load = { state: 'loading' } | { state: 'ready'; drives: Drive[] } | { state: 'error' }

export default function DrivesScreen({ store, onOpen }: { store: DriveStore; onOpen: (id: string) => void }) {
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [usage, setUsage] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const drives = await store.list()
      setLoad({ state: 'ready', drives })
    } catch {
      setLoad({ state: 'error' })
    }
    try {
      const est = await navigator.storage?.estimate?.()
      if (est?.usage !== undefined && est.quota) {
        setUsage(`This site is using ${formatSize(est.usage)} of about ${formatSize(est.quota)} available.`)
      }
    } catch {
      /* estimate is optional */
    }
  }, [store])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const remove = async (d: Drive) => {
    if (!window.confirm(`Delete the drive from ${formatWhen(d.createdAt)}? This cannot be undone.`)) return
    try {
      await store.remove(d.id)
    } catch {
      window.alert('This drive could not be deleted. Try again.')
    }
    await refresh()
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 p-4">
      <h2 className="text-lg font-semibold text-slate-900">My drives</h2>
      <p className="text-sm text-slate-600">
        Saved only in this browser on this device. Nothing is uploaded. Clearing this site’s data in your browser
        deletes them.
      </p>
      {load.state === 'loading' && <p role="status" className="text-sm text-slate-600">Loading drives…</p>}
      {load.state === 'error' && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          Saved drives could not be read in this browser.
        </p>
      )}
      {load.state === 'ready' && load.drives.length === 0 && (
        <p className="text-sm text-slate-700" data-testid="no-drives">No saved drives yet. Record one from the Record tab.</p>
      )}
      {load.state === 'ready' && load.drives.length > 0 && (
        <ul className="flex flex-col gap-2" data-testid="drive-list">
          {load.drives.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3" data-testid="drive-item">
              <div className="text-sm">
                <p className="font-medium text-slate-900">{formatWhen(d.createdAt)}</p>
                <p className="text-slate-600">
                  {formatElapsed(d.durationMs)} · {formatSize(d.sizeBytes)} · {headTurnSummary(d)}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button className={btn} onClick={() => onOpen(d.id)}>Open</button>
                <button className={btn} aria-label={`Delete drive from ${formatWhen(d.createdAt)}`} onClick={() => void remove(d)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {usage && <p className="text-xs text-slate-500">{usage}</p>}
    </div>
  )
}
