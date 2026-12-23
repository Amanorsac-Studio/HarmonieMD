import { useState } from 'react'
import DeleteAccount from './DeleteAccount'
import { pendingJoinCode, clearPendingJoinCode } from '../lib/joinLink'
import { useStore } from '../store/useStore'

export default function TeamOnboarding() {
  const [choice, setChoice] = useState('join') // 'join' | 'create'
  const [teamName, setTeamName] = useState('')
  const [joinCode, setJoinCode] = useState(pendingJoinCode)
  const [yourName, setYourName] = useState('')
  const [yourPart, setYourPart] = useState('Soprano')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const { createTeam, joinTeam, signOut, authUser, authError, loadTeamMembership } = useStore()
  const [retrying, setRetrying] = useState(false)

  async function handleRetry() {
    if (!authUser) return
    setRetrying(true)
    await loadTeamMembership(authUser)
    setRetrying(false)
  }

  async function handleSubmit() {
    setErr('')
    if (!yourName.trim()) { setErr('Please enter your name.'); return }
    setLoading(true)
    let result
    if (choice === 'create') {
      if (!teamName.trim()) { setErr('Please enter your church/team name.'); setLoading(false); return }
      result = await createTeam(teamName.trim(), yourName.trim(), 'Music Director')
    } else {
      if (!joinCode.trim()) { setErr('Please enter the join code your Music Director gave you.'); setLoading(false); return }
      result = await joinTeam(joinCode.trim(), yourName.trim(), yourPart)
      if (result?.success) clearPendingJoinCode()
    }
    setLoading(false)
    if (result.error) setErr(result.error)
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-logo">Harmonie<span>MD</span></div>
        <div className="login-sub">One more step — join your team or start a new one</div>

        {/* Who am I signed in as? Wrong account is the usual reason for landing here. */}
        {authUser?.email && (
          <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 10 }}>
            Signed in as <b style={{ color: 'var(--text)' }}>{authUser.email}</b>
            {' · '}
            <span style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={signOut}>not you?</span>
          </div>
        )}

        {/* If the membership lookup FAILED, say so — don't pretend the user has no team */}
        {authError && (
          <div style={{ background: 'var(--bad-bg)', border: '1px solid var(--red)', borderRadius: 8, padding: '10px 12px', marginBottom: 12, fontSize: 11, color: 'var(--red)' }}>
            <b>Couldn't load your team.</b> This is a connection or permissions problem — you probably still have a team.<br />
            <span style={{ opacity: .85 }}>{authError}</span>
            <div style={{ marginTop: 8 }}>
              <button className="btn" style={{ fontSize: 11 }} onClick={handleRetry} disabled={retrying}>
                {retrying ? 'Retrying…' : 'Try again'}
              </button>
            </div>
          </div>
        )}

        <div className="login-type-row">
          <div className={`ltype${choice === 'join' ? ' on' : ''}`} onClick={() => { setChoice('join'); setErr('') }}>
            <div className="ltype-icon">🤝</div>
            <div className="ltype-name">Join a Team</div>
            <div className="ltype-desc">I have a join code from my MD</div>
          </div>
          <div className={`ltype${choice === 'create' ? ' on' : ''}`} onClick={() => { setChoice('create'); setErr('') }}>
            <div className="ltype-icon">🎼</div>
            <div className="ltype-name">Create a Team</div>
            <div className="ltype-desc">I'm starting fresh as Music Director</div>
          </div>
        </div>

        <div className="lfield">
          <label>Your Full Name</label>
          <input value={yourName} onChange={e => setYourName(e.target.value)} placeholder="Sarah Mensah" />
        </div>

        {choice === 'create' ? (
          <div className="lfield">
            <label>Church / Team Name</label>
            <input value={teamName} onChange={e => setTeamName(e.target.value)} placeholder="Faith Christian Center International" />
          </div>
        ) : (
          <>
            <div className="lfield">
              <label>Join Code</label>
              <input value={joinCode} onChange={e => setJoinCode(e.target.value)} placeholder="e.g. FCCI-7X2K" style={{ textTransform: 'uppercase' }} />
            </div>
            <div className="lfield">
              <label>Voice Part</label>
              <select value={yourPart} onChange={e => setYourPart(e.target.value)}>
                {['Soprano', 'Alto', 'Tenor', 'Bass', 'Keys', 'Drums', 'Guitar'].map(p => <option key={p}>{p}</option>)}
              </select>
            </div>
          </>
        )}

        <div className="login-err">{err}</div>
        <button className="login-btn" onClick={handleSubmit} disabled={loading}>
          {loading ? 'Please wait…' : choice === 'create' ? 'Create Team' : 'Request to Join'}
        </button>
        <div className="login-hint">
          {choice === 'join' ? 'Your Music Director will need to approve you before you can see setlists.' : 'You\'ll get a join code to share with your choir members.'}
        </div>
        <button className="signout-btn" style={{ width: '100%', marginTop: 12, justifyContent: 'center', display: 'flex' }} onClick={signOut}>
          Sign out
        </button>
        <DeleteAccount className="del-link" />
      </div>
    </div>
  )
}
