import { useEffect, useState } from 'react'
import { useStore, MD_PIN } from '../store/useStore'

export default function Login() {
  const [loginType, setLoginType] = useState('choir')
  const [selectedMember, setSelectedMember] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const { db, dbLoading, setUser, loadDB } = useStore()

  useEffect(() => {
    loadDB()
  }, [])

  function doLogin() {
    setErr('')
    if (loginType === 'md') {
      if (pin !== MD_PIN) { setErr('Incorrect PIN.'); return }
      setUser({ id: 'md', name: 'Nene Sackey', initials: 'NS', part: 'Music Director', role: 'md' })
    } else {
      const member = db.members.find(m => m.id === selectedMember)
      if (!member) { setErr('Please select your name.'); return }
      setUser({ ...member, role: member.isAMD ? 'amd' : 'choir' })
    }
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-logo">Harmonie<span>MD</span></div>
        <div className="login-sub">Faith Christian Center International · Worship Platform</div>
        <div className="login-type-row">
          <div className={`ltype${loginType === 'choir' ? ' on' : ''}`} onClick={() => setLoginType('choir')}>
            <div className="ltype-icon">🎤</div>
            <div className="ltype-name">Choir Member</div>
            <div className="ltype-desc">Access setlists & harmonies · Practice mode</div>
          </div>
          <div className={`ltype${loginType === 'md' ? ' on' : ''}`} onClick={() => setLoginType('md')}>
            <div className="ltype-icon">🎼</div>
            <div className="ltype-name">Music Director</div>
            <div className="ltype-desc">Full access · Manage team & setlists</div>
          </div>
        </div>
        {loginType === 'choir' ? (
          <div className="lfield">
            <label>Your name</label>
            {dbLoading ? (
              <div style={{ fontSize: 12, color: 'var(--muted)', padding: '10px 0' }}>Loading members…</div>
            ) : (
              <select value={selectedMember} onChange={e => setSelectedMember(e.target.value)}>
                <option value="">— Select your name —</option>
                {db.members.map(m => (
                  <option key={m.id} value={m.id}>{m.name} — {m.part}</option>
                ))}
              </select>
            )}
          </div>
        ) : (
          <div className="lfield">
            <label>MD PIN</label>
            <input type="password" placeholder="Enter PIN" value={pin}
              onChange={e => setPin(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && doLogin()} />
          </div>
        )}
        <div className="login-err">{err}</div>
        <button className="login-btn" onClick={doLogin}>Sign In</button>
        <div className="login-hint">Demo: MD PIN = 1234 · Choir members select your name</div>
      </div>
    </div>
  )
}
