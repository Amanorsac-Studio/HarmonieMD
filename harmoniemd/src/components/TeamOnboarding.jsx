import { useState } from 'react'
import { useStore } from '../store/useStore'

export default function TeamOnboarding() {
  const [choice, setChoice] = useState('join') // 'join' | 'create'
  const [teamName, setTeamName] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [yourName, setYourName] = useState('')
  const [yourPart, setYourPart] = useState('Soprano')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const { createTeam, joinTeam, signOut } = useStore()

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
    }
    setLoading(false)
    if (result.error) setErr(result.error)
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-logo">Harmonie<span>MD</span></div>
        <div className="login-sub">One more step — join your team or start a new one</div>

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
      </div>
    </div>
  )
}
