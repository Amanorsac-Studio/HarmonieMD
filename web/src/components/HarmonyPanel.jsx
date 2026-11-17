import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store/useStore'
import { getCtx } from '../audio'

// Harmony notes: the soprano, alto, tenor and bass lines the music director made in the
// desktop app (song_library.harmony, migration 012). Here everyone can see them move with
// the song and hear them on a piano sound, alone or over the recording.
//   { version, key, parts: { soprano: [[start, dur, midi], ...], alto, tenor, bass }, chords: [[start, dur, "G"], ...] }

const PARTS = [
  ['soprano', 'Soprano', '#B4532A'],
  ['alto', 'Alto', '#2563A8'],
  ['tenor', 'Tenor', '#2E7D5B'],
  ['bass', 'Bass', '#6B4FA0'],
]
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const WINDOW = 12          // seconds of music across the picture
const AHEAD = 0.25         // how far ahead notes are handed to the audio clock
const noteName = m => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1)

function cleanPart(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter(n => Array.isArray(n) && n.length >= 3 && n.every(Number.isFinite) && n[1] > 0)
    .map(([start, dur, midi]) => ({ start, dur, midi: Math.round(midi) }))
    .sort((a, b) => a.start - b.start)
}

function readHarmony(raw) {
  if (!raw || typeof raw !== 'object' || !raw.parts) return null
  const parts = {}
  let count = 0, lo = 127, hi = 0, end = 0
  for (const [key] of PARTS) {
    parts[key] = cleanPart(raw.parts[key])
    for (const n of parts[key]) {
      count++
      lo = Math.min(lo, n.midi); hi = Math.max(hi, n.midi); end = Math.max(end, n.start + n.dur)
    }
  }
  if (!count) return null
  const chords = Array.isArray(raw.chords) ? raw.chords.filter(c => Array.isArray(c) && c.length >= 3).map(([start, dur, name]) => ({ start, dur, name: String(name) })) : []
  return { key: raw.key || '', parts, chords, lo, hi, end }
}

/** One piano-like note on the shared audio clock. Returns a function that silences it. */
function playNote(ctx, out, midi, when, dur) {
  const f = 440 * Math.pow(2, (midi - 69) / 12)
  const g = ctx.createGain()
  const len = Math.max(0.12, dur)
  g.gain.setValueAtTime(0.0001, when)
  g.gain.exponentialRampToValueAtTime(0.5, when + 0.008)
  g.gain.exponentialRampToValueAtTime(0.16, when + Math.min(0.35, len))
  g.gain.setValueAtTime(0.16, when + len)
  g.gain.exponentialRampToValueAtTime(0.0001, when + len + 0.18)
  g.connect(out)
  const oscs = [['triangle', 1, 1], ['sine', 2, 0.35], ['sine', 3, 0.12]].map(([type, mult, level]) => {
    const o = ctx.createOscillator(), og = ctx.createGain()
    o.type = type; o.frequency.value = f * mult; og.gain.value = level
    o.connect(og); og.connect(g)
    o.start(when); o.stop(when + len + 0.2)
    return o
  })
  return () => {
    try { g.gain.cancelScheduledValues(0); g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.02) } catch { /* already ended */ }
    oscs.forEach(o => { try { o.stop(ctx.currentTime + 0.1) } catch { /* already ended */ } })
  }
}

/** Where the song is right now, as exactly as the audio clock allows. */
function songTime(st, ctx) {
  const dur = st.songDuration || 60
  if (st.isLooping || !ctx || !st.isPlaying) return st.playheadPos * dur
  return st.playStartOffset + Math.max(0, ctx.currentTime - st.playStartTime) * (st.speed || 1)
}

export default function HarmonyPanel({ song }) {
  const harmony = useMemo(() => readHarmony(song?.harmony), [song?.harmony])
  const playheadPos = useStore(s => s.playheadPos)
  const songDuration = useStore(s => s.songDuration)
  const isPlaying = useStore(s => s.isPlaying)
  const isPaused = useStore(s => s.isPaused)
  const [open, setOpen] = useState(true)
  const [sound, setSound] = useState(true)
  const [shown, setShown] = useState({ soprano: true, alto: true, tenor: true, bass: true })
  const canvasRef = useRef(null)
  const voices = useRef([])
  const shownRef = useRef(shown)
  useEffect(() => { shownRef.current = shown }, [shown])

  const now = playheadPos * (songDuration || 60)

  // Picture: a window of the song that follows the playhead.
  useEffect(() => {
    const cv = canvasRef.current
    if (!cv || !harmony || !open) return
    const ratio = window.devicePixelRatio || 1
    const W = cv.clientWidth, H = cv.clientHeight
    if (cv.width !== Math.round(W * ratio) || cv.height !== Math.round(H * ratio)) { cv.width = Math.round(W * ratio); cv.height = Math.round(H * ratio) }
    const g = cv.getContext('2d')
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    g.clearRect(0, 0, W, H)
    const lo = harmony.lo - 2, hi = harmony.hi + 2, rows = hi - lo + 1
    const left = 34, top = 20
    const rowH = (H - top) / rows
    const from = Math.max(0, now - WINDOW * 0.25)
    const x = t => left + ((t - from) / WINDOW) * (W - left)
    const y = m => top + (hi - m) * rowH

    g.font = '10px system-ui, sans-serif'
    g.textBaseline = 'middle'
    for (let m = lo; m <= hi; m++) {
      const black = [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12)
      g.fillStyle = black ? '#F1EEE7' : '#FAF9F6'
      g.fillRect(left, y(m), W - left, rowH)
      if (m % 12 === 0) {
        g.fillStyle = '#E4E1D9'; g.fillRect(left, y(m) + rowH - 1, W - left, 1)
        g.fillStyle = '#8C948F'; g.fillText(noteName(m), 4, y(m) + rowH / 2)
      }
    }
    // chord names along the top
    g.fillStyle = '#5E6863'
    g.font = '600 11px system-ui, sans-serif'
    for (const c of harmony.chords) {
      if (c.start + c.dur < from || c.start > from + WINDOW) continue
      const cx = Math.max(left + 2, x(c.start) + 2)
      g.fillText(c.name, cx, 10)
      g.fillStyle = '#E4E1D9'; g.fillRect(x(c.start), top, 1, H - top); g.fillStyle = '#5E6863'
    }
    for (const [key, , colour] of PARTS) {
      if (!shown[key]) continue
      for (const n of harmony.parts[key]) {
        if (n.start + n.dur < from) continue
        if (n.start > from + WINDOW) break
        const nx = Math.max(left, x(n.start)), nw = Math.max(3, x(n.start + n.dur) - nx - 1)
        const sounding = now >= n.start && now < n.start + n.dur
        g.globalAlpha = sounding ? 1 : 0.72
        g.fillStyle = colour
        g.beginPath()
        if (g.roundRect) g.roundRect(nx, y(n.midi) + 1, nw, Math.max(3, rowH - 2), 3); else g.rect(nx, y(n.midi) + 1, nw, Math.max(3, rowH - 2))
        g.fill()
        g.globalAlpha = 1
      }
    }
    g.fillStyle = '#204C3B'
    g.fillRect(x(now) - 1, top - 4, 2, H - top + 4)
  }, [harmony, now, shown, open])

  // Sound: hand the next quarter second of notes to the audio clock, over and over.
  useEffect(() => {
    const silence = () => { voices.current.forEach(v => v.stop()); voices.current = [] }
    if (!harmony || !sound || !isPlaying || isPaused) { if (!isPlaying) silence(); return }
    const ctx = getCtx()
    const out = ctx.createGain()
    out.gain.value = 0.5
    out.connect(ctx.destination)
    let cursor = songTime(useStore.getState(), ctx)
    const timer = setInterval(() => {
      const st = useStore.getState()
      const t = songTime(st, ctx)
      if (t < cursor - 0.3 || t > cursor + 1) { silence(); cursor = t }   // jumped: a seek or the loop came round
      const until = t + AHEAD * (st.speed || 1)
      for (const [key] of PARTS) {
        if (!shownRef.current[key]) continue
        for (const n of harmony.parts[key]) {
          if (n.start < cursor) continue
          if (n.start >= until) break
          const when = ctx.currentTime + Math.max(0, (n.start - t) / (st.speed || 1))
          const dur = n.dur / (st.speed || 1)
          voices.current.push({ end: when + dur + 0.4, stop: playNote(ctx, out, n.midi + (st.pitchShift || 0), when, dur) })
        }
      }
      cursor = until
      voices.current = voices.current.filter(v => v.end > ctx.currentTime)
    }, 40)
    return () => { clearInterval(timer); setTimeout(() => { try { out.disconnect() } catch { /* gone */ } }, 600) }
  }, [harmony, sound, isPlaying, isPaused])

  useEffect(() => () => { voices.current.forEach(v => v.stop()); voices.current = [] }, [])

  if (!harmony) return null

  const chord = harmony.chords.find(c => now >= c.start && now < c.start + c.dur)
  const singing = PARTS.filter(([key]) => shown[key]).map(([key, label, colour]) => {
    const n = harmony.parts[key].find(n => now >= n.start && now < n.start + n.dur)
    return n ? { label, colour, name: noteName(n.midi) } : null
  }).filter(Boolean)

  return (
    <div className="cn-scope cn-card hp">
      <div className="cn-hdr">
        <button type="button" className="hp-title" aria-expanded={open} onClick={() => setOpen(o => !o)}>
          <span aria-hidden="true">{open ? '▾' : '▸'}</span> Harmony notes
          {harmony.key && <span className="hp-key">Key of {harmony.key}</span>}
        </button>
        <label className="hp-sound">
          <input type="checkbox" checked={sound} onChange={e => setSound(e.target.checked)} />
          Play the notes on piano with the song
        </label>
      </div>
      {open && (
        <>
          <div className="hp-parts" role="group" aria-label="Parts to show and hear">
            {PARTS.filter(([key]) => harmony.parts[key].length > 0).map(([key, label, colour]) => (
              <button key={key} type="button" className={`hp-part${shown[key] ? ' on' : ''}`} aria-pressed={shown[key]}
                style={{ '--hp-c': colour }} onClick={() => setShown(s => ({ ...s, [key]: !s[key] }))}>
                <span className="hp-dot" /> {label}
              </button>
            ))}
            <span className="hp-now" aria-live="off">
              {chord && <strong>{chord.name}</strong>}
              {singing.map(s => <span key={s.label} style={{ color: s.colour }}>{s.label[0]} {s.name}</span>)}
            </span>
          </div>
          <canvas ref={canvasRef} className="hp-roll" role="img" aria-label="Harmony notes moving with the song" />
          <p className="hp-hint">Press Play to follow along. Tap a part to hide and silence it, so you can hear just your own line. Mute the song's tracks to hear the notes alone.</p>
        </>
      )}
    </div>
  )
}
