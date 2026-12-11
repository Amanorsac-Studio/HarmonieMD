import { SITE } from '../lib/shareLink'
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

/** The MD's way to bring people in: a join link, a QR code, and one-tap sharing. */
export default function InviteCard({ team }) {
  const code = team?.join_code || ''
  // The app inside Android or the desktop has its own origin; links always point at the website.
  const origin = /^https:\/\/(?!localhost)/.test(window.location.origin) ? window.location.origin : SITE
  const link = `${origin}/join/${encodeURIComponent(code)}`
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)
  const message = `Join ${team?.name || 'our worship team'} on HarmonieMD to practise your part: ${link} (or use the code ${code})`

  useEffect(() => {
    if (!code) return
    QRCode.toDataURL(link, { margin: 1, width: 480, color: { dark: '#202724', light: '#FFFFFF' } }).then(setQr).catch(() => setQr(''))
  }, [link, code])

  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000) }
    catch { window.prompt('Copy this link:', link) }
  }
  async function share() {
    try { await navigator.share({ title: `Join ${team?.name}`, text: message, url: link }) } catch { /* closed */ }
  }

  if (!code) return null
  return (
    <section className="invite" aria-labelledby="invite-h">
      {qr && <img className="invite-qr" src={qr} alt="QR code that opens the join link" width="150" height="150" />}
      <div className="invite-body">
        <h2 id="invite-h">Invite your team</h2>
        <p>Anyone with the link or code asks to join. You approve them below.</p>
        <div className="invite-link">
          <input readOnly value={link} aria-label="Join link" onFocus={e => e.target.select()} />
          <button type="button" className="btn btn-primary" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
        </div>
        <div className="invite-actions">
          <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>
          <a className="btn" href={`mailto:?subject=${encodeURIComponent(`Join ${team?.name} on HarmonieMD`)}&body=${encodeURIComponent(message)}`}>Send by email</a>
          {typeof navigator !== 'undefined' && navigator.share && <button type="button" className="btn" onClick={share}>Share…</button>}
          {qr && <button type="button" className="btn" onClick={() => window.print()}>Print QR poster</button>}
        </div>
        <p className="invite-code">Or they enter the code <strong>{code}</strong> in the app.</p>
      </div>
      {qr && (
        <div className="invite-poster" aria-hidden="true">
          <h1>Join {team?.name}</h1>
          <p>Scan to practise your part on HarmonieMD</p>
          <img src={qr} alt="" />
          <p className="invite-poster-code">Or open {window.location.host} and enter the code <strong>{code}</strong></p>
        </div>
      )}
    </section>
  )
}
