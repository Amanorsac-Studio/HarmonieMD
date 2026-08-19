// LatencyCalibrator — measures this machine's TRUE round-trip audio latency.
//
// WHY: overdub sync is arithmetic, and the arithmetic needs two numbers we
// cannot get reliably from the browser:
//   L_out — how long after the graph renders a sample it is actually audible
//   L_in  — how long after sound hits the mic the sample appears in the graph
// `AudioContext.outputLatency` is frequently wrong (or 0) on Windows/WASAPI,
// and there is NO API at all for input latency. Guessing them is why takes
// land out of sync.
//
// METHOD (industry standard — Reaper/Logic/Pro Tools all do this):
// emit a sharp impulse, let it travel speaker -> air -> mic, and detect when
// it comes back. The measured delay IS L_out + L_in + a millisecond or two of
// acoustic flight. No human in the loop, so no reaction-time error.
//
// Deliberately NOT the old approach of asking the user to clap along with a
// click: humans tapping to a beat exhibit "negative mean asynchrony" — they
// anticipate and land systematically EARLY, typically by 20-80ms, with high
// variance. That error is larger than the latency being measured.

const SPEED_OF_SOUND = 343 // m/s — ~3ms per metre of speaker-to-mic distance

// A sharp, broadband-ish burst: instant attack (for an unambiguous onset)
// and a fast decay. 2kHz sits where laptop speakers and mics are most
// sensitive, so it survives cheap hardware.
function scheduleImpulse(ctx, at, dest) {
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.value = 2000
  // Instant attack — no ramp up, so the onset is a true step edge.
  g.gain.setValueAtTime(0.0001, at)
  g.gain.setValueAtTime(0.9, at)
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.035)
  osc.connect(g); g.connect(dest)
  osc.start(at); osc.stop(at + 0.05)
}

// Short-time energy envelope (RMS over a small hop) — far more robust for
// onset detection than raw sample amplitude, which is phase-dependent and
// noisy once the signal has been through a speaker and a mic.
function energyEnvelope(data, hop) {
  const n = Math.floor(data.length / hop)
  const env = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let sum = 0
    const start = i * hop
    for (let j = 0; j < hop; j++) {
      const v = data[start + j]
      sum += v * v
    }
    env[i] = Math.sqrt(sum / hop)
  }
  return env
}

// Finds the onset of the loudest event inside [from,to) of the envelope.
// Two-stage: locate the peak, then walk BACK to where energy first rises
// meaningfully above the local noise floor. Anchoring on the peak alone
// would bias late by the attack time of the speaker.
function detectOnset(env, from, to, noiseFloor) {
  let peakIdx = -1, peakVal = 0
  for (let i = from; i < to; i++) {
    if (env[i] > peakVal) { peakVal = env[i]; peakIdx = i }
  }
  if (peakIdx < 0) return { idx: -1, snr: 0 }

  const snr = noiseFloor > 0 ? peakVal / noiseFloor : (peakVal > 0.01 ? 999 : 0)
  // Require the event to clearly stand out from the room, otherwise we are
  // just detecting noise and a "measurement" would be a fabrication.
  if (snr < 4 || peakVal < 0.008) return { idx: -1, snr }

  // Walk back to the first crossing of 20% of the peak — that is the true
  // leading edge of the burst.
  const thresh = Math.max(noiseFloor * 2.5, peakVal * 0.2)
  let onset = peakIdx
  while (onset > from && env[onset - 1] > thresh) onset--
  return { idx: onset, snr }
}

/**
 * Pure analysis half of the calibration — given a recording and the times the
 * test tones were emitted, work out the round-trip delay. Kept free of any
 * audio-graph dependency so it can be tested against synthetic signals with a
 * known answer.
 */
export function analyzeLoopback({ data, sampleRate, firstSampleCtxTime, scheduledTimes, micDistanceM = 0.3 }) {
  const sr = sampleRate
  const hop = 32                     // ~0.7ms resolution at 44.1kHz
  const env = energyEnvelope(data, hop)
  const envRate = sr / hop

  // Noise floor from the lead-in, BEFORE the first pulse could possibly
  // arrive (even with a pathological 400ms of latency).
  const quietEnd = Math.max(1, Math.floor((scheduledTimes[0] - firstSampleCtxTime) * envRate))
  let noiseSum = 0, noiseN = 0
  for (let i = 0; i < Math.min(quietEnd, env.length); i++) { noiseSum += env[i]; noiseN++ }
  const noiseFloor = noiseN > 0 ? noiseSum / noiseN : 0

  // Search window per pulse: from the moment it was emitted (latency can
  // never be negative) out to +450ms, capped before the next pulse lands.
  const measured = []
  for (const t of scheduledTimes) {
    const emitIdx = Math.floor((t - firstSampleCtxTime) * envRate)
    const from = Math.max(0, emitIdx)
    const to = Math.min(env.length, emitIdx + Math.floor(0.45 * envRate))
    if (from >= to) continue
    const { idx } = detectOnset(env, from, to, noiseFloor)
    if (idx < 0) continue
    const arrivalCtxTime = firstSampleCtxTime + (idx * hop) / sr
    const delay = arrivalCtxTime - t
    if (delay > 0.001 && delay < 0.45) measured.push(delay)
  }

  if (measured.length < 3) {
    return {
      error: `Only ${measured.length} of ${scheduledTimes.length} test tones were detected. Turn the volume up, move the microphone closer to the speaker (or hold a headphone earcup against it), and reduce background noise.`,
    }
  }

  measured.sort((a, b) => a - b)
  const median = measured[Math.floor(measured.length / 2)]

  // Reject readings far from the median before averaging — one bad detection
  // (a door slam, a cough) should not skew the result.
  const inliers = measured.filter(d => Math.abs(d - median) < 0.030)
  if (inliers.length < 3) {
    return { error: 'Measurements were inconsistent (background noise?). Try again somewhere quieter.' }
  }
  const mean = inliers.reduce((a, b) => a + b, 0) / inliers.length
  const spread = Math.max(...inliers) - Math.min(...inliers)

  // Subtract the time the sound spent travelling through the air — that is
  // real delay in the measurement but NOT part of the electrical round trip
  // we need to compensate for.
  const flight = micDistanceM / SPEED_OF_SOUND
  const roundTrip = Math.max(0, mean - flight)

  const confidence = spread < 0.006 ? 'excellent' : spread < 0.015 ? 'good' : 'fair'

  return {
    roundTrip,
    spreadMs: Math.round(spread * 1000),
    detected: inliers.length,
    total: scheduledTimes.length,
    confidence,
  }
}

/**
 * Measures round-trip latency.
 * @param {AudioContext} ctx
 * @param {object} capture  a STARTED CaptureEngine instance
 * @param {object} opts     { pulses, spacing, micDistanceM, onProgress }
 * @returns {Promise<{roundTrip:number, spreadMs:number, detected:number, confidence:string} | {error:string}>}
 */
export async function measureRoundTripLatency(ctx, capture, opts = {}) {
  const pulses = opts.pulses ?? 6
  const spacing = opts.spacing ?? 0.65
  const micDistanceM = opts.micDistanceM ?? 0.3
  const onProgress = opts.onProgress || (() => {})

  // Let the mic stream settle — the first blocks after getUserMedia are
  // often garbage or silence while the device ramps up.
  const leadIn = 0.7
  const startAt = ctx.currentTime + leadIn

  const scheduled = []
  for (let i = 0; i < pulses; i++) {
    const t = startAt + i * spacing
    scheduled.push(t)
    scheduleImpulse(ctx, t, ctx.destination)
  }

  const totalMs = (leadIn + pulses * spacing + 0.6) * 1000
  const tickEvery = 120
  for (let elapsed = 0; elapsed < totalMs; elapsed += tickEvery) {
    await new Promise(r => setTimeout(r, tickEvery))
    onProgress(Math.min(1, elapsed / totalMs))
  }

  const result = await capture.stop()
  if (!result) return { error: 'No audio was captured. Check microphone permission and your selected input device.' }

  const { audioBuffer, firstSampleCtxTime } = result
  return analyzeLoopback({
    data: audioBuffer.getChannelData(0),
    sampleRate: audioBuffer.sampleRate,
    firstSampleCtxTime,
    scheduledTimes: scheduled,
    micDistanceM,
  })
}
