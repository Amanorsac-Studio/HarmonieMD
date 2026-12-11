import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore'

// "Dates I can't serve": members block dates so the MD can see who's away
// when building the Service Roster. Needs migration 008.

const fmt = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

export default function AvailabilityPanel() {
  const { teamMember, availability, loadAvailability, addAvailability, removeAvailability, worshipSchemaMissing } = useStore()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { loadAvailability() }, [])
  if (worshipSchemaMissing) return null

  const today = new Date().toISOString().slice(0, 10)
  const mine = availability.filter(b => b.memberId === teamMember?.id && b.to >= today)

  async function add() {
    if (!from) return
    setBusy(true)
    if (await addAvailability(from, to || from, note.trim())) { setFrom(''); setTo(''); setNote('') }
    setBusy(false)
  }

  return (
    <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12, padding: '20px', marginBottom: 16 }}>
      <h3 style={{ margin: '0 0 4px', fontSize: 14 }}>Dates I can't serve</h3>
      <p style={{ fontSize: 12, color: 'var(--muted)', margin: '0 0 14px' }}>Your MD sees these when adding people to a service roster.</p>

      {mine.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
          {mine.map(b => (
            <div key={b.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--panel2)', borderRadius: 8, padding: '8px 12px' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{b.from === b.to ? fmt(b.from) : `${fmt(b.from)} – ${fmt(b.to)}`}</div>
                {b.note && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{b.note}</div>}
              </div>
              <button className="btn" onClick={() => removeAvailability(b.id)}>Remove</button>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <div className="mfield" style={{ flex: '1 1 140px' }}><label>From</label><input type="date" min={today} value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div className="mfield" style={{ flex: '1 1 140px' }}><label>To (optional)</label><input type="date" min={from || today} value={to} onChange={e => setTo(e.target.value)} /></div>
      </div>
      <div className="mfield"><label>Note (optional)</label><input value={note} onChange={e => setNote(e.target.value)} placeholder="Family trip" /></div>
      <button className="btn btn-primary" onClick={add} disabled={!from || busy}>{busy ? 'Saving…' : 'Block these dates'}</button>
    </div>
  )
}
