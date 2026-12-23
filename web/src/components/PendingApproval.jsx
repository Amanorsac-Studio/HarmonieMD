import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore'
import DeleteAccount from './DeleteAccount'

export default function PendingApproval() {
  const { team, teamMember, signOut, authUser, loadTeamMembership } = useStore()
  const [checking, setChecking] = useState(false)

  // Look again every 20 seconds, so approval shows up without a reload.
  useEffect(() => {
    if (!authUser) return
    const t = setInterval(() => loadTeamMembership(authUser, { quiet: true }), 20000)
    return () => clearInterval(t)
  }, [authUser, loadTeamMembership])

  async function checkNow() {
    setChecking(true)
    await loadTeamMembership(authUser, { quiet: true })
    setChecking(false)
  }

  return (
    <div className="login-screen">
      <div className="login-card" style={{ textAlign: 'center' }}>
        <div className="login-logo" style={{ justifyContent: 'center', display: 'flex' }}>Harmonie<span>MD</span></div>
        <div style={{ fontSize: 40, margin: '24px 0 16px' }}>⏳</div>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>Waiting for approval</div>
        <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.6, marginBottom: 20 }}>
          You've requested to join <strong style={{ color: 'var(--text)' }}>{team?.name}</strong> as {teamMember?.name}.
          <br /><br />
          Your Music Director needs to approve your request before you can see setlists and songs. This page updates by itself once you're approved.
        </div>
        <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', marginBottom: 8 }} onClick={checkNow} disabled={checking}>
          {checking ? 'Checking…' : 'Check again'}
        </button>
        <button className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={signOut}>Sign out</button>
        <DeleteAccount className="del-link" />
      </div>
    </div>
  )
}
