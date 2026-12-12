// HarmonieMD Audio Engine v5 — public API facade.
// Same function names as before, so no component import changes are needed.
import { canRecordHere } from '../lib/native'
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

import { SITE } from '../lib/shareLink'
import { useStore } from '../store/useStore'
import { supabase } from '../lib/supabase'
import { createClip, nextTakeNumber } from './models/Clip'
import {
  getCachedFile, putCachedFile, deleteCachedFile,
  putPendingClip, getPendingClip, getPendingClipsForSong, deletePendingClip, updatePendingClipMeta,
} from './cache'
import { generatePeaks, buildTrackTimelinePeaks, ensureClipPeaks } from './waveforms/WaveformEngine'
import { CaptureEngine, ArmedMonitor } from './capture/CaptureEngine'
import { measureRoundTripLatency } from './capture/LatencyCalibrator'
import {
  attachReverb, setReverbWet, teardownPlayback, scheduleTrackClips,
  getAllLiveNodes, setTrackVolumeLive, setTrackPanLive, setTrackMuteSoloLive, setPlaybackRateLive, setTrackEqLive,
} from './playback/PlaybackEngine'

// Track key -> its Choir Mode channel's EQ settings ("alto_l" -> choir.alto).
function eqFor(songAudio, trackKey) {
  const ch = songAudio.choir?.[trackKey === 'song' ? 'song' : trackKey.split('_')[0]]
  return ch ? { bass: ch.bass || 0, mid: ch.mid || 0, treble: ch.treble || 0 } : null
}

/** Live EQ change from a Choir Mode knob: applies to both of the part's tracks. */
export function setChannelEqLive(trackKeys, band, db) {
  if (!audioCtx) return
  trackKeys.forEach(k => setTrackEqLive(k, band, db, audioCtx))
}

// Small scheduling lookahead so every source starts exactly on its shared
// anchor rather than "next quantum, whenever that is".
const SCHEDULE_LOOKAHEAD = 0.06

let audioCtx = null
let playheadTimer = null
let capture = null            // active CaptureEngine (one recording at a time)
let captureTrackKey = null
let captureAnchor = null      // transport snapshot taken when recording starts — placement is immune to later stops/seeks
let armedMonitors = {}        // { trackKey: ArmedMonitor } — meters while armed

export function getCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' })
    audioCtx.onstatechange = () => { if (audioCtx && audioCtx.state === 'closed') audioCtx = null }
    // Honor the output device chosen in Settings (audio interface support)
    try {
      const savedOut = localStorage.getItem('hmd_output_device')
      if (savedOut && 'setSinkId' in AudioContext.prototype) {
        audioCtx.setSinkId(savedOut).catch(e => console.warn('Saved output device unavailable:', e))
      }
    } catch (e) {}
  }
  return audioCtx
}

// iPhone and iPad: audio may only start inside a tap, a phone call leaves the
// context "interrupted", and the silent switch mutes ordinary web audio. Every
// tap resumes the context (cheap when it's already running), the first one plays
// a silent sample to unlock it, and the "playback" session ignores the switch.
let audioUnlocked = false
function unlockAudioOnTap() {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'
  } catch { /* not supported */ }
  const ctx = getCtx()
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(() => {})
  if (!audioUnlocked) {
    try {
      const src = ctx.createBufferSource()
      src.buffer = ctx.createBuffer(1, 1, 22050)
      src.connect(ctx.destination)
      src.start(0)
      audioUnlocked = true
    } catch { /* try again on the next tap */ }
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlockAudioOnTap, { capture: true, passive: true })
  window.addEventListener('keydown', unlockAudioOnTap, { capture: true, passive: true })
}

export function resetAudioEngine() {
  try {
    clearInterval(playheadTimer)
    teardownPlayback()
    Object.values(armedMonitors).forEach(m => m.stop())
    armedMonitors = {}
    if (capture) { capture.stop().catch(() => {}); capture = null; captureTrackKey = null; captureAnchor = null }
    if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null }
  } catch (e) { console.warn('Reset error:', e) }
  useStore.getState().setPlaying(false)
  useStore.getState().setPaused(false)
}

// ════════════════ SONG LIFECYCLE ════════════════

// Duration = end of the main song track; if there is no song track, the
// furthest end of ANY clip. Never leaves the transport on the 60s fallback
// when real audio exists.
function computeSongDuration(tracks) {
  let songEnd = 0, anyEnd = 0
  for (const [key, track] of Object.entries(tracks)) {
    for (const c of (track.clips || [])) {
      const end = c.startTime + c.duration
      anyEnd = Math.max(anyEnd, end)
      if (key === 'song') songEnd = Math.max(songEnd, end)
    }
  }
  return songEnd > 0 ? songEnd : anyEnd
}

// Restores the global transport duration from a song's cached clips and
// rebuilds waveforms at the correct scale. Called whenever a song becomes
// current — this is the fix for "playhead only covers half the song" after
// navigating away and back (transport was reset to 0 → 60s fallback).
export function restoreSongTransport(songId) {
  const store = useStore.getState()
  const songAudio = store.getSongAudio(songId)
  const dur = computeSongDuration(songAudio.tracks)
  if (dur > 0 && Math.abs(store.songDuration - dur) > 0.001) {
    store.setSongDuration(dur)
    Object.keys(songAudio.tracks).forEach(k => {
      if (songAudio.tracks[k]?.clips?.length) generateWaveData(songId, k)
    })
  }
}

// Downloads a clip's audio LOCAL-FIRST: IndexedDB cache hit = instant, no
// network. Miss = download from cloud once, then cache on the device.
async function fetchClipBlob(filePath) {
  const cached = await getCachedFile(filePath)
  if (cached) return cached
  if (isR2Path(filePath)) {
    // HarmonieMD's own R2 bucket, through the website (migration 017).
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(R2_API + filePath.slice(3))
        if (res.ok) { const b = await res.blob(); putCachedFile(filePath, b); return b }
        if (res.status === 404) break
      } catch { /* dropped connection: try again */ }
      await new Promise(r => setTimeout(r, 1000 * (attempt + 1)))
    }
    console.warn('Download failed for', filePath)
    return null
  }
  const { data: blob, error } = await supabase.storage.from('audio-tracks').download(filePath)
  if (blob) { putCachedFile(filePath, blob); return blob }
  // Signed-out guests can't use the authenticated download endpoint even on
  // a public bucket — fall back to the public URL, which needs no session.
  try {
    const { data: pub } = supabase.storage.from('audio-tracks').getPublicUrl(filePath)
    const res = await fetch(pub.publicUrl)
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const publicBlob = await res.blob()
    putCachedFile(filePath, publicBlob)
    return publicBlob
  } catch (e) {
    console.warn('Download failed for', filePath, error, e)
    return null
  }
}

// Decoded audio is large (a five-minute stereo part is over 100 MB in memory), so
// only the song in use stays decoded. Songs with unsaved work are kept.
function releaseOtherSongs(keepId) {
  const st = useStore.getState()
  for (const id of Object.keys(st.audioBySong || {})) {
    if (id === keepId || st.unsavedBySong?.[id] || st.syncingBySong?.[id]) continue
    st.resetSongAudio?.(id)
  }
}

export async function ensureSongLoaded(songId) {
  if (!songId) return
  const store = useStore.getState()
  store.ensureSongAudio(songId)
  const songAudio = store.getSongAudio(songId)
  if (songAudio.loaded || songAudio.loading) {
    // Already on this device — just restore the transport (duration was reset)
    restoreSongTransport(songId)
    return
  }
  releaseOtherSongs(songId)
  store.setSongAudioField(songId, 'loading', true)
  store.setSongAudioField(songId, 'failedParts', [])

  const { data: clipRows, error } = await supabase.from('audio_clips').select('*').eq('song_id', songId)
  if (error) {
    console.error('Failed to query audio_clips:', error)    // offline? Pending local clips below may still load.
  }

  const ctx = getCtx()
  const byTrack = {}
  const queued = new Set(queuedCloudDeletes(songId).map(d => d.clipId))
  const failedParts = []
  ;(clipRows || []).forEach(c => { if (!queued.has(c.id)) (byTrack[c.track_key] = byTrack[c.track_key] || []).push(c) })

  for (const [trackKey, rows] of Object.entries(byTrack)) {
    const loadedClips = []
    for (const row of rows) {
      try {
        const blob = await fetchClipBlob(row.file_path)
        if (!blob) continue
        const arrayBuffer = await blob.arrayBuffer()
        const audioBuffer = await ctx.decodeAudioData(arrayBuffer)
        const restored = createClip({
          id: row.id, trackId: trackKey,
          startTime: Number(row.start_time), duration: Number(row.duration),
          audioBuffer, filePath: row.file_path, peaks: generatePeaks(audioBuffer),
          takeNumber: row.take_number ?? 1,
          active: row.is_active !== false,
        })
        restored.offset = Number(row.clip_offset) || 0
        applyRowEdits(restored, row)
        loadedClips.push(restored)
      } catch (e) { console.warn('Failed to decode clip', row.id, e); failedParts.push(trackKey) }
    }
    useStore.getState().setTrackClips(songId, trackKey, loadedClips)
  }
  if (failedParts.length) store.setSongAudioField(songId, 'failedParts', [...new Set(failedParts)])

  // Restore any unsaved local recordings for this song (they survive restarts
  // and are only uploaded when the user presses Save).
  try {
    const pending = await getPendingClipsForSong(songId)
    for (const rec of pending) {
      try {
        const ab = await rec.blob.arrayBuffer()
        const audioBuffer = await ctx.decodeAudioData(ab)
        const clip = createClip({
          id: rec.id, trackId: rec.trackKey,
          startTime: rec.startTime, duration: rec.duration,
          audioBuffer, filePath: null, peaks: generatePeaks(audioBuffer),
          // Preserve comping across restarts — without these, every restored
          // take would come back as "Take 1, active" and the stack would
          // collapse into overlapping audio all playing at once.
          takeNumber: rec.takeNumber ?? 1,
          active: rec.active !== false,
        })
        clip.offset = rec.offset || 0
        const cur = useStore.getState().getSongAudio(songId).tracks[rec.trackKey]?.clips || []
        useStore.getState().setTrackClips(songId, rec.trackKey, [...cur, clip].sort((a, b) => a.startTime - b.startTime))
      } catch (e) { console.warn('Could not restore local recording', rec.id, e) }
    }
    if (pending.length > 0) useStore.getState().setSongUnsaved(songId, true)
  } catch (e) { console.warn('Pending restore failed:', e) }

  // Set duration ONCE from everything loaded, THEN build waveforms at the
  // correct scale (fixes waveforms generated against the 60s fallback).
  const finalAudio = useStore.getState().getSongAudio(songId)
  const dur = computeSongDuration(finalAudio.tracks)
  if (dur > 0) useStore.getState().setSongDuration(dur)
  Object.keys(finalAudio.tracks).forEach(k => {
    if (finalAudio.tracks[k]?.clips?.length) generateWaveData(songId, k)
  })

  store.setSongAudioField(songId, 'loaded', true)
  store.setSongAudioField(songId, 'loading', false)
}

// Re-checks the cloud for changes made by others (e.g. the MD) and applies
// them to the local cache: new clips are downloaded, deleted ones removed,
// moved/trimmed ones updated. Local unsaved clips are never touched.
export async function refreshSongFromCloud(songId) {
  if (!songId) return { changed: false }
  const store = useStore.getState()
  const songAudio = store.getSongAudio(songId)
  if (!songAudio.loaded || songAudio.loading) return { changed: false }
  if (store.syncingBySong?.[songId]) return { changed: false }   // a Save is rewriting this song's clips

  const { data: clipRows, error } = await supabase.from('audio_clips').select('*').eq('song_id', songId)
  if (error || !clipRows) return { error: error?.message || 'Could not reach the server' }
  if (useStore.getState().syncingBySong?.[songId]) return { changed: false }

  const queued = new Set(queuedCloudDeletes(songId).map(d => d.clipId))
  const remoteById = new Map(clipRows.filter(r => !queued.has(r.id)).map(r => [r.id, r]))
  const ctx = getCtx()
  let changed = false

  // Update / remove existing cloud clips per track
  for (const [trackKey, track] of Object.entries(songAudio.tracks)) {
    let clips = [...(track.clips || [])]
    let trackChanged = false

    for (let i = clips.length - 1; i >= 0; i--) {
      const c = clips[i]
      if (String(c.id).startsWith('local-')) continue // never touch unsaved local work
      const remote = remoteById.get(c.id)
      if (!remote || remote.track_key !== trackKey) {
        clips.splice(i, 1); trackChanged = true            // deleted (or moved track) remotely
      } else {
        const rs = Number(remote.start_time), rd = Number(remote.duration)
        const rActive = remote.is_active !== false
        const rTake = remote.take_number ?? 1
        if (Math.abs(rs - c.startTime) > 0.001 || Math.abs(rd - c.duration) > 0.001
            || rActive !== (c.active !== false) || rTake !== (c.takeNumber ?? 1)) {
          // moved / trimmed / re-comped remotely
          clips[i] = { ...c, startTime: rs, duration: rd, active: rActive, takeNumber: rTake }
          trackChanged = true
        }
        remoteById.delete(c.id)
      }
    }

    if (trackChanged) {
      clips.sort((a, b) => a.startTime - b.startTime)
      store.setTrackClips(songId, trackKey, clips)
      changed = true
    } else {
      // Remove matched ids so leftovers = brand-new remote clips
      for (const c of clips) if (!String(c.id).startsWith('local-')) remoteById.delete(c.id)
    }
  }

  // Download brand-new clips added remotely
  for (const row of remoteById.values()) {
    try {
      const blob = await fetchClipBlob(row.file_path)
      if (!blob) continue
      const ab = await blob.arrayBuffer()
      const audioBuffer = await ctx.decodeAudioData(ab)
      const clip = createClip({
        id: row.id, trackId: row.track_key,
        startTime: Number(row.start_time), duration: Number(row.duration),
        audioBuffer, filePath: row.file_path, peaks: generatePeaks(audioBuffer),
        takeNumber: row.take_number ?? 1,
        active: row.is_active !== false,
      })
      clip.offset = Number(row.clip_offset) || 0
      applyRowEdits(clip, row)
      const cur = useStore.getState().getSongAudio(songId).tracks[row.track_key]?.clips || []
      useStore.getState().setTrackClips(songId, row.track_key, [...cur, clip].sort((a, b) => a.startTime - b.startTime))
      changed = true
    } catch (e) { console.warn('Failed to fetch new remote clip', row.id, e) }
  }

  if (changed) {
    const finalAudio = useStore.getState().getSongAudio(songId)
    const dur = computeSongDuration(finalAudio.tracks)
    if (dur > 0) useStore.getState().setSongDuration(dur)
    Object.keys(finalAudio.tracks).forEach(k => generateWaveData(songId, k))
  }
  return { changed }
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
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') await ctx.resume()

    const state = useStore.getState()
    const songAudio = state.getSongAudio(songId)
    const { isLooping, loopStart, loopEnd, songDuration, globalReverb, pitchShift, speed } = state
    const dur = songDuration || 60
    const offset = startOffset !== undefined ? startOffset : (isLooping ? loopStart * dur : 0)

    const reverb = attachReverb(ctx, globalReverb)
    const tracks = songAudio.tracks
    const panAngles = songAudio.panAngles
    const hasSolo = Object.values(tracks).some(t => t.solo)

    // ONE anchor for every track, taken before the loop and pushed slightly
    // into the future so no source is asked to start in the past (which would
    // silently begin at the next quantum instead, a few ms late and by an
    // unpredictable amount). This exact value becomes playStartTime, so
    // recording placement and playback share a single timebase.
    const t0 = ctx.currentTime + SCHEDULE_LOOKAHEAD
    for (const [key, track] of Object.entries(tracks)) {
      if (!track.clips || track.clips.length === 0 || track.muted || (hasSolo && !track.solo)) continue
      scheduleTrackClips(ctx, key, { ...track, isMainSong: key === 'song', eq: eqFor(songAudio, key) }, offset, speed, pitchShift, panAngles[key], reverb, t0)
    }

    state.setPlayStart(t0, offset)
    startPlayheadTimer(songId, offset, loopStart * dur, loopEnd * dur)
  } finally {
    playAllTracksInFlight = false
  }
}

// ════════════════ MIXDOWN EXPORT ════════════════
// Renders the song as heard in the mixer (volumes, pans, mute/solo, clip
// gain and fades, EQ, vocal reverb) to a stereo WAV, at normal speed and
// pitch. Uses an offline context, so it runs faster than real time and
// never touches the live output.
export async function exportMixdown(songId) {
  stopAllAudio()
  const state = useStore.getState()
  const songAudio = state.getSongAudio(songId)
  const tracks = songAudio.tracks
  const duration = computeSongDuration(tracks)
  if (!duration || duration <= 0) throw new Error('Nothing to export yet. Record or upload a track first.')

  const sampleRate = 48000
  const tail = 2.5 // let the reverb ring out
  const offline = new OfflineAudioContext(2, Math.ceil((duration + tail) * sampleRate), sampleRate)
  const reverb = attachReverb(offline, state.globalReverb)
  const hasSolo = Object.values(tracks).some(t => t.solo)
  for (const [key, track] of Object.entries(tracks)) {
    if (!track.clips || track.clips.length === 0 || track.muted || (hasSolo && !track.solo)) continue
    scheduleTrackClips(offline, key, { ...track, isMainSong: key === 'song', eq: eqFor(songAudio, key) },
      0, 1, 0, songAudio.panAngles[key], reverb, 0)
  }
  const rendered = await offline.startRendering()
  teardownPlayback() // drop references to the offline nodes
  return audioBufferToWav(rendered)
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
    const t0 = ctx.currentTime + SCHEDULE_LOOKAHEAD
    for (const [key, track] of Object.entries(songAudio.tracks)) {
      if (!track.clips || track.clips.length === 0 || track.muted || (hasSolo && !track.solo)) continue
      scheduleTrackClips(ctx, key, { ...track, isMainSong: key === 'song', eq: eqFor(songAudio, key) }, clamped, state.speed, state.pitchShift, panAngles[key], reverb, t0)
    }
    state.setPlayStart(t0, clamped)
    startPlayheadTimer(songId, clamped, ls, le)
  } else {
    // Seeking while stopped/paused: re-anchor BOTH halves of the pair. Keeping
    // the old playStartTime with a new offset left a mismatched anchor that
    // silently corrupted the placement of anything recorded afterwards.
    state.setPlayStart(audioCtx ? audioCtx.currentTime : 0, clamped)
  }
}

function startPlayheadTimer(songId, offset, ls, le) {
  clearInterval(playheadTimer)
  playheadTimer = setInterval(() => {
    const state = useStore.getState()
    if (!state.isPlaying || state.isPaused || !audioCtx) return
    // Clamped at 0: playStartTime sits a lookahead into the future, so for the
    // first few ms this difference is legitimately negative.
    const elapsed = Math.max(0, audioCtx.currentTime - state.playStartTime) * state.speed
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
  const st = useStore.getState()

  // The transport maps song position as P = P0 + (t - T0) * speed, which is
  // only valid while speed has been CONSTANT since T0. Changing it mid-play
  // without re-anchoring permanently corrupts both the playhead and any
  // recording placement, so collapse the current position into a fresh
  // (T0, P0) pair first, then apply the new rate.
  if (st.isPlaying && !st.isPaused) {
    const dur = st.songDuration || 60
    const elapsed = Math.max(0, audioCtx.currentTime - st.playStartTime) * st.speed
    const currentPos = Math.min(st.playStartOffset + elapsed, dur)
    st.setPlayStart(audioCtx.currentTime, currentPos)
  }

  Object.keys(getAllLiveNodes()).forEach(key => {
    setPlaybackRateLive(key, (key === 'song' ? Math.pow(2, st.pitchShift / 12) : 1) * s, audioCtx)
  })
}
export function setReverbLive(val) { if (audioCtx) setReverbWet(val, audioCtx) }

// ════════════════ STORAGE ════════════════
async function decodeFile(file) {
  const ctx = getCtx()
  const ab = await file.arrayBuffer()
  return ctx.decodeAudioData(ab)
}

// Per-clip edit state saved alongside each clip (migration 007). Reading it
// back means gain, fades, mute and lock survive a reload and show up on every
// device; older rows without the columns just get the defaults.
function applyRowEdits(clip, row) {
  if (row.gain != null) clip.gain = Number(row.gain)
  if (row.fade_in != null) clip.fade_in = Number(row.fade_in)
  if (row.fade_out != null) clip.fade_out = Number(row.fade_out)
  if (row.muted != null) clip.muted = !!row.muted
  if (row.locked != null) clip.locked = !!row.locked
  return clip
}

function editColumns(clip) {
  return {
    gain: clip.gain ?? 1,
    fade_in: clip.fade_in || 0,
    fade_out: clip.fade_out || 0,
    muted: !!clip.muted,
    locked: !!clip.locked,
  }
}

const EDIT_COLUMNS_RE = /gain|fade_in|fade_out|muted|locked/i

// ════════════════ PREPARING AUDIO FOR UPLOAD ════════════════
// The storage plan allows 50 MB per file, and every member's phone must be able
// to play what we store. Files that are small enough and in a format all
// browsers decode go up untouched; anything else is re-saved as 16-bit WAV at a
// sample rate that fits (mono for voice parts, stereo for the song and stems).
export const MAX_UPLOAD_BYTES = 48 * 1024 * 1024
const UNIVERSAL_EXT = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac' }
const STEREO_KEYS = new Set(['song', 'instrumental', 'lead_vocal', 'backing_vocals'])

/** "Sop 1.WAV" -> "wav"; a name with no dot (or an odd one) gives ''. */
export function fileExtension(name) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name || '')
  return m ? m[1].toLowerCase() : ''
}

function wavFromBuffer(buf) {
  const ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2))
  const str = (o, t) => { for (let i = 0; i < t.length; i++) out.setUint8(o + i, t.charCodeAt(i)) }
  str(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ')
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true)
  out.setUint32(24, sr, true); out.setUint32(28, sr * ch * 2, true); out.setUint16(32, ch * 2, true)
  out.setUint16(34, 16, true); str(36, 'data'); out.setUint32(40, n * ch * 2, true)
  const data = []
  for (let c = 0; c < ch; c++) data.push(buf.getChannelData(c))
  let o = 44
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const v = Math.max(-1, Math.min(1, data[c][i]))
    out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2
  }
  return new Blob([out], { type: 'audio/wav' })
}

/** Returns { blob, ext, contentType } ready to store, or throws a readable Error. */
export async function prepareAudioForUpload(file, trackKey, decoded) {
  const ext = fileExtension(file.name)
  if (UNIVERSAL_EXT[ext] && file.size <= MAX_UPLOAD_BYTES)
    return { blob: file, ext, contentType: UNIVERSAL_EXT[ext] }
  let buf = decoded
  if (!buf) {
    try { buf = await decodeFile(file) } catch { buf = null }
  }
  if (!buf) throw new Error(`"${file.name}" can't be read in this browser. Export it from your DAW as WAV or MP3 and try again.`)
  const channels = STEREO_KEYS.has(trackKey) && buf.numberOfChannels > 1 ? 2 : 1
  for (const rate of [44100, 32000, 24000, 16000]) {
    const bytes = 44 + Math.ceil(buf.duration * rate) * channels * 2
    if (bytes > MAX_UPLOAD_BYTES) continue
    const off = new OfflineAudioContext(channels, Math.ceil(buf.duration * rate), rate)
    const src = off.createBufferSource()
    src.buffer = buf
    src.connect(off.destination)
    src.start()
    const rendered = await off.startRendering()
    return { blob: wavFromBuffer(rendered), ext: 'wav', contentType: 'audio/wav' }
  }
  throw new Error(`"${file.name}" is too long to store (${Math.round(buf.duration / 60)} minutes). Split it into parts under 20 minutes.`)
}

// ── Where audio is stored ───────────────────────────────────────────
// New songs and parts go to HarmonieMD's own R2 bucket through the website
// (paths start with "r2/"). Files saved before that stay in Supabase storage
// and keep playing. If the website can't be reached for storage at all (not
// deployed yet, or a network that blocks it), the upload falls back to
// Supabase storage so a recording is never lost.
const R2_API = `${SITE}/api/audio/`
export const isR2Path = (p) => typeof p === 'string' && p.startsWith('r2/')

async function accessToken() {
  const { data } = await supabase.auth.getSession()
  return data?.session?.access_token || ''
}

// Returns the stored path, or null when R2 isn't available (use Supabase).
// Throws a readable Error for a real refusal (permission, storage full, size).
async function putToR2(teamId, songId, trackKey, ready, fileName) {
  if (!teamId) return null
  const key = `${teamId}/${songId}/${trackKey}-${Date.now()}.${ready.ext}`
  let lastStatus = 0
  for (let attempt = 0; attempt < 3; attempt++) {
    let res
    try {
      res = await fetch(R2_API + key, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': ready.contentType },
        body: ready.blob,
      })
    } catch {
      lastStatus = 0
      await new Promise(r => setTimeout(r, 1500 * (attempt + 1)))
      continue
    }
    if (res.ok) return `r2/${key}`
    lastStatus = res.status
    const body = await res.json().catch(() => ({}))
    if (res.status === 413 && body.error === 'STORAGE_FULL') throw new Error("Your team's storage is full. Remove old songs or add storage on the Team page.")
    if (res.status === 413) throw new Error(`"${fileName}" is too large to store.`)
    if (res.status === 401) throw new Error('Your sign-in has expired. Sign out and back in, then try again.')
    if (res.status === 403) throw new Error("You don't have permission to upload to this song.")
    if (res.status === 404 || res.status === 405 || body.error === 'STORAGE_NOT_READY') return null
    await new Promise(r => setTimeout(r, 1500 * (attempt + 1)))
  }
  console.warn('R2 upload unavailable (status ' + lastStatus + '), using Supabase storage')
  return null
}

async function removeStoredFile(filePath) {
  if (!filePath) return
  if (isR2Path(filePath)) {
    try {
      await fetch(R2_API + filePath.slice(3), { method: 'DELETE', headers: { Authorization: `Bearer ${await accessToken()}` } })
    } catch { /* left behind; harmless */ }
    return
  }
  await supabase.storage.from('audio-tracks').remove([filePath]).catch(() => {})
}

export async function uploadClipToStorage(songId, trackKey, file, startTime, duration, peaks, meta = {}) {
  if (!songId) return null
  const ready = await prepareAudioForUpload(file, trackKey, meta.decoded)
  const r2Path = await putToR2(useStore.getState().team?.id, songId, trackKey, ready, file.name)
  const filePath = r2Path || `${songId}/${trackKey}-${Date.now()}.${ready.ext}`
  let uploadErr = null
  for (let attempt = 0; !r2Path && attempt < 3; attempt++) {   // a dropped connection gets two more tries
    ;({ error: uploadErr } = await supabase.storage.from('audio-tracks').upload(filePath, ready.blob, { upsert: true, contentType: ready.contentType }))
    if (!uploadErr || /row-level security|not allowed|unauthori|exceeded|too large|payload/i.test(uploadErr.message || '')) break
    await new Promise(r => setTimeout(r, 1500 * (attempt + 1)))
  }
  if (uploadErr) {
    console.error('Upload error:', uploadErr)
    const msg = uploadErr.message || uploadErr.error || 'unknown error'
    if (/row-level security|not allowed/i.test(msg)) {
      // Refused by the storage rules: either this team's storage is full
      // (migration 015) or this person may not upload to this song.
      const info = await useStore.getState().loadPlan?.().catch(() => null)
      if (info && info.storage_cap && info.storage_used >= info.storage_cap) {
        throw new Error('Your team\'s storage is full. Remove old songs or add storage on the Team page.')
      }
      throw new Error("You don't have permission to upload to this song.")
    }
    throw new Error(/exceeded|too large|payload/i.test(msg) ? `"${file.name}" is too large to store.`
      : `Upload failed: ${msg}. Check your connection and try again.`)
  }
  const teamId = useStore.getState().team?.id
  // peaks: a plain-array snapshot of the waveform, stored so listing pages
  // (Library) can draw a preview without downloading/decoding the audio file.
  const peaksJson = peaks ? Array.from(peaks) : null
  const base = {
    song_id: songId, track_key: trackKey, file_path: filePath,
    start_time: startTime, duration, team_id: teamId, peaks: peaksJson,
  }
  const withTakes = {
    ...base,
    take_number: meta.takeNumber ?? 1,
    is_active: meta.active !== false,
    clip_offset: meta.offset ?? 0,
  }
  const withEdits = { ...withTakes, ...(meta.edits || {}) }

  let { data: row, error: dbErr } = await supabase.from('audio_clips').insert(withEdits).select().single()

  // Edit-state columns (migration 007) not there yet: save without them.
  if (dbErr && meta.edits && EDIT_COLUMNS_RE.test(dbErr.message || '')) {
    ;({ data: row, error: dbErr } = await supabase.from('audio_clips').insert(withTakes).select().single())
  }

  // If the takes migration hasn't been run yet, don't lose the recording over
  // it — save the audio without the take columns. Comping still works fully on
  // this device; it just isn't shared with the team until the migration runs.
  if (dbErr && /take_number|is_active|clip_offset|schema cache/i.test(dbErr.message || '')) {
    console.warn('Takes columns missing — saving without take metadata. Run supabase/recording-takes.sql to enable shared comping.')
    ;({ data: row, error: dbErr } = await supabase.from('audio_clips').insert(base).select().single())
  }

  if (dbErr) {
    console.error('DB save error:', dbErr)
    // The file already landed in storage even though the DB row failed —
    // clean it up so it doesn't linger as an orphaned, unreferenced object.
    await removeStoredFile(filePath)
    throw new Error(`Database save failed: ${dbErr.message || dbErr.code || 'unknown error'}`)
  }
  return row
}

export async function deleteClipFromStorage(clipId, filePath) {
  await removeStoredFile(filePath)
  if (clipId && !String(clipId).startsWith('local-')) await supabase.from('audio_clips').delete().eq('id', clipId)
}

// Direct-to-cloud upload used by the Library page: replaces any existing
// clips on the track, uploads the file, and registers the audio_clips row.
// Throws with a readable message on failure so the UI can show it.
export async function uploadTrackFileDirect(songId, trackKey, file) {
  const buf = await decodeFile(file).catch(() => null)
  if (!buf) throw new Error(`"${file.name}" can't be read in this browser. Export it from your DAW as WAV or MP3 and try again.`)
  const { data: old } = await supabase.from('audio_clips')
    .select('id, file_path').eq('song_id', songId).eq('track_key', trackKey)
  // Upload the new part FIRST; the old one is removed only once the new one is
  // safely stored, so a failed upload never leaves the team without the part.
  const row = await uploadClipToStorage(songId, trackKey, file, 0, buf.duration, generatePeaks(buf), { decoded: buf })
  for (const c of (old || [])) if (c.id !== row?.id) await deleteClipFromStorage(c.id, c.file_path)
  // Drop any cached copy so the next play pulls the fresh audio
  useStore.getState().resetSongAudio?.(songId)
  return row
}

const AUDIO_EXT = new Set(['wav', 'wave', 'mp3', 'm4a', 'aac', 'flac', 'aif', 'aiff', 'ogg', 'oga', 'opus', 'caf'])
/** True for audio files, judged by type OR extension (FLAC/AIFF often arrive with no type). */
export function looksLikeAudio(file) {
  return !!file && ((file.type || '').startsWith('audio/') || AUDIO_EXT.has(fileExtension(file.name)))
}

/** The checked way to put a file on a lane: returns { error } with a message to show, or {}. */
export async function addAudioFile(songId, trackKey, file) {
  if (!file) return {}
  if (!looksLikeAudio(file)) return { error: `"${file.name}" isn't an audio file. Use WAV, MP3, M4A or FLAC.` }
  const role = useStore.getState().teamMember?.role
  if (role === 'amd' && STEREO_KEYS.has(trackKey)) return { error: 'Only the music director can change the Song track and stems.' }
  try {
    await hotAddTrack(songId, trackKey, file)
    return {}
  } catch {
    return { error: `"${file.name}" can't be read in this browser. Export it from your DAW as WAV or MP3 and try again.` }
  }
}

// LOCAL-FIRST upload: the file is decoded and playable instantly from the
// device; it goes to the cloud only when the user presses Save.
export async function hotAddTrack(songId, trackKey, file) {
  if (!songId) { console.warn('hotAddTrack called without songId'); return }
  const buf = await decodeFile(file)
  if (!buf) return
  const store = useStore.getState()

  // Replace existing clips on this track — locally now, in the cloud on Save.
  const existing = store.getSongAudio(songId).tracks[trackKey]?.clips || []
  for (const c of existing) {
    if (String(c.id).startsWith('local-')) await deletePendingClip(c.id)
    else markClipForCloudDelete(songId, c.id, c.filePath, trackKey)
  }

  const newClip = createClip({ trackId: trackKey, startTime: 0, duration: buf.duration, audioBuffer: buf, filePath: null, peaks: generatePeaks(buf) })
  store.setTrackClips(songId, trackKey, [newClip])
  if (trackKey === 'song') store.setSongDuration(computeSongDuration(store.getSongAudio(songId).tracks))
  generateWaveData(songId, trackKey)

  store.setSongUnsaved(songId, true)
  putPendingClip({
    id: newClip.id, songId, trackKey, blob: file,
    startTime: 0, duration: buf.duration, createdAt: Date.now(),
  }).catch(e => console.warn('Local persist failed:', e))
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

// Total placement compensation, in seconds.
//
// The singer hears the mix L_out AFTER the graph renders it, and their voice
// arrives in the graph L_in AFTER they actually sing it. So a captured sample
// stamped at context time C corresponds to a song position (L_out + L_in)
// EARLIER than naive clock arithmetic suggests. That sum is exactly what the
// loopback calibrator measures, so when it has been run we use its number
// verbatim rather than guessing.
//
// Without calibration we fall back to an estimate, but the browser gives us
// no input-latency API at all and `outputLatency` is unreliable on Windows,
// so the fallback is a best-effort guess — hence the app prompting to
// calibrate before the first take.
export function getPlacementCompensation(ctx) {
  const st = useStore.getState()
  const manual = st.manualLatencyOffset || 0

  if (typeof st.roundTripLatency === 'number' && st.roundTripLatency > 0) {
    return st.roundTripLatency + manual
  }

  const outputLatency = ctx.outputLatency || ctx.baseLatency || 0.01
  // Typical consumer Windows/WASAPI shared-mode capture latency. A guess —
  // real values range from ~15ms to well over 100ms, which is precisely why
  // calibration exists.
  const estimatedInputLatency = 0.04
  return outputLatency + estimatedInputLatency + manual
}

// True when the user has actually measured this machine (vs. running on the
// rough fallback estimate). The UI uses this to nudge them to calibrate.
export function isLatencyCalibrated() {
  const v = useStore.getState().roundTripLatency
  return typeof v === 'number' && v > 0
}

export async function startRecording(songId, trackKey) {
  const state = useStore.getState()
  const track = state.getSongAudio(songId).tracks[trackKey]
  if (!track?.armed) { console.warn(`Track ${trackKey} is not armed.`); return }
  if (capture) { console.warn('A recording is already in progress.'); return }

  const ctx = getCtx()
  if (ctx.state !== 'running') await ctx.resume()

  // Recording against an altered transport can never line up on playback, so
  // normalise everything that warps the timebase BEFORE anchoring:
  //   speed      — the song would run at a different rate to the timeline
  //   pitchShift — implemented as playback rate, so it time-stretches the song
  //                track only, drifting further from the overdub every second
  //   looping    — audio is not rescheduled at the loop point, so the position
  //                math (which is monotonic) stops describing what's audible
  // These are silently reset rather than refused, so hitting Record always
  // just works — but they must be applied to the LIVE graph, not only the
  // store, or the audio keeps running at the old rate under a new anchor.
  const needsRestart = state.speed !== 1 || state.pitchShift !== 0 || state.isLooping
  if (state.speed !== 1) state.setSpeed(1)
  if (state.pitchShift !== 0) state.setPitch(0)
  if (state.isLooping) state.setLooping(false)

  // Armed monitor holds the mic; release it so CaptureEngine can take over.
  stopArmedMonitor(trackKey)

  // Race fix (verified in headless test): flag flips synchronously BEFORE the
  // await, so a fast Play click can't double-schedule.
  const resumePos = state.playheadPos * (state.songDuration || 60)
  if (!state.isPlaying || state.isPaused || needsRestart) {
    // Always reschedule from a known position rather than resuming a paused
    // graph: a seek made while paused leaves playStartTime and playStartOffset
    // describing different moments, and resuming would record against that
    // mismatched pair.
    stopAllAudio()
    useStore.getState().setPlaying(true)
    useStore.getState().setPaused(false)
    await playAllTracks(songId, resumePos)
  }

  try {
    capture = new CaptureEngine(ctx)
    captureTrackKey = trackKey
    useStore.getState().setRecording(trackKey, true)
    await capture.start()
    // ANCHOR the transport NOW. Placement math at stop uses this snapshot, so
    // a stop/seek/reset that happens mid-recording can never shift the take.
    // The latency compensation is snapshotted too — swapping output device or
    // recalibrating mid-take must not retroactively move the audio.
    const s2 = useStore.getState()
    captureAnchor = {
      playStartTime: s2.playStartTime,
      playStartOffset: s2.playStartOffset,
      speed: s2.speed,
      compensation: getPlacementCompensation(ctx),
    }
  } catch (e) {
    console.warn('Mic error:', e)
    alert('Could not start recording: ' + (e?.message || 'microphone unavailable') + '\nCheck mic permission and your selected input device (I/O panel).')
    useStore.getState().setRecording(trackKey, false)
    capture = null
    captureTrackKey = null
    captureAnchor = null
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

  // SAMPLE-ACCURATE PLACEMENT using the snapshot taken when recording STARTED
  // (never the live transport — pressing Stop / seeking / switching views
  // between takes used to corrupt the position and dump takes at 0:00).
  const anchor = captureAnchor || { playStartTime: state.playStartTime, playStartOffset: state.playStartOffset, speed: state.speed }
  captureAnchor = null
  let songPosOfFirstSample = anchor.playStartOffset + (firstSampleCtxTime - anchor.playStartTime) * anchor.speed
  if (firstSampleCtxTime < anchor.playStartTime - 0.25) {
    // Context clock mismatch (e.g. engine was reset mid-flow) — fall back to
    // "the take began where playback began" rather than clamping to 0:00.
    console.warn('[rec] first-sample time precedes transport anchor — using play-start fallback')
    songPosOfFirstSample = anchor.playStartOffset
  }
  // Compensation is a WALL-CLOCK delay, so converting it to song-time means
  // scaling by playback speed (recording forces 1x, but keep it correct).
  const comp = (anchor.compensation ?? getPlacementCompensation(getCtx())) * anchor.speed
  const idealStart = songPosOfFirstSample - comp

  // If compensation pushes the take before 0:00, clamping the start would
  // shove the CONTENT later by that amount and undo the compensation. Trim the
  // leading samples instead, so what remains still lands where it was sung.
  let clipStart = idealStart
  let trimOffset = 0
  if (idealStart < 0) {
    trimOffset = Math.min(-idealStart, Math.max(0, audioBuffer.duration - 0.01))
    clipStart = 0
  }
  console.log(
    `[rec] take placed at ${clipStart.toFixed(3)}s ` +
    `(play began ${anchor.playStartOffset.toFixed(3)}s, raw first-sample pos ${songPosOfFirstSample.toFixed(3)}s, ` +
    `latency comp -${comp.toFixed(3)}s, calibrated=${isLatencyCalibrated()})`
  )

  const store = useStore.getState()
  const existing = store.getSongAudio(songId).tracks[trackKey]?.clips || []

  const clip = createClip({
    trackId: trackKey,
    startTime: clipStart,
    duration: Math.max(0.01, audioBuffer.duration - trimOffset),
    audioBuffer,
    filePath: null,
    peaks: generatePeaks(audioBuffer),
    takeNumber: nextTakeNumber(existing),
    active: true,
  })
  clip.offset = trimOffset // playback skips this much of the buffer's head

  const clipEnd = clip.startTime + clip.duration

  // NON-DESTRUCTIVE COMPING: re-recording a section no longer deletes the
  // previous attempt. Overlapping takes are kept and simply deactivated, so
  // the newest is what you hear while every earlier take stays available to
  // audition and switch back to. Nothing a singer performed is ever thrown
  // away without them asking.
  const merged = existing
    .map(c => {
      const overlaps = !(c.startTime + c.duration <= clip.startTime || c.startTime >= clipEnd)
      return overlaps && c.active !== false ? { ...c, active: false } : c
    })
    .concat(clip)
    .sort((a, b) => a.startTime - b.startTime)

  store.setTrackClips(songId, trackKey, merged)
  generateWaveData(songId, trackKey)

  // LOCAL-FIRST: the take stays on this device (and survives restarts via
  // IndexedDB). Nothing goes online until the user presses Save.
  store.setSongUnsaved(songId, true)
  ;(async () => {
    try {
      const wavBlob = audioBufferToWav(audioBuffer)
      await putPendingClip({
        id: clip.id, songId, trackKey, blob: wavBlob,
        startTime: clip.startTime, duration: clip.duration, createdAt: Date.now(),
        takeNumber: clip.takeNumber, active: true,
      })
    } catch (persistErr) {
      console.warn('Local persist failed (take still in memory):', persistErr)
    }
  })()
}

// ── Comping controls ──
// Makes one take the active one for its region: every other take that
// overlaps it on the same track steps aside. Nothing is deleted.
export function setActiveTake(songId, trackKey, clipId) {
  const store = useStore.getState()
  const clips = store.getSongAudio(songId).tracks[trackKey]?.clips || []
  const target = clips.find(c => c.id === clipId)
  if (!target) return
  const tEnd = target.startTime + target.duration

  const next = clips.map(c => {
    if (c.id === clipId) return { ...c, active: true }
    const overlaps = !(c.startTime + c.duration <= target.startTime || c.startTime >= tEnd)
    return overlaps ? { ...c, active: false } : c
  })
  store.setTrackClips(songId, trackKey, next)
  generateWaveData(songId, trackKey)
  store.setSongUnsaved(songId, true)

  // Mirror the choice into on-device storage so it survives a restart. Local
  // takes live entirely in IndexedDB until the user presses Save.
  for (const c of next) {
    if (String(c.id).startsWith('local-')) {
      updatePendingClipMeta(c.id, { active: c.active !== false }).catch(() => {})
    }
  }
}

// Every take covering a point in time on a track, for the comping UI.
export function getTakeStack(songId, trackKey, atTime) {
  const clips = useStore.getState().getSongAudio(songId).tracks[trackKey]?.clips || []
  return clips
    .filter(c => atTime >= c.startTime && atTime < c.startTime + c.duration)
    .sort((a, b) => (a.takeNumber || 1) - (b.takeNumber || 1))
}

// Cloud clips replaced/deleted while working locally — actually removed from
// the cloud only when the user saves.
// Cloud clips the user removed or replaced, deleted from the cloud on Save. Kept
// on the device so a reload before Save neither forgets them nor plays them.
const DELETE_QUEUE_KEY = 'hmd_cloud_delete_queue'
const cloudDeleteQueue = (() => {   // { songId: [{ clipId, filePath, trackKey }] }
  try { return JSON.parse(localStorage.getItem(DELETE_QUEUE_KEY) || '{}') || {} } catch { return {} }
})()
function saveDeleteQueue() {
  try { localStorage.setItem(DELETE_QUEUE_KEY, JSON.stringify(cloudDeleteQueue)) } catch { /* private mode: memory only */ }
}
export function queuedCloudDeletes(songId) { return cloudDeleteQueue[songId] || [] }
export function markClipForCloudDelete(songId, clipId, filePath, trackKey) {
  ;(cloudDeleteQueue[songId] = cloudDeleteQueue[songId] || []).push({ clipId, filePath, trackKey })
  saveDeleteQueue()
  useStore.getState().setSongUnsaved(songId, true)
}
// Persist a locally created clip (recording, upload, split, processed…) so it
// survives restarts. Uploaded to the cloud only on Save.
export function persistLocalClip(songId, trackKey, clip, blob) {
  useStore.getState().setSongUnsaved(songId, true)
  return putPendingClip({
    id: clip.id, songId, trackKey, blob,
    startTime: clip.startTime, duration: clip.duration, createdAt: Date.now(),
    takeNumber: clip.takeNumber ?? 1, active: clip.active !== false, offset: clip.offset || 0,
  }).catch(e => console.warn('Local persist failed:', e))
}
export function updateLocalClipMeta(clipId, updates) { return updatePendingClipMeta(clipId, updates) }
export function removeLocalClip(clipId) { return deletePendingClip(clipId) }

// Encodes exactly the audible part of a clip (respecting trim offset) so the
// uploaded file is self-contained and reloads identically on any device.
function clipSliceToWav(clip) {
  const buf = clip.audioBuffer
  const sr = buf.sampleRate
  const from = Math.max(0, Math.floor((clip.offset || 0) * sr))
  const len = Math.min(buf.length - from, Math.ceil(clip.duration * sr))
  if (from === 0 && Math.abs(len - buf.length) < 2) return audioBufferToWav(buf)
  const slice = new OfflineAudioContext(buf.numberOfChannels, Math.max(1, len), sr)
  const tmp = slice.createBuffer(buf.numberOfChannels, Math.max(1, len), sr)
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    tmp.getChannelData(ch).set(buf.getChannelData(ch).subarray(from, from + len))
  }
  return audioBufferToWav(tmp)
}

// ════════════════ SAVE TO CLOUD (explicit) ════════════════
// Uploads every unsaved local clip for a song and applies queued deletions.
// This is the ONLY place local work goes online.
export async function saveSongToCloud(songId) {
  const store = useStore.getState()
  if (!songId) return { error: 'No song' }
  store.setSongSyncing(songId, true)

  let uploaded = 0, failed = 0
  const failedTracks = new Set()
  const errors = []
  try {
    const tracks = store.getSongAudio(songId).tracks
    for (const [trackKey, track] of Object.entries(tracks)) {
      for (const clip of (track.clips || [])) {
        if (!String(clip.id).startsWith('local-')) continue
        try {
          // If the original file is intact and the clip wasn't trimmed, upload
          // it as-is (keeps MP3s small). Otherwise encode the edited slice.
          const rec = await getPendingClip(clip.id)
          const unedited = rec && (clip.offset || 0) === 0 && Math.abs(clip.duration - rec.duration) < 0.05
          let file
          if (unedited) {
            file = rec.blob instanceof File ? rec.blob : new File([rec.blob], `${trackKey}-take.wav`, { type: rec.blob.type || 'audio/wav' })
          } else {
            file = new File([clipSliceToWav(clip)], `${trackKey}-take.wav`, { type: 'audio/wav' })
          }
          const row = await uploadClipToStorage(
            songId, trackKey, file, clip.startTime, clip.duration,
            clip.peaks || ensureClipPeaks(clip),
            { takeNumber: clip.takeNumber, active: clip.active, offset: clip.offset, edits: editColumns(clip) }
          )
          if (!row) { failed++; failedTracks.add(trackKey); continue }
          const latest = useStore.getState().getSongAudio(songId).tracks[trackKey]
          useStore.getState().setTrackClips(songId, trackKey,
            latest.clips.map(c => c.id === clip.id ? { ...c, id: row.id, filePath: row.file_path } : c))
          putCachedFile(row.file_path, file) // future loads come from device cache
          await deletePendingClip(clip.id)
          uploaded++
        } catch (e) { console.warn('Upload failed for clip', clip.id, e); failed++; failedTracks.add(trackKey); errors.push(e.message) }
      }
    }

    // Push comping decisions for takes that are ALREADY in the cloud. Choosing
    // a different take doesn't re-upload any audio — only the flag saying which
    // one the team should hear — so this has to be synced separately from the
    // upload pass above.
    let takesColumnsMissing = false
    for (const [trackKey, track] of Object.entries(store.getSongAudio(songId).tracks)) {
      for (const clip of (track.clips || [])) {
        if (String(clip.id).startsWith('local-') || takesColumnsMissing) continue
        try {
          const { error: metaErr } = await supabase.from('audio_clips')
            .update({ is_active: clip.active !== false, take_number: clip.takeNumber ?? 1 })
            .eq('id', clip.id)
          // Keep edits in step too; ignore if migration 007 hasn't been run.
          await supabase.from('audio_clips').update(editColumns(clip)).eq('id', clip.id).then(() => {}, () => {})
          // Old schema: stop trying rather than erroring once per clip. The
          // audio is already saved; only shared comping is unavailable.
          if (metaErr && /take_number|is_active|schema cache/i.test(metaErr.message || '')) {
            takesColumnsMissing = true
          }
        } catch (e) { console.warn('Take metadata sync failed for', clip.id, e) }
      }
    }
    if (takesColumnsMissing) {
      console.warn('Takes columns missing — comping is device-local until supabase/recording-takes.sql is run.')
    }

    // Apply queued cloud deletions (takes that were replaced locally)
    // A lane whose replacement failed to upload keeps its old part in the cloud.
    const dq = cloudDeleteQueue[songId] || []
    const keep = []
    for (const item of dq) {
      if (item.trackKey && failedTracks.has(item.trackKey)) { keep.push(item); continue }
      try {
        await deleteClipFromStorage(item.clipId, item.filePath)
        if (item.filePath) deleteCachedFile(item.filePath)
      } catch (e) { console.warn('Cloud delete failed', item.clipId, e); keep.push(item) }
    }
    if (keep.length) cloudDeleteQueue[songId] = keep
    else delete cloudDeleteQueue[songId]
    saveDeleteQueue()

    if (failed === 0) store.setSongUnsaved(songId, false)
    return { uploaded, failed, error: errors[0] || null }
  } finally {
    store.setSongSyncing(songId, false)
  }
}

// True while any track of the song still has local-only (unsaved) clips.
export function songHasLocalClips(songId) {
  const tracks = useStore.getState().getSongAudio(songId).tracks
  return Object.values(tracks).some(t => (t.clips || []).some(c => !String(c.id).startsWith('local-') ? false : true))
    || (cloudDeleteQueue[songId] || []).length > 0
}

export function toggleRecording(songId, trackKey) {
  const state = useStore.getState()
  if (!canRecordHere && !state.recording[trackKey]) return   // the website takes uploads, not recordings
  if (state.recording[trackKey]) stopRecording(trackKey)
  else startRecording(songId, trackKey)
}

// ════════════════ SYNC CALIBRATION ════════════════
// Fully automatic acoustic loopback: the app emits test tones, the mic hears
// them come back through the speaker, and the delay between the two IS this
// machine's round-trip latency. No clapping, no human reaction time.
//
// The user only has to make the loop physically possible: sound must be able
// to travel from the output to the mic (speakers up, or a headphone earcup
// held against the mic).
export async function runSyncCalibration(opts = {}) {
  const ctx = getCtx()
  if (ctx.state !== 'running') await ctx.resume()

  // Never calibrate over live playback — the song would be detected as the
  // "test tone" and the measurement would be nonsense.
  if (useStore.getState().isPlaying) stopAllAudio()

  if (capture) return { error: 'Stop the current recording before calibrating.' }

  let cal = null
  try {
    cal = new CaptureEngine(ctx)
    await cal.start()
  } catch (e) {
    return { error: 'Could not open the microphone: ' + (e?.message || 'unavailable') }
  }

  try {
    const res = await measureRoundTripLatency(ctx, cal, {
      pulses: opts.pulses ?? 6,
      micDistanceM: opts.micDistanceM ?? 0.3,
      onProgress: opts.onProgress,
    })
    if (res.error) return res

    useStore.getState().setRoundTripLatency(Number(res.roundTrip.toFixed(4)))
    // A fresh hardware measurement supersedes any old hand-dialled nudge.
    useStore.getState().setManualLatencyOffset(0)

    return {
      measuredMs: Math.round(res.roundTrip * 1000),
      spreadMs: res.spreadMs,
      detected: res.detected,
      total: res.total,
      confidence: res.confidence,
    }
  } catch (e) {
    console.error('Calibration failed:', e)
    return { error: 'Calibration failed: ' + (e?.message || 'unknown error') }
  } finally {
    // measureRoundTripLatency already stops the capture on the happy path;
    // this guards the error paths so the mic is never left open.
    try { if (cal?.isCapturing) await cal.stop() } catch (e) {}
  }
}

// ════════════════ CLIP EDITING ════════════════
// Deletes are local-first: local clips vanish immediately; cloud clips are
// removed from this device now and from the cloud when the user saves.
export async function deleteTrackRecording(songId, trackKey) {
  const store = useStore.getState()
  const clips = store.getSongAudio(songId).tracks[trackKey]?.clips || []
  for (const c of clips) {
    if (String(c.id).startsWith('local-')) await deletePendingClip(c.id)
    else markClipForCloudDelete(songId, c.id, c.filePath, trackKey)
  }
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
  if (String(clipObj.id).startsWith('local-')) await deletePendingClip(clipObj.id)
  else markClipForCloudDelete(songId, clipObj.id, clipObj.filePath, trackKey)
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

// DAW-quality waveform: a smooth mirrored envelope (outer body) with a
// brighter inner core, drawn per-pixel from high-res peak data — no gaps, no
// blocky bars. The played portion renders at full strength; the rest is dim.
function traceEnvelope(ctx2, d, W, H, scale) {
  const cx = H / 2
  const n = d.length
  ctx2.beginPath()
  ctx2.moveTo(0, cx)
  for (let x = 0; x <= W; x++) {
    const idx = Math.min(n - 1, Math.round((x / W) * (n - 1)))
    const amp = d[idx] > 0 ? Math.max(1, d[idx] * (H / 2) * 0.9 * scale) : 0.5
    ctx2.lineTo(x, cx - amp)
  }
  for (let x = W; x >= 0; x--) {
    const idx = Math.min(n - 1, Math.round((x / W) * (n - 1)))
    const amp = d[idx] > 0 ? Math.max(1, d[idx] * (H / 2) * 0.9 * scale) : 0.5
    ctx2.lineTo(x, cx + amp)
  }
  ctx2.closePath()
}

function drawWaveBars(ctx2, d, W, H, color, playFrac, active) {
  const cx = H / 2
  const px = Math.max(0, Math.min(W, playFrac * W))

  // Two horizontal regions: played (bright) / not yet played (dim)
  const regions = [
    [0, px, active ? 0.55 : 0.45, active ? 1 : 0.9],
    [px, W, 0.16, 0.34],
  ]
  for (const [x0, x1, bodyAlpha, coreAlpha] of regions) {
    if (x1 - x0 < 0.5) continue
    ctx2.save()
    ctx2.beginPath(); ctx2.rect(x0, 0, x1 - x0, H); ctx2.clip()
    ctx2.fillStyle = color
    ctx2.globalAlpha = bodyAlpha
    traceEnvelope(ctx2, d, W, H, 1)      // full envelope body
    ctx2.fill()
    ctx2.globalAlpha = coreAlpha
    traceEnvelope(ctx2, d, W, H, 0.52)   // brighter inner core
    ctx2.fill()
    ctx2.restore()
  }

  // subtle center reference line (in the wave colour, so it reads on light and dark)
  ctx2.globalAlpha = 0.18
  ctx2.fillStyle = color
  ctx2.fillRect(0, cx - 0.25, W, 0.5)
  ctx2.globalAlpha = 1
}

// Canvas colours follow the page theme (warm white pages, dark studio editor):
// read the CSS custom properties in effect on the canvas element itself.
function canvasTheme(el) {
  const cs = getComputedStyle(el)
  const v = (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback
  const dark = !!el.closest?.('.theme-dark')
  return {
    bg: v('--well-bg', '#08090f'),
    muted: v('--muted', '#6b7694'),
    rule: v('--border-strong', 'rgba(42,48,80,0.8)'),
    ink: dark ? 'rgba(255,255,255,0.95)' : v('--text', '#202724'),
    glow: dark ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0)',
    accent: v('--accent', '#7c6af7'),
    song: v('--song', '#10b981'),
  }
}

function drawPlayhead(ctx2, x, H, withCap, th) {
  ctx2.save()
  ctx2.shadowColor = th ? th.glow : 'rgba(255,255,255,0.7)'
  ctx2.shadowBlur = 6
  ctx2.strokeStyle = th ? th.ink : 'rgba(255,255,255,0.95)'
  ctx2.lineWidth = 1.5
  ctx2.beginPath(); ctx2.moveTo(x, 0); ctx2.lineTo(x, H); ctx2.stroke()
  ctx2.restore()
  if (withCap) {
    ctx2.fillStyle = th ? th.ink : 'rgba(255,255,255,0.95)'
    ctx2.beginPath(); ctx2.moveTo(x - 5, 0); ctx2.lineTo(x + 5, 0); ctx2.lineTo(x, 7); ctx2.closePath(); ctx2.fill()
  }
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
  const th = canvasTheme(canvasEl)
  ctx2.fillStyle = th.bg; ctx2.fillRect(0, 0, W, H)
  if (!d || !track) return

  const active = state.isPlaying && !state.isPaused && !track.muted
  drawWaveBars(ctx2, d, W, H, track.color, state.playheadPos, active)
  const pos = state.playheadPos
  if (pos > 0 || state.isPlaying) drawPlayhead(ctx2, pos * W, H, false, th)
}

// Draws any single track's waveform on a canvas, synced to the shared
// playhead — used both for the main song timeline and the compact per-part
// strips in Choir Mode.
export function drawTrackTimeline(canvasEl, songId, trackKey, color, opts = {}) {
  if (!canvasEl) return
  const state = useStore.getState()
  const songAudio = state.getSongAudio(songId)
  const W = canvasEl.offsetWidth, H = canvasEl.offsetHeight
  if (!W || !H) return
  canvasEl.width = W; canvasEl.height = H
  const ctx2 = canvasEl.getContext('2d')
  const dur = state.songDuration || 60
  const d = songAudio.waveData[trackKey]
  const th = canvasTheme(canvasEl)
  ctx2.fillStyle = opts.bg || th.bg; ctx2.fillRect(0, 0, W, H)

  if (d) {
    drawWaveBars(ctx2, d, W, H, color, state.playheadPos, state.isPlaying && !state.isPaused)
  } else if (opts.emptyLabel !== false) {
    ctx2.fillStyle = th.muted; ctx2.font = '11px system-ui'; ctx2.textAlign = 'center'
    ctx2.fillText(opts.emptyLabel || 'Upload song to activate timeline', W / 2, H / 2 + 4)
  }

  if (state.isLooping) {
    const sx = state.loopStart * W, ex = state.loopEnd * W
    ctx2.globalAlpha = 0.14; ctx2.fillStyle = th.accent; ctx2.fillRect(sx, 0, ex - sx, H)
    ctx2.globalAlpha = 0.7; ctx2.fillRect(sx, 0, ex - sx, 2); ctx2.fillRect(sx, H - 2, ex - sx, 2)
    ctx2.globalAlpha = 1
  }

  if (opts.ruler !== false) {
    const ti = dur > 120 ? 30 : dur > 60 ? 15 : dur > 30 ? 10 : 5
    ctx2.strokeStyle = th.rule; ctx2.lineWidth = 1
    ctx2.fillStyle = th.muted; ctx2.font = '9px monospace'; ctx2.textAlign = 'center'
    for (let t = 0; t <= dur; t += ti) {
      const x = Math.round((t / dur) * W)
      ctx2.beginPath(); ctx2.moveTo(x, H - 8); ctx2.lineTo(x, H); ctx2.stroke()
      if (t > 0 && t < dur) {
        const m = Math.floor(t / 60), s = Math.floor(t % 60)
        ctx2.fillText(`${m}:${String(s).padStart(2, '0')}`, x, H - 10)
      }
    }
  }

  const px = state.playheadPos * W
  if (px > 0 || state.isPlaying) drawPlayhead(ctx2, px, H, true, th)
}

export function drawMainTimeline(canvasEl, songId) {
  if (!canvasEl) return
  drawTrackTimeline(canvasEl, songId, 'song', canvasTheme(canvasEl).song)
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
  const th = canvasTheme(canvasEl)
  ctx2.fillStyle = th.bg; ctx2.fillRect(0, 0, W, H)
  const cx = H / 2
  const dur = state.songDuration || 60
  const visibleStart = zoomStart * dur
  const visibleEnd = zoomEnd * dur
  const visibleDur = Math.max(0.01, visibleEnd - visibleStart)

  if (!track.clips || track.clips.length === 0) {
    ctx2.fillStyle = th.muted; ctx2.font = '12px system-ui'; ctx2.textAlign = 'center'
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
      ctx2.strokeStyle = th.ink; ctx2.lineWidth = 2
      ctx2.beginPath(); ctx2.moveTo(px, 0); ctx2.lineTo(px, H); ctx2.stroke()
    }
  }
}
