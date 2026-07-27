import { useEffect, useRef, useState, useCallback } from 'react'
import { useStore } from '../store/useStore'
import {
  playAllTracks, stopAllAudio, pauseAudio, resumeAudio, doSeek,
  toggleRecording, applyMuteSoloLiveDirect, deleteClip, setReverbLive,
} from '../audio/engine'
import {
  splitClipAt, moveClip, trimClipEdge, duplicateClip,
  setClipGain, setClipFade, snapTime, toggleClipMute, normalizeClip, reverseClip, crossfadeClips,
} from '../audio/playback/ClipTools'
import { startClick, stopClick } from '../audio/ClickTrack'
import { detectBPM, applyDetectedBPM } from '../audio/TempoDetect'
import { getCtx } from '../audio/engine'

const LANES = [
  { key: 'song',      label: 'Song',      color: '#22c55e' },
  { key: 'soprano_l', label: 'Soprano 1', color: '#a78bfa' },
  { key: 'soprano_r', label: 'Soprano 2', color: '#c4b5fd' },
  { key: 'alto_l',    label: 'Alto 1',    color: '#2dd4bf' },
  { key: 'alto_r',    label: 'Alto 2',    color: '#5eead4' },
  { key: 'tenor_l',   label: 'Tenor 1',   color: '#fbbf24' },
  { key: 'tenor_r',   label: 'Tenor 2',   color: '#fde68a' },
]

const LANE_H = 72
const HEADER_W = 150
const RULER_H = 30
const TRIM_HANDLE_PX = 8

const TOOLS = [
  { id: 'arrow', icon: '↖', label: 'Arrow — select / move / trim edges' },
  { id: 'split', icon: '✂', label: 'Split — click a clip to cut it' },
  { id: 'trim',  icon: '⇤⇥', label: 'Trim — drag inside a clip to set its start/end' },
  { id: 'fade',  icon: '◢', label: 'Fade — drag on a clip: left half = fade in, right half = fade out' },
  { id: 'erase', icon: '⌫', label: 'Erase — click a clip to delete it' },
  { id: 'mute',  icon: 'M', label: 'Mute — click a clip to mute/unmute it' },
  { id: 'listen', icon: '🎧', label: 'Listen — hold on a clip to audition it from that spot (solo)' },
]

export default function EditWindow({ songId, bpm, onClose }) {
  const {
    isPlaying, isPaused, playheadPos, songDuration, recording, globalReverb,
    getSongAudio, setPlaying, setPaused, updateSongTrack, toggleArm, setReverb,
  } = useStore()

  const [pxPerSec, setPxPerSec] = useState(24)
  const [ampZoom, setAmpZoom] = useState(1)
  const [snapOn, setSnapOn] = useState(true)
  const [gridMode, setGridMode] = useState(bpm ? 'beat' : '1')
  const [tool, setTool] = useState('arrow')
  const [sel, setSel] = useState(null)
  const [ctxMenu, setCtxMenu] = useState(null) // {x, y, trackKey, clipId, time}
  const [clickOn, setClickOn] = useState(false)
  const [rtz, setRtz] = useState(true) // return-to-start on stop
  const [bpmOverride, setBpmOverride] = useState(null)
  const [bpmDetect, setBpmDetect] = useState(null) // {state:'running'|'result'|'error', value?}
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [devOpen, setDevOpen] = useState(false)
  const [inputDevices, setInputDevices] = useState([])
  const [outputDevices, setOutputDevices] = useState([])
  const [selectedInput, setSelectedInput] = useState(() => { try { return localStorage.getItem('hmd_input_device') || '' } catch (e) { return '' } })
  const [selectedOutput, setSelectedOutput] = useState('')
  const previewRef = useRef(null)
  const scrollRef = useRef(null)
  const laneCanvases = useRef({})
  const dragState = useRef(null)
  const playFromRef = useRef(0)

  const dur = songDuration || 60
  const songAudio = getSongAudio(songId)
  const totalWidth = Math.max(600, dur * pxPerSec)

  const effBpm = bpmOverride || bpm
  const beatSec = effBpm ? 60 / effBpm : 1
  const gridSec = gridMode === 'beat' ? beatSec : gridMode === 'halfbeat' ? beatSec / 2 : gridMode === 'bar' ? beatSec * 4 : parseFloat(gridMode)

  const selectedClip = sel ? songAudio.tracks[sel.trackKey]?.clips.find(c => c.id === sel.clipId) : null
  const armedLane = LANES.find(l => l.key !== 'song' && songAudio.tracks[l.key]?.armed)
  const anyRecording = Object.values(recording).some(Boolean)

  // ── DAW-style lane drawing ──
  const drawLane = useCallback((laneKey) => {
    const canvas = laneCanvases.current[laneKey]
    if (!canvas) return
    const track = songAudio.tracks[laneKey]
    const lane = LANES.find(l => l.key === laneKey)
    const W = totalWidth, H = LANE_H
    if (canvas.width !== W) canvas.width = W
    if (canvas.height !== H) canvas.height = H
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, W, H)
    ctx.fillStyle = '#070a12'; ctx.fillRect(0, 0, W, H)

    // tempo/seconds grid
    for (let t = 0, n = 0; t <= dur; t += gridSec, n++) {
      const x = t * pxPerSec
      const isBar = gridMode === 'beat' || gridMode === 'halfbeat' ? (n % (gridMode === 'beat' ? 4 : 8) === 0) : (n % 4 === 0)
      ctx.strokeStyle = isBar ? 'rgba(63,80,120,0.55)' : 'rgba(38,50,78,0.35)'
      ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke()
    }

    if (!track || !track.clips) return
    const cy = H / 2

    for (const clip of track.clips) {
      const clipX = clip.startTime * pxPerSec
      const clipW = Math.max(2, clip.duration * pxPerSec)
      const isSel = sel && sel.trackKey === laneKey && sel.clipId === clip.id
      const r = 5 // rounded corners

      // Rounded clip body with vertical gradient — DAW look
      const grad = ctx.createLinearGradient(0, 3, 0, H - 3)
      grad.addColorStop(0, lane.color + (clip.muted ? '14' : '30'))
      grad.addColorStop(1, lane.color + (clip.muted ? '0a' : '18'))
      ctx.fillStyle = grad
      roundRect(ctx, clipX, 3, clipW, H - 6, r); ctx.fill()

      // header strip with clip name
      ctx.fillStyle = lane.color + (clip.muted ? '30' : '55')
      roundRectTop(ctx, clipX, 3, clipW, 12, r); ctx.fill()
      if (clipW > 40) {
        ctx.fillStyle = 'rgba(0,0,0,0.85)'
        ctx.font = '600 8px Inter, system-ui'
        ctx.textAlign = 'left'
        ctx.fillText(clip.muted ? `${lane.label} (muted)` : lane.label, clipX + 5, 12)
      }

      // waveform — mirrored filled style
      const peaks = clip.peaks
      if (peaks && peaks.length && !clip.muted) {
        const bars = Math.max(1, Math.floor(clipW))
        const waveTop = 15
        const waveH = H - 6 - waveTop
        const wcy = waveTop + waveH / 2
        ctx.fillStyle = lane.color
        for (let i = 0; i < bars; i++) {
          const pi = Math.min(peaks.length - 1, Math.floor((i / bars) * peaks.length))
          const amp = Math.min(waveH / 2 - 1, peaks[pi] * (waveH / 2) * (clip.gain ?? 1) * ampZoom)
          const x = clipX + i
          if (peaks[pi] === 0) { ctx.globalAlpha = 0.22; ctx.fillRect(x, wcy - 0.5, 1, 1) }
          else { ctx.globalAlpha = 0.92; ctx.fillRect(x, wcy - amp, 1, amp * 2) }
        }
        // soft center line
        ctx.globalAlpha = 0.3
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(clipX, wcy - 0.25, clipW, 0.5)
        ctx.globalAlpha = 1
      }

      // fades — curve shading
      const fi = (clip.fade_in || 0) * pxPerSec
      const fo = (clip.fade_out || 0) * pxPerSec
      if (fi > 1) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)'
        ctx.beginPath(); ctx.moveTo(clipX, 15)
        ctx.quadraticCurveTo(clipX + fi * 0.3, 15, clipX + fi, 15)
        ctx.lineTo(clipX, H - 3); ctx.closePath(); ctx.fill()
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1
        ctx.beginPath(); ctx.moveTo(clipX, H - 3); ctx.quadraticCurveTo(clipX + fi * 0.3, 15, clipX + fi, 15); ctx.stroke()
      }
      if (fo > 1) {
        const fx = clipX + clipW
        ctx.fillStyle = 'rgba(0,0,0,0.5)'
        ctx.beginPath(); ctx.moveTo(fx, 15)
        ctx.quadraticCurveTo(fx - fo * 0.3, 15, fx - fo, 15)
        ctx.lineTo(fx, H - 3); ctx.closePath(); ctx.fill()
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1
        ctx.beginPath(); ctx.moveTo(fx, H - 3); ctx.quadraticCurveTo(fx - fo * 0.3, 15, fx - fo, 15); ctx.stroke()
      }

      // outline (selection = bright)
      ctx.strokeStyle = isSel ? '#ffffff' : lane.color + '99'
      ctx.lineWidth = isSel ? 2 : 1
      roundRect(ctx, clipX + 0.5, 3.5, clipW - 1, H - 7, r); ctx.stroke()

      if (isSel) {
        ctx.fillStyle = 'rgba(255,255,255,0.9)'
        ctx.fillRect(clipX, 15, TRIM_HANDLE_PX, H - 18)
        ctx.fillRect(clipX + clipW - TRIM_HANDLE_PX, 15, TRIM_HANDLE_PX, H - 18)
      }
    }
  }, [songAudio, pxPerSec, totalWidth, dur, sel, gridSec, gridMode, ampZoom])

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath()
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
  }
  function roundRectTop(ctx, x, y, w, h, r) {
    ctx.beginPath()
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.lineTo(x + w, y + h)
    ctx.lineTo(x, y + h); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
  }

  useEffect(() => { LANES.forEach(l => drawLane(l.key)) }, [drawLane, songAudio])

  const playheadX = playheadPos * dur * pxPerSec

  useEffect(() => {
    if (!isPlaying || isPaused) return
    const el = scrollRef.current
    if (!el) return
    if (playheadX < el.scrollLeft || playheadX > el.scrollLeft + el.clientWidth - HEADER_W) {
      el.scrollLeft = Math.max(0, playheadX - 100)
    }
  }, [playheadX, isPlaying, isPaused])

  // Click track lifecycle
  useEffect(() => {
    if (clickOn && isPlaying && !isPaused && effBpm) startClick(effBpm)
    else stopClick()
    return () => stopClick()
  }, [clickOn, isPlaying, isPaused, effBpm])

  // Mouse-wheel zoom (wheel = zoom at cursor; shift+wheel = horizontal scroll)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    function onWheel(e) {
      if (e.shiftKey) return // native horizontal scroll
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const cursorX = e.clientX - rect.left + el.scrollLeft - HEADER_W
      const timeAtCursor = cursorX / pxPerSec
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
      const next = Math.max(6, Math.min(250, pxPerSec * factor))
      setPxPerSec(next)
      requestAnimationFrame(() => {
        el.scrollLeft = Math.max(0, timeAtCursor * next - (e.clientX - rect.left - HEADER_W))
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [pxPerSec])

  async function handlePlay() {
    playFromRef.current = playheadPos * dur
    setPlaying(true); setPaused(false)
    await playAllTracks(songId, playheadPos * dur)
  }
  function handlePause() { setPaused(true); pauseAudio() }
  function handleResume() { setPaused(false); resumeAudio() }
  function handleStop() {
    setPlaying(false); setPaused(false); stopAllAudio()
    if (rtz) doSeek(songId, playFromRef.current)
  }
  function handleReverbChange(e) { const v = parseFloat(e.target.value); setReverb(v); setReverbLive(v) }
  function handleRecord() {
    if (anyRecording) {
      const recKey = Object.keys(recording).find(k => recording[k])
      if (recKey) toggleRecording(songId, recKey)
    } else if (armedLane) {
      if (!isPlaying) playFromRef.current = playheadPos * dur
      toggleRecording(songId, armedLane.key)
    }
  }

  function xToTime(clientX) {
    const el = scrollRef.current
    const rect = el.getBoundingClientRect()
    return Math.max(0, (clientX - rect.left + el.scrollLeft - HEADER_W) / pxPerSec)
  }

  function handleRulerClick(e) { doSeek(songId, Math.min(dur - 0.01, xToTime(e.clientX))) }

  // ── Lane mouse interactions, tool-dependent ──
  function onLaneMouseDown(e, laneKey) {
    if (e.button === 2) return // context menu handles right-click
    setCtxMenu(null)
    const t = xToTime(e.clientX)
    const track = songAudio.tracks[laneKey]
    if (!track) return
    const clip = track.clips.find(c => t >= c.startTime && t <= c.startTime + c.duration)

    if (!clip) { setSel(null); doSeek(songId, Math.min(dur - 0.01, t)); return }

    if (tool === 'listen') {
      try {
        const actx = getCtx()
        if (previewRef.current) { try { previewRef.current.stop() } catch (er) {} }
        const src = actx.createBufferSource()
        src.buffer = clip.audioBuffer
        const g = actx.createGain(); g.gain.value = 0.95
        src.connect(g); g.connect(actx.destination)
        const into = Math.max(0, (t - clip.startTime) + (clip.offset || 0))
        src.start(0, into)
        previewRef.current = src
        const stopPreview = () => { try { src.stop() } catch (er) {}; previewRef.current = null; window.removeEventListener('mouseup', stopPreview) }
        window.addEventListener('mouseup', stopPreview)
      } catch (er) { console.warn('Listen failed', er) }
      return
    }
    if (tool === 'split') { splitClipAt(songId, laneKey, clip.id, snapTime(t, snapOn, gridSec)).then(ids => { if (ids) setSel({ trackKey: laneKey, clipId: ids[0] }) }); return }
    if (tool === 'erase') { deleteClip(songId, laneKey, clip.id); if (sel?.clipId === clip.id) setSel(null); return }
    if (tool === 'mute')  { toggleClipMute(songId, laneKey, clip.id); return }

    setSel({ trackKey: laneKey, clipId: clip.id })

    const clipX = clip.startTime * pxPerSec
    const clipW = clip.duration * pxPerSec
    const el = scrollRef.current
    const rect = el.getBoundingClientRect()
    const localX = e.clientX - rect.left + el.scrollLeft - HEADER_W

    let mode = 'move'
    if (tool === 'fade') mode = (localX - clipX < clipW / 2) ? 'fade-in' : 'fade-out'
    else if (tool === 'trim') mode = (localX - clipX < clipW / 2) ? 'trim-start' : 'trim-end'
    else { // arrow
      if (localX - clipX <= TRIM_HANDLE_PX) mode = 'trim-start'
      else if (clipX + clipW - localX <= TRIM_HANDLE_PX) mode = 'trim-end'
    }

    dragState.current = { mode, laneKey, clipId: clip.id, grabTime: t, origStart: clip.startTime, origDur: clip.duration, moved: false }
    window.addEventListener('mousemove', onDragMove)
    window.addEventListener('mouseup', onDragUp)
  }

  function onDragMove(e) {
    const ds = dragState.current
    if (!ds) return
    const t = xToTime(e.clientX)
    ds.moved = true
    const track = songAudio.tracks[ds.laneKey]
    const clip = track.clips.find(c => c.id === ds.clipId)
    if (!clip) return

    if (ds.mode === 'move') {
      clip.startTime = snapTime(Math.max(0, ds.origStart + (t - ds.grabTime)), snapOn, gridSec)
    } else if (ds.mode === 'trim-start') {
      const newStart = snapTime(Math.max(0, Math.min(t, ds.origStart + ds.origDur - 0.1)), snapOn, gridSec)
      const d = newStart - clip.startTime
      clip.startTime = newStart; clip.duration -= d; clip.offset = (clip.offset || 0) + d
    } else if (ds.mode === 'trim-end') {
      clip.duration = snapTime(Math.max(clip.startTime + 0.1, t), snapOn, gridSec) - clip.startTime
    } else if (ds.mode === 'fade-in') {
      clip.fade_in = Math.max(0, Math.min(clip.duration / 2, t - clip.startTime))
    } else if (ds.mode === 'fade-out') {
      clip.fade_out = Math.max(0, Math.min(clip.duration / 2, clip.startTime + clip.duration - t))
    }
    drawLane(ds.laneKey)
  }

  async function onDragUp() {
    const ds = dragState.current
    dragState.current = null
    window.removeEventListener('mousemove', onDragMove)
    window.removeEventListener('mouseup', onDragUp)
    if (!ds || !ds.moved) return
    const track = songAudio.tracks[ds.laneKey]
    const clip = track.clips.find(c => c.id === ds.clipId)
    if (!clip) return
    if (ds.mode === 'move') await moveClip(songId, ds.laneKey, ds.clipId, clip.startTime)
    else if (ds.mode === 'trim-start') await trimClipEdge(songId, ds.laneKey, ds.clipId, 'start', clip.startTime)
    else if (ds.mode === 'trim-end') await trimClipEdge(songId, ds.laneKey, ds.clipId, 'end', clip.startTime + clip.duration)
    else if (ds.mode === 'fade-in') await setClipFade(songId, ds.laneKey, ds.clipId, clip.fade_in, clip.fade_out || 0)
    else if (ds.mode === 'fade-out') await setClipFade(songId, ds.laneKey, ds.clipId, clip.fade_in || 0, clip.fade_out)
  }

  // ── Right-click context menu ──
  function onLaneContextMenu(e, laneKey) {
    e.preventDefault()
    const t = xToTime(e.clientX)
    const track = songAudio.tracks[laneKey]
    const clip = track?.clips.find(c => t >= c.startTime && t <= c.startTime + c.duration)
    if (!clip) { setCtxMenu(null); return }
    setSel({ trackKey: laneKey, clipId: clip.id })
    setCtxMenu({ x: e.clientX, y: e.clientY, trackKey: laneKey, clipId: clip.id, time: t })
  }

  async function ctxAction(action) {
    const m = ctxMenu
    setCtxMenu(null)
    if (!m) return
    if (action === 'split') { const ids = await splitClipAt(songId, m.trackKey, m.clipId, snapTime(m.time, snapOn, gridSec)); if (ids) setSel({ trackKey: m.trackKey, clipId: ids[0] }) }
    else if (action === 'duplicate') { const id = await duplicateClip(songId, m.trackKey, m.clipId); if (id) setSel({ trackKey: m.trackKey, clipId: id }) }
    else if (action === 'mute') toggleClipMute(songId, m.trackKey, m.clipId)
    else if (action === 'normalize') await normalizeClip(songId, m.trackKey, m.clipId)
    else if (action === 'reverse') await reverseClip(songId, m.trackKey, m.clipId)
    else if (action === 'fadeboth') await setClipFade(songId, m.trackKey, m.clipId, 0.5, 0.5)
    else if (action === 'nofades') await setClipFade(songId, m.trackKey, m.clipId, 0, 0)
    else if (action === 'crossfade') { const r = await crossfadeClips(songId, m.trackKey, m.clipId); if (r?.error) alert(r.error) }
    else if (action === 'delete') { await deleteClip(songId, m.trackKey, m.clipId); setSel(null) }
  }

  // Toolbar clip actions
  async function doSplit() { if (sel) { const ids = await splitClipAt(songId, sel.trackKey, sel.clipId, playheadPos * dur); if (ids) setSel({ trackKey: sel.trackKey, clipId: ids[0] }) } }
  async function doDuplicate() { if (sel) { const id = await duplicateClip(songId, sel.trackKey, sel.clipId); if (id) setSel({ trackKey: sel.trackKey, clipId: id }) } }
  async function doDelete() { if (sel) { await deleteClip(songId, sel.trackKey, sel.clipId); setSel(null) } }
  async function onGain(e) { if (sel) await setClipGain(songId, sel.trackKey, sel.clipId, parseFloat(e.target.value)) }
  async function onFadeIn(e) { if (sel && selectedClip) await setClipFade(songId, sel.trackKey, sel.clipId, parseFloat(e.target.value), selectedClip.fade_out || 0) }
  async function onFadeOut(e) { if (sel && selectedClip) await setClipFade(songId, sel.trackKey, sel.clipId, selectedClip.fade_in || 0, parseFloat(e.target.value)) }

  useEffect(() => {
    function onKey(e) {
      const tag = document.activeElement?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === 'Delete' || e.key === 'Backspace') { if (sel) { e.preventDefault(); doDelete() } }
      else if (e.key === 's' || e.key === 'S') { if (sel) { e.preventDefault(); doSplit() } }
      else if (e.key === 'd' || e.key === 'D') { if (sel) { e.preventDefault(); doDuplicate() } }
      else if (e.key === '1') setTool('arrow')
      else if (e.key === '2') setTool('split')
      else if (e.key === '3') setTool('trim')
      else if (e.key === '4') setTool('fade')
      else if (e.key === '5') setTool('erase')
      else if (e.key === '6') setTool('mute')
      else if (e.key === '7') setTool('listen')
      else if (e.code === 'Space') {
        e.preventDefault()
        if (!isPlaying) handlePlay(); else if (isPaused) handleResume(); else handlePause()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sel, isPlaying, isPaused, playheadPos, dur])

  useEffect(() => {
    function closeMenu() { setCtxMenu(null) }
    window.addEventListener('click', closeMenu)
    return () => window.removeEventListener('click', closeMenu)
  }, [])

  function zoomIn() { setPxPerSec(p => Math.min(250, p * 1.4)) }
  function zoomOut() { setPxPerSec(p => Math.max(6, p / 1.4)) }
  function zoomFit() { const el = scrollRef.current; if (el) setPxPerSec(Math.max(6, (el.clientWidth - HEADER_W - 20) / dur)) }

  function fmt(s) {
    const m = Math.floor(s / 60), sec = Math.floor(s % 60), cs = Math.floor((s % 1) * 100)
    return `${m}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
  }

  const cursorForTool = { arrow: 'default', split: 'crosshair', trim: 'col-resize', fade: 'ew-resize', erase: 'not-allowed', mute: 'pointer', listen: 'zoom-in' }[tool]

  const tickEvery = pxPerSec > 60 ? 1 : pxPerSec > 24 ? 5 : pxPerSec > 12 ? 10 : 30
  const ticks = []; for (let t = 0; t <= dur; t += tickEvery) ticks.push(t)

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'var(--bg)', backgroundImage: 'var(--bg-grad)', zIndex: 300, display: 'flex', flexDirection: 'column' }}>
      {/* ── Top bar ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: '1px solid var(--border)', background: 'rgba(17,23,38,.85)', backdropFilter: 'blur(12px)', flexShrink: 0, flexWrap: 'wrap' }}>
        <button className="btn" onClick={onClose}>⊞ Classic View</button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {!isPlaying ? <button className="btn bplay" onClick={handlePlay}>▶</button>
            : isPaused ? <button className="btn bplay" onClick={handleResume}>▶</button>
            : <button className="btn bpause" onClick={handlePause}>⏸</button>}
          <button className="btn bstop" onClick={handleStop} disabled={!isPlaying}>■</button>
          <button
            className={`btn${anyRecording ? ' bstop' : ''}`}
            onClick={handleRecord}
            disabled={!armedLane && !anyRecording}
            title={armedLane ? `Record to ${armedLane.label}` : 'ARM a lane first'}
            style={anyRecording ? { animation: 'rpulse 1s infinite' } : undefined}
          >⏺ {anyRecording ? 'Stop Rec' : armedLane ? `Rec → ${armedLane.label}` : 'Rec'}</button>
          <button className={`btn${rtz ? ' bloop' : ''}`} onClick={() => setRtz(v => !v)} title="Return to start position on Stop" style={{ fontSize: 11 }}>⏮ RTZ</button>
          {effBpm && <button className={`btn${clickOn ? ' bloop' : ''}`} onClick={() => setClickOn(v => !v)} title={`Metronome (${effBpm} BPM)`} style={{ fontSize: 11 }}>🥁 Click</button>}
        </div>

        {/* Tools */}
        <div style={{ display: 'flex', gap: 2, background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 8, padding: 3 }}>
          {TOOLS.map((tl, i) => (
            <button key={tl.id}
              className="xbtn"
              onClick={() => setTool(tl.id)}
              title={`${tl.label} (${i + 1})`}
              style={tool === tl.id ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' } : undefined}
            >{tl.icon}</button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button className="ibtn" onClick={zoomOut} title="Zoom out (or mouse wheel)">−</button>
          <button className="ibtn" onClick={zoomIn} title="Zoom in (or mouse wheel)">+</button>
          <button className="btn" onClick={zoomFit} style={{ fontSize: 11 }}>Fit</button>
          <button className="btn" disabled={!selectedClip} onClick={() => {
            if (!selectedClip) return
            const el = scrollRef.current
            const next = Math.max(6, Math.min(250, (el.clientWidth - HEADER_W - 40) / selectedClip.duration))
            setPxPerSec(next)
            requestAnimationFrame(() => { el.scrollLeft = Math.max(0, selectedClip.startTime * next - 20) })
          }} style={{ fontSize: 11 }} title="Zoom to selected clip">🔍▭</button>
          <label style={{ fontSize: 10, color: 'var(--muted)', marginLeft: 4 }}>Amp</label>
          <input type="range" min="0.4" max="3" step="0.1" value={ampZoom} onChange={e => setAmpZoom(parseFloat(e.target.value))} style={{ width: 60, accentColor: 'var(--accent)' }} title="Vertical waveform zoom" />
        </div>

        <button className={`btn${snapOn ? ' bloop' : ''}`} style={{ fontSize: 11 }} onClick={() => setSnapOn(s => !s)}>🧲 Snap</button>
        <select value={gridMode} onChange={e => setGridMode(e.target.value)} style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text)', fontSize: 11, padding: '4px 6px' }}>
          {effBpm && <option value="bar">Bar ({effBpm} BPM)</option>}
          {effBpm && <option value="beat">Beat</option>}
          {effBpm && <option value="halfbeat">1/2 Beat</option>}
          <option value="2">2 s</option>
          <option value="1">1 s</option>
          <option value="0.5">1/2 s</option>
          <option value="0.25">1/4 s</option>
        </select>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <label style={{ fontSize: 10, color: 'var(--muted)', textTransform: 'uppercase' }}>🎚 Reverb</label>
          <input type="range" min="0" max="1" step="0.01" value={globalReverb} onChange={handleReverbChange} style={{ width: 80, accentColor: 'var(--accent2)' }} />
          <span style={{ fontSize: 11, fontFamily: 'JetBrains Mono, monospace', color: 'var(--accent2)' }}>{Math.round(globalReverb * 100)}%</span>
        </div>

        <button className="btn" style={{ fontSize: 11 }} onClick={async () => {
          const songClip = songAudio.tracks['song']?.clips?.[0]
          if (!songClip?.audioBuffer) { setBpmDetect({ state: 'error', msg: 'Upload a song track first.' }); return }
          setBpmDetect({ state: 'running' })
          setTimeout(() => {
            const v = detectBPM(songClip.audioBuffer)
            setBpmDetect(v ? { state: 'result', value: v } : { state: 'error', msg: 'Could not detect a clear tempo.' })
          }, 30)
        }} title="Analyze the song track and suggest a BPM">🧠 Detect BPM{effBpm ? ` (${effBpm})` : ''}</button>
        <button className={`btn${inspectorOpen ? ' bloop' : ''}`} style={{ fontSize: 11 }} onClick={() => setInspectorOpen(v => !v)} title="Inspector panel">ℹ</button>
        <button className={`btn${devOpen ? ' bloop' : ''}`} style={{ fontSize: 11 }} onClick={async () => {
          if (!devOpen) {
            try {
              await navigator.mediaDevices.getUserMedia({ audio: true }).then(s => s.getTracks().forEach(t => t.stop()))
              const devs = await navigator.mediaDevices.enumerateDevices()
              setInputDevices(devs.filter(d => d.kind === 'audioinput'))
              setOutputDevices(devs.filter(d => d.kind === 'audiooutput'))
            } catch (e) { console.warn('Device enumeration failed', e) }
          }
          setDevOpen(v => !v)
        }} title="Audio interface: input & output devices">🎛 I/O</button>
        <div style={{ marginLeft: 'auto', fontSize: 15, fontFamily: 'JetBrains Mono, monospace', fontWeight: 600, color: 'var(--accent-hi)' }}>
          {fmt(playheadPos * dur)} <span style={{ color: 'var(--muted)', fontSize: 12 }}>/ {fmt(dur)}</span>
        </div>
      </div>

      {/* ── Selected clip toolbar ── */}
      {selectedClip && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '7px 16px', borderBottom: '1px solid var(--border)', background: 'var(--panel)', flexShrink: 0, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px' }}>Clip</span>
          <button className="btn" onClick={doSplit} title="Split at playhead (S)">✂ Split</button>
          <button className="btn" onClick={doDuplicate} title="Duplicate (D)">⧉ Dup</button>
          <button className="btn" onClick={() => toggleClipMute(songId, sel.trackKey, sel.clipId)}>{selectedClip.muted ? '🔈 Unmute' : '🔇 Mute'}</button>
          <button className="btn btn-red" onClick={doDelete} title="Delete (Del)">🗑</button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <label style={{ fontSize: 11, color: 'var(--muted)' }}>Gain</label>
            <input type="range" min="0" max="2" step="0.05" value={selectedClip.gain ?? 1} onChange={onGain} style={{ width: 80 }} />
            <span style={{ fontSize: 11, fontFamily: 'JetBrains Mono, monospace', color: 'var(--accent-hi)', minWidth: 32 }}>{Math.round((selectedClip.gain ?? 1) * 100)}%</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <label style={{ fontSize: 11, color: 'var(--muted)' }}>In</label>
            <input type="range" min="0" max={Math.max(0.1, selectedClip.duration / 2)} step="0.05" value={selectedClip.fade_in ?? 0} onChange={onFadeIn} style={{ width: 70 }} />
            <span style={{ fontSize: 10, fontFamily: 'JetBrains Mono, monospace', color: 'var(--accent2)' }}>{(selectedClip.fade_in ?? 0).toFixed(1)}s</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <label style={{ fontSize: 11, color: 'var(--muted)' }}>Out</label>
            <input type="range" min="0" max={Math.max(0.1, selectedClip.duration / 2)} step="0.05" value={selectedClip.fade_out ?? 0} onChange={onFadeOut} style={{ width: 70 }} />
            <span style={{ fontSize: 10, fontFamily: 'JetBrains Mono, monospace', color: 'var(--accent2)' }}>{(selectedClip.fade_out ?? 0).toFixed(1)}s</span>
          </div>
          <span style={{ fontSize: 10, color: 'var(--muted2)', fontFamily: 'JetBrains Mono, monospace' }}>
            {fmt(selectedClip.startTime)} → {fmt(selectedClip.startTime + selectedClip.duration)} · {selectedClip.duration.toFixed(2)}s
          </span>
        </div>
      )}

      {bpmDetect && bpmDetect.state !== 'idle' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 16px', borderBottom: '1px solid var(--border)', background: 'var(--panel)', flexShrink: 0, fontSize: 12 }}>
          {bpmDetect.state === 'running' && <span>🧠 Analyzing tempo…</span>}
          {bpmDetect.state === 'error' && <><span style={{ color: 'var(--red)' }}>{bpmDetect.msg}</span><button className="btn" style={{ fontSize: 11 }} onClick={() => setBpmDetect(null)}>Dismiss</button></>}
          {bpmDetect.state === 'result' && (
            <>
              <span>Detected tempo: <b style={{ color: 'var(--accent-hi)', fontFamily: 'JetBrains Mono, monospace' }}>{bpmDetect.value} BPM</b></span>
              <button className="btn btn-primary" style={{ fontSize: 11 }} onClick={async () => { setBpmOverride(bpmDetect.value); await applyDetectedBPM(songId, bpmDetect.value); setBpmDetect(null) }}>✓ Use this tempo</button>
              <button className="btn" style={{ fontSize: 11 }} onClick={() => setBpmDetect(null)}>✕ Keep {bpm || 'current'} BPM</button>
            </>
          )}
        </div>
      )}

      {devOpen && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '8px 16px', borderBottom: '1px solid var(--border)', background: 'var(--panel)', flexShrink: 0, fontSize: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 10, color: 'var(--muted)', textTransform: 'uppercase' }}>🎤 Input</span>
          <select value={selectedInput} onChange={e => { setSelectedInput(e.target.value); try { e.target.value ? localStorage.setItem('hmd_input_device', e.target.value) : localStorage.removeItem('hmd_input_device') } catch (er) {} }}
            style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text)', fontSize: 11, padding: '4px 6px', maxWidth: 240 }}>
            <option value=''>System default</option>
            {inputDevices.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone'}</option>)}
          </select>
          <span style={{ fontSize: 10, color: 'var(--muted)', textTransform: 'uppercase' }}>🔈 Output</span>
          {('setSinkId' in AudioContext.prototype) ? (
            <select value={selectedOutput} onChange={async e => {
              setSelectedOutput(e.target.value)
              try { await getCtx().setSinkId(e.target.value || '') } catch (er) { alert('Could not switch output: ' + er.message) }
            }} style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text)', fontSize: 11, padding: '4px 6px', maxWidth: 240 }}>
              <option value=''>System default</option>
              {outputDevices.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Output'}</option>)}
            </select>
          ) : <span style={{ color: 'var(--muted)' }}>Output switching not supported in this browser — use system settings</span>}
          <span style={{ fontSize: 10, color: 'var(--muted2)' }}>Input applies to the next recording</span>
        </div>
      )}

      {/* ── Timeline ── */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
      <div ref={scrollRef} style={{ flex: 1, overflow: 'auto', position: 'relative' }}>
        <div style={{ display: 'flex', minWidth: HEADER_W + totalWidth }}>
          <div style={{ width: HEADER_W, flexShrink: 0, position: 'sticky', left: 0, zIndex: 5, background: 'var(--surface)', borderRight: '1px solid var(--border)' }}>
            <div style={{ height: RULER_H, borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', paddingLeft: 12, fontSize: 10, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px' }}>Tracks</div>
            {LANES.map(lane => {
              const track = songAudio.tracks[lane.key]
              const isRec = recording[lane.key]
              return (
                <div key={lane.key} style={{ height: LANE_H, borderBottom: '1px solid var(--border-soft)', padding: '6px 10px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4, background: isRec ? 'rgba(255,107,107,.08)' : track?.armed ? 'rgba(255,107,107,.04)' : 'transparent' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div style={{ width: 3, height: 16, background: lane.color, borderRadius: 2, boxShadow: `0 0 6px ${lane.color}` }} />
                    <span style={{ fontSize: 11, fontWeight: 600 }}>{lane.label}</span>
                    {isRec && <span style={{ fontSize: 8, color: 'var(--red)' }}>⏺ REC</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 3 }}>
                    <button className={`xbtn${track?.muted ? ' on-m' : ''}`} style={{ width: 22, height: 20, fontSize: 10 }} onClick={() => { const nm = !track?.muted; updateSongTrack(songId, lane.key, { muted: nm }); applyMuteSoloLiveDirect(songId, lane.key, { ...track, muted: nm }) }} title="Mute">M</button>
                    <button className={`xbtn${track?.solo ? ' on-s' : ''}`} style={{ width: 22, height: 20, fontSize: 10 }} onClick={() => { const ns = !track?.solo; updateSongTrack(songId, lane.key, { solo: ns }); applyMuteSoloLiveDirect(songId, lane.key, { ...track, solo: ns }) }} title="Solo">S</button>
                    {lane.key !== 'song' && (
                      <button className={`xbtn${track?.armed ? ' on-m' : ''}`} style={{ width: 30, height: 20, fontSize: 8 }} onClick={() => toggleArm(songId, lane.key)} title="Arm for recording">●ARM</button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          <div style={{ position: 'relative', width: totalWidth }}>
            <div style={{ height: RULER_H, borderBottom: '1px solid var(--border)', position: 'relative', background: 'var(--panel)', cursor: 'pointer' }} onClick={handleRulerClick}>
              {ticks.map(t => (
                <div key={t} style={{ position: 'absolute', left: t * pxPerSec, top: 0, height: '100%', borderLeft: '1px solid var(--border-strong)', paddingLeft: 4, fontSize: 9, fontFamily: 'JetBrains Mono, monospace', color: 'var(--muted)', display: 'flex', alignItems: 'center' }}>
                  {Math.floor(t / 60)}:{String(Math.floor(t % 60)).padStart(2, '0')}
                </div>
              ))}
            </div>

            {LANES.map(lane => (
              <div key={lane.key} style={{ height: LANE_H, borderBottom: '1px solid var(--border-soft)', position: 'relative' }}
                onMouseDown={e => onLaneMouseDown(e, lane.key)}
                onContextMenu={e => onLaneContextMenu(e, lane.key)}>
                <canvas ref={el => { laneCanvases.current[lane.key] = el; if (el) drawLane(lane.key) }} style={{ width: totalWidth, height: LANE_H, display: 'block', cursor: cursorForTool }} />
              </div>
            ))}

            <div style={{ position: 'absolute', left: playheadX, top: 0, bottom: 0, width: 2, background: '#fff', boxShadow: '0 0 8px rgba(255,255,255,.6)', pointerEvents: 'none', zIndex: 10 }}>
              <div style={{ position: 'absolute', top: 0, left: -5, width: 0, height: 0, borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderTop: '7px solid #fff' }} />
            </div>
          </div>
        </div>
      </div>

      {inspectorOpen && (
        <div style={{ width: 218, flexShrink: 0, borderLeft: '1px solid var(--border)', background: 'var(--surface)', padding: '12px 14px', overflowY: 'auto' }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.7px', color: 'var(--muted)', marginBottom: 10 }}>Inspector</div>
          {!selectedClip ? (
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>Select a clip to see its properties.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9, fontSize: 11 }}>
              <div><div style={{ color: 'var(--muted)', fontSize: 9, textTransform: 'uppercase' }}>Track</div>{LANES.find(l => l.key === sel.trackKey)?.label}</div>
              <div>
                <div style={{ color: 'var(--muted)', fontSize: 9, textTransform: 'uppercase' }}>Start (s)</div>
                <input type="number" step="0.01" min="0" defaultValue={selectedClip.startTime.toFixed(2)} key={selectedClip.id + selectedClip.startTime}
                  onBlur={e => { const v = parseFloat(e.target.value); if (!isNaN(v)) moveClip(songId, sel.trackKey, sel.clipId, Math.max(0, v)) }}
                  style={{ width: '100%', background: '#080b14', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text)', padding: '4px 7px', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }} />
              </div>
              <div><div style={{ color: 'var(--muted)', fontSize: 9, textTransform: 'uppercase' }}>End</div><span style={{ fontFamily: 'JetBrains Mono, monospace' }}>{fmt(selectedClip.startTime + selectedClip.duration)}</span></div>
              <div><div style={{ color: 'var(--muted)', fontSize: 9, textTransform: 'uppercase' }}>Length</div><span style={{ fontFamily: 'JetBrains Mono, monospace' }}>{selectedClip.duration.toFixed(2)}s</span></div>
              <div><div style={{ color: 'var(--muted)', fontSize: 9, textTransform: 'uppercase' }}>Gain</div>{Math.round((selectedClip.gain ?? 1) * 100)}%</div>
              <div><div style={{ color: 'var(--muted)', fontSize: 9, textTransform: 'uppercase' }}>Fades</div>{(selectedClip.fade_in ?? 0).toFixed(2)}s in · {(selectedClip.fade_out ?? 0).toFixed(2)}s out</div>
              <div><div style={{ color: 'var(--muted)', fontSize: 9, textTransform: 'uppercase' }}>Muted</div>{selectedClip.muted ? 'Yes' : 'No'}</div>
              <div><div style={{ color: 'var(--muted)', fontSize: 9, textTransform: 'uppercase' }}>Cloud</div>{selectedClip.filePath ? '✓ Synced' : '⏳ Local / syncing'}</div>
            </div>
          )}
        </div>
      )}
      </div>

      {/* ── Context menu ── */}
      {ctxMenu && (
        <div style={{ position: 'fixed', left: ctxMenu.x, top: ctxMenu.y, zIndex: 500, background: 'var(--panel)', border: '1px solid var(--border-strong)', borderRadius: 10, boxShadow: 'var(--shadow-lg)', padding: 4, minWidth: 170 }} onClick={e => e.stopPropagation()}>
          {[
            ['split', '✂ Split here'],
            ['duplicate', '⧉ Duplicate'],
            ['mute', '🔇 Mute / Unmute'],
            ['normalize', '📈 Normalize'],
            ['reverse', '◀ Reverse'],
            ['fadeboth', '◢◣ Fade 0.5s in+out'],
            ['crossfade', '⤫ Crossfade with next'],
            ['nofades', '▭ Remove fades'],
            ['delete', '🗑 Delete'],
          ].map(([act, label]) => (
            <div key={act}
              onClick={() => ctxAction(act)}
              style={{ padding: '7px 12px', fontSize: 12, cursor: 'pointer', borderRadius: 6, color: act === 'delete' ? 'var(--red)' : 'var(--text)' }}
              onMouseEnter={e => e.currentTarget.style.background = 'var(--panel3)'}
              onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            >{label}</div>
          ))}
        </div>
      )}

      {/* ── Bottom hints ── */}
      <div style={{ padding: '7px 16px', borderTop: '1px solid var(--border)', background: 'var(--surface)', fontSize: 10, color: 'var(--muted)', display: 'flex', gap: 12, flexShrink: 0, flexWrap: 'wrap' }}>
        <span>Tools: <b>1</b>-<b>6</b></span><span>·</span>
        <span>Wheel = zoom · Shift+wheel = scroll</span><span>·</span>
        <span>Right-click a clip = actions</span><span>·</span>
        <span><b>S</b> split · <b>D</b> dup · <b>Del</b> delete · <b>Space</b> play</span><span>·</span>
        <span>ARM a lane, then ⏺ in the transport</span>
      </div>
    </div>
  )
}
