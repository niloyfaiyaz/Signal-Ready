import { vi } from 'vitest'
import type { Drive, DriveStore } from '../lib/driveStore'

/** In-memory DriveStore for component tests. `failNextSave` makes the next save reject. */
export function createMemoryDriveStore(initial: Array<{ drive: Drive; video: Blob }> = []) {
  const drives = new Map(initial.map((x) => [x.drive.id, x.drive]))
  const videos = new Map(initial.map((x) => [x.drive.id, x.video]))
  let next = 1
  const store = {
    failNextSave: null as Error | null,
    list: vi.fn(async () => [...drives.values()].sort((a, b) => b.createdAt - a.createdAt)),
    get: vi.fn(async (id: string) => drives.get(id) ?? null),
    getVideo: vi.fn(async (id: string) => videos.get(id) ?? null),
    save: vi.fn(async (d: Omit<Drive, 'id'>, video: Blob) => {
      if (store.failNextSave) {
        const e = store.failNextSave
        store.failNextSave = null
        throw e
      }
      const saved = { ...d, id: `drive-${next++}` }
      drives.set(saved.id, saved)
      videos.set(saved.id, video)
      return saved
    }),
    setManeuvers: vi.fn(async (id: string, maneuvers: NonNullable<Drive['maneuvers']>) => {
      const current = drives.get(id)
      if (!current) throw new Error('This drive is no longer on this device.')
      const updated = { ...current, maneuvers }
      drives.set(id, updated)
      return updated
    }),
    remove: vi.fn(async (id: string) => {
      drives.delete(id)
      videos.delete(id)
    }),
  } satisfies DriveStore & { failNextSave: Error | null }
  return store
}
