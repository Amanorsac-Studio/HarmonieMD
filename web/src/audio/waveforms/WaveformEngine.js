// WaveformEngine — generates peak data ONCE per clip, caches on clip.peaks.
// Drawing code reads cached peaks; it never recomputes from raw samples.

// High resolution — enough detail that a full-song waveform stays sharp on
// wide displays (was 300, which looked blocky).
const NUM_PEAKS = 1500

export function generatePeaks(audioBuffer) {
  if (!audioBuffer) return new Float32Array(NUM_PEAKS)
  const channelData = audioBuffer.getChannelData(0)
  const blockSize = Math.max(1, Math.floor(channelData.length / NUM_PEAKS))
  const peaks = new Float32Array(NUM_PEAKS)
  for (let i = 0; i < NUM_PEAKS; i++) {
    const start = i * blockSize
    let peak = 0
    for (let j = 0; j < blockSize; j++) {
      const idx = start + j
      if (idx >= channelData.length) break
      const s = Math.abs(channelData[idx])
      if (s > peak) peak = s
    }
    peaks[i] = peak < 0.012 ? 0 : peak
  }
  return peaks
}

export function ensureClipPeaks(clip) {
  if (clip.peaks) return clip.peaks
  clip.peaks = generatePeaks(clip.audioBuffer)
  return clip.peaks
}

// Full-song-length peaks for a track (all clips placed on the timeline).
// Reads from each clip's CACHED peaks — cheap.
export function buildTrackTimelinePeaks(track, songDuration) {
  const numSamples = 1200
  const d = new Array(numSamples).fill(0)
  if (!track || !track.clips || track.clips.length === 0) return d
  // Only the takes you'll actually hear — superseded takes are still in the
  // project but must not smear the committed waveform.
  const audible = track.clips.filter(c => c.active !== false)
  if (audible.length === 0) return d
  for (let i = 0; i < numSamples; i++) {
    const t = (i / numSamples) * songDuration
    const clip = audible.find(c => t >= c.startTime && t < c.startTime + c.duration)
    if (!clip) continue
    const peaks = ensureClipPeaks(clip)
    const localFrac = (t - clip.startTime) / clip.duration
    const peakIdx = Math.min(peaks.length - 1, Math.floor(localFrac * peaks.length))
    d[i] = peaks[peakIdx] || 0
  }
  return d
}
