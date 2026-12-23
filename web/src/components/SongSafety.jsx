// The "…" on a shared song: report it, or block the team that shared it.
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store/useStore'
import { CONTACT, emailLink } from '../lib/contact'
import { REPORT_REASONS } from '../lib/safety'
import { stopAllAudio } from '../audio/engine'
import { IconAlert, IconLock } from './Icons'
import MoreMenu from './MoreMenu'

function Dialog({ label, onClose, children }) {
  return createPortal(
    <div className="modal-overlay more-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal safe-modal" role="dialog" aria-modal="true" aria-label={label}
        onKeyDown={e => e.key === 'Escape' && onClose()}>{children}</div>
    </div>, document.body)
}

function ReportDialog({ song, onClose, onBlock }) {
  const reportSong = useStore(s => s.reportSong)
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [state, setState] = useState('idle')   // idle | sending | sent
  const [err, setErr] = useState('')

  async function send() {
    setErr(''); setState('sending')
    const res = await reportSong(song, reason, details.trim())
    if (res.error) { setErr(res.error); setState('idle') } else setState('sent')
  }

  if (state === 'sent') return (
    <Dialog label="Report sent" onClose={onClose}>
      <h3>Thank you</h3>
      <p className="safe-p" role="status">We review reports within 24 hours and remove songs that break the rules. You can also hide everything {song.teamName || 'this team'} shares.</p>
      <div className="modal-btns">
        <button type="button" className="btn" onClick={onBlock}>Block {song.teamName || 'this team'}</button>
        <button type="button" className="btn btn-primary" onClick={onClose} autoFocus>Done</button>
      </div>
    </Dialog>
  )
  return (
    <Dialog label="Report song" onClose={onClose}>
      <h3>Report “{song.title}”</h3>
      <div className="safe-opts" role="radiogroup" aria-label="What’s wrong with it?">
        {REPORT_REASONS.map(([k, text]) => (
          <label key={k} className="safe-opt">
            <input type="radio" name="reason" value={k} checked={reason === k} onChange={() => setReason(k)} /> {text}
          </label>
        ))}
      </div>
      <textarea className="safe-text" rows={3} maxLength={1000} value={details} onChange={e => setDetails(e.target.value)}
        placeholder="Anything that helps us check (optional)" aria-label="Details" />
      {err && <p className="safe-err" role="alert">{err} <a href={emailLink(`HarmonieMD: report ${song.title}`, `Song: ${song.title} (${song.teamName || ''})\n`)}>Email {CONTACT.email}</a></p>}
      <div className="modal-btns">
        <button type="button" className="btn" onClick={onClose} disabled={state === 'sending'}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={send} disabled={!reason || state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send report'}</button>
      </div>
    </Dialog>
  )
}

export default function SongSafety({ song }) {
  const { team, blockTeam, setPage } = useStore()
  const [open, setOpen] = useState(null)   // 'report' | 'block'
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (!song || song.teamId === team?.id) return null   // your own team's song: unpublish it in the library
  const name = song.teamName || 'this team'

  async function block() {
    setBusy(true); setErr('')
    const res = await blockTeam(song.teamId, song.teamName)
    setBusy(false)
    if (res.error) { setErr(res.error); setOpen('block'); return }
    stopAllAudio()
    setPage('explore')
  }

  return (
    <>
      <MoreMenu title={song.title} label="Report or block" items={[
        { label: 'Report song', icon: <IconAlert size={18} />, onClick: () => setOpen('report') },
        { label: `Block ${name}`, icon: <IconLock size={18} />, danger: true, onClick: () => { setErr(''); setOpen('block') } },
      ]} />
      {open === 'report' && <ReportDialog song={song} onClose={() => setOpen(null)} onBlock={block} />}
      {open === 'block' && (
        <Dialog label={`Block ${name}`} onClose={() => !busy && setOpen(null)}>
          <h3>Block {name}?</h3>
          <p className="safe-p">You won’t see songs shared by {name} any more. They aren’t told. You can unblock them under Help and safety.</p>
          {err && <p className="safe-err" role="alert">{err}</p>}
          <div className="modal-btns">
            <button type="button" className="btn" onClick={() => setOpen(null)} disabled={busy}>Cancel</button>
            <button type="button" className="btn btn-red" onClick={block} disabled={busy}>{busy ? 'Blocking…' : 'Block'}</button>
          </div>
        </Dialog>
      )}
    </>
  )
}
