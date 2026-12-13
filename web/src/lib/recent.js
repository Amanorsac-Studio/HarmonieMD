// Songs you opened lately, kept on this device only, for Explore's
// "Recently practised" row. Holds just enough to draw a row (no audio).
const KEY = 'hmd.recent.v1'
const MAX = 12

export function getRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(list) ? list.filter(r => r && r.id && r.title) : []
  } catch { return [] }
}

/** entry: { id, kind: 'team' | 'explore', title, key, bpm, coverImageUrl, setlistId } */
export function pushRecent(entry) {
  if (!entry?.id || !entry.title) return
  try {
    const list = getRecent().filter(r => !(r.id === entry.id && r.kind === entry.kind))
    list.unshift({ ...entry, at: Date.now() })
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)))
  } catch { /* private mode or storage full: the row just stays empty */ }
}
