// "Delete account": says what goes and what stays, settles what happens to a
// team that would be left without a music director, then asks for DELETE.
import { useState } from 'react'
import { useStore } from '../store/useStore'
import { deletionPreview } from '../lib/deleteAccount'
import { stopAllAudio } from '../audio/engine'
import SafeDialog from './SafeDialog'

export default function DeleteAccount({ className = 'btn', style }) {
  const { authUser, deleteMyAccount } = useStore()
  const [open, setOpen] = useState(false)
  const [teams, setTeams] = useState(null)      // null while loading
  const [choices, setChoices] = useState({})
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function load() {
    setTeams(null)
    const res = await deletionPreview()
    if (res.error) { setErr(res.error); return }
    setTeams(res.teams)
    setChoices(Object.fromEntries(res.teams.filter(t => !t.others.length).map(t => [t.id, 'delete'])))
  }
  function start() { setOpen(true); setWord(''); setErr(''); load() }
  function close() { if (!busy) setOpen(false) }

  const settled = !!teams && teams.every(t => choices[t.id])
  const ready = settled && word.trim().toUpperCase() === 'DELETE' && !busy

  async function go() {
    setBusy(true); setErr('')
    stopAllAudio()
    const res = await deleteMyAccount(choices)
    if (res.error) { setErr(res.error); setBusy(false); if (res.again) load() }
  }

  return (
    <>
      <button type="button" className={className} style={style} onClick={start}>Delete account</button>
      {open && (
        <SafeDialog label="Delete account" onClose={close}>
          <h3>Delete your account?</h3>
          <p className="safe-p">This deletes {authUser?.email ? <b>{authUser.email}</b> : 'your sign-in'}, your profile, photo, ratings and dates away. It can’t be undone. Songs and set lists in a team stay with the team, without your name.</p>
          {!teams && !err && <p className="safe-p" role="status">Checking your teams…</p>}
          {!teams && err && <button type="button" className="btn" onClick={() => { setErr(''); load() }}>Try again</button>}
          {(teams || []).map(t => (
            <div key={t.id} className="safe-team">
              {t.others.length ? (
                <label>You’re the only music director of <b>{t.name}</b>. What should happen to it?
                  <select value={choices[t.id] || ''} disabled={busy} onChange={e => setChoices({ ...choices, [t.id]: e.target.value })}>
                    <option value="" disabled>Choose…</option>
                    {t.others.map(m => <option key={m.id} value={m.id}>Make {m.name} the music director</option>)}
                    <option value="delete">Delete the team and its songs</option>
                  </select>
                </label>
              ) : null}
              {choices[t.id] === 'delete' && <p className="safe-err"><b>{t.name}</b> will be deleted for everyone in it, with {t.songs === 1 ? 'its 1 song' : `all ${t.songs} songs`}, recordings and set lists.</p>}
            </div>
          ))}
          {teams && <label className="safe-team">Type DELETE to confirm
            <input className="safe-text" value={word} disabled={busy} onChange={e => setWord(e.target.value)} autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false} />
          </label>}
          {err && <p className="safe-err" role="alert">{err}</p>}
          <div className="modal-btns">
            <button type="button" className="btn" onClick={close} disabled={busy}>Cancel</button>
            <button type="button" className="btn btn-red" onClick={go} disabled={!ready}>{busy ? 'Deleting…' : 'Delete account'}</button>
          </div>
        </SafeDialog>
      )}
    </>
  )
}
