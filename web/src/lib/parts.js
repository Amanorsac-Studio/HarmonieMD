// Which audio tracks make up each mixer channel in Choir view.
export const TRACK_MAP = {
  song: ['song'],
  soprano: ['soprano_l', 'soprano_r'],
  alto: ['alto_l', 'alto_r'],
  tenor: ['tenor_l', 'tenor_r'],
  bass: ['bass_l', 'bass_r'],
  instrumental: ['instrumental'],
  lead: ['lead_vocal'],
  backing: ['backing_vocals'],
}

export const VOICE_PARTS = ['soprano', 'alto', 'tenor', 'bass']

/** "Soprano 1" / "alto" / "Music Director" -> 'soprano' / 'alto' / null */
export function voicePartOf(text) {
  const t = String(text || '').toLowerCase()
  return VOICE_PARTS.find(p => t.startsWith(p) || t.includes(p)) || null
}
