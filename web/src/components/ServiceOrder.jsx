import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore'
import { clockText, lengthText, minutesOf, prettyChord } from '../lib/music'
import { useDragReorder, moved } from '../lib/useDragReorder'

// Service details (date, times, call time, location) and the service order:
// the run sheet the whole team works from on the day. The MD edits; everyone
// else reads. Needs migration 008; until then it explains what to run.

const KIND_LABEL = { header: 'Section', song: 'Song', item: 'Item' }

function parseLength(text) {
  const t = String(text || '').trim()
  if (t.includes(':')) { const [m, s] = t.split(':'); return (+m || 0) * 60 + (+s || 0) }
  return Math.round((parseFloat(t) || 0) * 60)
}

export default function ServiceOrder({ setlist, isMD }) {
  const {
    serviceOrder, loadServiceOrder, saveServiceItem, deleteServiceItem, reorderServiceItems,
    updateSetlistDetails, worshipSchemaMissing,
  } = useStore()
  const items = serviceOrder[setlist.id] || []
  const [editing, setEditing] = useState(null)       // item being edited (or new)
  const [editingDetails, setEditingDetails] = useState(false)
  const [details, setDetails] = useState({})
  // The order reads clean by default; the MD's editing tools show after tapping Edit.
  const [arranging, setArranging] = useState(false)
  const tools = isMD && arranging

  useEffect(() => { loadServiceOrder(setlist.id) }, [setlist.id])
  const drag = useDragReorder((from, to) => reorderServiceItems(setlist.id, moved(items.map(x => x.id), from, to)), isMD && arranging)

  if (worshipSchemaMissing) {
    return isMD ? (
      <div className="so-card so-missing">
        <b>Service order isn't switched on yet.</b> Run <code>supabase/apply-to-live.sql</code> in your Supabase SQL editor
        to add the service order, service times, chord charts and availability.
      </div>
    ) : null
  }

  // Run-sheet start times from the first service time; pre-service items count down to it.
  const start = minutesOf(setlist.serviceTimes?.[0]) >= 0 ? minutesOf(setlist.serviceTimes[0]) : null
  const preIdx = items[0]?.kind === 'header' && /pre-service/i.test(items[0].title) ? items.findIndex((x, i) => i > 0 && x.kind === 'header') : 0
  const preSecs = items.slice(0, Math.max(0, preIdx)).reduce((s, x) => s + x.lengthSec, 0)
  const t0 = start != null ? start * 60 - preSecs : 0
  const starts = items.map((_, i) => t0 + items.slice(0, i).reduce((s, x) => s + x.lengthSec, 0))
  const total = items.slice(Math.max(0, preIdx)).reduce((s, x) => s + x.lengthSec, 0)

  async function move(i, d) {
    const j = i + d
    if (j < 0 || j >= items.length) return
    const ids = items.map(x => x.id)
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    await reorderServiceItems(setlist.id, ids)
  }

  async function addSongsFromSetlist() {
    let pos = items.length
    for (const song of setlist.songs) {
      if (items.some(x => x.songId === song.id)) continue
      await saveServiceItem(setlist.id, { kind: 'song', title: song.title, songId: song.id, key: song.key, who: 'Worship team', lengthSec: 300, position: pos++ })
    }
  }

  async function saveEdit() {
    const e = editing
    if (!e.title?.trim()) return
    await saveServiceItem(setlist.id, {
      ...e, title: e.title.trim(), lengthSec: parseLength(e.lengthText),
      cues: (e.cuesText || '').split('\n').map(s => s.trim()).filter(Boolean),
      position: e.position ?? items.length,
    })
    setEditing(null)
  }

  const songsMissing = setlist.songs.filter(s => !items.some(x => x.songId === s.id)).length

  return (
    <div style={{ marginBottom: 26 }}>
      {/* Service details */}
      <div className="so-details">
        {editingDetails ? (
          <div className="so-detail-form">
            <div className="mfield"><label>Service date</label><input type="date" value={details.serviceDate || ''} onChange={e => setDetails(d => ({ ...d, serviceDate: e.target.value }))} /></div>
            <div className="mfield"><label>Service times</label><input value={details.times || ''} onChange={e => setDetails(d => ({ ...d, times: e.target.value }))} placeholder="9:00, 11:00" /></div>
            <div className="mfield"><label>Team call time</label><input value={details.callTime || ''} onChange={e => setDetails(d => ({ ...d, callTime: e.target.value }))} placeholder="7:30" /></div>
            <div className="mfield"><label>Location</label><input value={details.location || ''} onChange={e => setDetails(d => ({ ...d, location: e.target.value }))} placeholder="Main auditorium" /></div>
            <div className="modal-btns">
              <button className="btn" onClick={() => setEditingDetails(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={async () => {
                const ok = await updateSetlistDetails(setlist.id, {
                  serviceDate: details.serviceDate, location: details.location,
                  callTime: minutesOf(details.callTime) >= 0 ? details.callTime.trim() : '',
                  serviceTimes: (details.times || '').split(',').map(s => s.trim()).filter(s => minutesOf(s) >= 0),
                })
                if (ok) setEditingDetails(false)
              }}>Save</button>
            </div>
          </div>
        ) : (
          <>
            <div className="so-chips">
              {setlist.serviceDate && <span>📅 {new Date(setlist.serviceDate + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>}
              {setlist.serviceTimes?.length > 0 && <span>🕘 {setlist.serviceTimes.join(' & ')}</span>}
              {setlist.callTime && <span>🎸 Team call {setlist.callTime}</span>}
              {setlist.location && <span>📍 {setlist.location}</span>}
              {!setlist.serviceDate && !setlist.serviceTimes?.length && !setlist.callTime && !setlist.location &&
                <span style={{ color: 'var(--muted)' }}>{isMD ? 'Add the service date, times and call time so the team knows when to arrive.' : 'Service details not set yet.'}</span>}
            </div>
            {tools && <button className="btn" onClick={() => {
              setDetails({ serviceDate: setlist.serviceDate || '', times: (setlist.serviceTimes || []).join(', '), callTime: setlist.callTime, location: setlist.location })
              setEditingDetails(true)
            }}>✏️ Details</button>}
          </>
        )}
      </div>

      {/* Service order */}
      <div className="songs-hdr">
        <h2>Service Order {items.length > 0 && <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>· {Math.round(total / 60)} min{start != null ? ` · ${clockText(start)}–${clockText(start + Math.round(total / 60))}` : ''}</span>}</h2>
        {isMD && !tools && <button type="button" className="ml-link" onClick={() => setArranging(true)}>Edit</button>}
        {tools && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {songsMissing > 0 && <button className="btn" onClick={addSongsFromSetlist}>＋ Add {songsMissing} song{songsMissing > 1 ? 's' : ''} from setlist</button>}
            <button className="btn" onClick={() => setEditing({ kind: 'header', title: '', lengthText: '0' })}>＋ Section</button>
            <button className="btn btn-primary" onClick={() => setEditing({ kind: 'item', title: '', who: '', lengthText: '5', notes: '', cuesText: '' })}>＋ Item</button>
            <button type="button" className="ml-link" onClick={() => setArranging(false)}>Done</button>
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <div className="so-empty">{isMD ? (tools ? '' : 'Tap Edit to start. ') + 'Plan the service: welcome, songs, message, response. Each item has a length so the team sees the timing.' : 'The MD hasn\'t planned the service order yet.'}</div>
      ) : (
        <div className="so-list">
          {items.map((x, i) => x.kind === 'header' ? (
            <div key={x.id} {...drag.rowProps(i)} className={'so-row so-header' + (drag.rowProps(i).className || '')}>
              {tools && <span className="so-grip" title="Drag to reorder" aria-hidden="true">⋮⋮</span>}
              <span className="so-title">{x.title}</span>
              {start != null && <span className="so-time">{clockText(Math.floor(starts[i] / 60))}</span>}
              {tools && <RowTools onUp={() => move(i, -1)} onDown={() => move(i, 1)} onEdit={() => setEditing({ ...x, lengthText: lengthText(x.lengthSec) })} onDelete={() => deleteServiceItem(setlist.id, x.id)} />}
            </div>
          ) : (
            <div key={x.id} {...drag.rowProps(i)} className={'so-row' + (drag.rowProps(i).className || '')}>
              {tools && <span className="so-grip" title="Drag to reorder" aria-hidden="true">⋮⋮</span>}
              <span className="so-time">{start != null ? clockText(Math.floor(starts[i] / 60)) : ''}</span>
              <div className="so-main">
                <div className="so-title">
                  {x.title}
                  {x.kind === 'song' && x.key && <span className="so-key">{prettyChord(x.key)}</span>}
                </div>
                {(x.notes || x.cues.length > 0) && <div className="so-notes">{[x.notes, ...x.cues].filter(Boolean).join(' · ')}</div>}
              </div>
              <span className="so-who">{x.who}</span>
              <span className="so-len">{lengthText(x.lengthSec)}</span>
              {tools && <RowTools onUp={() => move(i, -1)} onDown={() => move(i, 1)} onEdit={() => setEditing({ ...x, lengthText: lengthText(x.lengthSec), cuesText: x.cues.join('\n') })} onDelete={() => deleteServiceItem(setlist.id, x.id)} />}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setEditing(null)}>
          <div className="modal" style={{ width: 460, maxWidth: '95vw' }}>
            <h3>{editing.id ? 'Edit' : 'Add'} {KIND_LABEL[editing.kind] || 'Item'}</h3>
            <div className="mfield"><label>{editing.kind === 'header' ? 'Section name' : 'Title'}</label>
              <input autoFocus value={editing.title || ''} onChange={e => setEditing(s => ({ ...s, title: e.target.value }))} placeholder={editing.kind === 'header' ? 'Worship' : 'Welcome & call to worship'} /></div>
            {editing.kind !== 'header' && <>
              <div className="mfield"><label>Who</label><input value={editing.who || ''} onChange={e => setEditing(s => ({ ...s, who: e.target.value }))} placeholder="Worship team, Pastor…" /></div>
              <div className="mfield"><label>Length (minutes or m:ss)</label><input value={editing.lengthText || ''} onChange={e => setEditing(s => ({ ...s, lengthText: e.target.value }))} placeholder="5 or 5:30" /></div>
              {editing.kind === 'song' && <div className="mfield"><label>Key</label><input value={editing.key || ''} onChange={e => setEditing(s => ({ ...s, key: e.target.value }))} placeholder="G" /></div>}
              <div className="mfield"><label>Notes</label><input value={editing.notes || ''} onChange={e => setEditing(s => ({ ...s, notes: e.target.value }))} placeholder="Acoustic intro, drop to keys on bridge…" /></div>
              <div className="mfield"><label>Cues (one per line)</label><textarea rows={3} value={editing.cuesText || ''} onChange={e => setEditing(s => ({ ...s, cuesText: e.target.value }))} placeholder={'LIGHTS: warm wash\nSOUND: click to band only'} /></div>
            </>}
            <div className="modal-btns">
              <button className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={saveEdit}>Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function RowTools({ onUp, onDown, onEdit, onDelete }) {
  return (
    <span className="so-tools">
      <button className="so-tool" onClick={onUp} title="Move up" aria-label="Move up">▲</button>
      <button className="so-tool" onClick={onDown} title="Move down" aria-label="Move down">▼</button>
      <button className="so-tool" onClick={onEdit} title="Edit" aria-label="Edit">✏️</button>
      <button className="so-tool" onClick={onDelete} title="Remove" aria-label="Remove">✕</button>
    </span>
  )
}
