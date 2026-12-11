import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore'

const today = () => new Date().toISOString().slice(0, 10)
const dayLabel = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

/** Top of Services for every member: the next service, your part, and a one-tap answer. */
export default function NextService() {
  const { db, teamMember, attendance, loadAttendance, respondAttendance, setPage, practicedSongs } = useStore()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const upcoming = db.setlists
    .filter(sl => sl.status === 'published' && sl.serviceDate && sl.serviceDate >= today())
    .sort((a, b) => a.serviceDate.localeCompare(b.serviceDate))
  const next = upcoming[0]

  useEffect(() => { if (next?.id) loadAttendance(next.id) }, [next?.id, loadAttendance])
  if (!next) return null

  const mine = attendance.find(a => a.member_id === teamMember?.id && a.setlist_id === next.id)
  const learnt = next.songs.filter(s => practicedSongs[s.id]).length
  const bits = [next.callTime && `Call ${next.callTime}`, next.serviceTimes?.length && next.serviceTimes.join(' and '), next.location].filter(Boolean)

  async function answer(status) {
    setBusy(true); setErr('')
    const r = await respondAttendance(mine.id, next.id, status)
    if (r?.error) setErr(r.error)
    setBusy(false)
  }

  return (
    <section className="next-svc" aria-labelledby="next-svc-h">
      <div className="next-svc-when">Next service · {dayLabel(next.serviceDate)}</div>
      <h2 id="next-svc-h">{next.title}</h2>
      {(bits.length > 0 || mine?.position) && (
        <div className="next-svc-meta">{[...bits, mine?.position && `You: ${mine.position}`].filter(Boolean).join(' · ')}</div>
      )}
      {mine && (
        mine.status === 'invited' ? (
          <div className="next-svc-answer">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => answer('confirmed')}>I can serve</button>
            <button type="button" className="btn" disabled={busy} onClick={() => answer('declined')}>I can't</button>
          </div>
        ) : (
          <div className={`next-svc-status ${mine.status}`}>
            {mine.status === 'confirmed' ? "You're serving" : "You said you can't make it"}
            <button type="button" className="next-svc-change" disabled={busy}
              onClick={() => answer(mine.status === 'confirmed' ? 'declined' : 'confirmed')}>Change</button>
          </div>
        )
      )}
      {err && <div className="next-svc-err" role="alert">{err}</div>}
      <div className="next-svc-foot">
        <span>{next.songs.length ? `${learnt} of ${next.songs.length} songs practised` : 'No songs yet'}</span>
        <button type="button" className="btn" onClick={() => setPage('detail', next.id)}>Open</button>
      </div>
    </section>
  )
}
