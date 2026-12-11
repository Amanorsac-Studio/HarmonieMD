// Clip — the atomic unit of recorded/uploaded audio on a track.
// Tracks hold clips[], never a single raw audioBuffer.
let clipCounter = 0

export function createClip({
  id, trackId, startTime, duration, audioBuffer, filePath,
  gain = 1, muted = false, peaks = null,
  takeNumber = 1, active = true,
}) {
  return {
    id: id || `local-${Date.now()}-${clipCounter++}`,
    trackId,
    startTime,   // seconds on the song timeline
    duration,    // seconds
    offset: 0,   // trim-in offset within audioBuffer (future trim support)
    gain,
    audioBuffer,
    filePath,    // Supabase Storage path once synced (null while local-only)
    muted,
    peaks,       // cached Float32Array — generated once, never per frame
    // ── Comping ──
    // Recording the same section again does NOT delete the previous attempt.
    // Every take is kept; `active` decides which one you actually hear, so
    // you can audition takes and keep the best without losing anything.
    takeNumber,
    active,
  }
}

// All takes that overlap the given time range on a track (the "take stack"
// for that spot), oldest first. This is what the comping UI cycles through.
export function takesOverlapping(clips, startTime, endTime) {
  return clips
    .filter(c => !(c.startTime + c.duration <= startTime || c.startTime >= endTime))
    .sort((a, b) => (a.takeNumber || 1) - (b.takeNumber || 1))
}

// Only these are heard and drawn as the committed performance.
export function activeClips(clips) {
  return (clips || []).filter(c => c.active !== false)
}

export function nextTakeNumber(clips) {
  return (clips || []).reduce((m, c) => Math.max(m, c.takeNumber || 1), 0) + 1
}
