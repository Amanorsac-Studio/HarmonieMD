// Choir notes: a rehearsal sheet per song (sections, repeats, who sings, notes).
// Stored in song_library.choir_notes: { lead, artist, rows: [{ sec, times, half, parts, notes }] }.
// Key, BPM, time signature and title come from the song itself.
// Ported from the standalone Choir Notes page, including its text and phone-image layout.

export const BRAND = 'amanorsac.studio/choir-notes'

export const KEY_CYCLE = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
export const METERS = ['4/4', '3/4', '6/8', '12/8', '2/4', '2/2']
export const SECTIONS = ['Intro', 'Verse', 'Verse 1', 'Verse 2', 'Verse 3', 'Pre-Chorus', 'Chorus', 'Bridge', 'Vamp', 'Drive', 'Tag', 'Special', 'Interlude', 'Instrumental', 'Breakdown', 'Reprise', 'Modulation', 'Outro', 'Ending']
export const SEC_CYCLE = ['Intro', 'Verse', 'Chorus', 'Bridge', 'Vamp', 'Tag', 'Outro']
export const PARTS = ['All', 'Lead', 'Unison', 'Soprano', 'Alto', 'Tenor', 'Bass', 'Sop + Alto', 'Ten + Bass', 'Alto + Tenor', 'Ladies', 'Men', 'Choir only', 'Band only', 'Call & response']
export const PART_CYCLE = ['All', 'Lead', 'Soprano', 'Alto', 'Tenor', 'Bass', 'Unison']
export const PART_SHORT = { Soprano: 'Sop', Tenor: 'Ten', 'Sop + Alto': 'S+A', 'Ten + Bass': 'T+B', 'Alto + Tenor': 'A+T', 'Call & response': 'Call/Resp', 'Choir only': 'Choir', 'Band only': 'Band' }
export const TIMES = ['1', '2', '3', '4', '5', '6', '7', '8']
export const TIMES_CYCLE = ['1', '2', '3', '4']
export const CHIPS = ['Build', 'Soft', 'Big', 'A cappella', 'Band out', 'Hold last note', 'Key change ↑', 'Cut on 1', 'Clap', 'Repeat till cue', 'Lead ad-lib', 'Breathe after line 2', 'Drums only', 'Watch the director']

export const emptyNotes = () => ({ lead: '', artist: '', rows: [] })

export const newRow = (over = {}) => ({ sec: 'Verse', times: 1, half: false, parts: 'All', notes: '', at: null, ...over })

/** Whatever the database holds (null, partial, old) as a complete sheet. */
export function normaliseNotes(raw) {
  const n = raw && typeof raw === 'object' ? raw : {}
  return {
    lead: typeof n.lead === 'string' ? n.lead : '',
    artist: typeof n.artist === 'string' ? n.artist : '',
    rows: Array.isArray(n.rows) ? n.rows.map(r => ({
      sec: String(r?.sec ?? 'Verse'), times: Math.max(1, Math.min(8, Number(r?.times) || 1)),
      half: !!r?.half, parts: String(r?.parts ?? 'All'), notes: String(r?.notes ?? ''),
      // where the section starts in the song, in seconds (null until the MD sets it); drives section loops
      at: Number.isFinite(Number(r?.at)) && r?.at !== null && r?.at !== '' && Number(r.at) >= 0 ? Math.round(Number(r.at) * 10) / 10 : null,
    })) : [],
  }
}

export const hasNotes = notes => !!notes && (notes.rows.length > 0 || !!notes.lead || !!notes.artist)

/** The example from the original page, for an MD starting a blank sheet. */
export const exampleNotes = () => ({
  lead: 'Abena', artist: 'Sinach',
  rows: [
    { sec: 'Intro', times: 1, half: false, parts: 'Band only', notes: 'Keys pad, no drums' },
    { sec: 'Verse', times: 2, half: false, parts: 'Lead', notes: 'Soft · breathe after line 2' },
    { sec: 'Chorus', times: 2, half: false, parts: 'All', notes: 'Build · sopranos on the high line second time' },
    { sec: 'Bridge', times: 4, half: false, parts: 'Call & response', notes: 'Lead ad-lib · band out on the 3rd' },
    { sec: 'Tag', times: 2, half: true, parts: 'All', notes: 'Hold last note · key change ↑' },
  ],
})

/** The sheet the exports draw: the song's own facts plus its notes. */
function flat(song) {
  const n = normaliseNotes(song?.choirNotes)
  return {
    title: song?.title || '', key: song?.key && song.key !== '?' ? song.key : 'C', bpm: song?.bpm || '',
    meter: song?.timeSig || '4/4', lead: n.lead, artist: n.artist, rows: n.rows,
  }
}

export const timesLabel = r => `${r.times || 1}${r.half ? '½' : ''}×`

/** Plain text, the same layout as the Copy button on the original page. */
export function sheetText(song) {
  const s = flat(song)
  const L = []
  L.push((s.title || 'Untitled').toUpperCase())
  L.push(`Key ${s.key} · ${s.bpm ? s.bpm + ' bpm · ' : ''}${s.meter}${s.lead ? ' · Lead: ' + s.lead : ''}${s.artist ? ' · ' + s.artist : ''}`)
  L.push('')
  s.rows.forEach((r, i) => { L.push(`${i + 1}. ${r.sec}  ×${r.times}${r.half ? '½' : ''}  [${r.parts}]${r.notes ? '  — ' + r.notes : ''}`) })
  L.push('')
  L.push(BRAND)
  return L.join('\n')
}

/** One line under the title: "Key G · 72 bpm · 4/4 · Lead: Abena". */
export function factsLine(song) {
  const s = flat(song)
  return `Key ${s.key}${s.bpm ? ' · ' + s.bpm + ' bpm' : ''} · ${s.meter}${s.lead ? ' · Lead: ' + s.lead : ''}${s.artist ? ' · ' + s.artist : ''}`
}

// ───────────────────────── phone images (1080 × 1920) ─────────────────────────
const PH = {
  w: 1080, h: 1920, x: 72, band: 120, top: 164, paper: '#F7F2E9', paper2: '#EFE8DB', ink: '#1C1916', ink2: '#55504A',
  ink3: '#8A837A', rule: '#E2DACB', amber: '#B9741A', amberSoft: '#F6E3C4', amberInk: '#7A4A0C',
  sora: 'Sora,Inter,system-ui,sans-serif', inter: 'Inter,system-ui,sans-serif', mono: "'JetBrains Mono',ui-monospace,monospace",
}
PH.inner = PH.w - PH.x * 2
PH.bottom = PH.h - PH.band
PH.textX = PH.x + 106
PH.textW = PH.inner - 106

const phFont = (c, f) => { c.font = f }

// letter-spaced text; canvas letterSpacing is not everywhere yet
function phSpaced(c, t, x, y, sp, align) {
  const w = [...t].reduce((n, ch) => n + c.measureText(ch).width + sp, 0) - sp
  let cx = align === 'right' ? x - w : x
  c.textAlign = 'left'
  for (const ch of t) { c.fillText(ch, cx, y); cx += c.measureText(ch).width + sp }
  return w
}

function phWrap(c, t, maxW, maxLines) {
  const words = String(t || '').split(/\s+/).filter(Boolean), lines = []
  let line = ''
  for (const w of words) {
    const tryL = line ? line + ' ' + w : w
    if (c.measureText(tryL).width <= maxW || !line) line = tryL
    else { lines.push(line); line = w }
  }
  if (line) lines.push(line)
  if (maxLines && lines.length > maxLines) {
    const keep = lines.slice(0, maxLines)
    let l = keep[maxLines - 1]
    while (l && c.measureText(l + '…').width > maxW) l = l.slice(0, -1)
    keep[maxLines - 1] = l.replace(/\s+$/, '') + '…'
    return keep
  }
  return lines
}

function phFit(c, t, maxW) {
  t = String(t || '')
  if (c.measureText(t).width <= maxW) return t
  while (t && c.measureText(t + '…').width > maxW) t = t.slice(0, -1)
  return t + '…'
}

function phRound(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r)
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath()
}

// a row of tags; returns the height used. draw=false only measures
function phTags(c, tags, x, y, maxW, o, draw) {
  phFont(c, o.font)
  let cx = x, cy = y
  const h = o.h
  for (const t of tags) {
    const label = phFit(c, t.text, maxW - o.px * 2), w = c.measureText(label).width + o.px * 2
    if (cx > x && cx + w > x + maxW) { cx = x; cy += h + o.gap }
    if (draw) { c.fillStyle = t.bg; phRound(c, cx, cy, w, h, o.r); c.fill(); c.fillStyle = t.fg; c.textBaseline = 'middle'; c.fillText(label, cx + o.px, cy + h / 2 + 1) }
    cx += w + o.gap
  }
  return cy + h - y
}

// one section card; returns its height. Measured with draw=false first.
function phCard(c, r, i, y, first, draw, room) {
  let h = first ? 0 : 30
  if (draw && !first) { c.fillStyle = PH.rule; c.fillRect(PH.x, y, PH.inner, 2) }
  const top = y + h
  phFont(c, '700 54px ' + PH.sora)
  const sec = phWrap(c, r.sec || 'Section', PH.textW, 2)
  if (draw) {
    c.textBaseline = 'alphabetic'; c.fillStyle = PH.amber; phFont(c, '800 50px ' + PH.sora); c.fillText(String(i + 1), PH.x, top + 50)
    c.fillStyle = PH.ink; phFont(c, '700 54px ' + PH.sora); sec.forEach((l, k) => c.fillText(l, PH.textX, top + 50 + k * 60))
  }
  h += sec.length * 60 + 14
  const tags = [{ text: timesLabel(r), bg: PH.amberSoft, fg: PH.amberInk }]
  if (r.parts) tags.push({ text: r.parts, bg: PH.paper2, fg: PH.ink })
  h += phTags(c, tags, PH.textX, y + h, PH.textW, { font: '500 30px ' + PH.mono, h: 50, px: 18, gap: 14, r: 12 }, draw)
  if (r.notes) {
    phFont(c, '400 38px ' + PH.inter)
    let lines = phWrap(c, r.notes, PH.textW)
    if (room) { const fit = Math.max(1, Math.floor((room - h - 16 - 30) / 51)); if (lines.length > fit) lines = phWrap(c, r.notes, PH.textW, fit) }
    if (draw) { c.fillStyle = PH.ink2; c.textBaseline = 'alphabetic'; lines.forEach((l, k) => c.fillText(l, PH.textX, y + h + 16 + 38 + k * 51)) }
    h += 16 + lines.length * 51 + 8
  }
  return h + 30
}

function phHead(c, s, y, draw) {
  phFont(c, '800 104px ' + PH.sora)
  const t = phWrap(c, s.title || 'Untitled', PH.inner, 3)
  if (draw) { c.fillStyle = PH.ink; c.textBaseline = 'alphabetic'; t.forEach((l, k) => c.fillText(l, PH.x, y + 88 + k * 104)) }
  let h = t.length * 104 + 30
  const facts = [['Key', s.key], ['Tempo', s.bpm], ['Time', s.meter], ['Lead', s.lead], ['Artist', s.artist]].filter(f => f[1])
  if (facts.length) {
    const o = { font: '500 32px ' + PH.mono, h: 62, px: 26, gap: 14, r: 31 }
    phFont(c, o.font)
    let cx = PH.x, cy = y + h
    for (const [k, v] of facts) {
      const kw = c.measureText(k).width + 12, val = phFit(c, v, PH.inner - o.px * 2 - kw), w = kw + c.measureText(val).width + o.px * 2
      if (cx > PH.x && cx + w > PH.x + PH.inner) { cx = PH.x; cy += o.h + o.gap }
      if (draw) {
        c.fillStyle = PH.paper2; phRound(c, cx, cy, w, o.h, o.r); c.fill(); c.textBaseline = 'middle'
        c.fillStyle = PH.ink3; c.fillText(k, cx + o.px, cy + o.h / 2 + 1); c.fillStyle = PH.ink; c.fillText(val, cx + o.px + kw, cy + o.h / 2 + 1)
      }
      cx += w + o.gap
    }
    h = cy + o.h - y + 44
  }
  return h
}

function phFrame(c, s, n, total) {
  c.fillStyle = PH.paper; c.fillRect(0, 0, PH.w, PH.h)
  c.fillStyle = PH.rule; c.fillRect(PH.x, PH.band, PH.inner, 2); c.fillRect(PH.x, PH.bottom, PH.inner, 2)
  c.textBaseline = 'middle'; phFont(c, '500 26px ' + PH.mono)
  c.fillStyle = PH.ink
  const lw = phSpaced(c, 'CHOIR NOTES', PH.x, PH.band / 2, 3.6)
  c.fillStyle = PH.ink3
  let right = 'REHEARSAL SHEET'
  if (n) { // the song's name, cut short so it never reaches the left label
    const sw = t => [...t].reduce((w, ch) => w + c.measureText(ch).width + 3.6, 0), room = PH.inner - lw - 48
    let t = (s.title || 'Untitled').toUpperCase()
    right = t + ' · CONTINUED'
    while (t && sw(right) > room) { t = t.slice(0, -1).replace(/\s+$/, ''); right = t + '… · CONTINUED' }
  }
  phSpaced(c, right, PH.x + PH.inner, PH.band / 2, 3.6, 'right')
  phFont(c, '500 27px ' + PH.mono); c.fillStyle = PH.ink; c.textAlign = 'left'; c.fillText(BRAND, PH.x, PH.bottom + PH.band / 2)
  c.fillStyle = PH.ink3; c.textAlign = 'right'; c.fillText((n + 1) + ' of ' + total, PH.x + PH.inner, PH.bottom + PH.band / 2); c.textAlign = 'left'
}

/** A sheet as phone-shaped pictures (canvases), split between whole sections. */
export async function phoneImages(song) {
  const s = flat(song)
  try { await Promise.all(['800 104px Sora', '700 54px Sora', '400 38px Inter', "500 30px 'JetBrains Mono'"].map(f => document.fonts.load(f))) } catch { /* fonts fall back */ }
  const m = document.createElement('canvas').getContext('2d')
  const MORE = 72, rows = s.rows
  // split the sections between pictures, never a section across two
  const pages = []
  let page = { rows: [] }, y = PH.top + phHead(m, s, PH.top, false)
  rows.forEach((r, i) => {
    let h = phCard(m, r, i, y, !page.rows.length && pages.length > 0, false)
    if (page.rows.length && y + h > PH.bottom - MORE) { pages.push(page); page = { rows: [] }; y = PH.top; h = phCard(m, r, i, y, true, false) }
    page.rows.push(i); y += h
  })
  pages.push(page)
  return pages.map((pg, n) => {
    const cv = document.createElement('canvas')
    cv.width = PH.w; cv.height = PH.h
    const c = cv.getContext('2d')
    phFrame(c, s, n, pages.length)
    let yy = PH.top
    if (n === 0) yy += phHead(c, s, yy, true)
    pg.rows.forEach((i, k) => { yy += phCard(c, rows[i], i, yy, k === 0 && n > 0, true, PH.bottom - MORE - yy) })
    if (n < pages.length - 1) {
      c.fillStyle = PH.rule; c.fillRect(PH.x, yy, PH.inner, 2); phFont(c, '400 28px ' + PH.mono); c.fillStyle = PH.ink3
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('continues on the next image', PH.w / 2, yy + 42); c.textAlign = 'left'
    }
    return cv
  })
}

export function imageFileName(song, n, total) {
  const b = (song?.title || 'rehearsal-sheet').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'rehearsal-sheet'
  return total > 1 ? `${b}-${n + 1}-of-${total}.png` : `${b}.png`
}

// ───────────────────────── tap tempo + metronome ─────────────────────────
/** BPM from a list of tap times (ms). Taps more than 2 s apart start over. */
export function tapTempo(taps, now) {
  const t = taps.length && now - taps[taps.length - 1] > 2000 ? [] : taps.slice()
  t.push(now)
  while (t.length > 8) t.shift()
  if (t.length < 2) return { taps: t, bpm: null }
  const iv = (t[t.length - 1] - t[0]) / (t.length - 1)
  return { taps: t, bpm: Math.round(60000 / iv) }
}

export function createMetronome() {
  let ac = null, timer = null, beat = 0
  const tick = accent => {
    const o = ac.createOscillator(), g = ac.createGain()
    o.frequency.value = accent ? 1320 : 880
    g.gain.setValueAtTime(0.0001, ac.currentTime)
    g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, ac.currentTime + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.07)
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.09)
  }
  return {
    start(bpm, meter) {
      this.stop()
      const b = Number(bpm)
      if (!b || b < 30) return false
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)()
      ac.resume()
      const per = (parseInt(String(meter || '4/4').split('/')[0], 10) || 4)
      beat = 0
      timer = setInterval(() => { tick(beat % per === 0); beat++ }, 60000 / b)
      return true
    },
    stop() { if (timer) clearInterval(timer); timer = null },
    get running() { return timer != null },
  }
}
