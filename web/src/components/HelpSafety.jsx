// Help and safety: how to reach HarmonieMD, the sharing rules, the teams you
// blocked and, for HarmonieMD's own admins, the reports with takedown buttons.
import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore'
import { SHARING_RULES, reasonText } from '../lib/safety'
import TalkToUs from './TalkToUs'
import ConfirmModal from './ConfirmModal'

const ASK = {
  take_down: ['Take this song down?', 'It leaves Explore now and the team can’t share it again. It stays in their own library.', 'Take down'],
  stop_team: ['Stop this team from sharing?', 'All their songs leave Explore and they can’t share new ones. Their own library isn’t touched.', 'Stop sharing'],
}

function Reports() {
  const { adminReports, loadAdminReports, moderateReport } = useStore()
  const [ask, setAsk] = useState(null)   // { id, action }
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { loadAdminReports() }, [loadAdminReports])

  async function act(id, action) {
    setBusy(true); setErr('')
    const res = await moderateReport(id, action)
    setBusy(false); setAsk(null)
    if (res.error) setErr(res.error)
  }

  return (
    <section className="safe-sec" aria-label="Reported songs">
      <h3>Reported songs</h3>
      {err && <p className="safe-err" role="alert">{err}</p>}
      {!adminReports ? <p className="safe-p">Loading…</p>
        : !adminReports.length ? <p className="safe-p">No reports.</p>
          : adminReports.map(r => (
            <div key={r.id} className="safe-report">
              <b>{r.song_title}</b>
              <span>{[r.team_name, reasonText(r.reason), new Date(r.created_at).toLocaleDateString()].filter(Boolean).join(' · ')}</span>
              {r.details && <span>“{r.details}”</span>}
              <span className="safe-state">{r.status === 'open' ? 'Waiting for you' : r.status === 'removed' ? 'Removed' : 'Kept'}{r.team_blocked ? ' · team can’t share' : ''}</span>
              <div className="safe-acts">
                {r.is_public && <button type="button" className="btn btn-red" disabled={busy} onClick={() => setAsk({ id: r.id, action: 'take_down' })}>Take down</button>}
                {r.status === 'open' && <button type="button" className="btn" disabled={busy} onClick={() => act(r.id, 'dismiss')}>{r.is_public ? 'Keep song' : 'Close report'}</button>}
                {r.taken_down && <button type="button" className="btn" disabled={busy} onClick={() => act(r.id, 'restore')}>Allow song again</button>}
                {r.team_name && !r.team_blocked && <button type="button" className="btn" disabled={busy} onClick={() => setAsk({ id: r.id, action: 'stop_team' })}>Stop team sharing</button>}
                {r.team_blocked && <button type="button" className="btn" disabled={busy} onClick={() => act(r.id, 'allow_team')}>Let team share</button>}
              </div>
            </div>
          ))}
      {ask && <ConfirmModal open title={ASK[ask.action][0]} message={ASK[ask.action][1]} confirmLabel={ASK[ask.action][2]} danger
        onConfirm={() => act(ask.id, ask.action)} onCancel={() => setAsk(null)} />}
    </section>
  )
}

export default function HelpSafety() {
  const { team, blockedTeams, loadBlocks, unblockTeam, isAdmin, checkAdmin } = useStore()
  const [err, setErr] = useState('')
  useEffect(() => { loadBlocks(); checkAdmin() }, [loadBlocks, checkAdmin])

  async function unblock(id) {
    setErr('')
    const res = await unblockTeam(id)
    if (res.error) setErr(res.error)
  }

  return (
    <div className="safe">
      {isAdmin && <Reports />}
      <section className="safe-sec" aria-label="Contact us">
        <h3>Contact us</h3>
        <p className="safe-p">Amanorsac Studio makes HarmonieMD. We usually reply within a business day.</p>
        <TalkToUs compact team={team} />
      </section>
      <section className="safe-sec" aria-label="Sharing rules">
        <h3>Sharing rules</h3>
        <p className="safe-p">{SHARING_RULES} To report a song, open it in Explore and tap the three dots. We review reports within 24 hours.</p>
      </section>
      <section className="safe-sec" aria-label="Blocked teams">
        <h3>Blocked teams</h3>
        {err && <p className="safe-err" role="alert">{err}</p>}
        {!blockedTeams.length ? <p className="safe-p">You haven’t blocked anyone.</p>
          : blockedTeams.map(b => (
            <div key={b.id} className="safe-row"><span>{b.name || 'A team'}</span>
              <button type="button" className="btn" onClick={() => unblock(b.id)} aria-label={`Unblock ${b.name || 'team'}`}>Unblock</button></div>
          ))}
      </section>
      <p className="safe-p"><a href="https://amanorsac.studio/legal" target="_blank" rel="noopener noreferrer">Terms</a> · <a href="https://amanorsac.studio/privacy" target="_blank" rel="noopener noreferrer">Privacy</a></p>
    </div>
  )
}
