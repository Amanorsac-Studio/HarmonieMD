// HarmonieMD Audio Engine v5 — public API facade.
// Same function names as before, so no component import changes are needed.
//
// WHAT CHANGED vs v4:
// 1. Recording no longer uses MediaRecorder. CaptureEngine records raw PCM
//    inside the AudioContext via AudioWorklet — the first captured sample is
//    stamped with exact context time, making clip placement arithmetic, not
//    guesswork. This is the fix for random sync drift.
// 2. Mic capture disables echoCancellation / noiseSuppression / autoGainControl
//    (speech filters that mangle singing). This is the fix for "sounds weird".
// 3. runSyncCalibration(): plays 4 clicks, you clap along (headphones on),
//    it measures YOUR hardware's true offset and stores it automatically.
// 4. All proven v4 fixes retained: play-twice race mutex, setPlaying-before-
//    await ordering, reverb rebuilt on seek, direct mute/solo values.

import { useStore } from '../store/useStore'
import { supabase } from '../lib/supabase'
import { createClip } from './models/Clip'
import { generatePeaks, buildTrackTimelinePeaks } from './waveforms/WaveformEngine'
import { CaptureEngine, ArmedMonitor } from './capture/CaptureEngine'
import {
  attachReverb, setReverbWet, teardownPlayback, scheduleTrackClips,
  getAllLiveNodes, setTrackVolumeLive, setTrackPanLive, setTrackMuteSoloLive, setPlaybackRateLive,
} from './playback/PlaybackEngine'

let audioCtx = null
let playheadTimer = null
let capture = null            // active CaptureEngine (one recording at a time)
let captureTrackKey = null
let armedMonitors = {}        // { trackKey: ArmedMonitor } — meters while armed

export function getCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' })
    audioCtx.onstatechange = () => { if (audioCtx && audioCtx.state === 'closed') audioCtx = null }
  }
  return audioCtx
}

export function resetAudioEngine() {
  try {
    clearInterval(playheadTimer)
    teardownPlayback()
    Object.values(armedMonitors).forEach(m => m.stop())
    armedMonitors = {}
    if (capture) { capture.stop().catch(() => {}); capture = null; captureTrackKey = null }
    if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null }
  } catch (e) { console.warn('Reset error:', e) }
  useStore.getState().setPlaying(false)
  useStore.getState().setPaused(false)
}

// ════════════════ SONG LIFECYCLE ════════════════
export async function ensureSongLoaded(songId) {
  if (!songId) return
  const store = useStore.getState()
  store.ensureSongAudio(songId)
  const songAudio = store.getSongAudio(songId)
  if (songAudio.loaded || songAudio.loading) return
  store.setSongAudioField(songId, 'loading', true)

  const { data: clipRows, error } = await supabase.from('audio_clips').select('*').eq('song_id', songId)
  if (error) {
    console.error('Failed to query audio_clips:', error)
    store.setSongAudioField(songId, 'loading', false)
    return
  }

  if (clipRows && clipRows.length > 0) {
    const ctx = getCtx()
    const byTrack = {}
    clipRows.forEach(c => { (byTrack[c.track_key] = byTrack[c.track_key] || []).push(c) })

    for (const [trackKey, rows] of Object.entries(byTrack)) {
      const loadedClips = []
      let maxEnd = 0
      for (const row of rows) {
        try {
          const { data: blob, error: dlErr } = await supabase.storage.from('audio-tracks').download(row.file_path)
          if (dlErr) { console.warn('Download failed for clip', row.id, dlErr); continue }
          const arrayBuffer = await blob.arrayBuffer()
          const audioBuffer = await ctx.decodeAudioData(arrayBuffer)
          loadedClips.push(createClip({
            id: row.id, trackId: trackKey,
            startTime: Number(row.start_time), duration: Number(row.duration),
            audioBuffer, filePath: row.file_path, peaks: generatePeaks(audioBuffer),
          }))
          maxEnd = Math.max(maxEnd, Number(row.start_time) + Number(row.duration))
        } catch (e) { console.warn('Failed to decode clip', row.id, e) }
      }
      useStore.getState().setTrackClips(songId, trackKey, loadedClips)
      if (trackKey === 'song' && maxEnd > 0) useStore.getState().setSongDuration(maxEnd)
      generateWaveData(songId, trackKey)
    }
  }

  store.setSongAudioField(songId, 'loaded', true)
  store.setSongAudioField(songId, 'loading', false)
}

export function leaveSong() { stopAllAudio() }

// ════════════════ TRANSPORT / PLAYBACK ════════════════
export function stopAllAudio() {
  clearInterval(playheadTimer)
  teardownPlayback()
  useStore.getState().setPlaying(false)
  useStore.getState().setPaused(false)
}
export function pauseAudio() { if (audioCtx) audioCtx.suspend() }
export function resumeAudio() { if (audioCtx) audioCtx.resume() }

let playAllTracksInFlight = false

export async function playAllTracks(songId, startOffset) {
  // Mutex: a second call while the first is still building nodes would create
  // duplicates ("plays twice"). Confirmed via headless browser test.
  if (playAllTracksInFlight) {
    console.warn('playAllTracks called while already starting — ignored.')
    return
  }
  playAllTracksInFlight = true
  try {
    teardownPlayback()
    clearInterval(playheadTimer)
    const ctx = getCtx()
    if (ctx.state === 'suspended') await ctx.resume()

    const state = useStore.getState()
    const songAudio = state.getSongAudio(songId)
    const { isLooping, loopStart, loopEnd, songDuration, globalReverb, pitchShift, speed } = state
    const dur = songDuration || 60
    const offset = startOffset !== undefined ? startOffset : (isLooping ? loopStart * dur : 0)

    const reverb = attachReverb(ctx, globalReverb)
    const tracks = songAudio.tracks
    const panAngles = songAudio.panAngles
    const hasSolo = Object.values(tracks).some(t => t.solo)
    for (const [key, track] of Object.entries(tracks)) {
      if (!track.clips || track.clips.length === 0 || track.muted || (hasSolo && !track.solo)) continue
      scheduleTrackClips(ctx, key, { ...track, isMainSong: key === 'song' }, offset, speed, pitchShift, panAngles[key], reverb)
    }

    state.setPlayStart(ctx.currentTime, offset)
    startPlayheadTimer(songId, offset, loopStart * dur, loopEnd * dur)
  } finally {
    playAllTracksInFlight = false
  }
}

export function doSeek(songId, seekTo) {
  const state = useStore.getState()
  const dur = state.songDuration || 60
  const ls = state.loopStart * dur, le = state.loopEnd * dur
  const clamped = state.isLooping ? Math.max(ls, Math.min(le - 0.01, seekTo)) : Math.min(Math.max(0, seekTo), dur - 0.01)

  state.setPlayheadPos(clamped / dur)
  clearInterval(playheadTimer)

  if (state.isPlaying && !state.isPaused && audioCtx) {
    teardownPlayback()
    const ctx = audioCtx
    // Reverb bus is wiped by teardown — rebuild it or reverb silently dies
    // for the rest of the session (confirmed bug, fixed here).
    const reverb = attachReverb(ctx, state.globalReverb)

    const songAudio = state.getSongAudio(songId)
    const panAngles = songAudio.panAngles
    const hasSolo = Object.values(songAudio.tracks).some(t => t.solo)
    for (const [key, track] of Object.entries(songAudio.tracks)) {
      if (!track.clips || track.clips.length === 0 || track.muted || (hasSolo && !track.solo)) continue
      scheduleTrackClips(ctx, key, { ...track, isMainSong: key === 'song' }, clamped, state.speed, state.pitchShift, panAngles[key], reverb)
    }
    state.setPlayStart(ctx.currentTime, clamped)
    startPlayheadTimer(songId, clamped, ls, le)
  } else {
    state.setPlayStart(state.playStartTime, clamped)
  }
}

function startPlayheadTimer(songId, offset, ls, le) {
  clearInterval(playheadTimer)
  playheadTimer = setInterval(() => {
    const state = useStore.getState()
    if (!state.isPlaying || state.isPaused || !audioCtx) return
    const elapsed = (audioCtx.currentTime - state.playStartTime) * state.speed
    const dur2 = state.songDuration || 60
    let pos
    if (state.isLooping) {
      const ld = Math.max(0.01, le - ls)
      pos = (ls + ((offset - ls + elapsed) % ld)) / dur2
    } else {
      pos = Math.min(1, (offset + elapsed) / dur2)
    }
    state.setPlayheadPos(pos)
  }, 50)
}

export function toggleLoopAudio(songId) {
  const state = useStore.getState()
  const newLooping = !state.isLooping
  state.setLooping(newLooping)
  if (state.isPlaying && !state.isPaused && audioCtx) {
    const dur = state.songDuration || 60
    const ls = state.loopStart * dur, le = state.loopEnd * dur
    const elapsed = (audioCtx.currentTime - state.playStartTime) * state.speed
    let currentOffset
    if (!newLooping) {
      const ld = Math.max(0.01, le - ls)
      currentOffset = ls + ((state.playStartOffset - ls + elapsed) % ld)
    } else {
      currentOffset = Math.min(state.playStartOffset + elapsed, dur - 0.01)
    }
    doSeek(songId, currentOffset)
  }
}

// ════════════════ LIVE PARAM UPDATES ════════════════
export function applyMuteSoloLive(songId) {
  if (!audioCtx) return
  const tracks = useStore.getState().getSongAudio(songId).tracks
  const hasSolo = Object.values(tracks).some(t => t.solo)
  Object.keys(getAllLiveNodes()).forEach(key => {
    const track = tracks[key]
    if (!track) return
    setTrackMuteSoloLive(key, track.muted || (hasSolo && !track.solo), track.vol, audioCtx)
  })
}
export function applyMuteSoloLiveDirect(songId, changedTrackKey, changedTrackState) {
  if (!audioCtx) return
  const tracks = { ...useStore.getState().getSongAudio(songId).tracks, [changedTrackKey]: changedTrackState }
  const hasSolo = Object.values(tracks).some(t => t.solo)
  Object.keys(getAllLiveNodes()).forEach(key => {
    const track = tracks[key]
    if (!track) return
    setTrackMuteSoloLive(key, track.muted || (hasSolo && !track.solo), track.vol, audioCtx)
  })
}
export function setTrackVolLive(key, val) { if (audioCtx) setTrackVolumeLive(key, val, audioCtx) }
export function setPanLive(key, angle) { setTrackPanLive(key, angle) }
export function setPitchLive(semitones) {
  if (!audioCtx) return
  const { speed } = useStore.getState()
  setPlaybackRateLive('song', Math.pow(2, semitones / 12) * speed, audioCtx)
}
export function setSpeedLive(s) {
  if (!audioCtx) return
  const { pitchShift } = useStore.getState()
  Object.keys(getAllLiveNodes()).forEach(key => {
    setPlaybackRateLive(key, (key === 'song' ? Math.pow(2, pitchShift / 12) : 1) * s, audioCtx)
  })
}
export function setReverbLive(val) { if (audioCtx) setReverbWet(val, audioCtx) }

// ════════════════ STORAGE ════════════════
async function decodeFile(file) {
  const ctx = getCtx()
  const ab = await file.arrayBuffer()
  return ctx.decodeAudioData(ab)
}

export async function uploadClipToStorage(songId, trackKey, file, startTime, duration) {
  if (!songId) return null
  const ext = file.name.split('.').pop() || 'wav'
  const filePath = `${songId}/${trackKey}-${Date.now()}.${ext}`
  const { error: uploadErr } = await supabase.storage.from('audio-tracks').upload(filePath, file, { upsert: true })
  if (uploadErr) { console.error('Upload error:', uploadErr); return null }
  const teamId = useStore.getState().team?.id
  const { data: row, error: dbErr } = await supabase.from('audio_clips')
    .insert({ song_id: songId, track_key: trackKey, file_path: filePath, start_time: startTime, duration, team_id: teamId })
    .select().single()
  if (dbErr) { console.error('DB save error:', dbErr); return null }
  return row
}

export async function deleteClipFromStorage(clipId, filePath) {
  if (filePath) await supabase.storage.from('audio-tracks').remove([filePath]).catch(() => {})
  if (clipId && !String(clipId).startsWith('local-')) await supabase.from('audio_clips').delete().eq('id', clipId)
}

export async function hotAddTrack(songId, trackKey, file) {
  if (!songId) { console.warn('hotAddTrack called without songId'); return }
  const buf = await decodeFile(file)
  if (!buf) return
  const store = useStore.getState()
  const existing = store.getSongAudio(songId).tracks[trackKey]?.clips || []
  for (const c of existing) await deleteClipFromStorage(c.id, c.filePath)
  const row = await uploadClipToStorage(songId, trackKey, file, 0, buf.duration)
  if (!row) return
  const newClip = createClip({ id: row.id, trackId: trackKey, startTime: 0, duration: buf.duration, audioBuffer: buf, filePath: row.file_path, peaks: generatePeaks(buf) })
  store.setTrackClips(songId, trackKey, [newClip])
  if (trackKey === 'song') store.setSongDuration(buf.duration)
  generateWaveData(songId, trackKey)
}

// ════════════════ ARMED MONITORING (meter before recording) ════════════════
export async function startArmedMonitor(trackKey) {
  if (armedMonitors[trackKey]) return
  try {
    const m = new ArmedMonitor(getCtx())
    await m.start()
    armedMonitors[trackKey] = m
  } catch (e) { console.warn('Armed monitor failed:', e) }
}
export function stopArmedMonitor(trackKey) {
  armedMonitors[trackKey]?.stop()
  delete armedMonitors[trackKey]
}
export function getArmedLevel(trackKey) {
  return armedMonitors[trackKey]?.getPeakLevel() || 0
}

// ════════════════ RECORDING (sample-accurate) ════════════════
export function getLiveAnalyser(trackKey) {
  if (!capture || captureTrackKey !== trackKey) return null
  const a = capture.getAnalyser()
  return a ? { ...a, trackKey } : null
}

// Total placement compensation:
// outputLatency = how late the singer HEARS the mix (they sing to what they
// hear, so their voice corresponds to timeline moments that already passed).
// + small input ADC latency + user-calibrated manual offset.
function getPlacementCompensation(ctx) {
  const outputLatency = ctx.outputLatency || ctx.baseLatency || 0.01
  const inputLatency = 0.015
  const manual = useStore.getState().manualLatencyOffset || 0
  return outputLatency + inputLatency + manual
}

export async function startRecording(songId, trackKey) {
  const state = useStore.getState()
  const track = state.getSongAudio(songId).tracks[trackKey]
  if (!track?.armed) { console.warn(`Track ${trackKey} is not armed.`); return }
  if (capture) { console.warn('A recording is already in progress.'); return }

  const ctx = getCtx()
  if (ctx.state !== 'running') await ctx.resume()

  // Recording at altered speed would place audio that can never line up at
  // normal speed — snap to 1x for the take.
  if (state.speed !== 1) { state.setSpeed(1) }

  // Armed monitor holds the mic; release it so CaptureEngine can take over.
  stopArmedMonitor(trackKey)

  // Race fix (verified in headless test): flag flips synchronously BEFORE the
  // await, so a fast Play click can't double-schedule.
  if (!state.isPlaying) {
    useStore.getState().setPlaying(true)
    useStore.getState().setPaused(false)
    await playAllTracks(songId, state.playheadPos * (state.songDuration || 60))
  } else if (state.isPaused) {
    useStore.getState().setPaused(false)
    resumeAudio()
  }

  try {
    capture = new CaptureEngine(ctx)
    captureTrackKey = trackKey
    useStore.getState().setRecording(trackKey, true)
    await capture.start()
  } catch (e) {
    console.warn('Mic error:', e)
    alert('Microphone access required. Please allow it in your browser settings.')
    useStore.getState().setRecording(trackKey, false)
    capture = null
    captureTrackKey = null
  }
}

export async function stopRecording(trackKey) {
  if (!capture || captureTrackKey !== trackKey) return
  const songId = useStore.getState().currentSongId
  const activeCapture = capture
  capture = null
  captureTrackKey = null

  const result = await activeCapture.stop()
  useStore.getState().setRecording(trackKey, false)
  if (!result) return

  const { audioBuffer, firstSampleCtxTime } = result
  const state = useStore.getState()

  // SAMPLE-ACCURATE PLACEMENT: map the context time of the first captured
  // sample to a song-timeline position using the transport anchor. No
  // MediaRecorder guesswork — this is exact arithmetic.
  const songPosOfFirstSample = state.playStartOffset + (firstSampleCtxTime - state.playStartTime) * state.speed
  const clipStart = Math.max(0, songPosOfFirstSample - getPlacementCompensation(getCtx()))

  const clip = createClip({
    trackId: trackKey,
    startTime: clipStart,
    duration: audioBuffer.duration,
    audioBuffer,
    filePath: null,
    peaks: generatePeaks(audioBuffer),
  })

  const store = useStore.getState()
  const existing = store.getSongAudio(songId).tracks[trackKey]?.clips || []
  // Overlap-replace: new take replaces old audio ONLY where they overlap;
  // takes elsewhere on the track (verse at 0:30, chorus at 1:45) are kept.
  const overlapping = existing.filter(c =>
    !(c.startTime + c.duration <= clip.startTime || c.startTime >= clip.startTime + clip.duration)
  )
  const merged = [...existing.filter(c => !overlapping.includes(c)), clip].sort((a, b) => a.startTime - b.startTime)

  store.setTrackClips(songId, trackKey, merged)
  generateWaveData(songId, trackKey)

  // Background cloud sync — UI never waits on the network.
  ;(async () => {
    try {
      const wavBlob = audioBufferToWav(audioBuffer)
      const file = new File([wavBlob], `${trackKey}-take.wav`, { type: 'audio/wav' })
      const row = await uploadClipToStorage(songId, trackKey, file, clip.startTime, clip.duration)
      if (!row) return
      const latest = useStore.getState().getSongAudio(songId).tracks[trackKey]
      useStore.getState().setTrackClips(songId, trackKey,
        latest.clips.map(c => c.id === clip.id ? { ...c, id: row.id, filePath: row.file_path } : c))
      for (const c of overlapping) if (c.filePath) await deleteClipFromStorage(c.id, c.filePath)
    } catch (syncErr) {
      console.warn('Background sync failed (recording still works locally):', syncErr)
    }
  })()
}

export function toggleRecording(songId, trackKey) {
  const state = useStore.getState()
  if (state.recording[trackKey]) stopRecording(trackKey)
  else startRecording(songId, trackKey)
}

// ════════════════ SYNC CALIBRATION ════════════════
// Headphones on. Plays 4 clicks; you clap along with each. The mic hears only
// your claps. Comparing when claps LAND vs when clicks were SCHEDULED yields
// this machine's true end-to-end offset, saved to manualLatencyOffset.
export async function runSyncCalibration() {
  const ctx = getCtx()
  if (ctx.state !== 'running') await ctx.resume()

  const cal = new CaptureEngine(ctx)
  await cal.start()

  const clickTimes = []
  const startAt = ctx.currentTime + 0.6
  for (let i = 0; i < 4; i++) {
    const t = startAt + i * 1.0
    clickTimes.push(t)
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.frequency.value = 1000
    g.gain.setValueAtTime(0.6, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06)
    osc.connect(g); g.connect(ctx.destination)
    osc.start(t); osc.stop(t + 0.08)
  }

  await new Promise(r => setTimeout(r, (0.6 + 4 * 1.0 + 0.5) * 1000))
  const result = await cal.stop()
  if (!result) return { error: 'No audio captured — check mic permission.' }

  const { audioBuffer, firstSampleCtxTime } = result
  const data = audioBuffer.getChannelData(0)
  const sr = audioBuffer.sampleRate

  // Find the loudest transient inside a ±400ms window around each click.
  const offsets = []
  for (const clickT of clickTimes) {
    const centerSample = Math.floor((clickT - firstSampleCtxTime) * sr)
    const from = Math.max(0, centerSample - Math.floor(0.4 * sr))
    const to = Math.min(data.length, centerSample + Math.floor(0.4 * sr))
    let peakIdx = -1, peakVal = 0.08 // ignore noise floor
    for (let i = from; i < to; i++) {
      const v = Math.abs(data[i])
      if (v > peakVal) { peakVal = v; peakIdx = i }
    }
    if (peakIdx >= 0) {
      const clapCtxTime = firstSampleCtxTime + peakIdx / sr
      offsets.push(clapCtxTime - clickT)
    }
  }

  if (offsets.length < 2) return { error: 'Could not detect claps. Clap louder, closer to the mic, and try again.' }

  offsets.sort((a, b) => a - b)
  const median = offsets[Math.floor(offsets.length / 2)]
  const auto = (ctx.outputLatency || ctx.baseLatency || 0.01) + 0.015
  const manual = Math.max(-0.3, Math.min(0.3, median - auto))
  useStore.getState().setManualLatencyOffset(Number(manual.toFixed(3)))
  return { measuredMs: Math.round(median * 1000), appliedManualMs: Math.round(manual * 1000), samples: offsets.length }
}

// ════════════════ CLIP EDITING ════════════════
export async function deleteTrackRecording(songId, trackKey) {
  const store = useStore.getState()
  const clips = store.getSongAudio(songId).tracks[trackKey]?.clips || []
  for (const c of clips) await deleteClipFromStorage(c.id, c.filePath)
  store.setTrackClips(songId, trackKey, [])
  generateWaveData(songId, trackKey)
}

export async function deleteClip(songId, trackKey, clipId) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const clipObj = track.clips.find(c => c.id === clipId)
  if (!clipObj) return
  store.setTrackClips(songId, trackKey, track.clips.filter(c => c.id !== clipId))
  generateWaveData(songId, trackKey)
  await deleteClipFromStorage(clipObj.id, clipObj.filePath)
}

export async function trimClip(songId, trackKey, clipId, newStartTime, newDuration) {
  const store = useStore.getState()
  const track = store.getSongAudio(songId).tracks[trackKey]
  const clipObj = track.clips.find(c => c.id === clipId)
  if (!clipObj) return
  const updated = { ...clipObj, startTime: Math.max(0, newStartTime), duration: Math.max(0.1, newDuration) }
  const merged = [...track.clips.filter(c => c.id !== clipId), updated].sort((a, b) => a.startTime - b.startTime)
  store.setTrackClips(songId, trackKey, merged)
  generateWaveData(songId, trackKey)
  if (clipObj.id && !String(clipObj.id).startsWith('local-')) {
    await supabase.from('audio_clips').update({ start_time: updated.startTime, duration: updated.duration }).eq('id', clipObj.id)
  }
}

function audioBufferToWav(buffer) {
  const numChannels = buffer.numberOfChannels
  const sampleRate = buffer.sampleRate
  const length = buffer.length * numChannels * 2 + 44
  const arrayBuffer = new ArrayBuffer(length)
  const view = new DataView(arrayBuffer)
  function writeString(offset, str) { for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i)) }
  writeString(0, 'RIFF'); view.setUint32(4, length - 8, true); writeString(8, 'WAVE')
  writeString(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true)
  view.setUint16(22, numChannels, true); view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * numChannels * 2, true); view.setUint16(32, numChannels * 2, true)
  view.setUint16(34, 16, true); writeString(36, 'data'); view.setUint32(40, length - 44, true)
  let offset = 44
  const channels = []
  for (let i = 0; i < numChannels; i++) channels.push(buffer.getChannelData(i))
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]))
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
      offset += 2
    }
  }
  return new Blob([arrayBuffer], { type: 'audio/wav' })
}

// ════════════════ WAVEFORM DRAWING (reads cached peaks) ════════════════
export function generateWaveData(songId, trackKey) {
  const store = useStore.getState()
  const dur = store.songDuration || 60
  const track = store.getSongAudio(songId).tracks[trackKey]
  if (!track) return
  store.setSongWaveData(songId, trackKey, buildTrackTimelinePeaks(track, dur))
}

export function drawTrackWaveform(canvasEl, songId, trackKey) {
  if (!canvasEl) return
  const state = useStore.getState()
  const songAudio = state.getSongAudio(songId)
  const W = canvasEl.offsetWidth, H = canvasEl.offsetHeight
  if (!W || !H) return
  canvasEl.width = W; canvasEl.height = H
  const ctx2 = canvasEl.getContext('2d')
  const d = songAudio.waveData[trackKey]
  const track = songAudio.tracks[trackKey]
  ctx2.fillStyle = '#08090f'; ctx2.fillRect(0, 0, W, H)
  if (!d || !track) return

  const cx = H / 2
  const barW = Math.max(1, (W / d.length) - 1)
  for (let i = 0; i < d.length; i++) {
    const x = i * (W / d.length)
    const amp = d[i] * (H / 2) * 0.85
    ctx2.fillStyle = track.color
    if (d[i] === 0) { ctx2.globalAlpha = 0.22; ctx2.fillRect(x, cx - 0.5, barW, 1) }
    else {
      ctx2.globalAlpha = (state.isPlaying && !state.isPaused && !track.muted) ? 0.9 : 0.6
      ctx2.fillRect(x, cx - amp, barW, amp); ctx2.fillRect(x, cx, barW, amp)
    }
  }
  ctx2.globalAlpha = 1
  const pos = state.playheadPos
  if (pos > 0 || state.isPlaying) {
    const px = pos * W
    ctx2.strokeStyle = 'rgba(255,255,255,0.9)'; ctx2.lineWidth = 1.5
    ctx2.beginPath(); ctx2.moveTo(px, 0); ctx2.lineTo(px, H); ctx2.stroke()
  }
}

export function drawMainTimeline(canvasEl, songId) {
  if (!canvasEl) return
  const state = useStore.getState()
  const songAudio = state.getSongAudio(songId)
  const W = canvasEl.offsetWidth, H = canvasEl.offsetHeight
  if (!W || !H) return
  canvasEl.width = W; canvasEl.height = H
  const ctx2 = canvasEl.getContext('2d')
  const dur = state.songDuration || 60
  const d = songAudio.waveData['song']
  ctx2.fillStyle = '#08090f'; ctx2.fillRect(0, 0, W, H)

  if (d) {
    const cx = H / 2
    const barW = Math.max(1, (W / d.length) - 1)
    for (let i = 0; i < d.length; i++) {
      const x = i * (W / d.length)
      const amp = d[i] * (H / 2) * 0.85
      ctx2.fillStyle = '#10b981'
      if (d[i] === 0) { ctx2.globalAlpha = 0.18; ctx2.fillRect(x, cx - 0.5, barW, 1) }
      else {
        ctx2.globalAlpha = (state.isPlaying && !state.isPaused) ? 0.85 : 0.6
        ctx2.fillRect(x, cx - amp, barW, amp); ctx2.fillRect(x, cx, barW, amp)
      }
    }
    ctx2.globalAlpha = 1
  } else {
    ctx2.fillStyle = '#6b7694'; ctx2.font = '11px system-ui'; ctx2.textAlign = 'center'
    ctx2.fillText('Upload song to activate timeline', W / 2, H / 2 + 4)
  }

  if (state.isLooping) {
    const sx = state.loopStart * W, ex = state.loopEnd * W
    ctx2.fillStyle = 'rgba(124,106,247,0.15)'; ctx2.fillRect(sx, 0, ex - sx, H)
    ctx2.fillStyle = 'rgba(124,106,247,0.6)'; ctx2.fillRect(sx, 0, ex - sx, 2); ctx2.fillRect(sx, H - 2, ex - sx, 2)
  }

  const ti = dur > 120 ? 30 : dur > 60 ? 15 : dur > 30 ? 10 : 5
  ctx2.strokeStyle = 'rgba(42,48,80,0.8)'; ctx2.lineWidth = 1
  ctx2.fillStyle = '#4a5578'; ctx2.font = '9px monospace'; ctx2.textAlign = 'center'
  for (let t = 0; t <= dur; t += ti) {
    const x = Math.round((t / dur) * W)
    ctx2.beginPath(); ctx2.moveTo(x, H - 8); ctx2.lineTo(x, H); ctx2.stroke()
    if (t > 0 && t < dur) {
      const m = Math.floor(t / 60), s = Math.floor(t % 60)
      ctx2.fillText(`${m}:${String(s).padStart(2, '0')}`, x, H - 10)
    }
  }

  const px = state.playheadPos * W
  if (px > 0 || state.isPlaying) {
    ctx2.strokeStyle = 'rgba(255,255,255,0.9)'; ctx2.lineWidth = 2
    ctx2.beginPath(); ctx2.moveTo(px, 0); ctx2.lineTo(px, H); ctx2.stroke()
    ctx2.fillStyle = 'rgba(255,255,255,0.9)'
    ctx2.beginPath(); ctx2.moveTo(px - 5, 0); ctx2.lineTo(px + 5, 0); ctx2.lineTo(px, 7); ctx2.closePath(); ctx2.fill()
  }
}

export function drawEditorWaveform(canvasEl, songId, trackKey, zoomStart, zoomEnd) {
  if (!canvasEl) return
  const state = useStore.getState()
  const songAudio = state.getSongAudio(songId)
  const track = songAudio.tracks[trackKey]
  const W = canvasEl.offsetWidth, H = canvasEl.offsetHeight
  if (!W || !H || !track) return
  canvasEl.width = W; canvasEl.height = H
  const ctx2 = canvasEl.getContext('2d')
  ctx2.fillStyle = '#08090f'; ctx2.fillRect(0, 0, W, H)
  const cx = H / 2
  const dur = state.songDuration || 60
  const visibleStart = zoomStart * dur
  const visibleEnd = zoomEnd * dur
  const visibleDur = Math.max(0.01, visibleEnd - visibleStart)

  if (!track.clips || track.clips.length === 0) {
    ctx2.fillStyle = '#6b7694'; ctx2.font = '12px system-ui'; ctx2.textAlign = 'center'
    ctx2.fillText('No recording on this track', W / 2, H / 2)
    return
  }

  // Draw ALL clips visible in the zoom window (multi-take support)
  const numBars = Math.floor(W / 2)
  for (let i = 0; i < numBars; i++) {
    const tInView = visibleStart + (i / numBars) * visibleDur
    const clipAtT = track.clips.find(c => tInView >= c.startTime && tInView < c.startTime + c.duration)
    if (!clipAtT || !clipAtT.peaks) continue
    const localFrac = (tInView - clipAtT.startTime) / clipAtT.duration
    const peakIdx = Math.min(clipAtT.peaks.length - 1, Math.floor(localFrac * clipAtT.peaks.length))
    const peak = clipAtT.peaks[peakIdx] || 0
    const x = i * 2
    const amp = peak * (H / 2) * 0.9
    ctx2.fillStyle = track.color
    ctx2.globalAlpha = peak < 0.01 ? 0.2 : 0.85
    ctx2.fillRect(x, cx - amp, 1.5, amp * 2)
  }
  ctx2.globalAlpha = 1

  // Clip boundary markers
  for (const c of track.clips) {
    for (const edge of [c.startTime, c.startTime + c.duration]) {
      if (edge >= visibleStart && edge <= visibleEnd) {
        const px = ((edge - visibleStart) / visibleDur) * W
        ctx2.strokeStyle = 'rgba(124,106,247,0.5)'; ctx2.lineWidth = 1
        ctx2.setLineDash([4, 4])
        ctx2.beginPath(); ctx2.moveTo(px, 0); ctx2.lineTo(px, H); ctx2.stroke()
        ctx2.setLineDash([])
      }
    }
  }

  if (state.playheadPos > 0 || state.isPlaying) {
    const posTime = state.playheadPos * dur
    if (posTime >= visibleStart && posTime <= visibleEnd) {
      const px = ((posTime - visibleStart) / visibleDur) * W
      ctx2.strokeStyle = '#fff'; ctx2.lineWidth = 2
      ctx2.beginPath(); ctx2.moveTo(px, 0); ctx2.lineTo(px, H); ctx2.stroke()
    }
  }
}
