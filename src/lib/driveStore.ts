import type { HeadTurnSession } from './sessionExport'
import type { ManeuverTag } from './maneuverCheck'

/** A saved practice drive. The video itself is stored separately so listing drives stays cheap. */
export interface Drive {
  id: string
  createdAt: number
  durationMs: number
  mimeType: string
  sizeBytes: number
  /** Null when the head-turn experiment was off or not calibrated for this recording. */
  session: HeadTurnSession | null
  /** Maneuvers the user tagged while reviewing. Missing on drives saved before tagging existed. */
  maneuvers?: ManeuverTag[]
}

export type NewDrive = Omit<Drive, 'id'>

export interface DriveStore {
  /** Newest first. */
  list(): Promise<Drive[]>
  get(id: string): Promise<Drive | null>
  getVideo(id: string): Promise<Blob | null>
  save(drive: NewDrive, video: Blob): Promise<Drive>
  remove(id: string): Promise<void>
  /** Replace the drive's maneuver tags. Rejects if the drive no longer exists. */
  setManeuvers(id: string, maneuvers: ManeuverTag[]): Promise<Drive>
}

export class StorageError extends Error {}

export const newId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/** Plain-language message for a failed save. */
export function storageErrorMessage(err: unknown): string {
  const name = err instanceof DOMException || err instanceof Error ? err.name : ''
  if (name === 'QuotaExceededError') {
    return 'There is not enough storage space on this device to save this drive. Delete older drives and try again.'
  }
  if (err instanceof StorageError) return err.message
  return 'This browser could not save the drive on this device.'
}

const DB_VERSION = 1
const DRIVES = 'drives'
const VIDEOS = 'videos'

const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new StorageError('The save was cancelled.'))
  })

/** Drives and their videos in IndexedDB, in this browser on this device only. */
export function createIndexedDbDriveStore(dbName = 'driving-app'): DriveStore {
  let dbPromise: Promise<IDBDatabase> | null = null
  const db = () => {
    if (typeof indexedDB === 'undefined') {
      return Promise.reject(new StorageError('This browser cannot store drives on this device.'))
    }
    dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open(dbName, DB_VERSION)
      open.onupgradeneeded = () => {
        const d = open.result
        if (!d.objectStoreNames.contains(DRIVES)) d.createObjectStore(DRIVES, { keyPath: 'id' })
        if (!d.objectStoreNames.contains(VIDEOS)) d.createObjectStore(VIDEOS)
      }
      open.onsuccess = () => {
        const d = open.result
        // Browsers (notably iOS Safari when backgrounded) can close the connection: reopen on next use.
        const drop = () => {
          dbPromise = null
          d.close()
        }
        d.onclose = drop
        d.onversionchange = drop
        resolve(d)
      }
      open.onerror = () => {
        dbPromise = null
        reject(open.error)
      }
    })
    return dbPromise
  }

  /** Run an operation, reopening the database once if the cached connection was closed underneath us. */
  const withDb = async <T>(op: (d: IDBDatabase) => Promise<T>): Promise<T> => {
    try {
      return await op(await db())
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'InvalidStateError')) throw err
      dbPromise = null
      return op(await db())
    }
  }

  return {
    list: () =>
      withDb(async (d) => {
        const all = await req<Drive[]>(d.transaction(DRIVES).objectStore(DRIVES).getAll())
        return all.sort((a, b) => b.createdAt - a.createdAt)
      }),
    get: (id) =>
      withDb(async (d) => (await req<Drive | undefined>(d.transaction(DRIVES).objectStore(DRIVES).get(id))) ?? null),
    getVideo: (id) =>
      withDb(async (d) => (await req<Blob | undefined>(d.transaction(VIDEOS).objectStore(VIDEOS).get(id))) ?? null),
    save: (drive, video) =>
      withDb(async (d) => {
        const saved: Drive = { ...drive, id: newId() }
        // One transaction: either both the record and its video are stored, or neither.
        const tx = d.transaction([DRIVES, VIDEOS], 'readwrite')
        tx.objectStore(VIDEOS).put(video, saved.id)
        tx.objectStore(DRIVES).put(saved)
        await done(tx)
        return saved
      }),
    setManeuvers: (id, maneuvers) =>
      withDb(async (d) => {
        // Read and write in one transaction so other fields are never overwritten with stale values.
        // Callbacks, not await, between the read and the write: older Safari can auto-commit a transaction
        // across a promise boundary.
        const tx = d.transaction(DRIVES, 'readwrite')
        const drives = tx.objectStore(DRIVES)
        let updated: Drive | null = null
        const read = drives.get(id)
        read.onsuccess = () => {
          const current = read.result as Drive | undefined
          if (!current) return tx.abort()
          updated = { ...current, maneuvers }
          drives.put(updated)
        }
        try {
          await done(tx)
        } catch (err) {
          if (!updated) throw new StorageError('This drive is no longer on this device.')
          throw err
        }
        if (!updated) throw new StorageError('This drive is no longer on this device.')
        return updated
      }),
    remove: (id) =>
      withDb(async (d) => {
        const tx = d.transaction([DRIVES, VIDEOS], 'readwrite')
        tx.objectStore(DRIVES).delete(id)
        tx.objectStore(VIDEOS).delete(id)
        await done(tx)
      }),
  }
}

/** Ask the browser not to evict saved drives under storage pressure. Best effort; never throws. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
