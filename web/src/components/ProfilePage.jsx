import { useState } from 'react'
import { useStore } from '../store/useStore'
import { IconMusic, IconCheck, IconAlert } from './Icons'
import DeleteAccount from './DeleteAccount'
import HelpSafety from './HelpSafety'
import AvailabilityPanel from './AvailabilityPanel'
import { stopAllAudio } from '../audio/engine'

const PARTS = ['Soprano', 'Alto', 'Tenor', 'Bass', 'Keys', 'Drums', 'Guitar', 'Music Director']

/** mode: 'all' (the website page), 'profile' or 'password' (the app's sheets). onDone runs after a save. */
export default function ProfilePage({ mode = 'all', onDone }) {
  const { teamMember, authUser, updateMyProfile, changeMyPassword, signOut } = useStore()

  const [name, setName] = useState(teamMember?.name || '')
  const [part, setPart] = useState(teamMember?.part || 'Soprano')
  const [bio, setBio] = useState(teamMember?.bio || '')
  const [avatarFile, setAvatarFile] = useState(null)
  const [avatarPreview, setAvatarPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [saved, setSaved] = useState(false)

  const [pw1, setPw1] = useState('')
  const [pw2, setPw2] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [pwErr, setPwErr] = useState('')
  const [pwSaved, setPwSaved] = useState(false)

  function pickAvatar(file) {
    setAvatarFile(file)
    setAvatarPreview(file ? URL.createObjectURL(file) : '')
  }

  async function handleSave() {
    setErr(''); setSaved(false)
    if (!name.trim()) { setErr('Name is required.'); return }
    setBusy(true)
    const res = await updateMyProfile({ name: name.trim(), part, bio: bio.trim(), avatarFile })
    setBusy(false)
    if (res.error) { setErr(res.error); return }
    setAvatarFile(null); setAvatarPreview('')
    if (onDone) { onDone(); return }
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  async function handleChangePassword() {
    setPwErr(''); setPwSaved(false)
    if (pw1.length < 6) { setPwErr('Password must be at least 6 characters.'); return }
    if (pw1 !== pw2) { setPwErr('Passwords do not match.'); return }
    setPwBusy(true)
    const res = await changeMyPassword(pw1)
    setPwBusy(false)
    if (res.error) { setPwErr(res.error); return }
    setPw1(''); setPw2('')
    if (onDone) { onDone(); return }
    setPwSaved(true)
    setTimeout(() => setPwSaved(false), 3000)
  }

  const avatarSrc = avatarPreview || teamMember?.avatarUrl

  const all = mode === 'all'
  return (
    <div style={{ maxWidth: all ? 520 : undefined }}>
      {all && <div className="page-hdr">
        <div>
          <h1>Profile</h1>
          <p>Your photo, bio, and account settings</p>
        </div>
      </div>}

      {(all || mode === 'profile') && <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12, padding: '20px', marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 18 }}>
          <div style={{
            width: 72, height: 72, borderRadius: '50%', flexShrink: 0, overflow: 'hidden',
            background: 'var(--panel2)', border: '1px solid var(--border)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 700, color: 'var(--muted)',
          }}>
            {avatarSrc ? <img src={avatarSrc} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (teamMember?.initials || '?')}
          </div>
          <div>
            <label className="btn" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <IconMusic size={13} /> Change photo
              <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => pickAvatar(e.target.files?.[0] || null)} />
            </label>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>{authUser?.email}</div>
          </div>
        </div>

        <div className="mfield"><label>Name</label><input value={name} onChange={e => setName(e.target.value)} /></div>
        <div className="mfield">
          <label>Voice Part / Role</label>
          <select value={part} onChange={e => setPart(e.target.value)}
            style={{ width: '100%', background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 8, padding: '9px 12px', color: 'var(--text)', fontSize: 13 }}>
            {PARTS.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div className="mfield">
          <label>Bio</label>
          <textarea value={bio} onChange={e => setBio(e.target.value)} placeholder="A little about you…" rows={3}
            style={{ width: '100%', background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 8, padding: '9px 12px', color: 'var(--text)', fontSize: 13, fontFamily: 'inherit', resize: 'vertical' }} />
        </div>

        {err && <div style={{ background: 'var(--bad-bg)', border: '1px solid var(--red)', borderRadius: 8, padding: '8px 12px', marginBottom: 10, fontSize: 12, color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 6 }}><IconAlert size={13} /> {err}</div>}
        {saved && <div style={{ background: 'var(--ok-bg)', border: '1px solid var(--green)', borderRadius: 8, padding: '8px 12px', marginBottom: 10, fontSize: 12, color: 'var(--green)', display: 'flex', alignItems: 'center', gap: 6 }}><IconCheck size={13} /> Profile saved</div>}

        <button className="btn btn-primary" onClick={handleSave} disabled={busy}>{busy ? 'Saving…' : 'Save Profile'}</button>
      </div>}

      {all && <AvailabilityPanel />}

      {(all || mode === 'password') && <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12, padding: '20px' }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 14 }}>Change Password</h3>
        <p style={{ fontSize: 12, color: 'var(--muted)', margin: '0 0 14px' }}>Set a new password for signing in.</p>
        <div className="mfield"><label>New password</label><input type="password" value={pw1} onChange={e => setPw1(e.target.value)} placeholder="At least 6 characters" /></div>
        <div className="mfield"><label>Confirm new password</label><input type="password" value={pw2} onChange={e => setPw2(e.target.value)} /></div>

        {pwErr && <div style={{ background: 'var(--bad-bg)', border: '1px solid var(--red)', borderRadius: 8, padding: '8px 12px', marginBottom: 10, fontSize: 12, color: 'var(--red)' }}>{pwErr}</div>}
        {pwSaved && <div style={{ background: 'var(--ok-bg)', border: '1px solid var(--green)', borderRadius: 8, padding: '8px 12px', marginBottom: 10, fontSize: 12, color: 'var(--green)' }}>Password updated</div>}

        <button className="btn btn-primary" onClick={handleChangePassword} disabled={pwBusy}>{pwBusy ? 'Updating…' : 'Update Password'}</button>
      </div>}

      {all && <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12, padding: '20px', marginTop: 16 }}>
        <HelpSafety />
      </div>}

      {all && <button type="button" className="btn btn-red" style={{ marginTop: 16, width: '100%', justifyContent: 'center', minHeight: 44 }}
        onClick={() => { stopAllAudio(); signOut() }}>Sign out</button>}
      {all && <DeleteAccount style={{ marginTop: 10, width: '100%', justifyContent: 'center', minHeight: 44 }} />}
    </div>
  )
}
