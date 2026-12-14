import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { canRecordHere } from '../lib/native'
import { useStore } from '../store/useStore'
import {
  playAllTracks, stopAllAudio, pauseAudio, resumeAudio, doSeek,
  toggleRecording, applyMuteSoloLiveDirect, deleteClip, setReverbLive,
  saveSongToCloud, addAudioFile, setActiveTake, exportMixdown,
} from '../audio/engine'
import {
  splitClipAt, moveClip, trimClipEdge, duplicateClip,
  setClipGain, setClipFade, snapTime, toggleClipMute, toggleClipLock, normalizeClip, reverseClip, crossfadeClips,
} from '../audio/playback/ClipTools'
import { startClick, stopClick } from '../audio/ClickTrack'
import SyncCalibrator from './SyncCalibrator'
import MoreMenu from './MoreMenu'
import { detectBPM, applyDetectedBPM } from '../audio/TempoDetect'
import { getCtx } from '../audio/engine'
import {
  IconPlay, IconPause, IconStop, IconRecord, IconRTZ, IconMetronome,
  IconPointer, IconScissors, IconTrimEnds, IconFade, IconEraser, IconLock,
  IconHeadphones, IconZoomIn, IconZoomOut, IconFit, IconMagnet, IconSliders,
  IconGauge, IconInfo, IconCloudUp, IconCloudCheck, IconDownload, IconCopy, IconTrash,
  IconVolume, IconGrid, IconMic, IconNormalize, IconReverse, IconCrossfade,
  IconFlat, IconRefresh, IconCheck, IconChevronLeft, IconChevronRight, IconAlert, IconMore,
} from './Icons'

const ALL_LANES = [
  { key: 'song',      label: 'Song',      color: '#22c55e' },
  { key: 'soprano_l', label: 'Soprano 1', color: '#a78bfa' },
  { key: 'soprano_r', label: 'Soprano 2', color: '#c4b5fd' },
  { key: 'alto_l',    label: 'Alto 1',    color: '#2dd4bf' },
  { key: 'alto_r',    label: 'Alto 2',    color: '#5eead4' },
  { key: 'tenor_l',   label: 'Tenor 1',   color: '#fbbf24' },
  { key: 'tenor_r',   label: 'Tenor 2',   color: '#fde68a' },
  { key: 'bass_l',    label: 'Bass 1',    color: '#fb923c' },
  { key: 'bass_r',    label: 'Bass 2',    color: '#fdba74' },
  { key: 'instrumental',   label: 'Instrumental',   color: '#9aa5a0' },
  { key: 'lead_vocal',     label: 'Lead vocal',     color: '#fb7a3c' },
  { key: 'backing_vocals', label: 'Backing vocals', color: '#60a5fa' },
]

const LANE_H = 72
const HEADER_W = 150
const HEADER_W_PHONE = 100
const PHONE_Q = '(max-width: 700px)'

/** True on phone-width screens; the editor switches to its touch layout there. */
function usePhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE_Q).matches)
  useEffect(() => {
    const mq = window.matchMedia?.(PHONE_Q)
    if (!mq) return
    const on = () => setPhone(mq.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  return phone
}
const RULER_H = 30
const TRIM_HANDLE_PX = 8

const TOOLS = [
  { id: 'arrow', Icon: IconPointer, label: 'Select — move clips / drag edges to trim' },
  { id: 'split', Icon: IconScissors, label: 'Split — click a clip to cut it' },
  { id: 'trim',  Icon: IconTrimEnds, label: 'Trim — drag inside a clip to set its start/end' },
  { id: 'fade',  Icon: IconFade, label: 'Fade — drag on a clip: left half = fade in, right half = fade out' },
  { id: 'erase', Icon: IconEraser, label: 'Erase — click a clip to delete it' },
  { id: 'mute',  Icon: IconVolume, label: 'Mute — click a clip to mute/unmute it' },
  { id: 'lock',  Icon: IconLock, label: 'Lock — click a clip to protect it from edits' },
  { id: 'listen', Icon: IconHeadphones, label: 'Listen — hold on a clip to audition it solo' },
]

export default function EditWindow({ songId, bpm, songTitle, onClose, onBack, backLabel = 'Back', onCheckUpdate, checkingUpdate, updateMsg }) {
  const {
    isPlaying, isPaused, playheadPos, songDuration, recording, globalReverb,
    getSongAudio, setPlaying, setPaused, updateSongTrack, toggleArm, setReverb,
    unsavedBySong, syncingBySong, roundTripLatency,
  } = useStore()

  const isCalibrated = typeof roundTripLatency === 'number' && roundTripLatency > 0
  const phone = usePhone()
  const headerW = phone ? HEADER_W_PHONE : HEADER_W
  const [moreOpen, setMoreOpen] = useState(false)   // phone: the sheet with the less-used controls
  const tapRef = useRef(null)                        // touch: a finger that went down on a lane
  const bgDownRef = useRef(false)                    // a press started on a sheet's backdrop
  const swallowClickRef = useRef(false)              // drop the click that ends a long press

  const isUnsaved = !!unsavedBySong[songId]
  const isSyncing = !!syncingBySong[songId]
  const [exporting, setExporting] = useState(false)
  // Editing tools (tools, zoom, grid, reverb, BPM, I/O) fold into one row behind
  // "Tools"; open by default on a wide screen, closed on a phone, remembered.
  const [showTools, setShowTools] = useState(() => {
    try { const v = localStorage.getItem('hmd_editor_tools'); if (v != null) return v === '1' } catch { /* private mode */ }
    return typeof window !== 'undefined' && window.innerWidth >= 900
  })
  const [showHints, setShowHints] = useState(false)
  function toggleTools() { setShowTools(v => { try { localStorage.setItem('hmd_editor_tools', v ? '0' : '1') } catch { /* private mode */ } return !v }) }
  async function handleExport() {
    setExporting(true)
    try {
      const wav = await exportMixdown(songId)
      const url = URL.createObjectURL(wav)
      const a = document.createElement('a')
      a.href = url
      a.download = `${(songTitle || 'HarmonieMD mix').replace(/[\\/:*?"<>|]/g, '').trim()} - mix.wav`
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch (e) {
      alert(e.message || 'Export failed')
    } finally {
      setExporting(false)
    }
  }

  async function handleSave() {
    const r = await saveSongToCloud(songId)
    if (r?.failed) alert(`${r.failed} part${r.failed > 1 ? 's' : ''} didn't upload${r.error ? `: ${r.error}` : ''}. Nothing was removed; press Save to try again.`)
  }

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
  const [dragOverLane, setDragOverLane] = useState(null) // trackKey currently dragged over
  const [selectedInput, setSelectedInput] = useState(() => { try { return localStorage.getItem('hmd_input_device') || '' } catch (e) { return '' } })
  const [selectedOutput, setSelectedOutput] = useState(() => { try { return localStorage.getItem('hmd_output_device') || '' } catch (e) { return '' } })
  const previewRef = useRef(null)
  const scrollRef = useRef(null)
  const laneCanvases = useRef({})
  const dragState = useRef(null)
  const playFromRef = useRef(0)

  const dur = songDuration || 60
  const songAudio = getSongAudio(songId)
  // Split-stem lanes only show for songs that have audio in them.
  const LANES = useMemo(() => ALL_LANES.filter(l => !['instrumental', 'lead_vocal', 'backing_vocals'].includes(l.key) || songAudio.tracks[l.key]?.hasAudio), [songAudio.tracks])
  const totalWidth = Math.max(600, dur * pxPerSec)

  const effBpm = bpmOverride || bpm
  const beatSec = effBpm ? 60 / effBpm : 1
  const gridSec = gridMode === 'beat' ? beatSec : gridMode === 'halfbeat' ? beatSec / 2 : gridMode === 'bar' ? beatSec * 4 : parseFloat(gridMode)

  const selectedClip = sel ? songAudio.tracks[sel.trackKey]?.clips.find(c => c.id === sel.clipId) : null
  // Every take covering the selected clip's span — the comping stack for that
  // spot, oldest first.
  const takeStack = selectedClip
    ? (songAudio.tracks[sel.trackKey]?.clips || [])
        .filter(c => !(c.startTime + c.duration <= selectedClip.startTime || c.startTime >= selectedClip.startTime + selectedClip.duration))
        .sort((a, b) => (a.takeNumber || 1) - (b.takeNumber || 1))
    : []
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

    // Superseded takes render first and faded, so the take you'll actually
    // hear always sits on top and reads as the committed performance.
    const ordered = [...track.clips].sort((a, b) => (a.active === false ? 0 : 1) - (b.active === false ? 0 : 1))

    for (const clip of ordered) {
      const clipX = clip.startTime * pxPerSec
      const clipW = Math.max(2, clip.duration * pxPerSec)
      const isSel = sel && sel.trackKey === laneKey && sel.clipId === clip.id
      const inactive = clip.active === false
      const r = 5 // rounded corners

      ctx.globalAlpha = inactive ? 0.35 : 1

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
        const takeLbl = (clip.takeNumber || 1) > 1 || inactive ? ` · T${clip.takeNumber || 1}` : ''
        ctx.fillText(
          (clip.muted ? `${lane.label} (muted)` : lane.label) + takeLbl + (inactive ? ' — unused' : ''),
          clipX + 5, 12
        )
      }

      // waveform — smooth mirrored envelope + brighter core (DAW quality)
      const peaks = clip.peaks
      if (peaks && peaks.length && !clip.muted) {
        const bars = Math.max(1, Math.floor(clipW))
        const waveTop = 15
        const waveH = H - 6 - waveTop
        const wcy = waveTop + waveH / 2
        const ampAt = (i, scale) => {
          const pi = Math.min(peaks.length - 1, Math.floor((i / bars) * peaks.length))
          return peaks[pi] === 0 ? 0.5 : Math.min(waveH / 2 - 1, Math.max(1, peaks[pi] * (waveH / 2) * (clip.gain ?? 1) * ampZoom * scale))
        }
        for (const [scale, alpha] of [[1, 0.45], [0.52, 0.95]]) {
          ctx.globalAlpha = alpha
          ctx.fillStyle = lane.color
          ctx.beginPath()
          ctx.moveTo(clipX, wcy)
          for (let i = 0; i <= bars; i++) ctx.lineTo(clipX + i, wcy - ampAt(Math.min(i, bars - 1), scale))
          for (let i = bars; i >= 0; i--) ctx.lineTo(clipX + i, wcy + ampAt(Math.min(i, bars - 1), scale))
          ctx.closePath()
          ctx.fill()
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

      // outline (selection = bright; locked = dashed)
      ctx.strokeStyle = isSel ? '#ffffff' : lane.color + '99'
      ctx.lineWidth = isSel ? 2 : 1
      if (clip.locked) ctx.setLineDash([5, 3])
      roundRect(ctx, clipX + 0.5, 3.5, clipW - 1, H - 7, r); ctx.stroke()
      ctx.setLineDash([])

      if (isSel && !clip.locked) {
        ctx.fillStyle = 'rgba(255,255,255,0.9)'
        ctx.fillRect(clipX, 15, TRIM_HANDLE_PX, H - 18)
        ctx.fillRect(clipX + clipW - TRIM_HANDLE_PX, 15, TRIM_HANDLE_PX, H - 18)
      }

      // lock badge — drawn shape (no emoji): shackle + body
      if (clip.locked && clipW > 22) {
        const lx = clipX + clipW - 15, ly = 18
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.5
        ctx.beginPath(); ctx.arc(lx + 4.5, ly + 3, 3, Math.PI, 0); ctx.stroke()
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
        roundRect(ctx, lx, ly + 3, 9, 7, 1.5); ctx.fill()
      }

      // local-only (unsaved) marker — small amber dot bottom-left
      if (String(clip.id).startsWith('local-') && clipW > 14) {
        ctx.fillStyle = '#fbbf24'
        ctx.beginPath(); ctx.arc(clipX + 7, H - 9, 2.5, 0, Math.PI * 2); ctx.fill()
      }

      ctx.globalAlpha = 1
    }
  }, [songAudio, LANES, pxPerSec, totalWidth, dur, sel, gridSec, gridMode, ampZoom])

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

  useEffect(() => { LANES.forEach(l => drawLane(l.key)) }, [drawLane, songAudio, LANES])

  const playheadX = playheadPos * dur * pxPerSec

  useEffect(() => {
    if (!isPlaying || isPaused) return
    const el = scrollRef.current
    if (!el) return
    if (playheadX < el.scrollLeft || playheadX > el.scrollLeft + el.clientWidth - headerW) {
      el.scrollLeft = Math.max(0, playheadX - 100)
    }
  }, [playheadX, isPlaying, isPaused, headerW])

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
      const cursorX = e.clientX - rect.left + el.scrollLeft - headerW
      const timeAtCursor = cursorX / pxPerSec
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
      const next = Math.max(6, Math.min(250, pxPerSec * factor))
      setPxPerSec(next)
      requestAnimationFrame(() => {
        el.scrollLeft = Math.max(0, timeAtCursor * next - (e.clientX - rect.left - headerW))
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [pxPerSec, headerW])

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
    return Math.max(0, (clientX - rect.left + el.scrollLeft - headerW) / pxPerSec)
  }

  function handleRulerClick(e) { doSeek(songId, Math.min(dur - 0.01, xToTime(e.clientX))) }

  // ── Lane mouse interactions, tool-dependent ──
  // Fingers: a tap does what a click does; a finger that lands on the
  // selected clip drags it; holding on a clip opens its actions. A swipe
  // anywhere else just scrolls the timeline.
  function onLanePointerDown(e, laneKey) {
    if (e.pointerType === 'mouse') return onLaneMouseDown(e, laneKey)
    const t = xToTime(e.clientX)
    const clip = songAudio.tracks[laneKey]?.clips.find(c => t >= c.startTime && t <= c.startTime + c.duration)
    if (clip && sel?.clipId === clip.id && ['arrow', 'trim', 'fade'].includes(tool) && !clip.locked) {
      e.preventDefault()
      return onLaneMouseDown(e, laneKey, true)
    }
    if (clip && tool === 'listen') return onLaneMouseDown(e, laneKey, true)
    const tap = { x: e.clientX, y: e.clientY, laneKey, id: e.pointerId, timer: null }
    if (clip) tap.timer = setTimeout(() => {
      if (tapRef.current !== tap) return
      tapRef.current = null
      swallowClickRef.current = true   // the finger lifting would otherwise tap whatever the sheet put under it
      setSel({ trackKey: laneKey, clipId: clip.id })
      setCtxMenu({ sheet: true, trackKey: laneKey, clipId: clip.id, time: t })
    }, 520)
    tapRef.current = tap
  }
  function onLanePointerMove(e) {
    const tap = tapRef.current
    if (tap && tap.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) { clearTimeout(tap.timer); tapRef.current = null }
  }
  function onLanePointerUp(e) {
    const tap = tapRef.current
    if (!tap || tap.id !== e.pointerId) return
    clearTimeout(tap.timer); tapRef.current = null
    onLaneMouseDown({ button: 0, clientX: tap.x, clientY: tap.y, pointerType: 'touch' }, tap.laneKey, false)
  }
  function onLanePointerCancel() { const tap = tapRef.current; if (tap) { clearTimeout(tap.timer); tapRef.current = null } }

  // drag: false = a tap (select, act, seek; never starts a drag)
  function onLaneMouseDown(e, laneKey, drag = true) {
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
        const stopPreview = () => { try { src.stop() } catch (er) {}; previewRef.current = null; window.removeEventListener('pointerup', stopPreview); window.removeEventListener('pointercancel', stopPreview) }
        window.addEventListener('pointerup', stopPreview)
        window.addEventListener('pointercancel', stopPreview)
      } catch (er) { console.warn('Listen failed', er) }
      return
    }
    if (tool === 'lock') { toggleClipLock(songId, laneKey, clip.id); return }
    // A locked clip can be selected and listened to — nothing else.
    if (clip.locked) {
      if (tool === 'arrow') setSel({ trackKey: laneKey, clipId: clip.id })
      return
    }
    if (tool === 'split') { splitClipAt(songId, laneKey, clip.id, snapTime(t, snapOn, gridSec)).then(ids => { if (ids) setSel({ trackKey: laneKey, clipId: ids[0] }) }); return }
    if (tool === 'erase') { deleteClip(songId, laneKey, clip.id); if (sel?.clipId === clip.id) setSel(null); return }
    if (tool === 'mute')  { toggleClipMute(songId, laneKey, clip.id); return }

    setSel({ trackKey: laneKey, clipId: clip.id })
    if (!drag) return

    const clipX = clip.startTime * pxPerSec
    const clipW = clip.duration * pxPerSec
    const el = scrollRef.current
    const rect = el.getBoundingClientRect()
    const localX = e.clientX - rect.left + el.scrollLeft - headerW

    let mode = 'move'
    if (tool === 'fade') mode = (localX - clipX < clipW / 2) ? 'fade-in' : 'fade-out'
    else if (tool === 'trim') mode = (localX - clipX < clipW / 2) ? 'trim-start' : 'trim-end'
    else { // arrow
      const handle = e.pointerType === 'touch' || e.pointerType === 'pen' ? 22 : TRIM_HANDLE_PX
      if (localX - clipX <= handle) mode = 'trim-start'
      else if (clipX + clipW - localX <= handle) mode = 'trim-end'
    }

    dragState.current = { mode, laneKey, clipId: clip.id, grabTime: t, origStart: clip.startTime, origDur: clip.duration, moved: false }
    window.addEventListener('pointermove', onDragMove)
    window.addEventListener('pointerup', onDragUp)
    window.addEventListener('pointercancel', onDragUp)
  }

  function onDragMove(e) {
    const ds = dragState.current
    if (!ds) return
    const t = xToTime(e.clientX)
    ds.moved = true
    const track = songAudio.tracks[ds.laneKey]
    const clip = track.clips.find(c => c.id === ds.clipId)
    if (!clip) return

    // Hold Alt while dragging = FREE adjust (ignores the grid even with Snap on)
    const useSnap = snapOn && !e.altKey

    if (ds.mode === 'move') {
      clip.startTime = snapTime(Math.max(0, ds.origStart + (t - ds.grabTime)), useSnap, gridSec)
    } else if (ds.mode === 'trim-start') {
      const newStart = snapTime(Math.max(0, Math.min(t, ds.origStart + ds.origDur - 0.1)), useSnap, gridSec)
      const d = newStart - clip.startTime
      clip.startTime = newStart; clip.duration -= d; clip.offset = (clip.offset || 0) + d
    } else if (ds.mode === 'trim-end') {
      clip.duration = snapTime(Math.max(clip.startTime + 0.1, t), useSnap, gridSec) - clip.startTime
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
    window.removeEventListener('pointermove', onDragMove)
    window.removeEventListener('pointerup', onDragUp)
    window.removeEventListener('pointercancel', onDragUp)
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
    onLanePointerCancel()
    if (phone) swallowClickRef.current = true
    setCtxMenu({ x: e.clientX, y: e.clientY, trackKey: laneKey, clipId: clip.id, time: t, sheet: phone })
  }

  const ctxLocked = ctxMenu ? !!songAudio.tracks[ctxMenu.trackKey]?.clips.find(c => c.id === ctxMenu.clipId)?.locked : false

  async function ctxAction(action) {
    const m = ctxMenu
    setCtxMenu(null)
    if (!m) return
    if (action === 'lock') { toggleClipLock(songId, m.trackKey, m.clipId); return }
    // Everything below modifies the clip — blocked while locked.
    const target = songAudio.tracks[m.trackKey]?.clips.find(c => c.id === m.clipId)
    if (target?.locked) return
    if (action === 'split') { const ids = await splitClipAt(songId, m.trackKey, m.clipId, snapTime(m.time, snapOn, gridSec)); if (ids) setSel({ trackKey: m.trackKey, clipId: ids[0] }) }
    else if (action === 'quantize') { if (target) await moveClip(songId, m.trackKey, m.clipId, Math.max(0, snapTime(target.startTime, true, gridSec))) }
    else if (action === 'duplicate') { const id = await duplicateClip(songId, m.trackKey, m.clipId); if (id) setSel({ trackKey: m.trackKey, clipId: id }) }
    else if (action === 'mute') toggleClipMute(songId, m.trackKey, m.clipId)
    else if (action === 'normalize') await normalizeClip(songId, m.trackKey, m.clipId)
    else if (action === 'reverse') await reverseClip(songId, m.trackKey, m.clipId)
    else if (action === 'fadeboth') await setClipFade(songId, m.trackKey, m.clipId, 0.5, 0.5)
    else if (action === 'nofades') await setClipFade(songId, m.trackKey, m.clipId, 0, 0)
    else if (action === 'crossfade') { const r = await crossfadeClips(songId, m.trackKey, m.clipId); if (r?.error) alert(r.error) }
    else if (action === 'delete') { await deleteClip(songId, m.trackKey, m.clipId); setSel(null) }
  }

  // Toolbar clip actions — no-ops while the clip is locked
  async function doSplit() { if (sel && !selectedClip?.locked) { const ids = await splitClipAt(songId, sel.trackKey, sel.clipId, playheadPos * dur); if (ids) setSel({ trackKey: sel.trackKey, clipId: ids[0] }) } }
  async function doDuplicate() { if (sel) { const id = await duplicateClip(songId, sel.trackKey, sel.clipId); if (id) setSel({ trackKey: sel.trackKey, clipId: id }) } }
  async function doNudge(dir) {
    if (!sel || !selectedClip || selectedClip.locked) return
    const step = snapOn ? gridSec : 0.05
    await moveClip(songId, sel.trackKey, sel.clipId, Math.max(0, (snapOn ? snapTime(selectedClip.startTime, true, gridSec) : selectedClip.startTime) + dir * step))
  }
  async function doDelete() { if (sel && !selectedClip?.locked) { await deleteClip(songId, sel.trackKey, sel.clipId); setSel(null) } }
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
      else if (e.key === '7') setTool('lock')
      else if (e.key === '8') setTool('listen')
      else if (e.code === 'Space') {
        e.preventDefault()
        if (!isPlaying) handlePlay(); else if (isPaused) handleResume(); else handlePause()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sel, isPlaying, isPaused, playheadPos, dur])

  useEffect(() => {
    function swallow(e) { if (swallowClickRef.current) { swallowClickRef.current = false; e.stopPropagation(); e.preventDefault() } }
    function arm(e) { if (e.pointerType !== 'touch') swallowClickRef.current = false }
    window.addEventListener('click', swallow, true)
    window.addEventListener('pointerdown', arm, true)
    return () => { window.removeEventListener('click', swallow, true); window.removeEventListener('pointerdown', arm, true) }
  }, [])

  useEffect(() => {
    function closeMenu() { setCtxMenu(m => (m?.sheet ? m : null)) }
    window.addEventListener('click', closeMenu)
    return () => window.removeEventListener('click', closeMenu)
  }, [])

  // Dropping a file replaces the WHOLE lane, same as the empty-lane click-to-
  // upload flow (drop-to-place-at-time isn't supported here — use the
  // Library's Edit modal or record in place for exact positioning).
  function handleLaneDrop(e, trackKey) {
    e.preventDefault()
    setDragOverLane(null)
    const file = e.dataTransfer.files?.[0]
    if (file) addAudioFile(songId, trackKey, file).then(r => { if (r.error) alert(r.error) })
  }

  function runBpmDetect() {
    const songClip = songAudio.tracks['song']?.clips?.[0]
    if (!songClip?.audioBuffer) { setBpmDetect({ state: 'error', msg: 'Upload a song track first.' }); return }
    setBpmDetect({ state: 'running' })
    setTimeout(() => {
      const v = detectBPM(songClip.audioBuffer)
      setBpmDetect(v ? { state: 'result', value: v } : { state: 'error', msg: 'Could not detect a clear tempo.' })
    }, 30)
  }
  async function toggleDevices() {
    if (!devOpen) {
      try {
        await navigator.mediaDevices.getUserMedia({ audio: true }).then(s => s.getTracks().forEach(t => t.stop()))
        const devs = await navigator.mediaDevices.enumerateDevices()
        setInputDevices(devs.filter(d => d.kind === 'audioinput'))
        setOutputDevices(devs.filter(d => d.kind === 'audiooutput'))
      } catch (e) { console.warn('Device enumeration failed', e) }
    }
    setDevOpen(v => !v)
  }
  const gridOptions = (
    <>
      {effBpm && <option value="bar">Bar ({effBpm} BPM)</option>}
      {effBpm && <option value="beat">Beat</option>}
      {effBpm && <option value="halfbeat">1/2 Beat</option>}
      <option value="2">2 s</option>
      <option value="1">1 s</option>
      <option value="0.5">1/2 s</option>
      <option value="0.25">1/4 s</option>
    </>
  )
  const saveLabel = isSyncing ? <><IconRefresh size={13} style={{ animation: 'spin 1s linear infinite' }} /> Saving…</>
    : isUnsaved ? <><IconCloudUp size={13} /> Save</>
    : <><IconCloudCheck size={13} style={{ color: 'var(--green)' }} /> Saved</>
  const transportBtns = (
    <>
      {!isPlaying ? <button className="btn bplay" onClick={handlePlay} title="Play (Space)" aria-label="Play"><IconPlay size={14} /></button>
        : isPaused ? <button className="btn bplay" onClick={handleResume} title="Resume (Space)" aria-label="Resume"><IconPlay size={14} /></button>
        : <button className="btn bpause" onClick={handlePause} title="Pause (Space)" aria-label="Pause"><IconPause size={14} /></button>}
      <button className="btn bstop" onClick={handleStop} disabled={!isPlaying} title="Stop" aria-label="Stop"><IconStop size={14} /></button>
      {canRecordHere && <button
        className={`btn${anyRecording ? ' bstop' : ''}`}
        onClick={handleRecord}
        disabled={!armedLane && !anyRecording}
        title={armedLane ? `Record to ${armedLane.label}` : 'ARM a lane first'}
        style={{ display: 'flex', alignItems: 'center', gap: 6, ...(anyRecording ? { animation: 'rpulse 1s infinite' } : {}) }}
      ><IconRecord size={13} style={{ color: anyRecording ? '#fff' : 'var(--red)' }} /> {anyRecording ? 'Stop Rec' : armedLane ? `Rec → ${armedLane.label}` : 'Rec'}</button>}
    </>
  )

  function zoomIn() { setPxPerSec(p => Math.min(250, p * 1.4)) }
  function zoomOut() { setPxPerSec(p => Math.max(6, p / 1.4)) }
  function zoomFit() { const el = scrollRef.current; if (el) setPxPerSec(Math.max(6, (el.clientWidth - headerW - 20) / dur)) }

  function fmt(s) {
    const m = Math.floor(s / 60), sec = Math.floor(s % 60), cs = Math.floor((s % 1) * 100)
    return `${m}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
  }

  const cursorForTool = { arrow: 'default', split: 'crosshair', trim: 'col-resize', fade: 'ew-resize', erase: 'not-allowed', mute: 'pointer', listen: 'zoom-in' }[tool]

  const tickEvery = pxPerSec > 60 ? 1 : pxPerSec > 24 ? 5 : pxPerSec > 12 ? 10 : 30
  const ticks = []; for (let t = 0; t <= dur; t += tickEvery) ticks.push(t)

  return (
    <div className="theme-dark edit-window" style={{ position: 'fixed', inset: 0, background: 'var(--bg)', zIndex: 300, display: 'flex', flexDirection: 'column' }}>
      {/* ── Top bar: phones get a compact version, the rest goes in a sheet ── */}
      {phone ? (
        <div className="ew-ptop">
          <div className="ew-prow">
            {onBack && <button className="ew-pback" onClick={onBack} aria-label={`Back to ${backLabel}`}><IconChevronLeft size={18} /> {backLabel}</button>}
            <span className="ew-ptitle">{songTitle || 'Studio'}</span>
            <button className={`btn ew-psave${isUnsaved ? ' btn-primary' : ''}`} onClick={handleSave} disabled={isSyncing || !isUnsaved}
              title={isUnsaved ? 'Upload local recordings & edits so the team can hear them' : 'All changes saved to the cloud'}>{saveLabel}</button>
            <button className="ew-icon ew-more-btn" onClick={() => setMoreOpen(true)} aria-label="More controls" aria-expanded={moreOpen}><IconMore /></button>
          </div>
          <div className="ew-prow">
            <div className="ew-ptransport">{transportBtns}</div>
            <span className="ew-ptime">{fmt(playheadPos * dur)}<small> / {fmt(dur)}</small></span>
            <button className={`btn ew-psnap${snapOn ? ' bloop' : ''}`} onClick={() => setSnapOn(v => !v)} aria-pressed={snapOn}><IconMagnet size={13} /> Snap</button>
          </div>
          <div className="ew-ptools" role="toolbar" aria-label="Editing tools">
            {TOOLS.map(tl => (
              <button key={tl.id} className={`ew-tool${tool === tl.id ? ' on' : ''}`} onClick={() => setTool(tl.id)} aria-pressed={tool === tl.id} aria-label={tl.label.split(' — ')[0]}>
                <tl.Icon size={16} /><span>{tl.label.split(' — ')[0]}</span>
              </button>
            ))}
            <span className="ew-sep" />
            <button className="ew-tool" onClick={zoomOut} aria-label="Zoom out"><IconZoomOut size={16} /><span>Out</span></button>
            <button className="ew-tool" onClick={zoomIn} aria-label="Zoom in"><IconZoomIn size={16} /><span>In</span></button>
            <button className="ew-tool" onClick={zoomFit} aria-label="Fit whole song"><IconFit size={16} /><span>Fit</span></button>
          </div>
          {canRecordHere && !isCalibrated && (
            <button className="ew-pwarn" onClick={() => setDevOpen(true)}><IconAlert size={12} /> Recording sync isn't measured yet. Tap to calibrate.</button>
          )}
          {updateMsg && <div className="ew-pmsg">{updateMsg}</div>}
        </div>
      ) : (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: '1px solid var(--border)', background: 'rgba(16,28,23,.85)', backdropFilter: 'blur(12px)', flexShrink: 0, flexWrap: 'wrap' }}>
        {onBack && <button className="btn" onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><IconChevronLeft size={13} /> {backLabel}</button>}

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {transportBtns}
          {canRecordHere && !isCalibrated && (
            <button className="btn" onClick={() => setDevOpen(true)}
              title="Your audio hardware's latency hasn't been measured yet, so recordings may land behind the beat. Click to calibrate."
              style={{ fontSize: 10, display: 'flex', alignItems: 'center', gap: 5, color: 'var(--yellow)', borderColor: 'var(--yellow)' }}>
              <IconAlert size={11} /> Calibrate sync
            </button>
          )}
        </div>

        {/* Save to cloud — local work goes online ONLY here */}
        <button
          className={`btn${isUnsaved ? ' btn-primary' : ''}`}
          onClick={handleSave}
          disabled={isSyncing || !isUnsaved}
          title={isUnsaved ? 'Upload local recordings & edits so the team can hear them' : 'All changes saved to the cloud'}
          style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}
        >
          {saveLabel}
        </button>

        {updateMsg && <span style={{ fontSize: 11, color: 'var(--accent2)' }}>{updateMsg}</span>}

        <button className={`btn${showTools ? ' bloop' : ''}`} style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }}
          onClick={toggleTools} aria-expanded={showTools} title="Show or hide the editing tools"><IconSliders size={12} /> Tools</button>
        <MoreMenu title={songTitle || 'Editor'} label="More editor options" items={[
          { label: exporting ? 'Exporting the mix…' : isPlaying ? 'Export mix (stop playback first)' : 'Export mix as WAV', onClick: () => { if (!exporting && !isPlaying) handleExport() } },
          { label: checkingUpdate ? 'Checking for updates…' : 'Check for updates', hidden: !onCheckUpdate, onClick: () => { if (!checkingUpdate) onCheckUpdate() } },
          { label: 'Classic view: chords, harmony, reverb', onClick: onClose },
          { label: showHints ? 'Hide keyboard shortcuts' : 'Show keyboard shortcuts', onClick: () => setShowHints(v => !v) },
        ]} />

        {showTools && <div className="ew-tools">
          <button className={`btn${rtz ? ' bloop' : ''}`} onClick={() => setRtz(v => !v)} title="Return to start position on Stop" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }}><IconRTZ size={12} /> RTZ</button>
          {effBpm && <button className={`btn${clickOn ? ' bloop' : ''}`} onClick={() => setClickOn(v => !v)} title={`Metronome (${effBpm} BPM)`} style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }}><IconMetronome size={12} /> Click</button>}
        {/* Tools */}
        <div style={{ display: 'flex', gap: 2, background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 8, padding: 3 }}>
          {TOOLS.map((tl, i) => (
            <button key={tl.id}
              className="xbtn"
              onClick={() => setTool(tl.id)}
              title={`${tl.label} (${i + 1})`}
              style={tool === tl.id ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' } : undefined}
            ><tl.Icon size={13} /></button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button className="ibtn" onClick={zoomOut} title="Zoom out (or mouse wheel)"><IconZoomOut size={13} /></button>
          <button className="ibtn" onClick={zoomIn} title="Zoom in (or mouse wheel)"><IconZoomIn size={13} /></button>
          <button className="btn" onClick={zoomFit} style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }} title="Fit whole song"><IconFit size={12} /> Fit</button>
          <label style={{ fontSize: 10, color: 'var(--muted)', marginLeft: 4 }}>Amp</label>
          <input type="range" min="0.4" max="3" step="0.1" value={ampZoom} onChange={e => setAmpZoom(parseFloat(e.target.value))} style={{ width: 60, accentColor: 'var(--accent)' }} title="Vertical waveform zoom" />
        </div>

        <button className={`btn${snapOn ? ' bloop' : ''}`} style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }} onClick={() => setSnapOn(s => !s)}><IconMagnet size={12} /> Snap</button>
        <select value={gridMode} onChange={e => setGridMode(e.target.value)} style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text)', fontSize: 11, padding: '4px 6px' }}>
          {gridOptions}
        </select>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <label style={{ fontSize: 10, color: 'var(--muted)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 4 }}><IconSliders size={11} /> Reverb</label>
          <input type="range" min="0" max="1" step="0.01" value={globalReverb} onChange={handleReverbChange} style={{ width: 80, accentColor: 'var(--accent2)' }} />
          <span style={{ fontSize: 11, fontFamily: 'JetBrains Mono, monospace', color: 'var(--accent2)' }}>{Math.round(globalReverb * 100)}%</span>
        </div>

        <button className="btn" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }} onClick={runBpmDetect} title="Analyze the song track and suggest a BPM"><IconGauge size={12} /> BPM{effBpm ? ` (${effBpm})` : ''}</button>
        <button className={`btn${inspectorOpen ? ' bloop' : ''}`} style={{ fontSize: 11 }} onClick={() => setInspectorOpen(v => !v)} title="Inspector panel"><IconInfo size={12} /></button>
        {canRecordHere && <button className={`btn${devOpen ? ' bloop' : ''}`} style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }} onClick={toggleDevices} title="Audio interface: input & output devices"><IconSliders size={12} /> I/O</button>}
        </div>}

        <div style={{ marginLeft: 'auto', fontSize: 15, fontFamily: 'JetBrains Mono, monospace', fontWeight: 600, color: 'var(--accent-hi)' }}>
          {fmt(playheadPos * dur)} <span style={{ color: 'var(--muted)', fontSize: 12 }}>/ {fmt(dur)}</span>
        </div>
      </div>
      )}

      {/* ── Phone: the less-used controls ── */}
      {phone && moreOpen && (
        <div className="ew-sheet-bg" onClick={() => setMoreOpen(false)}>
          <div className="ew-sheet" role="dialog" aria-label="More controls" onClick={e => e.stopPropagation()}>
            <div className="ew-sheet-h"><b>Studio</b><button className="ew-sheet-close" onClick={() => setMoreOpen(false)}>Done</button></div>
            <div className="ew-sheet-grid">
              <button className="ew-cell" onClick={() => { setMoreOpen(false); onClose() }}><IconGrid size={18} /> Classic view</button>
              <button className={`ew-cell${rtz ? ' on' : ''}`} onClick={() => setRtz(v => !v)} aria-pressed={rtz}><IconRTZ size={18} /> Back to start on Stop</button>
              {effBpm && <button className={`ew-cell${clickOn ? ' on' : ''}`} onClick={() => setClickOn(v => !v)} aria-pressed={clickOn}><IconMetronome size={18} /> Click ({effBpm} BPM)</button>}
              <button className="ew-cell" onClick={() => { setMoreOpen(false); runBpmDetect() }}><IconGauge size={18} /> Find the tempo{effBpm ? ` (${effBpm})` : ''}</button>
              <button className="ew-cell" onClick={handleExport} disabled={exporting || isPlaying}>{exporting ? <IconRefresh size={18} style={{ animation: 'spin 1s linear infinite' }} /> : <IconDownload size={18} />} {exporting ? 'Exporting…' : isPlaying ? 'Stop to export the mix' : 'Export the mix'}</button>
              {onCheckUpdate && <button className="ew-cell" onClick={onCheckUpdate} disabled={checkingUpdate}><IconRefresh size={18} style={checkingUpdate ? { animation: 'spin 1s linear infinite' } : undefined} /> {checkingUpdate ? 'Checking…' : updateMsg || 'Check for updates'}</button>}
              <button className={`ew-cell${inspectorOpen ? ' on' : ''}`} onClick={() => { setMoreOpen(false); setInspectorOpen(true) }}><IconInfo size={18} /> Clip details</button>
              {canRecordHere && <button className={`ew-cell${devOpen ? ' on' : ''}`} onClick={() => { setMoreOpen(false); toggleDevices() }}><IconMic size={18} /> Mic, output and sync</button>}
            </div>
            <label className="ew-field"><span>Grid</span>
              <select value={gridMode} onChange={e => setGridMode(e.target.value)}>{gridOptions}</select>
            </label>
            <label className="ew-field"><span>Waveform height</span>
              <input type="range" min="0.4" max="3" step="0.1" value={ampZoom} onChange={e => setAmpZoom(parseFloat(e.target.value))} />
            </label>
            <label className="ew-field"><span>Vocal reverb</span>
              <input type="range" min="0" max="1" step="0.01" value={globalReverb} onChange={handleReverbChange} />
              <em>{Math.round(globalReverb * 100)}%</em>
            </label>
          </div>
        </div>
      )}

      {/* ── Selected clip toolbar ── */}
      {selectedClip && !phone && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '7px 16px', borderBottom: '1px solid var(--border)', background: 'var(--panel)', flexShrink: 0, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px' }}>Clip</span>
          {selectedClip.locked && <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: 'var(--accent2)' }}><IconLock size={11} /> Locked</span>}
          <button className="btn" onClick={doSplit} disabled={selectedClip.locked} title="Split at playhead (S)" style={{ display: 'flex', alignItems: 'center', gap: 5 }}><IconScissors size={12} /> Split</button>
          <button className="btn" disabled={selectedClip.locked} title="Snap this clip's start onto the nearest grid line" style={{ display: 'flex', alignItems: 'center', gap: 5 }}
            onClick={() => moveClip(songId, sel.trackKey, sel.clipId, Math.max(0, snapTime(selectedClip.startTime, true, gridSec)))}><IconMagnet size={12} /> Quantize</button>
          <button className="btn" onClick={doDuplicate} title="Duplicate (D)" style={{ display: 'flex', alignItems: 'center', gap: 5 }}><IconCopy size={12} /> Dup</button>
          <button className="btn" onClick={() => toggleClipMute(songId, sel.trackKey, sel.clipId)} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><IconVolume size={12} /> {selectedClip.muted ? 'Unmute' : 'Mute'}</button>
          <button className="btn" onClick={() => toggleClipLock(songId, sel.trackKey, sel.clipId)} title="Protect this clip from edits" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>{selectedClip.locked ? <IconLock size={12} /> : <IconLock size={12} />} {selectedClip.locked ? 'Unlock' : 'Lock'}</button>
          <button className="btn btn-red" onClick={doDelete} disabled={selectedClip.locked} title="Delete (Del)"><IconTrash size={12} /></button>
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
          {bpmDetect.state === 'running' && <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><IconGauge size={13} /> Analyzing tempo…</span>}
          {bpmDetect.state === 'error' && <><span style={{ color: 'var(--red)' }}>{bpmDetect.msg}</span><button className="btn" style={{ fontSize: 11 }} onClick={() => setBpmDetect(null)}>Dismiss</button></>}
          {bpmDetect.state === 'result' && (
            <>
              <span>Detected tempo: <b style={{ color: 'var(--accent-hi)', fontFamily: 'JetBrains Mono, monospace' }}>{bpmDetect.value} BPM</b></span>
              <button className="btn btn-primary" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }} onClick={async () => { setBpmOverride(bpmDetect.value); await applyDetectedBPM(songId, bpmDetect.value); setBpmDetect(null) }}><IconCheck size={12} /> Use this tempo</button>
              <button className="btn" style={{ fontSize: 11 }} onClick={() => setBpmDetect(null)}>Keep {bpm || 'current'} BPM</button>
            </>
          )}
        </div>
      )}

      {devOpen && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '8px 16px', borderBottom: '1px solid var(--border)', background: 'var(--panel)', flexShrink: 0, fontSize: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 10, color: 'var(--muted)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 4 }}><IconMic size={11} /> Input</span>
          <select value={selectedInput} onChange={e => { setSelectedInput(e.target.value); try { e.target.value ? localStorage.setItem('hmd_input_device', e.target.value) : localStorage.removeItem('hmd_input_device') } catch (er) {} }}
            style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text)', fontSize: 11, padding: '4px 6px', maxWidth: 240 }}>
            <option value=''>System default</option>
            {inputDevices.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone'}</option>)}
          </select>
          <span style={{ fontSize: 10, color: 'var(--muted)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 4 }}><IconVolume size={11} /> Output</span>
          {('setSinkId' in AudioContext.prototype) ? (
            <select value={selectedOutput} onChange={async e => {
              setSelectedOutput(e.target.value)
              try { e.target.value ? localStorage.setItem('hmd_output_device', e.target.value) : localStorage.removeItem('hmd_output_device') } catch (er) {}
              try { await getCtx().setSinkId(e.target.value || '') } catch (er) { alert('Could not switch output: ' + er.message) }
            }} style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text)', fontSize: 11, padding: '4px 6px', maxWidth: 240 }}>
              <option value=''>System default</option>
              {outputDevices.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Output'}</option>)}
            </select>
          ) : <span style={{ color: 'var(--muted)' }}>Output switching not supported in this browser — use system settings</span>}
          <span style={{ fontSize: 10, color: 'var(--muted2)' }}>Input applies to the next recording</span>
        </div>
      )}

      {devOpen && (
        <div style={{ padding: '10px 16px 0', flexShrink: 0 }}>
          <SyncCalibrator />
        </div>
      )}

      {/* ── Timeline ── */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
      <div ref={scrollRef} style={{ flex: 1, overflow: 'auto', position: 'relative' }}>
        <div style={{ display: 'flex', minWidth: headerW + totalWidth }}>
          <div style={{ width: headerW, flexShrink: 0, position: 'sticky', left: 0, zIndex: 5, background: 'var(--surface)', borderRight: '1px solid var(--border)' }}>
            <div style={{ height: RULER_H, borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', paddingLeft: phone ? 8 : 12, fontSize: 10, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px' }}>Tracks</div>
            {LANES.map(lane => {
              const track = songAudio.tracks[lane.key]
              const isRec = recording[lane.key]
              return (
                <div key={lane.key} style={{ height: LANE_H, borderBottom: '1px solid var(--border-soft)', padding: phone ? '6px 6px 6px 8px' : '6px 10px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4, background: isRec ? 'rgba(255,107,107,.08)' : track?.armed ? 'rgba(255,107,107,.04)' : 'transparent' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div style={{ width: 3, height: 16, background: lane.color, borderRadius: 2, boxShadow: `0 0 6px ${lane.color}` }} />
                    <span style={{ fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lane.label}</span>
                    {isRec && <span style={{ fontSize: 8, color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 3 }}><IconRecord size={8} /> REC</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 3 }}>
                    <button className={`xbtn${track?.muted ? ' on-m' : ''}`} style={phone ? { width: 26, height: 26, fontSize: 11 } : { width: 22, height: 20, fontSize: 10 }} onClick={() => { const nm = !track?.muted; updateSongTrack(songId, lane.key, { muted: nm }); applyMuteSoloLiveDirect(songId, lane.key, { ...track, muted: nm }) }} title="Mute">M</button>
                    <button className={`xbtn${track?.solo ? ' on-s' : ''}`} style={phone ? { width: 26, height: 26, fontSize: 11 } : { width: 22, height: 20, fontSize: 10 }} onClick={() => { const ns = !track?.solo; updateSongTrack(songId, lane.key, { solo: ns }); applyMuteSoloLiveDirect(songId, lane.key, { ...track, solo: ns }) }} title="Solo">S</button>
                    {canRecordHere && lane.key !== 'song' && (
                      <button className={`xbtn${track?.armed ? ' on-m' : ''}`} style={phone ? { width: 26, height: 26, fontSize: 12 } : { width: 30, height: 20, fontSize: 8 }} onClick={() => toggleArm(songId, lane.key)} title="Arm for recording" aria-label="Arm for recording">{phone ? '●' : '●ARM'}</button>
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
              <div key={lane.key} style={{
                height: LANE_H, borderBottom: '1px solid var(--border-soft)', position: 'relative',
                outline: dragOverLane === lane.key ? '2px solid var(--accent)' : undefined, outlineOffset: -2,
                background: dragOverLane === lane.key ? 'rgba(124,106,247,0.12)' : undefined,
              }}
                onPointerDown={e => onLanePointerDown(e, lane.key)}
                onPointerMove={onLanePointerMove}
                onPointerUp={onLanePointerUp}
                onPointerCancel={onLanePointerCancel}
                onContextMenu={e => onLaneContextMenu(e, lane.key)}
                onDragOver={e => { e.preventDefault(); setDragOverLane(lane.key) }}
                onDragLeave={() => setDragOverLane(d => d === lane.key ? null : d)}
                onDrop={e => handleLaneDrop(e, lane.key)}
                title="Drag an audio file here to upload (replaces this lane's audio)">
                <canvas ref={el => { laneCanvases.current[lane.key] = el; if (el) drawLane(lane.key) }} style={{ width: totalWidth, height: LANE_H, display: 'block', cursor: cursorForTool, touchAction: sel?.trackKey === lane.key ? 'none' : 'pan-x pan-y', WebkitTouchCallout: 'none', userSelect: 'none' }} />
              </div>
            ))}

            <div style={{ position: 'absolute', left: playheadX, top: 0, bottom: 0, width: 2, background: '#fff', boxShadow: '0 0 8px rgba(255,255,255,.6)', pointerEvents: 'none', zIndex: 10 }}>
              <div style={{ position: 'absolute', top: 0, left: -5, width: 0, height: 0, borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderTop: '7px solid #fff' }} />
            </div>
          </div>
        </div>
      </div>

      {inspectorOpen && !phone && (
        <div style={{ width: 218, flexShrink: 0, borderLeft: '1px solid var(--border)', background: 'var(--surface)', padding: '12px 14px', overflowY: 'auto' }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.7px', color: 'var(--muted)', marginBottom: 10 }}>Inspector</div>
          {!selectedClip ? (
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>Select a clip to see its properties.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9, fontSize: 11 }}>
              <div><div style={{ color: 'var(--muted)', fontSize: 9, textTransform: 'uppercase' }}>Track</div>{LANES.find(l => l.key === sel.trackKey)?.label}</div>

              {/* ── Takes ── every recording of this spot is kept; pick which one plays */}
              {takeStack.length > 1 && (
                <div>
                  <div style={{ color: 'var(--muted)', fontSize: 9, textTransform: 'uppercase', marginBottom: 5 }}>
                    Takes ({takeStack.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {takeStack.map(t => {
                      const isActive = t.active !== false
                      return (
                        <button key={t.id}
                          onClick={() => { setActiveTake(songId, sel.trackKey, t.id); setSel({ trackKey: sel.trackKey, clipId: t.id }) }}
                          title={isActive ? 'Currently used' : 'Use this take instead'}
                          style={{
                            display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px', borderRadius: 6,
                            border: `1px solid ${isActive ? 'var(--green)' : 'var(--border)'}`,
                            background: isActive ? 'rgba(52,211,153,0.12)' : 'var(--panel2)',
                            color: isActive ? 'var(--green)' : 'var(--muted)',
                            fontSize: 10, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left',
                          }}>
                          {isActive ? <IconCheck size={10} /> : <span style={{ width: 10 }} />}
                          Take {t.takeNumber || 1}
                          <span style={{ marginLeft: 'auto', opacity: .7 }}>{t.duration.toFixed(1)}s</span>
                        </button>
                      )
                    })}
                  </div>
                  <div style={{ fontSize: 9, color: 'var(--muted)', marginTop: 5, lineHeight: 1.4 }}>
                    Older takes are kept, not deleted — switch back any time.
                  </div>
                </div>
              )}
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
              <div><div style={{ color: 'var(--muted)', fontSize: 9, textTransform: 'uppercase' }}>Locked</div>{selectedClip.locked ? 'Yes' : 'No'}</div>
              <div><div style={{ color: 'var(--muted)', fontSize: 9, textTransform: 'uppercase' }}>Cloud</div>
                {selectedClip.filePath
                  ? <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--green)' }}><IconCloudCheck size={12} /> Saved</span>
                  : <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#fbbf24' }}><IconCloudUp size={12} /> On this device — press Save</span>}
              </div>
            </div>
          )}
        </div>
      )}
      </div>

      {/* ── Phone: clip details as a sheet, with the gain and fade sliders ── */}
      {inspectorOpen && phone && (
        <div className="ew-sheet-bg" onClick={() => setInspectorOpen(false)}>
          <div className="ew-sheet" role="dialog" aria-label="Clip details" onClick={e => e.stopPropagation()}>
            <div className="ew-sheet-h"><b>{selectedClip ? LANES.find(l => l.key === sel.trackKey)?.label : 'Clip details'}</b><button className="ew-sheet-close" onClick={() => setInspectorOpen(false)}>Done</button></div>
            {!selectedClip ? <p className="ew-note">Tap a clip on the timeline to select it.</p> : (
              <>
                <label className="ew-field"><span>Volume</span>
                  <input type="range" min="0" max="2" step="0.05" value={selectedClip.gain ?? 1} onChange={onGain} />
                  <em>{Math.round((selectedClip.gain ?? 1) * 100)}%</em>
                </label>
                <label className="ew-field"><span>Fade in</span>
                  <input type="range" min="0" max={Math.max(0.1, selectedClip.duration / 2)} step="0.05" value={selectedClip.fade_in ?? 0} onChange={onFadeIn} disabled={selectedClip.locked} />
                  <em>{(selectedClip.fade_in ?? 0).toFixed(1)}s</em>
                </label>
                <label className="ew-field"><span>Fade out</span>
                  <input type="range" min="0" max={Math.max(0.1, selectedClip.duration / 2)} step="0.05" value={selectedClip.fade_out ?? 0} onChange={onFadeOut} disabled={selectedClip.locked} />
                  <em>{(selectedClip.fade_out ?? 0).toFixed(1)}s</em>
                </label>
                <label className="ew-field"><span>Starts at (s)</span>
                  <input type="number" inputMode="decimal" step="0.01" min="0" defaultValue={selectedClip.startTime.toFixed(2)} key={selectedClip.id + selectedClip.startTime} disabled={selectedClip.locked}
                    onBlur={e => { const v = parseFloat(e.target.value); if (!isNaN(v)) moveClip(songId, sel.trackKey, sel.clipId, Math.max(0, v)) }} />
                </label>
                <p className="ew-note">{fmt(selectedClip.startTime)} to {fmt(selectedClip.startTime + selectedClip.duration)} · {selectedClip.duration.toFixed(2)}s{selectedClip.locked ? ' · locked' : ''} · {selectedClip.filePath ? 'saved to the team' : 'on this phone only, press Save'}</p>
                {takeStack.length > 1 && (
                  <div className="ew-takes">
                    <span>Takes ({takeStack.length}): older takes are kept, pick the one that plays</span>
                    <div>{takeStack.map(t => {
                      const isActive = t.active !== false
                      return <button key={t.id} className={isActive ? 'on' : ''} onClick={() => { setActiveTake(songId, sel.trackKey, t.id); setSel({ trackKey: sel.trackKey, clipId: t.id }) }}>{isActive && <IconCheck size={12} />} Take {t.takeNumber || 1} · {t.duration.toFixed(1)}s</button>
                    })}</div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Context menu ── */}
      {ctxMenu && (phone || ctxMenu.sheet) && (
        <div className="ew-sheet-bg" onPointerDown={e => { if (e.target === e.currentTarget) bgDownRef.current = true }}
          onClick={e => { if (e.target === e.currentTarget && bgDownRef.current) setCtxMenu(null); bgDownRef.current = false }}>
          <div className="ew-sheet" role="menu" aria-label="Clip actions" onClick={e => e.stopPropagation()}>
            <div className="ew-sheet-h"><b>{LANES.find(l => l.key === ctxMenu.trackKey)?.label || 'Clip'}</b><button className="ew-sheet-close" onClick={() => setCtxMenu(null)}>Cancel</button></div>
            <div className="ew-menu">
              {[
                ['split', IconScissors, ctxMenu.atPlayhead ? 'Split at the playhead' : 'Split here'],
                ['quantize', IconMagnet, 'Snap start to the grid'],
                ['duplicate', IconCopy, 'Duplicate'],
                ['mute', IconVolume, 'Mute or unmute'],
                ['lock', IconLock, ctxLocked ? 'Unlock' : 'Lock'],
                ['normalize', IconNormalize, 'Normalize'],
                ['reverse', IconReverse, 'Reverse'],
                ['fadeboth', IconFade, 'Fade 0.5s in and out'],
                ['crossfade', IconCrossfade, 'Crossfade with next'],
                ['nofades', IconFlat, 'Remove fades'],
                ['delete', IconTrash, 'Delete'],
              ].map(([act, Ic, label]) => (
                <button key={act} role="menuitem" className={act === 'delete' ? 'bad' : ''} disabled={ctxLocked && act !== 'lock' && act !== 'duplicate'} onClick={() => ctxAction(act)}><Ic size={17} /> {label}</button>
              ))}
            </div>
          </div>
        </div>
      )}
      {ctxMenu && !phone && !ctxMenu.sheet && (
        <div style={{ position: 'fixed', left: ctxMenu.x, top: ctxMenu.y, zIndex: 500, background: 'var(--panel)', border: '1px solid var(--border-strong)', borderRadius: 10, boxShadow: 'var(--shadow-lg)', padding: 4, minWidth: 170 }} onClick={e => e.stopPropagation()}>
          {[
            ['split', IconScissors, 'Split here'],
            ['quantize', IconMagnet, `Snap to grid (${gridMode === 'beat' ? 'beat' : gridMode === 'halfbeat' ? '1/2 beat' : gridMode === 'bar' ? 'bar' : gridMode + 's'})`],
            ['duplicate', IconCopy, 'Duplicate'],
            ['mute', IconVolume, 'Mute / Unmute'],
            ['lock', IconLock, ctxLocked ? 'Unlock' : 'Lock'],
            ['normalize', IconNormalize, 'Normalize'],
            ['reverse', IconReverse, 'Reverse'],
            ['fadeboth', IconFade, 'Fade 0.5s in+out'],
            ['crossfade', IconCrossfade, 'Crossfade with next'],
            ['nofades', IconFlat, 'Remove fades'],
            ['delete', IconTrash, 'Delete'],
          ].map(([act, Ic, label]) => (
            <div key={act}
              onClick={() => ctxAction(act)}
              style={{ padding: '7px 12px', fontSize: 12, cursor: 'pointer', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 8, color: act === 'delete' ? 'var(--red)' : 'var(--text)' }}
              onMouseEnter={e => e.currentTarget.style.background = 'var(--panel3)'}
              onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            ><Ic size={13} /> {label}</div>
          ))}
        </div>
      )}

      {selectedClip && phone && (
        <div className="ew-pclip" role="toolbar" aria-label="Selected clip">
          <button className="ew-tool" onClick={() => doNudge(-1)} disabled={selectedClip.locked} aria-label="Nudge earlier"><IconChevronLeft size={16} /><span>Earlier</span></button>
          <button className="ew-tool" onClick={() => doNudge(1)} disabled={selectedClip.locked} aria-label="Nudge later"><IconChevronRight size={16} /><span>Later</span></button>
          <button className="ew-tool" onClick={doSplit} disabled={selectedClip.locked}><IconScissors size={16} /><span>Split</span></button>
          <button className="ew-tool" onClick={doDuplicate}><IconCopy size={16} /><span>Copy</span></button>
          <button className={`ew-tool${selectedClip.muted ? ' on' : ''}`} onClick={() => toggleClipMute(songId, sel.trackKey, sel.clipId)}><IconVolume size={16} /><span>{selectedClip.muted ? 'Unmute' : 'Mute'}</span></button>
          <button className={`ew-tool${selectedClip.locked ? ' on' : ''}`} onClick={() => toggleClipLock(songId, sel.trackKey, sel.clipId)}><IconLock size={16} /><span>{selectedClip.locked ? 'Unlock' : 'Lock'}</span></button>
          <button className="ew-tool" onClick={() => setInspectorOpen(true)}><IconSliders size={16} /><span>Adjust</span></button>
          <button className="ew-tool" onClick={e => { e.stopPropagation(); setCtxMenu({ sheet: true, trackKey: sel.trackKey, clipId: sel.clipId, time: playheadPos * dur, atPlayhead: true }) }}><IconMore size={16} /><span>More</span></button>
          <button className="ew-tool bad" onClick={doDelete} disabled={selectedClip.locked}><IconTrash size={16} /><span>Delete</span></button>
          <button className="ew-tool" onClick={() => setSel(null)}><IconCheck size={16} /><span>Done</span></button>
        </div>
      )}
      {/* ── Bottom hints ── */}
      {phone ? (
        <div className="ew-phint">{selectedClip ? 'Drag to move · drag an edge to trim · tap empty space to let go' : 'Tap a clip to select it · hold a clip for more · swipe to scroll'}</div>
      ) : showHints && (
      <div style={{ padding: '7px 16px', borderTop: '1px solid var(--border)', background: 'var(--surface)', fontSize: 10, color: 'var(--muted)', display: 'flex', gap: 12, flexShrink: 0, flexWrap: 'wrap' }}>
        <span>Tools: <b>1</b>-<b>8</b></span><span>·</span>
        <span>Wheel = zoom · Shift+wheel = scroll</span><span>·</span>
        <span><b>Alt</b>+drag = free adjust (ignore grid)</span><span>·</span>
        <span>Right-click a clip = actions</span><span>·</span>
        <span><b>S</b> split · <b>D</b> dup · <b>Del</b> delete · <b>Space</b> play</span><span>·</span>
        {canRecordHere
          ? <><span>ARM a lane, then Record in the transport</span><span>·</span></>
          : <><span>Drop a recorded file on a lane to add it</span><span>·</span></>}
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 6, height: 6, borderRadius: '50%', background: '#fbbf24', display: 'inline-block' }} /> = on this device only — press Save to share</span>
      </div>
      )}
    </div>
  )
}
