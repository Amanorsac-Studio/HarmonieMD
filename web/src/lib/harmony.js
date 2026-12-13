// Reading a song's harmony notes (song_library.harmony, migration 012).
//   { version, key, parts: { soprano: [[start, dur, midi], ...], alto, tenor, bass }, chords: [[start, dur, "G"], ...] }
const PART_KEYS = ['soprano', 'alto', 'tenor', 'bass']

function cleanPart(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter(n => Array.isArray(n) && n.length >= 3 && n.every(Number.isFinite) && n[1] > 0)
    .map(([start, dur, midi]) => ({ start, dur, midi: Math.round(midi) }))
    .sort((a, b) => a.start - b.start)
}

export function readHarmony(raw) {
  if (!raw || typeof raw !== 'object' || !raw.parts) return null
  const parts = {}
  let count = 0, lo = 127, hi = 0, end = 0
  for (const key of PART_KEYS) {
    parts[key] = cleanPart(raw.parts[key])
    for (const n of parts[key]) {
      count++
      lo = Math.min(lo, n.midi); hi = Math.max(hi, n.midi); end = Math.max(end, n.start + n.dur)
    }
  }
  if (!count) return null
  const chords = Array.isArray(raw.chords) ? raw.chords.filter(c => Array.isArray(c) && c.length >= 3).map(([start, dur, name]) => ({ start, dur, name: String(name) })) : []
  return { key: raw.key || '', parts, chords, lo, hi, end }
}


/** True when the song has harmony notes to show (the song screen hides the tab otherwise). */
export function hasHarmony(song) { return !!readHarmony(song?.harmony) }
