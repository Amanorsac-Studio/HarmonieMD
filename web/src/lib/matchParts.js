// Matches files exported from a DAW to HarmonieMD's lanes by their names:
// "Sop 1 - Glory.wav" -> soprano_l, "ALTO 2.aif" -> alto_r, "Glory FULL MIX.wav" -> song.
// Click, guide and cue tracks are left out. Anything unclear is left for the MD to place.

const VOICES = [
  ['soprano', /\b(soprano|sopr?|sop|s(?= [12]\b))\b/],
  ['alto', /\b(alto|alt|a(?= [12]\b))\b/],
  ['tenor', /\b(tenor|ten|t(?= [12]\b))\b/],
  ['bass', /\b(bass|bs|b(?= [12]\b))\b(?!\s*(gtr|guitar))/],
]
const SKIP = /\b(click|metronome|guide|cue|count ?in|countin|tempo)\b/
const SONG = /\b(full ?mix|mixdown|master|main|song|full|mix|stereo|track|reference|ref)\b/

function words(name) {
  return name.replace(/\.[a-z0-9]{1,5}$/i, '').toLowerCase()
    .replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2')   // "sop1" -> "sop 1"
    .replace(/[_\-.()[\]]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function side(w) {
  if (/\b(2|ii|two|low|lower|r|right)\b/.test(w)) return 'r'
  if (/\b(1|i|one|high|upper|l|left)\b/.test(w)) return 'l'
  return null
}

/** Returns { assigned: { trackKey: File }, unused: File[] } */
export function matchFilesToTracks(files) {
  const assigned = {}
  const unused = []
  const pending = { soprano: [], alto: [], tenor: [], bass: [] }
  for (const f of files) {
    const w = words(f.name)
    if (SKIP.test(w)) { unused.push(f); continue }
    const voice = VOICES.find(([, re]) => re.test(w))
    if (voice) { pending[voice[0]].push({ f, side: side(w) }); continue }
    if (SONG.test(w) && !assigned.song) { assigned.song = f; continue }
    unused.push(f)
  }
  for (const [voice, list] of Object.entries(pending)) {
    // Numbered files go where they say; the rest fill the free side, first file first.
    for (const item of list.filter(x => x.side)) {
      const key = `${voice}_${item.side}`
      if (!assigned[key]) assigned[key] = item.f; else unused.push(item.f)
    }
    for (const item of list.filter(x => !x.side)) {
      const key = !assigned[`${voice}_l`] ? `${voice}_l` : !assigned[`${voice}_r`] ? `${voice}_r` : null
      if (key) assigned[key] = item.f; else unused.push(item.f)
    }
  }
  // A single unclear file with no song track yet is most likely the song itself.
  if (!assigned.song && unused.length === 1 && Object.keys(assigned).length > 0 && !SKIP.test(words(unused[0].name))) {
    assigned.song = unused.shift()
  }
  return { assigned, unused }
}
