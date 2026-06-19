import { useEffect, useRef } from 'react'
import { useStore } from '../store/useStore'
import { hotAddTrack, drawTrackWaveform, toggleRecording, applyMuteSoloLive, setTrackVolLive, setPanLive, doSeek, getLiveAnalyser } from '../audio/engine'

export default function TrackRow({ songId, trackKey, canUpload, canRecord }) {
  const { isPlaying, isPaused, playheadPos, recording, updateSongTrack, setSongPanAngle, getSongAudio } = useStore()
  const songAudio = getSongAudio(songId)
  const track = songAudio.tracks[trackKey]
  const waveData = songAudio.waveData[trackKey]
  const angle = songAudio.panAngles[trackKey] || 0
  const canvasRef = useRef(null)
  const fileRef = useRef(null)
  const isRecording = recording[trackKey]

  useEffect(() => {
    if (track?.hasAudio && !isRecording) drawTrackWaveform(canvasRef.current, songId, trackKey)
  }, [playheadPos, isPlaying, isPaused, track?.muted, waveData, songId, isRecording])

  // Live recording waveform — DAW-style scrolling peak amplitude display
  useEffect(() => {
    if (!isRecording) return
    let raf
    const canvas = canvasRef.current
    if (!canvas) return

    // Rolling buffer of peak amplitudes — one entry per animation frame.
    // When full, old entries scroll off the left so the view always shows
    // the most recent WINDOW frames worth of audio, growing left-to-right.
    const peaks = []
    const WINDOW = 300  // ~5 seconds at 60fps

    function draw() {
      const live = getLiveAnalyser(trackKey)
      if (!live || !canvas) { raf = requestAnimationFrame(draw); return }
      const { analyser, dataArray } = live
      analyser.getByteTimeDomainData(dataArray)

      // Peak amplitude for this frame
      let peak = 0
      for (let i = 0; i < dataArray.length; i++) {
        const v = Math.abs((dataArray[i] - 128) / 128)
        if (v > peak) peak = v
      }
      peaks.push(peak)
      if (peaks.length > WINDOW) peaks.shift()

      const W = canvas.offsetWidth, H = canvas.offsetHeight
      if (W && H) {
        canvas.width = W; canvas.height = H
        const ctx2 = canvas.getContext('2d')
        ctx2.fillStyle = '#08090f'
        ctx2.fillRect(0, 0, W, H)
        const cx = H / 2
        const barW = Math.max(1, (W / WINDOW) - 0.5)
        for (let i = 0; i < peaks.length; i++) {
          const x = (W / WINDOW) * i
          const amp = peaks[i] * cx * 0.85
          ctx2.fillStyle = '#f87171'
          if (amp < 1) {
            ctx2.globalAlpha = 0.25
            ctx2.fillRect(x, cx - 0.5, barW, 1)
          } else {
            ctx2.globalAlpha = 0.9
            ctx2.fillRect(x, cx - amp, barW, amp * 2)
          }
        }
        ctx2.globalAlpha = 1
      }
      raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [isRecording, trackKey])

  async function handleFile(e) {
    const file = e.target.files[0]
    if (!file) return
    await hotAddTrack(songId, trackKey, file)
  }

  function handleMute() {
    updateSongTrack(songId, trackKey, { muted: !track.muted })
    setTimeout(() => applyMuteSoloLive(songId), 0)
  }
  function handleSolo() {
    updateSongTrack(songId, trackKey, { solo: !track.solo })
    setTimeout(() => applyMuteSoloLive(songId), 0)
  }
  function handleVol(e) {
    const v = parseFloat(e.target.value)
    updateSongTrack(songId, trackKey, { vol: v })
    setTrackVolLive(trackKey, v)
  }

  function seekFromWaveform(e) {
    if (!track?.hasAudio) { if (canUpload) fileRef.current?.click(); return }
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const { songDuration, isLooping, loopStart, loopEnd } = useStore.getState()
    const dur = songDuration || 60
    const seekTo = isLooping ? Math.max(loopStart * dur, Math.min(loopEnd * dur - 0.01, frac * dur)) : Math.min(frac * dur, dur - 0.01)
    doSeek(songId, seekTo)
  }

  const panLabel = Math.abs(angle) < 5 ? 'C' : (angle < 0 ? 'L' : 'R') + Math.abs(Math.round(angle))
  const panColor = angle < -4 ? '#a78bfa' : angle > 4 ? '#fbbf24' : '#6b7694'

  function startPan(e) {
    e.preventDefault()
    const startY = e.clientY
    const startAngle = angle
    function onMove(ev) {
      const newAngle = Math.max(-90, Math.min(90, startAngle + (startY - ev.clientY) * 1.5))
      setSongPanAngle(songId, trackKey, Math.round(newAngle))
      setPanLive(trackKey, Math.round(newAngle))
    }
    function onUp() { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp) }
    window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp)
  }

  if (!track) return null

  return (
    <div className={`track${track.muted ? ' muted-tr' : ''}`}>
      <div className="tcolor" style={{ background: track.color }} />
      <div className="tname">{track.label}</div>

      <div className="waveform" onClick={seekFromWaveform}>
        {(track.hasAudio || isRecording)
          ? <canvas ref={canvasRef} className="wv-canvas" />
          : <span className="wv-empty">{canUpload ? 'Click to upload' : '🔒 MD managed'}</span>}
      </div>

      <div className="vol-wrap">
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>🔊</span>
        <input type="range" min="0" max="1" step="0.01" value={track.vol} onChange={handleVol} />
      </div>

      <div className="pan-wrap">
        <div className="pan-knob" onMouseDown={startPan}>
          <div className="pan-needle" style={{ transform: `translateX(-50%) rotate(${angle}deg)` }} />
        </div>
        <div className="pan-lbl" style={{ color: panColor }}>{panLabel}</div>
      </div>

      <div className="tbtns">
        <button className={`xbtn${track.muted ? ' on-m' : ''}`} onClick={handleMute} title="Mute">M</button>
        <button className={`xbtn${track.solo ? ' on-s' : ''}`} onClick={handleSolo} title="Solo">S</button>
        {canUpload && <button className="xbtn" onClick={() => fileRef.current?.click()} title="Upload">⬆</button>}
        {canRecord && (
          <button className={`xbtn${recording[trackKey] ? ' on-rec' : ''}`} onClick={() => toggleRecording(songId, trackKey)} title="Record">⏺</button>
        )}
      </div>

      <input ref={fileRef} type="file" accept="audio/*" style={{ display: 'none' }} onChange={handleFile} />
    </div>
  )
}
