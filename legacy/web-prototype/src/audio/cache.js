// Local-first audio storage (IndexedDB).
//
// Two stores:
//  - 'files'   — downloaded cloud audio, keyed by file_path. A song's audio is
//                downloaded ONCE to the device; every later play/decode reads
//                from here instantly (no network, no lag).
//  - 'pending' — recordings/uploads made on this device that have NOT been
//                saved to the cloud yet. They survive app restarts, and are
//                only uploaded when the user presses Save.

const DB_NAME = 'harmoniemd-audio'
const DB_VERSION = 1

let dbPromise = null

function openDB() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files')
      if (!db.objectStoreNames.contains('pending')) {
        const p = db.createObjectStore('pending', { keyPath: 'id' })
        p.createIndex('bySong', 'songId', { unique: false })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

function tx(db, store, mode) {
  return db.transaction(store, mode).objectStore(store)
}

function reqAsPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

// ── Downloaded-file cache ──────────────────────────────────────────
export async function getCachedFile(filePath) {
  try {
    const db = await openDB()
    return await reqAsPromise(tx(db, 'files', 'readonly').get(filePath)) || null
  } catch (e) { return null }
}

export async function putCachedFile(filePath, blob) {
  try {
    const db = await openDB()
    await reqAsPromise(tx(db, 'files', 'readwrite').put(blob, filePath))
  } catch (e) { console.warn('Audio cache write failed (playback still works):', e) }
}

export async function deleteCachedFile(filePath) {
  try {
    const db = await openDB()
    await reqAsPromise(tx(db, 'files', 'readwrite').delete(filePath))
  } catch (e) {}
}

// ── Pending (unsaved) local clips ──────────────────────────────────
// record: { id, songId, trackKey, blob, startTime, duration, createdAt }
export async function putPendingClip(record) {
  try {
    const db = await openDB()
    await reqAsPromise(tx(db, 'pending', 'readwrite').put(record))
  } catch (e) { console.warn('Could not persist local recording:', e) }
}

export async function getPendingClip(id) {
  try {
    const db = await openDB()
    return await reqAsPromise(tx(db, 'pending', 'readonly').get(id)) || null
  } catch (e) { return null }
}

export async function getPendingClipsForSong(songId) {
  try {
    const db = await openDB()
    const idx = tx(db, 'pending', 'readonly').index('bySong')
    return await reqAsPromise(idx.getAll(songId)) || []
  } catch (e) { return [] }
}

export async function deletePendingClip(id) {
  try {
    const db = await openDB()
    await reqAsPromise(tx(db, 'pending', 'readwrite').delete(id))
  } catch (e) {}
}

export async function updatePendingClipMeta(id, updates) {
  try {
    const db = await openDB()
    const store = tx(db, 'pending', 'readwrite')
    const rec = await reqAsPromise(store.get(id))
    if (rec) await reqAsPromise(store.put({ ...rec, ...updates }))
  } catch (e) {}
}

export async function countAllPending() {
  try {
    const db = await openDB()
    return await reqAsPromise(tx(db, 'pending', 'readonly').count())
  } catch (e) { return 0 }
}
