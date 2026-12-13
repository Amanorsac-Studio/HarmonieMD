import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore'
import { doSeek, drawMainTimeline, setSpeedLive } from '../audio/engine'

function fmtTime(s) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60), ms = Math.floor((s % 1) * 10)
  return `${m}:${String(sec).padStart(2, '0')}.${ms}`
}

export default function Timeline({ songId }) {
  const canvasRef = useRef(null)
  const outerRef = useRef(null)
  const startMarkerRef = useRef(null)
  const endMarkerRef = useRef(null)
  // Speed is a practice extra: a small chip shows it, the slider opens on a tap.
  const [showSpeed, setShowSpeed] = useState(false)

  const {
    isPlaying, isPaused, isLooping, speed,
    loopStart, loopEnd, songDuration, playheadPos,
    setSpeed, setLoopStart, setLoopEnd,
    getSongAudio, recording,
  } = useStore()

  // Speed changes apply immediately, even mid-song: the engine re-anchors
  // the transport first so the playhead and any take placement stay exact.
  // Recording always runs at 1x, so the slider is locked while a take runs.
  const isRecording = Object.values(recording || {}).some(Boolean)
  function changeSpeed(v) {
    if (isRecording) return
    setSpeedLive(v)
    setSpeed(v)
  }

  const songAudio = getSongAudio(songId)
  const dur = songDuration || 60

  useEffect(() => {
    drawMainTimeline(canvasRef.current, songId)
  }, [playheadPos, isPlaying, isPaused, isLooping, loopStart, loopEnd, songAudio.waveData, songId])

  useEffect(() => {
    const outer = outerRef.current
    if (!outer) return
    const W = outer.offsetWidth
    if (startMarkerRef.current) startMarkerRef.current.style.left = (loopStart * W - 1) + 'px'
    if (endMarkerRef.current) endMarkerRef.current.style.left = (loopEnd * W - 1) + 'px'
  }, [loopStart, loopEnd, isLooping])

  function seek(e) {
    const outer = outerRef.current
    if (!outer) return
    const rect = outer.getBoundingClientRect()
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const seekTo = isLooping
      ? Math.max(loopStart * dur, Math.min(loopEnd * dur - 0.01, frac * dur))
      : Math.min(frac * dur, dur - 0.01)
    doSeek(songId, seekTo)
  }

  function startMarkerDrag(e, which) {
    e.preventDefault(); e.stopPropagation()
    const outer = outerRef.current
    function onMove(ev) {
      const rect = outer.getBoundingClientRect()
      const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width))
      if (which === 'start') setLoopStart(Math.min(frac, loopEnd - 0.02))
      else setLoopEnd(Math.max(frac, loopStart + 0.02))
    }
    // Pointer events: the same code drags with a mouse, a finger or a pen.
    function onUp() {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const spdStr = speed === 1 ? '1×' : speed.toFixed(2) + '×'

  return (
    <div className="timeline-block">
      {/* Time in the middle; practice speed folds into a small chip on the right */}
      <div className="tl-top">
        <span />
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 8 }}>
          <span style={{ fontSize: 22, fontFamily: 'monospace', fontWeight: 700, color: 'var(--text)' }}>
            {fmtTime(playheadPos * dur)}
          </span>
          <span style={{ fontSize: 14, color: 'var(--muted)' }}>/</span>
          <span style={{ fontSize: 16, fontFamily: 'monospace', color: 'var(--muted)' }}>
            {fmtTime(dur)}
          </span>
        </div>
        <button type="button" className={`speed-chip${speed !== 1 ? ' changed' : ''}${showSpeed ? ' open' : ''}`}
          onClick={() => setShowSpeed(v => !v)} aria-expanded={showSpeed} aria-label={`Practice speed ${spdStr}`}>
          {spdStr}
        </button>
      </div>

      {showSpeed && <>
        <div className="speed-row">
          <span className="speed-label">Speed</span>
          <input type="range" className="speed-slider" min="0.5" max="1.5" step="0.05" value={speed}
            disabled={isRecording} title={isRecording ? 'Speed is fixed at 1× while recording' : 'Practice speed'}
            onChange={e => changeSpeed(parseFloat(e.target.value))} />
          <span className="speed-val">{spdStr}</span>
        </div>
        <div className="speed-marks">
          {[0.5, 0.75, 1, 1.25, 1.5].map(v => (
            <span key={v} className={`speed-mark${Math.abs(speed - v) < 0.01 ? ' speed-mark-on' : ''}`}
              onClick={() => changeSpeed(v)}>{v === 1 ? '1×' : v.toFixed(2) + '×'}</span>
          ))}
        </div>
      </>}

      <div className="tl-outer" ref={outerRef} onClick={seek} style={{ cursor: 'pointer', marginTop: 8 }}>
        <canvas ref={canvasRef} style={{ width: '100%', height: 56, display: 'block', borderRadius: 7 }} />
        {songAudio.loading && !Object.keys(songAudio.waveData || {}).length && (
          <div className="tl-skel" role="status" aria-label="Loading the song">
            {Array.from({ length: 48 }, (_, i) => <i key={i} style={{ '--d': i, height: `${18 + Math.abs(Math.sin(i * 1.7)) * 60}%` }} />)}
          </div>
        )}
        {isLooping && <>
          <div ref={startMarkerRef} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 2, cursor: 'ew-resize', zIndex: 10, touchAction: 'none' }}
            onPointerDown={e => startMarkerDrag(e, 'start')} onClick={e => e.stopPropagation()}>
            <div aria-hidden="true" style={{ position: 'absolute', top: -6, bottom: -6, left: -14, width: 30 }} />
            <div style={{ position: 'absolute', top: 0, bottom: 0, width: 2, background: '#34d399' }} />
            <div style={{ position: 'absolute', top: 3, left: -5, width: 14, height: 14, borderRadius: 3, border: '1.5px solid #34d399', background: 'var(--bg)', color: '#34d399', fontSize: 8, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', userSelect: 'none' }}>S</div>
          </div>
          <div ref={endMarkerRef} style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: 2, cursor: 'ew-resize', zIndex: 10, touchAction: 'none' }}
            onPointerDown={e => startMarkerDrag(e, 'end')} onClick={e => e.stopPropagation()}>
            <div aria-hidden="true" style={{ position: 'absolute', top: -6, bottom: -6, left: -14, width: 30 }} />
            <div style={{ position: 'absolute', top: 0, bottom: 0, width: 2, background: '#f87171' }} />
            <div style={{ position: 'absolute', top: 3, left: -5, width: 14, height: 14, borderRadius: 3, border: '1.5px solid #f87171', background: 'var(--bg)', color: '#f87171', fontSize: 8, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', userSelect: 'none' }}>E</div>
          </div>
        </>}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 5, flexWrap: 'wrap', gap: 8 }}>
        {isLooping && <div className="tl-hint">Drag <span style={{ color: '#34d399', fontWeight: 600 }}>S</span> <span style={{ color: '#f87171', fontWeight: 600 }}>E</span> to set the loop</div>}
        {isLooping && (
          <div className="loop-times">
            <div className="ltf"><div className="ltdot" style={{ background: '#34d399' }} /><div className="ltlbl">Start</div><div className="ltval">{fmtTime(loopStart * dur)}</div></div>
            <div className="ltf"><div className="ltdot" style={{ background: '#f87171' }} /><div className="ltlbl">End</div><div className="ltval">{fmtTime(loopEnd * dur)}</div></div>
            <button className="loop-reset" onClick={() => { setLoopStart(0); setLoopEnd(1) }}>Reset</button>
          </div>
        )}
      </div>
    </div>
  )
}
