import { useState } from 'react'
import { useStore } from '../store/useStore'
import { parseChart, prettyChord, transposeChart, transposeKey, semitonesBetween, ALL_KEYS } from '../lib/music'

// Chord chart for a song: chords above the words, in any key. Transposing
// only changes this viewer's display. The MD edits the chart and can save a
// new key for the whole team. Needs migration 008.

export default function ChartPanel({ song, isMD, embedded }) {
  const { updateSongChart, worshipSchemaMissing } = useStore()
  const [shift, setShift] = useState(0)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({})
  const [openState, setOpen] = useState(true)
  const open = embedded || openState

  if (!song || worshipSchemaMissing) return null
  const baseKey = song.key && song.key !== '?' ? song.key : 'C'
  const viewKey = transposeKey(baseKey, shift)
  const shown = transposeChart(song.chart || '', baseKey, viewKey)

  async function save() {
    const ok = await updateSongChart(song.id, {
      chart: transposeChart(draft.chart || '', viewKey, baseKey), // stored in the song's own key
      timeSig: draft.timeSig, sequence: draft.sequence, arrangementNotes: draft.notes,
    })
    if (ok) setEditing(false)
  }

  return (
    <div className="chart-card">
      <div className="chart-hdr">
        {!embedded && <button className="chart-toggle" onClick={() => setOpen(o => !o)} aria-expanded={open}>
          {open ? '▾' : '▸'} Chord chart
        </button>}
        {open && !editing && (
          <div className="chart-controls">
            <button className="btn" onClick={() => setShift(s => s - 1)} aria-label="Down a semitone">−</button>
            <select value={viewKey} onChange={e => setShift(semitonesBetween(baseKey, e.target.value))} aria-label="Key">
              {[...new Set([viewKey, ...ALL_KEYS])].map(k => <option key={k} value={k}>{prettyChord(k)}{k === baseKey ? ' (song key)' : ''}</option>)}
            </select>
            <button className="btn" onClick={() => setShift(s => s + 1)} aria-label="Up a semitone">＋</button>
            {shift !== 0 && <button className="btn" onClick={() => setShift(0)}>Reset</button>}
            {isMD && shift !== 0 && song.chart && (
              <button className="btn" title="Move the chart and song key for the whole team" onClick={async () => {
                if (await updateSongChart(song.id, { chart: shown, timeSig: song.timeSig, sequence: song.sequence, arrangementNotes: song.arrangementNotes, key: viewKey })) setShift(0)
              }}>Save {prettyChord(viewKey)} for team</button>
            )}
            {isMD && <button className="btn" onClick={() => { setDraft({ chart: shown, timeSig: song.timeSig, sequence: song.sequence, notes: song.arrangementNotes }); setEditing(true) }}>✏️ Edit</button>}
          </div>
        )}
      </div>

      {open && (editing ? (
        <div>
          <p className="chart-help">Start a line with <code>#</code> for a section (<code># Verse 1</code>). Put a chord in brackets before the word it lands on: <code>[G]Amazing [D/F#]grace</code>.</p>
          <textarea className="chart-editor" rows={16} value={draft.chart || ''} onChange={e => setDraft(d => ({ ...d, chart: e.target.value }))} />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div className="mfield" style={{ flex: '0 0 110px' }}><label>Time sig.</label><input value={draft.timeSig || ''} onChange={e => setDraft(d => ({ ...d, timeSig: e.target.value }))} placeholder="4/4" /></div>
            <div className="mfield" style={{ flex: 1 }}><label>Sequence</label><input value={draft.sequence || ''} onChange={e => setDraft(d => ({ ...d, sequence: e.target.value }))} placeholder="V1 C V2 C B C" /></div>
          </div>
          <div className="mfield"><label>Arrangement notes</label><textarea rows={3} value={draft.notes || ''} onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))} placeholder="Acoustic intro, drop to keys for bridge 1…" /></div>
          <div className="modal-btns">
            <button className="btn" onClick={() => setEditing(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={save}>Save chart</button>
          </div>
        </div>
      ) : (
        <>
          {(song.sequence || song.arrangementNotes) && (
            <div className="chart-meta">
              {song.sequence && <span><b>Sequence</b> {song.sequence}</span>}
              {song.arrangementNotes && <span style={{ whiteSpace: 'pre-wrap' }}>{song.arrangementNotes}</span>}
            </div>
          )}
          {shown.trim() ? <Chart text={shown} /> : (
            <div className="so-empty">{isMD ? 'No chart yet. Choose Edit and paste one in.' : 'No chart for this song yet.'}</div>
          )}
        </>
      ))}
    </div>
  )
}

export function Chart({ text }) {
  return (
    <div className="chart">
      {parseChart(text).map((line, i) => {
        if (line.kind === 'blank') return <div key={i} className="chart-gap" />
        if (line.kind === 'section') return <div key={i} className="chart-section">{line.name}</div>
        return (
          <div key={i} className={`chart-line${line.hasLyrics ? '' : ' chords-only'}`}>
            {line.segments.map((seg, j) => (
              <span key={j} className="chart-seg">
                <span className="chart-chord">{seg.chord ? prettyChord(seg.chord) : ' '}</span>
                {line.hasLyrics && <span className="chart-words">{seg.text || ' '}</span>}
              </span>
            ))}
          </div>
        )
      })}
    </div>
  )
}
