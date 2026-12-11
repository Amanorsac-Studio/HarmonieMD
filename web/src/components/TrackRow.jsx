import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore'
import {
  addAudioFile, drawTrackWaveform,
  applyMuteSoloLiveDirect, setTrackVolLive, setPanLive, doSeek, getLiveAnalyser
} from '../audio/engine'
import { IconVolume, IconUpload, IconLock, IconRecord, IconPencil } from './Icons'

export default function TrackRow({ songId, trackKey, canUpload, canRecord, onOpenEditor }) {
  const { isPlaying, isPaused, playheadPos, recording, updateSongTrack, setSongPanAngle, getSongAudio, toggleArm } = useStore()
  const songAudio = getSongAudio(songId)
  const track = songAudio.tracks[trackKey]
  const waveData = songAudio.waveData[trackKey]
  const angle = songAudio.panAngles[trackKey] || 0
  const canvasRef = useRef(null)
  const fileRef = useRef(null)
  const meterRef = useRef(null)
  const isRecording = recording[trackKey]
  const [recordSeconds, setRecordSeconds] = useState(0)
  const [armedMonitorLevel, setArmedMonitorLevel] = useState(0)
  const [dragOver, setDragOver] = useState(false)

  useEffect(() => {
    if (track?.hasAudio && !isRecording) drawTrackWaveform(canvasRef.current, songId, trackKey)
  }, [playheadPos, isPlaying, isPaused, track?.muted, waveData, songId, isRecording])

  useEffect(() => {
    if (!isRecording) { setRecordSeconds(0); return }
    const start = Date.now()
    const interval = setInterval(() => setRecordSeconds((Date.now() - start) / 1000), 100)
    return () => clearInterval(interval)
  }, [isRecording])

  // Live scrolling waveform + meter while ACTUALLY recording
  useEffect(() => {
    if (!isRecording) return
    let raf
    const canvas = canvasRef.current
    if (!canvas) return
    const history = []
    const maxPoints = 200

    function draw() {
      const live = getLiveAnalyser(trackKey)
      if (live && canvas) {
        const { analyser, dataArray } = live
        analyser.getByteTimeDomainData(dataArray)
        let peak = 0
        for (let i = 0; i < dataArray.length; i++) {
          const v = Math.abs(dataArray[i] - 128) / 128
          if (v > peak) peak = v
        }
        history.push(peak)
        if (history.length > maxPoints) history.shift()

        const W = canvas.offsetWidth, H = canvas.offsetHeight
        if (W && H) {
          canvas.width = W; canvas.height = H
          const ctx2 = canvas.getContext('2d')
          ctx2.fillStyle = '#08090f'; ctx2.fillRect(0, 0, W, H)
          const cx = H / 2
          const barW = Math.max(1, W / maxPoints)
          for (let i = 0; i < history.length; i++) {
            const x = i * barW
            const amp = history[i] * (H / 2) * 0.9
            ctx2.fillStyle = '#f87171'
            if (history[i] < 0.02) { ctx2.globalAlpha = 0.3; ctx2.fillRect(x, cx - 0.5, barW, 1) }
            else { ctx2.globalAlpha = 0.9; ctx2.fillRect(x, cx - amp, barW - 0.5, amp); ctx2.fillRect(x, cx, barW - 0.5, amp) }
          }
          ctx2.globalAlpha = 1
        }
        if (meterRef.current) {
          const pct = Math.min(100, peak * 130)
          meterRef.current.style.width = pct + '%'
          meterRef.current.style.background = pct > 85 ? '#f87171' : pct > 60 ? '#fbbf24' : '#34d399'
        }
      }
      raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [isRecording, trackKey])

  // Live input meter while ARMED but not yet recording — confirms mic is working
  useEffect(() => {
    if (!track?.armed || isRecording) { setArmedMonitorLevel(0); return }
    let raf
    let analyser, stream
    let cancelled = false

    const savedInput = (() => { try { return localStorage.getItem('hmd_input_device') } catch (er) { return null } })()
    navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false, noiseSuppression: false, autoGainControl: false,
        ...(savedInput ? { deviceId: { ideal: savedInput } } : {}),
      },
    }).then(s => {
      if (cancelled) { s.getTracks().forEach(t => t.stop()); return }
      stream = s
      const ctx = new (window.AudioContext || window.webkitAudioContext)()
      const source = ctx.createMediaStreamSource(stream)
      analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      source.connect(analyser)
      const data = new Uint8Array(analyser.fftSize)

      function poll() {
        if (cancelled) return
        analyser.getByteTimeDomainData(data)
        let peak = 0
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] - 128) / 128
          if (v > peak) peak = v
        }
        setArmedMonitorLevel(peak)
        raf = requestAnimationFrame(poll)
      }
      poll()
    }).catch(() => {})

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      if (stream) stream.getTracks().forEach(t => t.stop())
    }
  }, [track?.armed, isRecording])

  async function handleFile(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    const r = await addAudioFile(songId, trackKey, file)
    if (r.error) alert(r.error)
  }

  function handleDrop(e) {
    e.preventDefault()
    setDragOver(false)
    if (!canUpload) return
    const file = e.dataTransfer.files?.[0]
    if (file) addAudioFile(songId, trackKey, file).then(r => { if (r.error) alert(r.error) })
  }

  function handleMute() {
    const newMuted = !track.muted
    updateSongTrack(songId, trackKey, { muted: newMuted })
    applyMuteSoloLiveDirect(songId, trackKey, { ...track, muted: newMuted })
  }
  function handleSolo() {
    const newSolo = !track.solo
    updateSongTrack(songId, trackKey, { solo: newSolo })
    applyMuteSoloLiveDirect(songId, trackKey, { ...track, solo: newSolo })
  }
  function handleVol(e) {
    const v = parseFloat(e.target.value)
    updateSongTrack(songId, trackKey, { vol: v })
    setTrackVolLive(trackKey, v)
  }
  function handleArm() { toggleArm(songId, trackKey) }

  // Single-click always seeks (or uploads if empty). Double-click opens the editor.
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

  function handleWaveformDoubleClick() {
    if (isRecording) return
    onOpenEditor?.(trackKey)
  }

  const panLabel = Math.abs(angle) < 5 ? 'C' : (angle < 0 ? 'L' : 'R') + Math.abs(Math.round(angle))
  const panColor = angle < -4 ? '#a78bfa' : angle > 4 ? '#fbbf24' : '#6b7694'

  function startPan(e) {
    e.preventDefault()
    const startY = e.clientY, startAngle = angle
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
    <div className={`track${track.muted ? ' muted-tr' : ''}`} style={isRecording ? { boxShadow: '0 0 0 2px var(--red)', background: '#1a0a0a' } : track.armed ? { boxShadow: '0 0 0 1px var(--red)' } : undefined}>
      <div className="tcolor" style={{ background: track.color }} />
      <div className="tname">{track.label}</div>

      <div className="waveform" onClick={seekFromWaveform} onDoubleClick={handleWaveformDoubleClick}
        title={track.hasAudio ? 'Click to seek · Double-click to open editor' : canUpload ? 'Click or drag an audio file here to upload' : undefined}
        onDragOver={e => { if (canUpload) { e.preventDefault(); setDragOver(true) } }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        style={{ position: 'relative', outline: dragOver ? '2px solid var(--accent)' : undefined, outlineOffset: -2, background: dragOver ? 'rgba(124,106,247,0.12)' : undefined }}>
        {(track.hasAudio || isRecording)
          ? <canvas ref={canvasRef} className="wv-canvas" />
          : <span className="wv-empty" style={{ display: 'flex', alignItems: 'center', gap: 5, justifyContent: 'center' }}>{canUpload ? <><IconUpload size={11} /> Click or drop file to upload</> : <><IconLock size={11} /> MD managed</>}</span>}
        {isRecording && (
          <div style={{ position: 'absolute', top: 2, right: 4, fontSize: 9, fontFamily: 'monospace', color: 'var(--red)', background: 'rgba(0,0,0,0.6)', padding: '1px 5px', borderRadius: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
            <IconRecord size={9} /> {Math.floor(recordSeconds / 60)}:{String(Math.floor(recordSeconds % 60)).padStart(2, '0')}
            {' · started at '}{Math.floor((useStore.getState().playheadPos * (useStore.getState().songDuration || 60)) / 60)}:{String(Math.floor((useStore.getState().playheadPos * (useStore.getState().songDuration || 60)) % 60)).padStart(2, '0')}
          </div>
        )}
        {track.hasAudio && !isRecording && (
          <div style={{ position: 'absolute', top: 2, left: 4, fontSize: 8, color: 'rgba(255,255,255,0.5)', background: 'rgba(0,0,0,0.5)', padding: '1px 5px', borderRadius: 4, display: 'flex', alignItems: 'center', gap: 3 }}>
            <IconPencil size={8} /> double-click to edit
          </div>
        )}
      </div>

      {/* Live input meter — shows while armed (even before pressing record) or while recording */}
      {(track.armed || isRecording) && (
        <div style={{ width: 36, height: 6, background: 'var(--panel2)', borderRadius: 3, overflow: 'hidden', flexShrink: 0 }}>
          <div ref={meterRef} style={{
            height: '100%',
            width: isRecording ? '0%' : `${Math.min(100, armedMonitorLevel * 130)}%`,
            background: isRecording ? 'var(--green)' : (armedMonitorLevel > 0.65 ? '#f87171' : armedMonitorLevel > 0.45 ? '#fbbf24' : '#34d399'),
            transition: 'width 0.05s linear'
          }} />
        </div>
      )}

      <div className="vol-wrap">
        <span style={{ color: 'var(--muted)', display: 'flex' }}><IconVolume size={12} /></span>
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
        {canUpload && <button className="xbtn" onClick={() => fileRef.current?.click()} title="Upload"><IconUpload size={12} /></button>}
        {canRecord && (
          <>
            <button className={`xbtn${track.armed ? ' on-m' : ''}`} onClick={handleArm} title="Arm for recording — then press Record in the Multi-Track Editor" style={{ fontSize: 8, display: 'flex', alignItems: 'center', gap: 2, width: 'auto', padding: '0 5px' }}><IconRecord size={8} /> ARM</button>
          </>
        )}
      </div>

      <input ref={fileRef} type="file" accept="audio/*" style={{ display: 'none' }} onChange={handleFile} />
    </div>
  )
}
