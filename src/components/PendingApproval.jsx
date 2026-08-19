import { useStore } from '../store/useStore'

export default function PendingApproval() {
  const { team, teamMember, signOut } = useStore()

  return (
    <div className="login-screen">
      <div className="login-card" style={{ textAlign: 'center' }}>
        <div className="login-logo" style={{ justifyContent: 'center', display: 'flex' }}>Harmonie<span>MD</span></div>
        <div style={{ fontSize: 40, margin: '24px 0 16px' }}>⏳</div>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>Waiting for approval</div>
        <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.6, marginBottom: 20 }}>
          You've requested to join <strong style={{ color: 'var(--text)' }}>{team?.name}</strong> as {teamMember?.name}.
          <br /><br />
          Your Music Director needs to approve your request before you can see setlists and songs. Check back soon!
        </div>
        <button className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={signOut}>Sign out</button>
      </div>
    </div>
  )
}
