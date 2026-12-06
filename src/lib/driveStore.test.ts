// @vitest-environment node
import 'fake-indexeddb/auto'
import { createIndexedDbDriveStore, storageErrorMessage, StorageError, type NewDrive } from './driveStore'

let n = 0
const store = () => createIndexedDbDriveStore(`test-${++n}`)
const drive = (over: Partial<NewDrive> = {}): NewDrive => ({
  createdAt: 1000,
  durationMs: 5000,
  mimeType: 'video/webm',
  sizeBytes: 3,
  session: null,
  ...over,
})

describe('IndexedDB drive store', () => {
  it('saves a drive with its video and reads both back', async () => {
    const s = store()
    const saved = await s.save(drive(), new Blob(['abc'], { type: 'video/webm' }))
    expect(saved.id).toBeTruthy()
    expect(await s.get(saved.id)).toEqual(saved)
    const video = await s.getVideo(saved.id)
    expect(video).not.toBeNull()
    expect(await video!.text()).toBe('abc')
  })

  it('lists newest first without loading videos', async () => {
    const s = store()
    const a = await s.save(drive({ createdAt: 1 }), new Blob(['a']))
    const b = await s.save(drive({ createdAt: 3 }), new Blob(['b']))
    const c = await s.save(drive({ createdAt: 2 }), new Blob(['c']))
    expect((await s.list()).map((d) => d.id)).toEqual([b.id, c.id, a.id])
  })

  it('removes the record and the video together', async () => {
    const s = store()
    const saved = await s.save(drive(), new Blob(['abc']))
    await s.remove(saved.id)
    expect(await s.get(saved.id)).toBeNull()
    expect(await s.getVideo(saved.id)).toBeNull()
    expect(await s.list()).toEqual([])
  })

  it('reopens the database if the browser closed the connection', async () => {
    const name = `reopen-${++n}`
    const s = createIndexedDbDriveStore(name)
    const saved = await s.save(drive(), new Blob(['abc']))
    // Simulate the browser having closed our cached connection (e.g. iOS Safari in the background):
    // the next transaction() on it throws InvalidStateError.
    const realTx = IDBDatabase.prototype.transaction
    let failures = 1
    IDBDatabase.prototype.transaction = function (...args: Parameters<typeof realTx>) {
      if (failures-- > 0) throw new DOMException('closed', 'InvalidStateError')
      return realTx.apply(this, args)
    }
    try {
      expect(await s.get(saved.id)).toEqual(saved)
    } finally {
      IDBDatabase.prototype.transaction = realTx
    }
  })

  it('saves maneuver tags without touching the rest of the drive', async () => {
    const s = store()
    const saved = await s.save(drive(), new Blob(['abc']))
    const tags = [{ id: 'a', kind: 'backing' as const, atMs: 1200 }]
    expect(await s.setManeuvers(saved.id, tags)).toEqual({ ...saved, maneuvers: tags })
    expect(await s.get(saved.id)).toEqual({ ...saved, maneuvers: tags })
    expect(await (await s.getVideo(saved.id))!.text()).toBe('abc')
  })

  it('refuses to tag a drive that was deleted', async () => {
    const s = store()
    const saved = await s.save(drive(), new Blob(['abc']))
    await s.remove(saved.id)
    await expect(s.setManeuvers(saved.id, [])).rejects.toThrow(/no longer on this device/i)
    expect(await s.get(saved.id)).toBeNull()
  })

  it('keeps data across store instances (survives a reload)', async () => {
    const name = `persist-${++n}`
    const saved = await createIndexedDbDriveStore(name).save(drive(), new Blob(['abc']))
    expect(await createIndexedDbDriveStore(name).get(saved.id)).toEqual(saved)
  })
})

describe('storageErrorMessage', () => {
  it('explains a full device', () => {
    expect(storageErrorMessage(new DOMException('x', 'QuotaExceededError'))).toMatch(/not enough storage/i)
  })
  it('passes through store errors and hides unknown ones', () => {
    expect(storageErrorMessage(new StorageError('no idb'))).toBe('no idb')
    expect(storageErrorMessage(new Error('boom'))).toMatch(/could not save/i)
  })
})
