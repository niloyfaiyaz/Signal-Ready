import { useState } from 'react'
import RecordingScreen from './components/RecordingScreen'
import DrivesScreen from './components/DrivesScreen'
import DriveReview from './components/DriveReview'
import { createIndexedDbDriveStore, type DriveStore } from './lib/driveStore'
import type { PoseEstimator } from './lib/faceLandmarker'

type View = { name: 'record' } | { name: 'drives' } | { name: 'drive'; id: string }

const defaultStore = createIndexedDbDriveStore()

const tab = 'rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50'

export default function App({
  store = defaultStore,
  createEstimator,
}: {
  store?: DriveStore
  createEstimator?: () => Promise<PoseEstimator>
}) {
  const [view, setView] = useState<View>({ name: 'record' })
  const [busy, setBusy] = useState(false)
  const onDrives = view.name !== 'record'

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto flex max-w-xl flex-col gap-3 px-4 pt-4">
        <header>
          <h1 className="text-2xl font-semibold text-slate-900">Signal Ready</h1>
          <p className="text-sm text-slate-600">Practice coach for the California road test</p>
        </header>
        <nav aria-label="Main" className="flex gap-2">
          <button
            className={`${tab} ${!onDrives ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-900'}`}
            aria-current={!onDrives ? 'page' : undefined}
            onClick={() => setView({ name: 'record' })}
          >
            Record
          </button>
          <button
            className={`${tab} ${onDrives ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-900'}`}
            aria-current={onDrives ? 'page' : undefined}
            disabled={busy}
            title={busy ? 'Stop recording and let it save first' : undefined}
            onClick={() => setView({ name: 'drives' })}
          >
            My drives
          </button>
        </nav>
      </div>

      {view.name === 'record' && (
        <RecordingScreen
          store={store}
          createEstimator={createEstimator}
          onBusyChange={setBusy}
          onOpenDrive={(id) => setView({ name: 'drive', id })}
        />
      )}
      {view.name === 'drives' && <DrivesScreen store={store} onOpen={(id) => setView({ name: 'drive', id })} />}
      {view.name === 'drive' && <DriveReview store={store} id={view.id} onBack={() => setView({ name: 'drives' })} />}
    </main>
  )
}
