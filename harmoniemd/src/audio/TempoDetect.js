// TempoDetect — estimates BPM from an AudioBuffer using an onset-strength
// envelope + autocorrelation. Runs locally, no external service needed.

import { supabase } from '../lib/supabase'

export function detectBPM(audioBuffer) {
  if (!audioBuffer) return null
  const sr = audioBuffer.sampleRate
  const data = audioBuffer.getChannelData(0)
  // analyze up to 60s from 5s in (skip intros/silence)
  const startS = Math.min(5, Math.max(0, audioBuffer.duration - 10))
  const from = Math.floor(startS * sr)
  const to = Math.min(data.length, from + Math.floor(60 * sr))

  // 1) Energy envelope, hop 512
  const hop = 512
  const env = []
  for (let i = from; i + hop < to; i += hop) {
    let sum = 0
    for (let j = 0; j < hop; j++) { const v = data[i + j]; sum += v * v }
    env.push(Math.sqrt(sum / hop))
  }
  if (env.length < 100) return null

  // 2) Onset strength: rectified difference, lightly smoothed
  const onset = new Float32Array(env.length)
  for (let i = 1; i < env.length; i++) onset[i] = Math.max(0, env[i] - env[i - 1])
  for (let i = 2; i < onset.length; i++) onset[i] = onset[i] * 0.7 + onset[i - 1] * 0.3

  // 3) Autocorrelate over lags for 60–180 BPM
  const envRate = sr / hop // envelope samples per second
  const minLag = Math.floor(envRate * 60 / 180) // 180 BPM
  const maxLag = Math.ceil(envRate * 60 / 60)   // 60 BPM
  let bestLag = 0, bestVal = -1
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0
    for (let i = 0; i < onset.length - lag; i++) sum += onset[i] * onset[i + lag]
    // slight bias toward the 90–130 BPM range where most worship songs live
    const bpmAtLag = 60 * envRate / lag
    const bias = (bpmAtLag >= 85 && bpmAtLag <= 135) ? 1.08 : 1
    const val = sum * bias
    if (val > bestVal) { bestVal = val; bestLag = lag }
  }
  if (!bestLag) return null

  let bpm = 60 * envRate / bestLag
  // fold into common range
  while (bpm < 65) bpm *= 2
  while (bpm > 175) bpm /= 2
  return Math.round(bpm)
}

// Persist an accepted BPM to the song library.
export async function applyDetectedBPM(songId, bpm) {
  try {
    await supabase.from('song_library').update({ bpm }).eq('id', songId)
    return true
  } catch (e) {
    console.warn('Failed to save BPM:', e)
    return false
  }
}
