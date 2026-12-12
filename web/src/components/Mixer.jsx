import { useRef, useState } from 'react'
import { useStore } from '../store/useStore'
import { applyMuteSoloLive, setTrackVolLive, setChannelEqLive } from '../audio/engine'
import { TRACK_MAP } from '../lib/parts'
import { haptic } from '../lib/native'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// Drag on a control without fighting page scroll: relative movement from where the
// finger landed, captured to the element so a slip off the edge keeps working.
function useDrag(onMove, onEnd) {
  const st = useRef(null)
  return {
    onPointerDown(e) {
      if (e.button > 0) return
      e.currentTarget.setPointerCapture?.(e.pointerId)
      st.current = { y: e.clientY, x: e.clientX, moved: false }
      onMove(0, st.current, true)
    },
    onPointerMove(e) {
      if (!st.current) return
      const dy = st.current.y - e.clientY
      if (Math.abs(dy) > 2) st.current.moved = true
      onMove(dy, st.current, false)
    },
    onPointerUp() { if (st.current) { onEnd?.(st.current); st.current = null } },
    onPointerCancel() { if (st.current) { onEnd?.(st.current); st.current = null } },
  }
}

/** Wide pill fader, filled from the bottom like a phone's volume control. */
function Fader({ value, color, label, onChange, onCommit, dim }) {
  const ref = useRef(null)
  const start = useRef(value)
  const drag = useDrag((dy, s, first) => {
    if (first) { start.current = value; return }
    const h = ref.current?.clientHeight || 160
    onChange(clamp(Math.round((start.current + dy / h) * 100) / 100, 0, 1))
  }, () => onCommit())
  function onKey(e) {
    const step = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? .05 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -.05 : 0
    if (!step) return
    e.preventDefault(); onChange(clamp(Math.round((value + step) * 100) / 100, 0, 1)); onCommit()
  }
  const pct = Math.round(value * 100)
  return (
    <div ref={ref} className={`mx-fader${dim ? ' dim' : ''}`} {...drag} onKeyDown={onKey}
      role="slider" tabIndex={0} aria-label={`${label} volume`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
      style={{ '--c': color }}>
      <div className="mx-fill" style={{ height: `${pct}%` }} />
      <span className="mx-val">{pct}</span>
    </div>
  )
}

/** Rotary knob for -12..+12 dB: an arc grows from 12 o'clock toward the value. */
export function Knob({ value, min = -12, max = 12, label, color = 'var(--brand, #2f8f5b)', onChange, size = 64 }) {
  const start = useRef(value)
  const lastTap = useRef(0)
  const drag = useDrag((dy, s, first) => {
    if (first) { start.current = value; return }
    const next = clamp(Math.round(start.current + dy / 6), min, max)
    if (next !== value) { if (next === 0 || next === min || next === max) haptic('selection'); onChange(next) }
  }, (s) => {
    if (s.moved) return
    const now = Date.now()
    if (now - lastTap.current < 320) { onChange(0); haptic('light') }
    lastTap.current = now
  })
  function onKey(e) {
    const step = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0
    if (step) { e.preventDefault(); onChange(clamp(value + step, min, max)) }
    if (e.key === '0' || e.key === 'Backspace') onChange(0)
  }
  const R = 26, C = 32, SWEEP = 270
  const ang = (v) => (-SWEEP / 2) + ((v - min) / (max - min)) * SWEEP
  const pt = (a) => [C + R * Math.sin(a * Math.PI / 180), C - R * Math.cos(a * Math.PI / 180)]
  const arc = (a0, a1) => {
    const [x0, y0] = pt(a0), [x1, y1] = pt(a1)
    const large = Math.abs(a1 - a0) > 180 ? 1 : 0
    return `M${x0} ${y0} A${R} ${R} 0 ${large} ${a1 > a0 ? 1 : 0} ${x1} ${y1}`
  }
  const a = ang(value), zero = ang(0)
  const [nx, ny] = [C + 15 * Math.sin(a * Math.PI / 180), C - 15 * Math.cos(a * Math.PI / 180)]
  return (
    <div className="mx-knob" style={{ '--c': color }}>
      <div className="mx-knob-dial" {...drag} onKeyDown={onKey} role="slider" tabIndex={0}
        aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
        style={{ width: size, height: size }} title="Drag up or down · double-tap to reset">
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <path d={arc(-SWEEP / 2, SWEEP / 2)} className="mx-knob-track" />
          {value !== 0 && <path d={arc(zero, a)} className="mx-knob-arc" />}
          <circle cx={C} cy={C} r={19} className="mx-knob-cap" />
          <line x1={C} y1={C} x2={nx} y2={ny} className="mx-knob-needle" />
        </svg>
      </div>
      <div className="mx-knob-lbl">{label}</div>
      <div className="mx-knob-val">{value > 0 ? '+' : ''}{value} dB</div>
    </div>
  )
}

function Strip({ songId, choirKey, eqOpen, onEq }) {
  const { updateSongChoir, updateSongTrack, getSongAudio } = useStore()
  const c = getSongAudio(songId).choir[choirKey]
  // Live audio on every move, one store commit on release: committing each tick
  // re-renders the whole app and makes the fader stutter.
  const [dragVol, setDragVol] = useState(null)   // set only while a finger is on the fader
  const volRef = useRef(null)
  if (!c) return null
  const keys = TRACK_MAP[choirKey] || []
  const vol = dragVol ?? c.vol ?? .85

  function change(v) { setDragVol(v); volRef.current = v; keys.forEach(tk => setTrackVolLive(tk, v)) }
  function commit() {
    const v = volRef.current
    setDragVol(null)
    if (v == null) return
    volRef.current = null
    updateSongChoir(songId, choirKey, { vol: v })
    keys.forEach(tk => updateSongTrack(songId, tk, { vol: v }))
  }
  function toggle(field) {
    const next = !c[field]
    haptic('selection')
    updateSongChoir(songId, choirKey, { [field]: next })
    keys.forEach(tk => updateSongTrack(songId, tk, { [field]: next }))
    applyMuteSoloLive(songId)
  }
  const hasEQ = c.bass !== 0 || c.mid !== 0 || c.treble !== 0

  return (
    <div className={`mx-strip${c.muted ? ' muted' : ''}${c.solo ? ' solo' : ''}${eqOpen ? ' sel' : ''}`} style={{ '--c': c.color }}>
      <div className="mx-name" title={c.label}><span className={`mx-led${c.hasAudio ? ' on' : ''}`} />{c.label}</div>
      <Fader value={vol} color={c.color} label={c.label} onChange={change} onCommit={commit} dim={c.muted} />
      <div className="mx-btns">
        <button type="button" className={`mx-tog m${c.muted ? ' on' : ''}`} onClick={() => toggle('muted')} aria-pressed={c.muted} title="Mute">M</button>
        <button type="button" className={`mx-tog s${c.solo ? ' on' : ''}`} onClick={() => toggle('solo')} aria-pressed={c.solo} title="Solo">S</button>
      </div>
      <button type="button" className={`mx-eq${eqOpen ? ' on' : ''}${hasEQ ? ' set' : ''}`} onClick={onEq} aria-expanded={eqOpen}>EQ</button>
    </div>
  )
}

function EqPanel({ songId, choirKey, onClose }) {
  const { updateSongChoir, getSongAudio } = useStore()
  const c = getSongAudio(songId).choir[choirKey]
  if (!c) return null
  function set(band, db) {
    updateSongChoir(songId, choirKey, { [band]: db })
    setChannelEqLive(TRACK_MAP[choirKey] || [], band, db)
  }
  const flat = c.bass === 0 && c.mid === 0 && c.treble === 0
  return (
    <div className="mx-eqpanel" style={{ '--c': c.color }}
      ref={el => { if (el && !el.dataset.shown) { el.dataset.shown = '1'; requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })) } }}>
      <div className="mx-eqhead">
        <div className="mx-eqtitle"><span className="mx-dot" />{c.label} EQ</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="mx-chip" disabled={flat} onClick={() => { ['bass', 'mid', 'treble'].forEach(b => set(b, 0)); haptic('light') }}>Reset</button>
          <button type="button" className="mx-chip" onClick={onClose}>Done</button>
        </div>
      </div>
      <div className="mx-knobs">
        <Knob label="Low" value={c.bass} color={c.color} onChange={v => set('bass', v)} />
        <Knob label="Mid" value={c.mid} color={c.color} onChange={v => set('mid', v)} />
        <Knob label="High" value={c.treble} color={c.color} onChange={v => set('treble', v)} />
      </div>
    </div>
  )
}

/** The song mixer: one strip per part, and a shared EQ panel for the strip you pick. */
export default function Mixer({ songId, channels }) {
  const [eqKey, setEqKey] = useState(null)   // the parent keys this by song, so it resets per song
  return (
    <section className="mx" aria-label="Mixer">
      <div className="mx-head">Mixer</div>
      <div className={`mx-grid${channels.length > 5 ? ' many' : ''}`} style={{ '--n': channels.length > 5 ? 4 : channels.length }}>
        {channels.map(k => (
          <Strip key={k} songId={songId} choirKey={k} eqOpen={eqKey === k}
            onEq={() => { haptic('selection'); setEqKey(eqKey === k ? null : k) }} />
        ))}
      </div>
      {eqKey && channels.includes(eqKey) && <EqPanel songId={songId} choirKey={eqKey} onClose={() => setEqKey(null)} />}
    </section>
  )
}
