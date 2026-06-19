// HarmonieMD Audio Engine — REWRITTEN
// Single source of truth: useStore's audioBySong[songId]
// This file only orchestrates Web Audio playback; it never holds its own
// hidden copy of "which song's audio is loaded" — the store owns that.

import { useStore } from '../store/useStore'
import { supabase } from '../lib/supabase'

// Live Web Audio graph nodes — these are NOT state, just handles to currently
// playing nodes. They get fully torn down and rebuilt on every play/seek/song-switch.
let audioCtx = null
let liveNodes = {}        // { trackKey: { source, gain, panner, rateParam } }
let reverbWetGain = null
let reverbBus = null
let playheadTimer = null
let mediaRecorders = {}

export function getCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)()
  return audioCtx
}

// ════════════════════════════ REVERB ════════════════════════════
function buildReverb(ctx) {
  const sr = ctx.sampleRate
  const len = Math.floor(sr * 2.2)
  const ir = ctx.createBuffer(2, len, sr)
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch)
    for (let i = 0; i < len; i++) {
      const predelay = Math.floor(sr * 0.02)
      if (i < predelay) { d[i] = 0; continue }
      const t = (i - predelay) / (len - predelay)
      const env = 0.5 * Math.exp(-t * 8) + 0.5 * Math.exp(-t * 3)
      d[i] = (Math.random() * 2 - 1) * env * (ch === 0 ? 1 : -1) * 0.15
    }
    for (let i = 1; i < len; i++) d[i] = d[i] * 0.4 + d[i - 1] * 0.6
  }
  const convolver = ctx.createConvolver()
  convolver.buffer = ir
  convolver.normalize = true
  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'; hp.frequency.value = 200; hp.Q.value = 0.5
  convolver.connect(hp)
  return { input: convolver, output: hp }
}

// ════════════════════════════ SONG LIFECYCLE (the fix) ════════════════════════════
// This is the ONE function every screen calls when a song becomes "current".
// It is idempotent and safe to call from multiple components for the same song —
// it checks the store's per-song `loaded`/`loading` flags so it never double-fetches
// or wipes audio that's already correctly loaded.
export async function ensureSongLoaded(songId) {
  if (!songId) return
  const store = useStore.getState()
  store.ensureSongAudio(songId)

  const songAudio = store.getSongAudio(songId)
  if (songAudio.loaded || songAudio.loading) return // already loaded or in flight — no-op

  store.setSongAudioField(songId, 'loading', true)

  const { data: files, error } = await supabase.from('audio_files').select('*').eq('song_id', songId)
  if (error) {
    console.error('Failed to query audio_files:', error)
    store.setSongAudioField(songId, 'loading', false)
    return
  }

  if (files && files.length > 0) {
    const ctx = getCtx()
    for (const file of files) {
      try {
        const { data: blob, error: dlErr } = await supabase.storage.from('audio-tracks').download(file.file_path)
        if (dlErr) { console.warn('Download failed for', file.track_key, dlErr); continue }
        const arrayBuffer = await blob.arrayBuffer()
        const audioBuffer = await ctx.decodeAudioData(arrayBuffer)

        useStore.getState().updateSongTrack(songId, file.track_key, { audioBuffer, hasAudio: true })
        if (file.track_key === 'song') {
          useStore.getState().setSongDuration(audioBuffer.duration)
        }
        generateWaveData(songId, file.track_key)
      } catch (e) {
        console.warn('Failed to decode', file.track_key, e)
      }
    }
  }

  store.setSongAudioField(songId, 'loaded', true)
  store.setSongAudioField(songId, 'loading', false)
}

// Called when the user navigates AWAY from a song (different song or leaving the song page).
// Tears down any live playback; does NOT delete the cached audioBySong entry —
// that cache is intentionally kept so flipping back to a recently-viewed song is instant
// and doesn't require re-downloading from Storage.
export function leaveSong() {
  stopAllAudio()
}

// ════════════════════════════ PLAYBACK ════════════════════════════
function teardownLiveNodes() {
  Object.values(liveNodes).forEach(n => { try { n.source.onended = null; n.source.stop() } catch (e) {} })
  liveNodes = {}
  reverbWetGain = null
  reverbBus = null
}

export function stopAllAudio() {
  clearInterval(playheadTimer)
  teardownLiveNodes()
  useStore.getState().setPlaying(false)
  useStore.getState().setPaused(false)
}

export function pauseAudio() { if (audioCtx) audioCtx.suspend() }
export function resumeAudio() { if (audioCtx) audioCtx.resume() }

function startTrackNode(ctx, songId, trackKey, track, offset, ls, le, reverb) {
  if (liveNodes[trackKey]) {
    try { liveNodes[trackKey].source.onended = null; liveNodes[trackKey].source.stop() } catch (e) {}
  }
  const { isLooping, pitchShift, speed } = useStore.getState()
  const panAngles = useStore.getState().getSongAudio(songId).panAngles

  const source = ctx.createBufferSource()
  source.buffer = track.audioBuffer
  const clampedOffset = Math.min(offset, track.audioBuffer.duration - 0.01)
  if (isLooping) {
    source.loop = true
    source.loopStart = ls
    source.loopEnd = Math.min(le, track.audioBuffer.duration)
  }
  source.playbackRate.value = (trackKey === 'song' ? Math.pow(2, pitchShift / 12) : 1) * speed

  const gain = ctx.createGain()
  gain.gain.value = track.muted ? 0 : track.vol
  const panner = ctx.createStereoPanner()
  panner.pan.value = (panAngles[trackKey] || 0) / 90

  source.connect(gain)
  gain.connect(panner)
  panner.connect(ctx.destination)

  if (trackKey !== 'song' && reverb) {
    const send = ctx.createGain(); send.gain.value = 0.8
    gain.connect(send); send.connect(reverb.input)
  }

  source.start(0, isLooping ? Math.max(ls, Math.min(le - 0.01, clampedOffset)) : clampedOffset)
  liveNodes[trackKey] = { source, gain, panner, rateParam: source.playbackRate }

  source.onended = () => {
    if (!useStore.getState().isLooping) {
      useStore.getState().setPlaying(false)
      clearInterval(playheadTimer)
    }
  }
}

export async function playAllTracks(songId, startOffset) {
  teardownLiveNodes()
  clearInterval(playheadTimer)
  const ctx = getCtx()
  if (ctx.state === 'suspended') await ctx.resume()

  const state = useStore.getState()
  const songAudio = state.getSongAudio(songId)
  const { isLooping, loopStart, loopEnd, songDuration, globalReverb } = state
  const dur = songDuration || 60
  const ls = loopStart * dur
  const le = loopEnd * dur
  const offset = startOffset !== undefined ? startOffset : (isLooping ? ls : 0)

  const reverb = buildReverb(ctx)
  const wetGain = ctx.createGain()
  wetGain.gain.value = globalReverb
  reverb.output.connect(wetGain)
  wetGain.connect(ctx.destination)
  reverbWetGain = wetGain
  reverbBus = reverb

  const tracks = songAudio.tracks
  const hasSolo = Object.values(tracks).some(t => t.solo)
  for (const [key, track] of Object.entries(tracks)) {
    if (!track.audioBuffer || track.muted || (hasSolo && !track.solo)) continue
    startTrackNode(ctx, songId, key, track, offset, ls, le, reverb)
  }

  state.setPlayStart(ctx.currentTime, offset)
  startPlayheadTimer(songId, offset, ls, le)
}

export function doSeek(songId, seekTo) {
  const state = useStore.getState()
  const dur = state.songDuration || 60
  const ls = state.loopStart * dur
  const le = state.loopEnd * dur
  const clamped = state.isLooping ? Math.max(ls, Math.min(le - 0.01, seekTo)) : Math.min(seekTo, dur - 0.01)

  state.setPlayheadPos(clamped / dur)
  clearInterval(playheadTimer)

  if (state.isPlaying && !state.isPaused && audioCtx) {
    teardownLiveNodes()
    const ctx = audioCtx
    const songAudio = state.getSongAudio(songId)
    for (const [key, track] of Object.entries(songAudio.tracks)) {
      if (!track.audioBuffer || track.muted) continue
      startTrackNode(ctx, songId, key, track, clamped, ls, le, reverbBus)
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
    if (!state.isPlaying || state.isPaused) return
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
    const ls = state.loopStart * dur
    const le = state.loopEnd * dur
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

// ════════════════════════════ LIVE PARAM UPDATES ════════════════════════════
export function applyMuteSoloLive(songId) {
  if (!audioCtx) return
  const tracks = useStore.getState().getSongAudio(songId).tracks
  const hasSolo = Object.values(tracks).some(t => t.solo)
  Object.entries(liveNodes).forEach(([key, node]) => {
    const track = tracks[key]
    if (!track) return
    const silenced = track.muted || (hasSolo && !track.solo)
    node.gain.gain.setTargetAtTime(silenced ? 0 : track.vol, audioCtx.currentTime, 0.02)
  })
}
export function setTrackVolLive(key, val) {
  if (!liveNodes[key] || !audioCtx) return
  liveNodes[key].gain.gain.setTargetAtTime(val, audioCtx.currentTime, 0.02)
}
export function setPanLive(key, angle) {
  if (!liveNodes[key]) return
  liveNodes[key].panner.pan.value = angle / 90
}
export function setPitchLive(semitones) {
  if (!liveNodes['song'] || !audioCtx) return
  const { speed } = useStore.getState()
  liveNodes['song'].rateParam.setTargetAtTime(Math.pow(2, semitones / 12) * speed, audioCtx.currentTime, 0.02)
}
export function setSpeedLive(s) {
  if (!audioCtx) return
  const { pitchShift } = useStore.getState()
  Object.entries(liveNodes).forEach(([key, node]) => {
    if (!node.rateParam) return
    const rate = (key === 'song' ? Math.pow(2, pitchShift / 12) : 1) * s
    node.rateParam.setTargetAtTime(rate, audioCtx.currentTime, 0.02)
  })
}
export function setReverbLive(val) {
  if (!reverbWetGain || !audioCtx) return
  reverbWetGain.gain.setTargetAtTime(val, audioCtx.currentTime, 0.05)
}

// ════════════════════════════ UPLOAD / RECORD / STORAGE SYNC ════════════════════════════
async function decodeFile(file) {
  const ctx = getCtx()
  const ab = await file.arrayBuffer()
  return ctx.decodeAudioData(ab)
}

export async function uploadTrackToStorage(songId, trackKey, file, duration) {
  if (!songId) return null
  const ext = file.name.split('.').pop() || 'webm'
  const filePath = `${songId}/${trackKey}.${ext}`
  const { error: uploadErr } = await supabase.storage.from('audio-tracks').upload(filePath, file, { upsert: true })
  if (uploadErr) { console.error('Upload error:', uploadErr); return null }
  const { error: dbErr } = await supabase.from('audio_files')
    .upsert({ song_id: songId, track_key: trackKey, file_path: filePath, duration: duration || 0 }, { onConflict: 'song_id,track_key' })
  if (dbErr) { console.error('DB save error:', dbErr); return null }
  return filePath
}

// Hot-add a track (upload or recording) for a SPECIFIC song. Always writes into
// that song's slot in audioBySong, regardless of what's currently "on screen" —
// so there's no ambiguity about which song the audio belongs to.
export async function hotAddTrack(songId, trackKey, file) {
  if (!songId) { console.warn('hotAddTrack called without a songId — refusing to guess.'); return }
  const buf = await decodeFile(file)
  if (!buf) return

  const store = useStore.getState()
  store.updateSongTrack(songId, trackKey, { audioBuffer: buf, hasAudio: true })
  if (trackKey === 'song') store.setSongDuration(buf.duration)
  generateWaveData(songId, trackKey)

  uploadTrackToStorage(songId, trackKey, file, buf.duration).catch(e => console.warn('Storage sync failed:', e))

  // If this song is the one currently playing, hot-splice the new node in at the right offset
  const state = useStore.getState()
  if (state.currentSongId === songId && state.isPlaying && !state.isPaused && audioCtx) {
    const dur = state.songDuration || 60
    const ls = state.loopStart * dur
    const le = state.loopEnd * dur
    const elapsed = (audioCtx.currentTime - state.playStartTime) * state.speed
    let currentOffset
    if (state.isLooping) {
      const ld = Math.max(0.01, le - ls)
      currentOffset = ls + ((state.playStartOffset - ls + elapsed) % ld)
    } else {
      currentOffset = Math.min(state.playStartOffset + elapsed, dur - 0.01)
    }
    startTrackNode(audioCtx, songId, trackKey, { ...store.getSongAudio(songId).tracks[trackKey], audioBuffer: buf }, currentOffset, ls, le, reverbBus)
  }
}

// Live analysers for in-progress recordings — used to draw real-time waveform
let liveAnalysers = {} // { trackKey: { analyser, dataArray, stream } }

export function getLiveAnalyser(trackKey) {
  return liveAnalysers[trackKey] || null
}

export function toggleRecording(songId, trackKey) {
  const state = useStore.getState()
  if (state.recording[trackKey]) {
    mediaRecorders[trackKey]?.stop()
    return
  }

  navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then(stream => {
    const ctx = getCtx()

    // Resume the context so the analyser receives mic data even if the user
    // hasn't pressed play yet (browser autoplay policy suspends new contexts).
    if (ctx.state !== 'running') ctx.resume()

    // Calculate the song position HERE — after getUserMedia resolves and the
    // mic is actually ready — so the offset reflects when recording begins,
    // not when the user clicked the button (which could be seconds earlier
    // if a permission dialog was shown).
    const liveState = useStore.getState()
    const recordStartOffset = liveState.isPlaying
      ? (liveState.playStartOffset + (audioCtx ? (audioCtx.currentTime - liveState.playStartTime) * liveState.speed : 0))
      : liveState.playheadPos * (liveState.songDuration || 60)

    // Live analyser for real-time waveform feedback while recording
    const source = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    source.connect(analyser)
    // dataArray sized to fftSize (not frequencyBinCount) so getByteTimeDomainData
    // fills all samples — frequencyBinCount is only half of fftSize
    liveAnalysers[trackKey] = { analyser, dataArray: new Uint8Array(analyser.fftSize), stream }

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm'
    const mr = new MediaRecorder(stream, { mimeType })
    const chunks = []
    mr.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data) }
    mr.onstop = async () => {
      useStore.getState().setRecording(trackKey, false)
      stream.getTracks().forEach(t => t.stop())
      delete liveAnalysers[trackKey]
      if (!chunks.length) return

      const blob = new Blob(chunks, { type: mimeType })
      const file = new File([blob], `${trackKey}-rec.webm`, { type: mimeType })

      try {
        // Decode the raw recording, then build a full-length buffer with the
        // recording placed at the correct offset — this is the alignment fix.
        const recordedArrayBuffer = await file.arrayBuffer()
        const recordedBuffer = await ctx.decodeAudioData(recordedArrayBuffer)

        const songDuration = useStore.getState().songDuration || (recordStartOffset + recordedBuffer.duration)
        const totalDuration = Math.max(songDuration, recordStartOffset + recordedBuffer.duration)
        const sr = recordedBuffer.sampleRate
        const totalSamples = Math.ceil(totalDuration * sr)
        const numChannels = recordedBuffer.numberOfChannels

        const alignedBuffer = ctx.createBuffer(numChannels, totalSamples, sr)
        const startSample = Math.floor(recordStartOffset * sr)

        for (let ch = 0; ch < numChannels; ch++) {
          const targetData = alignedBuffer.getChannelData(ch)
          const sourceData = recordedBuffer.getChannelData(ch)
          for (let i = 0; i < sourceData.length; i++) {
            const targetIdx = startSample + i
            if (targetIdx < totalSamples) targetData[targetIdx] = sourceData[i]
          }
        }

        // Store the aligned buffer directly in state
        const store = useStore.getState()
        store.updateSongTrack(songId, trackKey, { audioBuffer: alignedBuffer, hasAudio: true })
        generateWaveData(songId, trackKey)

        // Upload the ALIGNED version to Storage (re-encode as WAV so the silence-padding survives)
        const wavBlob = audioBufferToWav(alignedBuffer)
        const alignedFile = new File([wavBlob], `${trackKey}-rec.wav`, { type: 'audio/wav' })
        uploadTrackToStorage(songId, trackKey, alignedFile, totalDuration).catch(e => console.warn('Storage sync failed:', e))

        // If currently playing, hot-splice the aligned buffer in live
        const liveState = useStore.getState()
        if (liveState.currentSongId === songId && liveState.isPlaying && !liveState.isPaused && audioCtx) {
          const dur = liveState.songDuration || 60
          const ls = liveState.loopStart * dur
          const le = liveState.loopEnd * dur
          const elapsed = (audioCtx.currentTime - liveState.playStartTime) * liveState.speed
          const currentOffset = Math.min(liveState.playStartOffset + elapsed, dur - 0.01)
          startTrackNode(audioCtx, songId, trackKey, { ...store.getSongAudio(songId).tracks[trackKey], audioBuffer: alignedBuffer }, currentOffset, ls, le, reverbBus)
        }
      } catch (e) {
        console.error('Failed to align recording:', e)
      }
    }
    mr.start(100)
    mediaRecorders[trackKey] = mr
    useStore.getState().setRecording(trackKey, true)
  }).catch(err => {
    console.warn('Mic error:', err)
    alert('Microphone access required. Please allow it in your browser settings.')
  })
}

// Converts an AudioBuffer to a WAV Blob (uncompressed, preserves exact silence padding)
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

// ════════════════════════════ WAVEFORM ════════════════════════════
// Analyzes the REAL decoded audio buffer and extracts true peak amplitude data.
// This makes the waveform reflect actual silence vs signal (DAW-style), and
// always represents the full duration of the track regardless of song length.
export function generateWaveData(songId, trackKey) {
  const songAudio = useStore.getState().getSongAudio(songId)
  const track = songAudio.tracks[trackKey]
  if (!track || !track.audioBuffer) return

  const buffer = track.audioBuffer
  const numSamples = 240 // resolution of the waveform — more bars for smoother detail
  const channelData = buffer.getChannelData(0) // analyze first channel
  const blockSize = Math.floor(channelData.length / numSamples)
  const d = []

  for (let i = 0; i < numSamples; i++) {
    const start = i * blockSize
    let peak = 0
    for (let j = 0; j < blockSize; j++) {
      const sample = Math.abs(channelData[start + j] || 0)
      if (sample > peak) peak = sample
    }
    // Silence threshold — anything below this renders as a flat line (true DAW behavior)
    d.push(peak < 0.015 ? 0 : peak)
  }

  useStore.getState().setSongWaveData(songId, trackKey, d)
}

// Compact, DAW-style waveform: real silence shows as a thin flat line,
// real signal shows proportional bars. Always spans the full canvas width
// regardless of song length, since waveData has a fixed number of samples
// representing the ENTIRE track duration.
export function drawTrackWaveform(canvasEl, songId, trackKey) {
  if (!canvasEl) return
  const state = useStore.getState()
  const songAudio = state.getSongAudio(songId)
  const W = canvasEl.offsetWidth, H = canvasEl.offsetHeight
  if (!W || !H) return
  canvasEl.width = W; canvasEl.height = H
  const ctx2 = canvasEl.getContext('2d')
  ctx2.clearRect(0, 0, W, H)
  const d = songAudio.waveData[trackKey]
  const track = songAudio.tracks[trackKey]
  if (!d || !track) return

  ctx2.fillStyle = '#08090f'; ctx2.fillRect(0, 0, W, H)

  const cx = H / 2
  const gap = 1
  const barW = Math.max(1, (W / d.length) - gap)
  const flatLineH = 1 // thin flat line for silence, like a real DAW

  for (let i = 0; i < d.length; i++) {
    const x = i * (W / d.length)
    const amp = d[i] * (H / 2) * 0.85
    ctx2.fillStyle = track.color
    ctx2.globalAlpha = (state.isPlaying && !state.isPaused && !track.muted) ? 0.9 : 0.6

    if (d[i] === 0) {
      // Silence — render a thin flat line, not empty space
      ctx2.globalAlpha = 0.25
      ctx2.fillRect(x, cx - flatLineH / 2, barW, flatLineH)
    } else {
      ctx2.fillRect(x, cx - amp, barW, amp)
      ctx2.fillRect(x, cx, barW, amp)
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
  ctx2.clearRect(0, 0, W, H)
  const dur = state.songDuration || 60
  const d = songAudio.waveData['song']
  ctx2.fillStyle = '#08090f'; ctx2.fillRect(0, 0, W, H)
  if (d) {
    const cx = H / 2
    const gap = 1
    const barW = Math.max(1, (W / d.length) - gap)
    for (let i = 0; i < d.length; i++) {
      const x = i * (W / d.length)
      const amp = d[i] * (H / 2) * 0.85
      ctx2.fillStyle = '#10b981'
      if (d[i] === 0) {
        ctx2.globalAlpha = 0.2
        ctx2.fillRect(x, cx - 0.5, barW, 1)
      } else {
        ctx2.globalAlpha = (state.isPlaying && !state.isPaused) ? 0.85 : 0.6
        ctx2.fillRect(x, cx - amp, barW, amp)
        ctx2.fillRect(x, cx, barW, amp)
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
