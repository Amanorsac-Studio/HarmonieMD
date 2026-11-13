// Chord charts: parsing and transposition.
// Chart format (shared with the desktop app): lines starting with "#" are
// section names ("# Verse 1"); "[G]" puts a chord over the word that follows.

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

const normalise = s => (s || '').replace(/♯/g, '#').replace(/♭/g, 'b')

function splitRoot(chord) {
  const c = normalise(chord).trim()
  if (!c || !(c[0].toUpperCase() in LETTER)) return null
  const len = c.length > 1 && (c[1] === '#' || c[1] === 'b') ? 2 : 1
  return { root: c.slice(0, len), rest: c.slice(len) }
}

export function noteIndex(note) {
  const p = splitRoot(note)
  if (!p) return -1
  let i = LETTER[p.root[0].toUpperCase()]
  if (p.root[1] === '#') i++
  if (p.root[1] === 'b') i--
  return ((i % 12) + 12) % 12
}

export function noteName(i, flats) {
  i = ((i % 12) + 12) % 12
  return flats ? FLATS[i] : SHARPS[i]
}

/** Keys normally written with flats: F Bb Eb Ab Db, and Dm Gm Cm Fm Bbm Ebm. */
export function keyUsesFlats(key) {
  const p = splitRoot(key)
  if (!p) return false
  const pc = noteIndex(p.root)
  const minor = (p.rest.startsWith('m') && !p.rest.startsWith('maj')) || p.rest.startsWith('min')
  return minor ? [2, 7, 0, 5, 10, 3].includes(pc) : [5, 10, 3, 8, 1].includes(pc)
}

/** Semitones from one key to another, -5..6. */
export function semitonesBetween(fromKey, toKey) {
  const a = noteIndex(fromKey), b = noteIndex(toKey)
  if (a < 0 || b < 0) return 0
  const d = (((b - a) % 12) + 12) % 12
  return d > 6 ? d - 12 : d
}

export function transposeKey(key, semis) {
  const p = splitRoot(key)
  if (!p) return key
  const flat = noteName(noteIndex(p.root) + semis, true) + p.rest
  const sharp = noteName(noteIndex(p.root) + semis, false) + p.rest
  return keyUsesFlats(flat) ? flat : sharp
}

export function transposeChord(chord, semis, flats) {
  const [main, bass] = normalise(chord).split('/')
  const p = splitRoot(main)
  if (!p) return chord
  let out = noteName(noteIndex(p.root) + semis, flats) + p.rest
  if (bass !== undefined) {
    const b = splitRoot(bass)
    out += '/' + (b ? noteName(noteIndex(b.root) + semis, flats) + b.rest : bass)
  }
  return out
}

export function transposeChart(chart, fromKey, toKey) {
  const semis = semitonesBetween(fromKey, toKey)
  if (!semis || !chart) return chart || ''
  const flats = keyUsesFlats(toKey)
  return chart.replace(/\[([^\]]*)\]/g, (_, c) => `[${transposeChord(c, semis, flats)}]`)
}

/** "F#m" -> "F♯m" for display. */
export const prettyChord = c => (c || '').replace(/([A-G])#/g, '$1♯').replace(/([A-G])b/g, '$1♭')

/**
 * Lines of a chart: { kind: 'section', name } | { kind: 'blank' } |
 * { kind: 'line', segments: [{ chord, text }], hasLyrics }
 */
export function parseChart(chart) {
  return (chart || '').split('\n').map(raw => {
    const t = raw.replace(/\s+$/, '')
    if (!t.trim()) return { kind: 'blank' }
    if (t.trim().startsWith('#')) return { kind: 'section', name: t.trim().slice(1).trim() }
    const segments = []
    const re = /\[([^\]]*)\]/g
    let last = 0, chord = '', m
    while ((m = re.exec(t))) {
      if (m.index > last || chord) segments.push({ chord, text: t.slice(last, m.index) })
      chord = m[1]
      last = re.lastIndex
    }
    segments.push({ chord, text: t.slice(last) })
    const cleaned = segments.filter(s => s.chord || s.text)
    return { kind: 'line', segments: cleaned, hasLyrics: cleaned.some(s => s.text.replace(/[\s.]/g, '')) }
  })
}

export const ALL_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

/** "9:00" -> 540; returns -1 if not a time. */
export function minutesOf(clock) {
  const m = /^(\d{1,2}):(\d{2})$/.exec((clock || '').trim())
  if (!m) return -1
  const h = +m[1], mi = +m[2]
  return h < 24 && mi < 60 ? h * 60 + mi : -1
}
export const clockText = mins => `${Math.floor(((mins % 1440) + 1440) % 1440 / 60)}:${String(((mins % 60) + 60) % 60).padStart(2, '0')}`
export const lengthText = secs => `${Math.floor(Math.max(0, secs) / 60)}:${String(Math.max(0, secs) % 60).padStart(2, '0')}`
