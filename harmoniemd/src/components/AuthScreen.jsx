import { useState } from 'react'
import { useStore } from '../store/useStore'

export default function AuthScreen() {
  const [mode, setMode] = useState('signin') // 'signin' | 'signup'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const { signIn, signUp } = useStore()

  async function handleSubmit() {
    setErr('')
    if (!email.trim() || !password.trim()) { setErr('Please enter both email and password.'); return }
    if (password.length < 6) { setErr('Password must be at least 6 characters.'); return }
    setLoading(true)
    const result = mode === 'signin' ? await signIn(email.trim(), password) : await signUp(email.trim(), password)
    setLoading(false)
    if (result.error) setErr(result.error)
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-logo">Harmonie<span>MD</span></div>
        <div className="login-sub">Worship rehearsal platform for choirs and music teams</div>

        <div className="login-type-row">
          <div className={`ltype${mode === 'signin' ? ' on' : ''}`} onClick={() => { setMode('signin'); setErr('') }}>
            <div className="ltype-icon">🔑</div>
            <div className="ltype-name">Sign In</div>
            <div className="ltype-desc">Already have an account</div>
          </div>
          <div className={`ltype${mode === 'signup' ? ' on' : ''}`} onClick={() => { setMode('signup'); setErr('') }}>
            <div className="ltype-icon">✨</div>
            <div className="ltype-name">Sign Up</div>
            <div className="ltype-desc">New to HarmonieMD</div>
          </div>
        </div>

        <div className="lfield">
          <label>Email</label>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@church.org"
            onKeyDown={e => e.key === 'Enter' && handleSubmit()} />
        </div>
        <div className="lfield">
          <label>Password</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters"
            onKeyDown={e => e.key === 'Enter' && handleSubmit()} />
        </div>

        <div className="login-err">{err}</div>
        <button className="login-btn" onClick={handleSubmit} disabled={loading}>
          {loading ? 'Please wait…' : mode === 'signin' ? 'Sign In' : 'Create Account'}
        </button>
        <div className="login-hint">
          {mode === 'signin' ? "Don't have an account? Click Sign Up above." : "After signing up, you'll create or join your church's team."}
        </div>
      </div>
    </div>
  )
}
