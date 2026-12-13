import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store/useStore'
import {
  BRAND, SECTIONS, SEC_CYCLE, PARTS, PART_CYCLE, PART_SHORT, TIMES, TIMES_CYCLE, CHIPS,
  normaliseNotes, hasNotes, newRow, exampleNotes, sheetText, factsLine, timesLabel,
  phoneImages, imageFileName, tapTempo, createMetronome,
} from '../lib/choirNotes'

// Choir notes: the rehearsal sheet for a song. Everyone reads it, copies it, prints it or
// makes phone images from it; the MD edits it. Needs migration 010 (song_library.choir_notes).

/** A tap-to-cycle chip: tap to step through `cycle`, or open the menu to pick anything in `list`. */
function Cycle({ value, list, cycle, short, label, onChange, half, onHalf, disabled }) {
  const steps = cycle || list
  const shown = (short && short[value]) || value
  return (
    <span className="cn-cyc">
      <button type="button" className="cn-cyc-v" disabled={disabled} title="Tap to change" aria-label={`${label}: ${shown}. Tap for the next`}
        onClick={() => onChange(steps[(steps.indexOf(value) + 1) % steps.length])}>{shown}</button>
      {!disabled && (
        <span className="cn-cyc-dd" aria-hidden="false">
          ▾
          <select aria-label={`Choose ${label.toLowerCase()}`} value={value} onChange={e => onChange(e.target.value)}>
            {[...new Set([value, ...list])].map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </span>
      )}
      {onHalf && (
        <button type="button" className={`cn-cyc-half${half ? ' on' : ''}`} aria-pressed={!!half} title="Add a half" aria-label="Add a half"
          disabled={disabled} onClick={() => onHalf(!half)}>½</button>
      )}
    </span>
  )
}

const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

// A fresh panel per song, so editing state never leaks from one song to the next.
export default function ChoirNotesPanel(props) {
  return <ChoirNotesInner key={props.song?.id || 'none'} {...props} />
}

function ChoirNotesInner({ song, isMD, embedded }) {
  const { updateChoirNotes, updateSong, choirNotesSchemaMissing } = useStore()
  const [openState, setOpen] = useState(true)
  const open = embedded || openState
  const [draft, setDraft] = useState(null)     // the sheet being edited; null while just reading
  const [status, setStatus] = useState('')
  const [menuRow, setMenuRow] = useState(-1)
  const [lastRow, setLastRow] = useState(-1)
  const [dragFrom, setDragFrom] = useState(-1)
  const [phone, setPhone] = useState(null)       // { files, urls } while the phone-images dialog is open
  const [toast, setToast] = useState('')
  const [clickOn, setClickOn] = useState(false)
  const [taps, setTaps] = useState([])
  const [tapBpm, setTapBpm] = useState(null)
  const saveT = useRef(null)
  const draftRef = useRef(null)
  const dirty = useRef(false)
  const [metro] = useState(createMetronome)

  const songId = song?.id
  const serverNotes = useMemo(() => normaliseNotes(song?.choirNotes), [song?.choirNotes])
  const editing = draft !== null

  const flash = useCallback(msg => { setToast(msg); setTimeout(() => setToast(''), 2200) }, [])

  const flush = useCallback(async () => {
    clearTimeout(saveT.current)
    if (!dirty.current || !songId) return
    dirty.current = false
    setStatus('Saving…')
    const ok = await updateChoirNotes(songId, draftRef.current)
    setStatus(ok ? 'Saved' : 'Not saved')
  }, [songId, updateChoirNotes])

  // Leaving the page or the song saves what's pending, and stops the click.
  useEffect(() => () => {
    clearTimeout(saveT.current)
    if (dirty.current && songId) { dirty.current = false; updateChoirNotes(songId, draftRef.current) }
    metro.stop()
  }, [songId, updateChoirNotes, metro])

  function change(next) {
    draftRef.current = next
    setDraft(next)
    dirty.current = true
    setStatus('Saving…')
    clearTimeout(saveT.current)
    saveT.current = setTimeout(flush, 600)
  }
  const setRow = (i, patch) => change({ ...draft, rows: draft.rows.map((r, k) => k === i ? { ...r, ...patch } : r) })
  const setRows = rows => change({ ...draft, rows })

  if (!song) return null
  if (choirNotesSchemaMissing) {
    return isMD ? (
      <div className="so-card so-missing" style={{ marginBottom: 16 }}>
        <b>Choir notes aren't switched on yet.</b> Run <code>supabase/apply-to-live-3.sql</code> in your Supabase SQL editor
        to add the rehearsal sheet to songs.
      </div>
    ) : null
  }

  const shown = editing ? draft : serverNotes
  const empty = !hasNotes(shown)
  if (empty && !isMD) {
    return (
      <div className="cn-scope cn-card">
        <div className="cn-hdr"><span className="cn-title">Choir notes</span></div>
        <div className="so-empty">No choir notes yet. Your music director hasn't written a rehearsal sheet for this song.</div>
      </div>
    )
  }

  const songForExport = { ...song, choirNotes: shown }

  async function copy() {
    const t = sheetText(songForExport)
    try { await navigator.clipboard.writeText(t); flash('Sheet copied') } catch { window.prompt('Copy the sheet:', t) }
  }

  async function makePhone() {
    const cvs = await phoneImages(songForExport)
    const blobs = await Promise.all(cvs.map(cv => new Promise(r => cv.toBlob(r, 'image/png'))))
    const files = blobs.map((b, n) => new File([b], imageFileName(song, n, blobs.length), { type: 'image/png' }))
    setPhone({ files, urls: files.map(f => URL.createObjectURL(f)), canShare: !!(navigator.canShare && navigator.canShare({ files })) })
  }
  function closePhone() { phone?.urls.forEach(u => URL.revokeObjectURL(u)); setPhone(null) }
  async function sharePhone() {
    try { await navigator.share({ files: phone.files, title: song.title || 'Rehearsal sheet' }) } catch (e) { if (e?.name !== 'AbortError') flash('Could not open sharing. Save the images instead.') }
  }
  function savePhone() {
    phone.files.forEach((f, n) => setTimeout(() => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    }, n * 400))
    flash(phone.files.length > 1 ? `Saving ${phone.files.length} images` : 'Saving the image')
  }

  function printSheet() {
    document.body.classList.add('cn-printing')
    const was = document.title
    document.title = `${song.title || 'Rehearsal sheet'} · Choir Notes`
    const done = () => { document.body.classList.remove('cn-printing'); document.title = was; window.removeEventListener('afterprint', done) }
    window.addEventListener('afterprint', done)
    window.print()
    setTimeout(done, 1500)
  }

  function toggleClick() {
    if (clickOn) { metro.stop(); setClickOn(false); return }
    if (!metro.start(song.bpm, song.timeSig)) { flash('Set a tempo first'); return }
    setClickOn(true)
  }
  function tap() {
    const r = tapTempo(taps, performance.now())
    setTaps(r.taps)
    if (r.bpm) setTapBpm(r.bpm)
  }
  async function useTapBpm() {
    await updateSong(song.id, song.title, song.key, tapBpm)
    setTapBpm(null); setTaps([])
    if (clickOn) { metro.stop(); setClickOn(false) }
    flash(`Tempo set to ${tapBpm} bpm`)
  }

  const addChip = chip => {
    const i = lastRow >= 0 && lastRow < draft.rows.length ? lastRow : draft.rows.length - 1
    if (i < 0) return
    const r = draft.rows[i]
    setRow(i, { notes: r.notes ? r.notes.replace(/\s*$/, '') + ' · ' + chip : chip })
  }
  const move = (i, d) => {
    const j = i + d
    if (j < 0 || j >= draft.rows.length) return
    const rows = draft.rows.slice();
    [rows[i], rows[j]] = [rows[j], rows[i]]
    setRows(rows); setMenuRow(-1)
  }

  const exampleSheet = () => change(exampleNotes())

  return (
    <div className="cn-scope cn-card">
      <div className="cn-hdr">
        {!embedded && <button type="button" className="chart-toggle" onClick={() => setOpen(o => !o)} aria-expanded={open}>
          {open ? '▾' : '▸'} Choir notes
        </button>}
        {open && (
          <div className="cn-actions">
            {!empty && <button className="btn" onClick={copy}>Copy</button>}
            {!empty && <button className="btn" onClick={makePhone}>Phone images</button>}
            {!empty && <button className="btn" onClick={printSheet}>Print / PDF</button>}
            {isMD && !editing && <button className="btn" onClick={() => setDraft(serverNotes)}>✏️ {empty ? 'Add choir notes' : 'Edit'}</button>}
            {isMD && editing && <button className="btn btn-primary" onClick={async () => { await flush(); setDraft(null) }}>Done</button>}
          </div>
        )}
      </div>

      {open && (
        <>
          {empty && isMD && !editing && (
            <div className="so-empty">
              No choir notes yet. Write the order of the song, how many times each section goes, who sings it, and the cues.<br />
              <button className="btn" style={{ marginTop: 10 }} onClick={exampleSheet}>Open the example sheet</button>
            </div>
          )}

          {(!empty || editing) && (
            <div className="cn-sheet">
              <div className="cn-sheet-head">
                <div className="cn-sheet-title">{song.title || 'Untitled'}</div>
                {editing ? (
                  <div className="cn-people">
                    <label className="cn-field"><span>Lead</span>
                      <input value={draft.lead} placeholder="Who leads" onChange={e => change({ ...draft, lead: e.target.value })} /></label>
                    <label className="cn-field"><span>Artist / arranger</span>
                      <input value={draft.artist} placeholder="Original or arr." onChange={e => change({ ...draft, artist: e.target.value })} /></label>
                  </div>
                ) : (
                  <div className="cn-facts">{factsLine({ ...song, choirNotes: shown })}</div>
                )}
                {editing && (
                  <div className="cn-tempo">
                    <span className="cn-facts">Key {song.key} · {song.bpm ? `${song.bpm} bpm` : 'no tempo'} · {song.timeSig} (set on the song)</span>
                    <button type="button" className="btn" onClick={tap} title="Tap the beat to find the tempo">TAP{tapBpm ? ` · ${tapBpm}` : ''}</button>
                    {tapBpm && tapBpm !== Number(song.bpm) && <button type="button" className="btn" onClick={useTapBpm}>Use {tapBpm} bpm</button>}
                    <button type="button" className={`btn${clickOn ? ' btn-primary' : ''}`} onClick={toggleClick} aria-pressed={clickOn}>{clickOn ? '■ Click' : '▶ Click'}</button>
                  </div>
                )}
                {!editing && song.bpm ? (
                  <button type="button" className={`btn cn-click${clickOn ? ' btn-primary' : ''}`} onClick={toggleClick} aria-pressed={clickOn}>{clickOn ? '■ Stop click' : '▶ Click at ' + song.bpm}</button>
                ) : null}
              </div>

              <ol className="cn-rows">
                {shown.rows.map((r, i) => (
                  <li key={i} className={`cn-row${dragFrom === i ? ' drag' : ''}`}
                    draggable={editing} onDragStart={e => { setDragFrom(i); e.dataTransfer.setData('text/plain', String(i)) }}
                    onDragEnd={() => setDragFrom(-1)} onDragOver={e => editing && e.preventDefault()}
                    onDrop={e => {
                      e.preventDefault()
                      const from = Number(e.dataTransfer.getData('text/plain'))
                      setDragFrom(-1)
                      if (!editing || Number.isNaN(from) || from === i) return
                      const rows = draft.rows.slice(); const [m] = rows.splice(from, 1); rows.splice(i, 0, m); setRows(rows)
                    }}>
                    <div className="cn-line">
                      <span className="cn-n">{i + 1}</span>
                      {editing ? (
                        <>
                          <Cycle label="Section" value={r.sec} list={SECTIONS} cycle={SEC_CYCLE} onChange={v => setRow(i, { sec: v })} />
                          <Cycle label="Times" value={String(r.times)} list={TIMES} cycle={TIMES_CYCLE} short={Object.fromEntries(TIMES.map(x => [x, x + (r.half ? '½' : '') + '×']))}
                            onChange={v => setRow(i, { times: Number(v) })} half={r.half} onHalf={h => setRow(i, { half: h })} />
                          <Cycle label="Parts" value={r.parts} list={PARTS} cycle={PART_CYCLE} short={PART_SHORT} onChange={v => setRow(i, { parts: v })} />
                          <button type="button" className="cn-more" aria-label={`Options for section ${i + 1}`} aria-expanded={menuRow === i}
                            onClick={() => setMenuRow(menuRow === i ? -1 : i)}>⋯</button>
                        </>
                      ) : (
                        <>
                          <span className="cn-sec">{r.sec}</span>
                          <span className="cn-tag cn-tag-times">{timesLabel(r)}</span>
                          {r.parts && <span className="cn-tag">{r.parts}</span>}
                        </>
                      )}
                    </div>
                    {editing ? (
                      <textarea className="cn-notes" rows={1} aria-label={`Notes for section ${i + 1}`} value={r.notes}
                        placeholder="Notes: dynamics, cues, who ad-libs, where to breathe…" onFocus={() => setLastRow(i)}
                        onChange={e => setRow(i, { notes: e.target.value })} />
                    ) : r.notes ? <div className="cn-note">{r.notes}</div> : null}
                    {editing && (
                      <div className="cn-at">
                        <span>{r.at != null ? `Starts at ${clock(r.at)}` : 'Start not set'}</span>
                        <button type="button" onClick={() => {
                          const st = useStore.getState()
                          setRow(i, { at: Math.round(st.playheadPos * (st.songDuration || 0) * 10) / 10 })
                        }} title="Play or move to where this section starts, then tap">Starts here</button>
                        {r.at != null && <button type="button" onClick={() => setRow(i, { at: null })}>Clear</button>}
                      </div>
                    )}
                    {editing && menuRow === i && (
                      <div className="cn-menu">
                        <button type="button" className="btn" onClick={() => move(i, -1)} disabled={i === 0}>↑ Up</button>
                        <button type="button" className="btn" onClick={() => move(i, 1)} disabled={i === draft.rows.length - 1}>↓ Down</button>
                        <button type="button" className="btn" onClick={() => { const rows = draft.rows.slice(); rows.splice(i + 1, 0, { ...r }); setRows(rows); setMenuRow(-1) }}>Duplicate</button>
                        <button type="button" className="btn" onClick={() => { const rows = draft.rows.slice(); rows.splice(i + 1, 0, newRow()); setRows(rows); setMenuRow(-1) }}>Insert below</button>
                        <button type="button" className="btn btn-red" onClick={() => { setRows(draft.rows.filter((_, k) => k !== i)); setMenuRow(-1) }}>Delete</button>
                      </div>
                    )}
                  </li>
                ))}
              </ol>

              {editing && (
                <>
                  <button type="button" className="cn-add" onClick={() => {
                    const last = draft.rows[draft.rows.length - 1]
                    setRows([...draft.rows, newRow({ parts: last ? last.parts : 'All' })])
                  }}>+ Add section</button>
                  <div className="cn-chips" role="group" aria-label="Quick notes">
                    {CHIPS.map(c => <button type="button" key={c} className="cn-chip" onClick={() => addChip(c)}>{c}</button>)}
                  </div>
                  <div className="cn-status" role="status">{status}</div>
                </>
              )}
            </div>
          )}
        </>
      )}

      {phone && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && closePhone()}>
          <div className="modal cn-phone" role="dialog" aria-modal="true" aria-labelledby="cn-phone-h">
            <h3 id="cn-phone-h">Ready to send</h3>
            <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 10px' }}>
              {phone.files.length > 1 ? `${phone.files.length} phone-sized images, one after another. WhatsApp sends them together.` : 'One phone-sized image, ready for WhatsApp.'}
            </p>
            <div className="cn-strip">
              {phone.urls.map((u, n) => <img key={u} src={u} alt={`Image ${n + 1} of ${phone.urls.length}`} />)}
            </div>
            <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 12px' }}>
              {phone.canShare ? '' : 'On a phone, press and hold an image to save it. '}Changed the song since? Make the images again.
            </p>
            <div className="modal-btns">
              {phone.canShare && <button className="btn btn-primary" onClick={sharePhone}>Send to WhatsApp or anywhere</button>}
              <button className="btn" onClick={savePhone}>Save the images</button>
              <button className="btn" onClick={closePhone}>Close</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="cn-toast" role="status">{toast}</div>}

      {/* Print-only copy of the sheet (see @media print in global.css) */}
      {createPortal(
        <div id="cn-print" aria-hidden="true">
          <h1>{song.title || 'Untitled'}</h1>
          <p className="cn-p-facts">{factsLine(songForExport)}</p>
          <table className="cn-pt">
            <thead>
              <tr className="sp"><th colSpan={5} /></tr>
              <tr><th /><th>Section</th><th>Times</th><th>Parts</th><th>Notes</th></tr>
            </thead>
            <tbody>
              {shown.rows.map((r, i) => (
                <tr key={i}><td className="n">{i + 1}</td><td className="t">{r.sec}</td><td className="t">{timesLabel(r)}</td><td className="t">{r.parts}</td><td className="nt">{r.notes}</td></tr>
              ))}
            </tbody>
            <tfoot><tr className="sp"><td colSpan={5} /></tr></tfoot>
          </table>
          <div className="cn-pg-head"><span><b>Choir Notes</b></span><span>{BRAND}</span></div>
          <div className="cn-pg-foot"><span><b>{BRAND}</b></span><span>Free rehearsal sheets for choirs</span></div>
        </div>,
        document.body,
      )}
    </div>
  )
}
