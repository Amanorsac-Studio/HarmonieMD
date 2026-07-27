// ClipTools — clip editing operations for the multi-track editor.
// Additive module: extends the engine without modifying index.js.

import { useStore } from '../../store/useStore'
import { supabase } from '../../lib/supabase'
import { generateWaveData, uploadClipToStorage, deleteClipFromStorage } from '../index.js'
import { generatePeaks } from '../waveforms/WaveformEngine'

function isPersisted(id) { return id && !String(id).startsWith('local-') }

function commit(songId, trackKey, clips) {
  const store = useStore.getState()
  store.setTrackClips(songId, trackKey, [...clips].sort((a, b) => a.startTime - b.startTime))
  generateWaveData(songId, trackKey)
}

function bufferToWav(buffer) {
  const numChannels = buffer.numberOfChannels
  const sampleRate = buffer.sampleRate
  const length = buffer.length * numChannels * 2 + 44
  const arrayBuffer = new ArrayBuffer(length)
  const view = new DataView(arrayBuffer)
  const w = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)) }
  w(0, 'RIFF'); view.setUint32(4, length - 8, true); w(8, 'WAVE')
  w(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true)
  view.setUint16(22, numChannels, true); view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * numChannels * 2, true); view.setUint16(32, numChannels * 2, true)
  view.setUint16(34, 16, true); w(36, 'data'); view.setUint32(40, length - 44, true)
  let offset = 44
  const chans = []
  for (let i = 0; i < numChannels; i++) chans.push(buffer.getChannelData(i))
  for (let i = 0; i < buffer.length; i++) for (let ch = 0; ch < numChannels; ch++) {
    const s = Math.max(-1, Math.min(1, chans[ch][i]))
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true); offset += 2
  }
  return new Blob([arrayBuffer], { type: 'audio/wav' })
}

// Replace a clip's audio buffer, refresh peaks, persist new audio in background.
async function replaceClipBuffer(songId, trackKey, clipId, newBuffer) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const clip = track.clips.find(c => c.id === clipId)
  if (!clip) return
  const oldId = clip.id, oldPath = clip.filePath
  const updated = { ...clip, audioBuffer: newBuffer, peaks: generatePeaks(newBuffer), duration: Math.min(clip.duration, newBuffer.duration), offset: 0, id: `local-${Date.now()}-P`, filePath: null }
  commit(songId, trackKey, [...track.clips.filter(c => c.id !== clipId), updated])

  ;(async () => {
    try {
      const file = new File([bufferToWav(newBuffer)], `${trackKey}-processed.wav`, { type: 'audio/wav' })
      const row = await uploadClipToStorage(songId, trackKey, file, updated.startTime, updated.duration)
      if (!row) return
      const latest = useStore.getState().getSongAudio(songId).tracks[trackKey]
      useStore.getState().setTrackClips(songId, trackKey, latest.clips.map(c => c.id === updated.id ? { ...c, id: row.id, filePath: row.file_path } : c))
      if (isPersisted(oldId)) await deleteClipFromStorage(oldId, oldPath)
    } catch (e) { console.warn('Background sync of processed clip failed:', e) }
  })()
}

function makeCtx() { return new (window.AudioContext || window.webkitAudioContext)() }

// ── SPLIT at absolute song time ──
export async function splitClipAt(songId, trackKey, clipId, splitTime) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const clip = track.clips.find(c => c.id === clipId)
  if (!clip) return
  const localT = splitTime - clip.startTime
  if (localT <= 0.05 || localT >= clip.duration - 0.05) return

  const ctx = makeCtx()
  const sr = clip.audioBuffer.sampleRate
  const startSample = Math.floor((clip.offset || 0) * sr)
  let splitSample = Math.floor(((clip.offset || 0) + localT) * sr)
  // Snap the cut to the nearest zero crossing (±10ms) — avoids clicks/pops
  splitSample = findZeroCrossing(clip.audioBuffer, splitSample, Math.floor(sr * 0.01))
  const endSample = Math.floor(((clip.offset || 0) + clip.duration) * sr)

  function slice(from, to) {
    const len = Math.max(1, to - from)
    const buf = ctx.createBuffer(clip.audioBuffer.numberOfChannels, len, sr)
    for (let ch = 0; ch < clip.audioBuffer.numberOfChannels; ch++) {
      buf.getChannelData(ch).set(clip.audioBuffer.getChannelData(ch).subarray(from, to))
    }
    return buf
  }

  const leftBuf = slice(startSample, splitSample)
  const rightBuf = slice(splitSample, endSample)

  const left = { ...clip, id: `local-${Date.now()}-L`, audioBuffer: leftBuf, offset: 0, startTime: clip.startTime, duration: leftBuf.duration, filePath: null, peaks: generatePeaks(leftBuf) }
  const right = { ...clip, id: `local-${Date.now()}-R`, audioBuffer: rightBuf, offset: 0, startTime: clip.startTime + leftBuf.duration, duration: rightBuf.duration, filePath: null, peaks: generatePeaks(rightBuf) }

  commit(songId, trackKey, [...track.clips.filter(c => c.id !== clipId), left, right])

  ;(async () => {
    try {
      for (const half of [left, right]) {
        const file = new File([bufferToWav(half.audioBuffer)], `${trackKey}-split.wav`, { type: 'audio/wav' })
        const row = await uploadClipToStorage(songId, trackKey, file, half.startTime, half.duration)
        if (!row) continue
        const latest = useStore.getState().getSongAudio(songId).tracks[trackKey]
        useStore.getState().setTrackClips(songId, trackKey, latest.clips.map(c => c.id === half.id ? { ...c, id: row.id, filePath: row.file_path } : c))
      }
      if (isPersisted(clip.id)) await deleteClipFromStorage(clip.id, clip.filePath)
    } catch (e) { console.warn('Split background sync failed:', e) }
  })()

  return [left.id, right.id]
}

// ── MOVE ──
export async function moveClip(songId, trackKey, clipId, newStartTime) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const clip = track.clips.find(c => c.id === clipId)
  if (!clip) return
  const updated = { ...clip, startTime: Math.max(0, newStartTime) }
  commit(songId, trackKey, [...track.clips.filter(c => c.id !== clipId), updated])
  if (isPersisted(clip.id)) await supabase.from('audio_clips').update({ start_time: updated.startTime }).eq('id', clip.id)
}

// ── TRIM edge ──
export async function trimClipEdge(songId, trackKey, clipId, edge, newTimeAbs) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const clip = track.clips.find(c => c.id === clipId)
  if (!clip) return
  let updated
  if (edge === 'start') {
    const newStart = Math.max(0, Math.min(newTimeAbs, clip.startTime + clip.duration - 0.1))
    const delta = newStart - clip.startTime
    updated = { ...clip, startTime: newStart, duration: clip.duration - delta, offset: (clip.offset || 0) + delta }
  } else {
    const newEnd = Math.max(clip.startTime + 0.1, newTimeAbs)
    updated = { ...clip, duration: Math.min(newEnd - clip.startTime, clip.audioBuffer.duration - (clip.offset || 0)) }
  }
  commit(songId, trackKey, [...track.clips.filter(c => c.id !== clipId), updated])
  if (isPersisted(clip.id)) await supabase.from('audio_clips').update({ start_time: updated.startTime, duration: updated.duration }).eq('id', clip.id)
}

// ── DUPLICATE ──
export async function duplicateClip(songId, trackKey, clipId) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const clip = track.clips.find(c => c.id === clipId)
  if (!clip) return
  const copy = { ...clip, id: `local-${Date.now()}-DUP`, startTime: clip.startTime + clip.duration, filePath: null }
  commit(songId, trackKey, [...track.clips, copy])

  ;(async () => {
    try {
      const file = new File([bufferToWav(clip.audioBuffer)], `${trackKey}-dup.wav`, { type: 'audio/wav' })
      const row = await uploadClipToStorage(songId, trackKey, file, copy.startTime, copy.duration)
      if (!row) return
      const latest = useStore.getState().getSongAudio(songId).tracks[trackKey]
      useStore.getState().setTrackClips(songId, trackKey, latest.clips.map(c => c.id === copy.id ? { ...c, id: row.id, filePath: row.file_path } : c))
    } catch (e) { console.warn('Duplicate sync failed:', e) }
  })()
  return copy.id
}

// ── GAIN / FADES ──
export async function setClipGain(songId, trackKey, clipId, gain) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const clip = track.clips.find(c => c.id === clipId)
  if (!clip) return
  const updated = { ...clip, gain: Math.max(0, Math.min(2, gain)) }
  commit(songId, trackKey, [...track.clips.filter(c => c.id !== clipId), updated])
  if (isPersisted(clip.id)) await supabase.from('audio_clips').update({ gain: updated.gain }).eq('id', clip.id)
}

export async function setClipFade(songId, trackKey, clipId, fadeIn, fadeOut) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const clip = track.clips.find(c => c.id === clipId)
  if (!clip) return
  const fi = Math.max(0, Math.min(clip.duration / 2, fadeIn ?? clip.fade_in ?? 0))
  const fo = Math.max(0, Math.min(clip.duration / 2, fadeOut ?? clip.fade_out ?? 0))
  const updated = { ...clip, fade_in: fi, fade_out: fo }
  commit(songId, trackKey, [...track.clips.filter(c => c.id !== clipId), updated])
  if (isPersisted(clip.id)) await supabase.from('audio_clips').update({ fade_in: fi, fade_out: fo }).eq('id', clip.id)
}

// ── MUTE (session-level, per clip) ──
export function toggleClipMute(songId, trackKey, clipId) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const clip = track.clips.find(c => c.id === clipId)
  if (!clip) return
  commit(songId, trackKey, [...track.clips.filter(c => c.id !== clipId), { ...clip, muted: !clip.muted }])
}

// ── NORMALIZE: scale the clip's used region to peak at 0.98 ──
export async function normalizeClip(songId, trackKey, clipId) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const clip = track.clips.find(c => c.id === clipId)
  if (!clip) return
  const ctx = makeCtx()
  const sr = clip.audioBuffer.sampleRate
  const from = Math.floor((clip.offset || 0) * sr)
  const to = Math.min(clip.audioBuffer.length, Math.floor(((clip.offset || 0) + clip.duration) * sr))
  const out = ctx.createBuffer(clip.audioBuffer.numberOfChannels, Math.max(1, to - from), sr)
  let peak = 0
  for (let ch = 0; ch < clip.audioBuffer.numberOfChannels; ch++) {
    const src = clip.audioBuffer.getChannelData(ch)
    for (let i = from; i < to; i++) { const v = Math.abs(src[i]); if (v > peak) peak = v }
  }
  const scale = peak > 0.0001 ? 0.98 / peak : 1
  for (let ch = 0; ch < clip.audioBuffer.numberOfChannels; ch++) {
    const src = clip.audioBuffer.getChannelData(ch)
    const dst = out.getChannelData(ch)
    for (let i = from; i < to; i++) dst[i - from] = src[i] * scale
  }
  await replaceClipBuffer(songId, trackKey, clipId, out)
}

// ── REVERSE the clip's used region ──
export async function reverseClip(songId, trackKey, clipId) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const clip = track.clips.find(c => c.id === clipId)
  if (!clip) return
  const ctx = makeCtx()
  const sr = clip.audioBuffer.sampleRate
  const from = Math.floor((clip.offset || 0) * sr)
  const to = Math.min(clip.audioBuffer.length, Math.floor(((clip.offset || 0) + clip.duration) * sr))
  const len = Math.max(1, to - from)
  const out = ctx.createBuffer(clip.audioBuffer.numberOfChannels, len, sr)
  for (let ch = 0; ch < clip.audioBuffer.numberOfChannels; ch++) {
    const src = clip.audioBuffer.getChannelData(ch)
    const dst = out.getChannelData(ch)
    for (let i = 0; i < len; i++) dst[i] = src[to - 1 - i]
  }
  await replaceClipBuffer(songId, trackKey, clipId, out)
}

// ── ZERO CROSSING: nearest sign-change to a sample index ──
function findZeroCrossing(buffer, idx, windowSamples) {
  const d = buffer.getChannelData(0)
  const lo = Math.max(1, idx - windowSamples), hi = Math.min(d.length - 1, idx + windowSamples)
  let best = idx, bestDist = Infinity
  for (let i = lo; i < hi; i++) {
    if ((d[i - 1] <= 0 && d[i] > 0) || (d[i - 1] >= 0 && d[i] < 0)) {
      const dist = Math.abs(i - idx)
      if (dist < bestDist) { bestDist = dist; best = i }
    }
  }
  return best
}

// ── CROSSFADE: fade a clip into the next overlapping clip on the lane ──
export async function crossfadeClips(songId, trackKey, clipId) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const sorted = [...track.clips].sort((a, b) => a.startTime - b.startTime)
  const i = sorted.findIndex(c => c.id === clipId)
  if (i < 0 || i >= sorted.length - 1) return { error: 'No following clip on this lane.' }
  const a = sorted[i], b = sorted[i + 1]
  const overlap = (a.startTime + a.duration) - b.startTime
  if (overlap <= 0.01) return { error: 'Clips must overlap to crossfade — drag the second clip slightly over the first.' }
  const xf = Math.min(overlap, a.duration / 2, b.duration / 2)
  const updA = { ...a, fade_out: xf }
  const updB = { ...b, fade_in: xf }
  commit(songId, trackKey, [...track.clips.filter(c => c.id !== a.id && c.id !== b.id), updA, updB])
  if (isPersisted(a.id)) await supabase.from('audio_clips').update({ fade_out: xf }).eq('id', a.id)
  if (isPersisted(b.id)) await supabase.from('audio_clips').update({ fade_in: xf }).eq('id', b.id)
  return { ok: true, length: xf }
}

// ── SNAP ──
export function snapTime(t, snapEnabled, gridSec) {
  if (!snapEnabled || !gridSec) return t
  return Math.round(t / gridSec) * gridSec
}
