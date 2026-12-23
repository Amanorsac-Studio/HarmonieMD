import { useState } from 'react'
import { useStore } from '../store/useStore'
import { IconMail } from './Icons'

export default function AuthScreen({ initialMode = 'signin' } = {}) {
  // 'signin' | 'signup' | 'reset-request' | 'reset-verify' | 'confirm-email'
  const [mode, setMode] = useState(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')
  const [loading, setLoading] = useState(false)
  const { signIn, signUp, sendPasswordReset, completePasswordReset, verifySignupCode, resendSignupEmail } = useStore()

  function go(nextMode) { setMode(nextMode); setErr(''); setInfo('') }

  async function handleSubmit() {
    setErr(''); setInfo('')
    if (!email.trim() || !password.trim()) { setErr('Please enter both email and password.'); return }
    if (password.length < 6) { setErr('Password must be at least 6 characters.'); return }
    setLoading(true)
    const result = mode === 'signin' ? await signIn(email.trim(), password) : await signUp(email.trim(), password)
    setLoading(false)
    if (result.alreadyRegistered) {
      go('signin')
      setErr('That email already has an account — sign in instead (or use "Forgot password?").')
      return
    }
    if (result.needsConfirmation) {
      go('confirm-email')
      setInfo('We emailed you a confirmation code. Enter it below to activate your account.')
      return
    }
    if (result.error) {
      if (result.notConfirmed) {
        go('confirm-email')
        setInfo('Your email is not confirmed yet — enter the code from your inbox, or resend it.')
      } else {
        setErr(result.error)
      }
    }
  }

  async function handleConfirmEmail() {
    setErr(''); setInfo('')
    if (!code.trim()) { setErr('Enter the code from your email.'); return }
    setLoading(true)
    const result = await verifySignupCode(email.trim(), code.trim())
    setLoading(false)
    if (result.error) setErr(result.error)
    // On success the store signs the user in and the app navigates away.
  }

  async function handleResendConfirm() {
    setErr(''); setInfo('')
    if (!email.trim()) { setErr('Enter your email first.'); return }
    setLoading(true)
    const result = await resendSignupEmail(email.trim())
    setLoading(false)
    if (result.error) setErr(result.error)
    else setInfo('Confirmation email sent again — check your inbox (and spam).')
  }

  async function handleSendReset() {
    setErr(''); setInfo('')
    if (!email.trim()) { setErr('Enter the email you signed up with.'); return }
    setLoading(true)
    const result = await sendPasswordReset(email.trim())
    setLoading(false)
    if (result.error) { setErr(result.error); return }
    go('reset-verify')
    setInfo('If that email has an account, a reset code is on its way. Enter it below.')
  }

  async function handleVerifyReset() {
    setErr(''); setInfo('')
    if (!code.trim()) { setErr('Enter the code from your email.'); return }
    if (newPassword.length < 6) { setErr('New password must be at least 6 characters.'); return }
    setLoading(true)
    const result = await completePasswordReset(email.trim(), code.trim(), newPassword)
    setLoading(false)
    if (result.error) setErr(result.error)
    // On success the store signs the user in and the app navigates away.
  }

  // ── Email confirmation (real email addresses required) ──────────
  if (mode === 'confirm-email') {
    return (
      <div className="login-screen">
        <div className="login-card">
          <div className="login-logo">Harmonie<span>MD</span></div>
          <div className="login-sub" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}>
            <IconMail size={15} /> Confirm your email
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', margin: '4px 0 12px', lineHeight: 1.5 }}>
            We sent a confirmation code to<br /><b style={{ color: 'var(--text)' }}>{email || 'your email'}</b>
          </div>
          <div className="lfield">
            <label>Email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@church.org" />
          </div>
          <div className="lfield">
            <label>Confirmation code</label>
            <input type="text" value={code} onChange={e => setCode(e.target.value)} placeholder="6-digit code from the email"
              onKeyDown={e => e.key === 'Enter' && handleConfirmEmail()} autoFocus />
          </div>
          {info && <div style={{ color: 'var(--green, #10b981)', fontSize: 12, minHeight: 16 }}>{info}</div>}
          <div className="login-err">{err}</div>
          <button className="login-btn" onClick={handleConfirmEmail} disabled={loading}>
            {loading ? 'Please wait…' : 'Confirm & sign in'}
          </button>
          <div className="login-hint">
            <span className="link-like" style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={handleResendConfirm}>Resend code</span>
            <span style={{ margin: '0 8px' }}>·</span>
            <span className="link-like" style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => go('signin')}>Back to sign in</span>
          </div>
        </div>
      </div>
    )
  }

  // ── Password reset: request a code ──────────────────────────────
  if (mode === 'reset-request') {
    return (
      <div className="login-screen">
        <div className="login-card">
          <div className="login-logo">Harmonie<span>MD</span></div>
          <div className="login-sub">Reset your password</div>
          <div className="lfield">
            <label>Email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@church.org"
              onKeyDown={e => e.key === 'Enter' && handleSendReset()} autoFocus />
          </div>
          {info && <div className="login-info" style={{ color: 'var(--accent, #10b981)', fontSize: 12, minHeight: 16 }}>{info}</div>}
          <div className="login-err">{err}</div>
          <button className="login-btn" onClick={handleSendReset} disabled={loading}>
            {loading ? 'Sending…' : 'Send reset code'}
          </button>
          <div className="login-hint">
            <span className="link-like" style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => go('signin')}>← Back to sign in</span>
            <span style={{ margin: '0 8px' }}>·</span>
            <span className="link-like" style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => go('reset-verify')}>I already have a code</span>
          </div>
        </div>
      </div>
    )
  }

  // ── Password reset: enter code + new password ───────────────────
  if (mode === 'reset-verify') {
    return (
      <div className="login-screen">
        <div className="login-card">
          <div className="login-logo">Harmonie<span>MD</span></div>
          <div className="login-sub">Enter your reset code</div>
          <div className="lfield">
            <label>Email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@church.org" />
          </div>
          <div className="lfield">
            <label>Reset code (from email)</label>
            <input type="text" value={code} onChange={e => setCode(e.target.value)} placeholder="6-digit code"
              onKeyDown={e => e.key === 'Enter' && handleVerifyReset()} autoFocus />
          </div>
          <div className="lfield">
            <label>New password</label>
            <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="At least 6 characters"
              onKeyDown={e => e.key === 'Enter' && handleVerifyReset()} />
          </div>
          {info && <div className="login-info" style={{ color: 'var(--accent, #10b981)', fontSize: 12, minHeight: 16 }}>{info}</div>}
          <div className="login-err">{err}</div>
          <button className="login-btn" onClick={handleVerifyReset} disabled={loading}>
            {loading ? 'Please wait…' : 'Set new password & sign in'}
          </button>
          <div className="login-hint">
            <span className="link-like" style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => go('reset-request')}>Didn't get a code? Resend</span>
            <span style={{ margin: '0 8px' }}>·</span>
            <span className="link-like" style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => go('signin')}>Back to sign in</span>
          </div>
        </div>
      </div>
    )
  }

  // ── Sign in / Sign up ───────────────────────────────────────────
  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-logo">Harmonie<span>MD</span></div>
        <div className="login-sub">Worship rehearsal platform for choirs and music teams</div>

        <div className="login-type-row">
          <div className={`ltype${mode === 'signin' ? ' on' : ''}`} onClick={() => go('signin')}>
            <div className="ltype-icon">🔑</div>
            <div className="ltype-name">Sign In</div>
            <div className="ltype-desc">Already have an account</div>
          </div>
          <div className={`ltype${mode === 'signup' ? ' on' : ''}`} onClick={() => go('signup')}>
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

        {mode === 'signin' && (
          <div style={{ textAlign: 'right', marginTop: -4, marginBottom: 4 }}>
            <span className="link-like" style={{ cursor: 'pointer', fontSize: 12, color: 'var(--muted)', textDecoration: 'underline' }}
              onClick={() => go('reset-request')}>Forgot password?</span>
          </div>
        )}

        {mode === 'signup' && <div className="login-hint" style={{ fontSize: 12, lineHeight: 1.5 }}>
          By creating an account you agree to the <a href="https://amanorsac.studio/legal" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>Terms</a> and <a href="https://amanorsac.studio/privacy" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>Privacy Policy</a>. Offensive or abusive content isn’t allowed and is removed.
        </div>}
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
