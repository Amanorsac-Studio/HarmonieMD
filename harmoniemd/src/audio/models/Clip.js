// Clip — the atomic unit of recorded/uploaded audio on a track.
// Tracks hold clips[], never a single raw audioBuffer.
let clipCounter = 0

export function createClip({ id, trackId, startTime, duration, audioBuffer, filePath, gain = 1, muted = false, peaks = null }) {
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
  }
}
