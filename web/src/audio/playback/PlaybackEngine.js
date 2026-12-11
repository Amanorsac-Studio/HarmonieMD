// PlaybackEngine — loops through all tracks, then all clips, scheduling each
// clip with source.start() at its exact timeline position. Never plays
// whole-track buffers. Contains the proven fixes: teardown-before-schedule,
// reverb bus rebuild, defensive start() guards.

let liveNodes = {}       // { trackId: [{ source, gain, panner, clipId }] }
let reverbWetGain = null
let reverbBus = null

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

export function attachReverb(ctx, wetLevel) {
  const reverb = buildReverb(ctx)
  const wetGain = ctx.createGain()
  wetGain.gain.value = wetLevel
  reverb.output.connect(wetGain)
  wetGain.connect(ctx.destination)
  reverbWetGain = wetGain
  reverbBus = reverb
  return reverb
}

export function setReverbWet(val, ctx) {
  if (reverbWetGain) reverbWetGain.gain.setTargetAtTime(val, ctx.currentTime, 0.05)
}

export function teardownPlayback() {
  Object.values(liveNodes).forEach(list => list.forEach(n => {
    try { n.source.onended = null; n.source.stop() } catch (e) {}
  }))
  liveNodes = {}
  reverbWetGain = null
  reverbBus = null
}

// Schedules every clip on a track relevant from `fromPosition` onward.
// `t0` is the SHARED context time that `fromPosition` corresponds to. Every
// track must be given the same t0 — reading ctx.currentTime independently per
// clip let the render clock advance mid-loop, so different tracks ended up
// anchored a few milliseconds apart. It also has to match the value stored as
// playStartTime, since recording placement does arithmetic against it.
export function scheduleTrackClips(ctx, trackId, track, fromPosition, speed, pitchShift, panAngle, reverb, t0) {
  const anchor = t0 !== undefined ? t0 : ctx.currentTime
  const nodeList = []
  for (const clip of track.clips) {
    if (!clip.audioBuffer) continue
    // Comping: superseded takes stay in the project but are not heard.
    if (clip.active === false) continue
    const clipEnd = clip.startTime + clip.duration
    if (clipEnd <= fromPosition) continue

    const source = ctx.createBufferSource()
    source.buffer = clip.audioBuffer
    source.playbackRate.value = (track.isMainSong ? Math.pow(2, pitchShift / 12) : 1) * speed

    const gain = ctx.createGain()
    const baseVol = (track.muted || clip.muted) ? 0 : track.vol * (clip.gain ?? 1)
    const panner = ctx.createStereoPanner()
    panner.pan.value = (panAngle || 0) / 90

    // Three-band EQ from the part's Choir Mode knobs (dB, ±12).
    const eq = track.eq || {}
    const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 250; low.gain.value = eq.bass || 0
    const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 1000; mid.Q.value = 0.9; mid.gain.value = eq.mid || 0
    const high = ctx.createBiquadFilter(); high.type = 'highshelf'; high.frequency.value = 4000; high.gain.value = eq.treble || 0

    source.connect(low); low.connect(mid); mid.connect(high); high.connect(gain)
    gain.connect(panner); panner.connect(ctx.destination)
    if (!track.isMainSong && reverb) {
      const send = ctx.createGain(); send.gain.value = 0.8
      gain.connect(send); send.connect(reverb.input)
    }

    // Fade in/out envelope (seconds). Applied relative to when this clip
    // actually begins sounding, accounting for playback that starts mid-clip.
    const fadeIn = clip.fade_in || 0
    const fadeOut = clip.fade_out || 0
    try {
      let when, into
      if (clip.startTime >= fromPosition) {
        const delay = (clip.startTime - fromPosition) / speed
        when = anchor + delay
        into = clip.offset || 0
        source.start(when, into)
      } else {
        into = Math.max(0, Math.min(fromPosition - clip.startTime, clip.duration - 0.01)) + (clip.offset || 0)
        when = anchor
        source.start(Math.max(anchor, ctx.currentTime), into)
      }

      // How far into the clip's own timeline we're beginning at:
      const playedFromLocal = (into - (clip.offset || 0))
      const remaining = clip.duration - playedFromLocal

      if (baseVol <= 0) {
        gain.gain.value = 0
      } else if (fadeIn > 0 && playedFromLocal < fadeIn) {
        // Still within the fade-in region
        const startLevel = baseVol * (playedFromLocal / fadeIn)
        gain.gain.setValueAtTime(Math.max(0.0001, startLevel), when)
        gain.gain.linearRampToValueAtTime(baseVol, when + (fadeIn - playedFromLocal) / speed)
      } else {
        gain.gain.setValueAtTime(baseVol, when)
      }

      // Fade out at the tail
      if (baseVol > 0 && fadeOut > 0 && remaining > 0) {
        const fadeOutStartLocal = clip.duration - fadeOut
        if (playedFromLocal < clip.duration) {
          const secsUntilFadeOut = Math.max(0, (fadeOutStartLocal - playedFromLocal) / speed)
          gain.gain.setValueAtTime(baseVol, when + secsUntilFadeOut)
          gain.gain.linearRampToValueAtTime(0.0001, when + remaining / speed)
        }
      }
    } catch (e) {
      console.warn('PlaybackEngine: skipped clip with invalid start', e)
      continue
    }
    nodeList.push({ source, gain, panner, eq: { bass: low, mid, treble: high }, clipId: clip.id, baseVol })
  }
  liveNodes[trackId] = nodeList
}

export function getAllLiveNodes() { return liveNodes }
export function setTrackVolumeLive(trackId, val, ctx) {
  ;(liveNodes[trackId] || []).forEach(n => n.gain.gain.setTargetAtTime(val, ctx.currentTime, 0.02))
}
export function setTrackPanLive(trackId, angle) {
  ;(liveNodes[trackId] || []).forEach(n => n.panner.pan.value = angle / 90)
}
export function setTrackMuteSoloLive(trackId, silenced, vol, ctx) {
  ;(liveNodes[trackId] || []).forEach(n => n.gain.gain.setTargetAtTime(silenced ? 0 : vol, ctx.currentTime, 0.02))
}
export function setTrackEqLive(trackId, band, db, ctx) {
  ;(liveNodes[trackId] || []).forEach(n => n.eq?.[band]?.gain.setTargetAtTime(db, ctx.currentTime, 0.02))
}
export function setPlaybackRateLive(trackId, rate, ctx) {
  ;(liveNodes[trackId] || []).forEach(n => n.source.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.02))
}
