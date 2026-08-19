// ClickTrack — metronome scheduled on the same AudioContext clock as playback,
// so clicks stay locked to the transport at any speed.

import { getCtx } from './index.js'
import { useStore } from '../store/useStore'

let timer = null
let scheduledUpTo = 0
let clickGain = null

export function startClick(bpm) {
  stopClick()
  if (!bpm || bpm <= 0) return
  const ctx = getCtx()
  clickGain = ctx.createGain()
  clickGain.gain.value = 0.5
  clickGain.connect(ctx.destination)

  const beatLen = 60 / bpm
  scheduledUpTo = ctx.currentTime

  timer = setInterval(() => {
    const state = useStore.getState()
    if (!state.isPlaying || state.isPaused) return
    const ctxNow = ctx.currentTime
    const horizon = ctxNow + 0.35

    while (scheduledUpTo < horizon) {
      // Song position at candidate ctx time
      const songPos = state.playStartOffset + (Math.max(scheduledUpTo, ctxNow) - state.playStartTime) * state.speed
      // Next beat at or after songPos
      const nextBeatPos = Math.ceil(songPos / beatLen - 1e-6) * beatLen
      const beatCtxTime = state.playStartTime + (nextBeatPos - state.playStartOffset) / state.speed
      if (beatCtxTime > horizon) break
      if (beatCtxTime >= ctxNow - 0.01) {
        const isBarStart = Math.round(nextBeatPos / beatLen) % 4 === 0
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.frequency.value = isBarStart ? 1200 : 800
        g.gain.setValueAtTime(isBarStart ? 0.5 : 0.32, beatCtxTime)
        g.gain.exponentialRampToValueAtTime(0.001, beatCtxTime + 0.05)
        osc.connect(g); g.connect(clickGain)
        osc.start(beatCtxTime); osc.stop(beatCtxTime + 0.06)
      }
      scheduledUpTo = beatCtxTime + beatLen * 0.5
    }
  }, 100)
}

export function stopClick() {
  clearInterval(timer)
  timer = null
  if (clickGain) { try { clickGain.disconnect() } catch (e) {} clickGain = null }
}
