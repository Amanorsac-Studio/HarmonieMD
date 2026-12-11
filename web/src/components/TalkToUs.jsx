import { useState } from 'react'
import { CONTACT, whatsappLink, emailLink } from '../lib/contact'

// WhatsApp, email and a short form, the same three ways in as
// amanorsac.studio. `topic` prefills the message.
export default function TalkToUs({ topic = 'HarmonieMD', compact = false, team }) {
  const [form, setForm] = useState({ name: '', email: '', church: '', message: '' })
  const [state, setState] = useState('idle')   // idle | sending | sent | error

  const intro = team ? `Hi, I'm the MD of ${team.name} on HarmonieMD. ` : 'Hi, I found HarmonieMD. '
  const wa = whatsappLink(`${intro}${topic === 'HarmonieMD' ? '' : topic}`)

  async function send(e) {
    e.preventDefault()
    if (!form.email.trim() || !form.message.trim()) return
    setState('sending')
    try {
      // A plain form post (no JSON), so the browser sends it straight away
      // without a CORS pre-check, the same way the website's forms do.
      const body = new FormData()
      for (const [k, v] of Object.entries(form)) body.append(k, v)
      body.append('_subject', `HarmonieMD: ${topic}`)
      body.append('product', 'HarmonieMD')
      const r = await fetch(CONTACT.formEndpoint, { method: 'POST', headers: { Accept: 'application/json' }, body })
      setState(r.ok ? 'sent' : 'error')
    } catch { setState('error') }
  }

  return (
    <div className={`talk${compact ? ' talk-compact' : ''}`}>
      <div className="talk-ways">
        <a className="talk-way" href={wa} target="_blank" rel="noopener noreferrer">
          <b>WhatsApp</b><span>{CONTACT.whatsappDisplay}</span>
        </a>
        <a className="talk-way" href={emailLink(`HarmonieMD: ${topic}`, intro)}>
          <b>Email</b><span>{CONTACT.email}</span>
        </a>
        <a className="talk-way" href={whatsappLink(`${intro}I'd like to book a short call about ${topic}.`)} target="_blank" rel="noopener noreferrer">
          <b>Book a call</b><span>Pick a time on WhatsApp</span>
        </a>
      </div>
      {!compact && (state === 'sent'
        ? <p className="talk-done">Thank you. Stephen will reply, usually within a business day.</p>
        : (
          <form className="talk-form" onSubmit={send}>
            <div className="talk-row">
              <input aria-label="Your name" placeholder="Your name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
              <input aria-label="Email" type="email" required placeholder="Email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
            </div>
            <input aria-label="Church or team" placeholder="Church or team (optional)" value={form.church} onChange={e => setForm({ ...form, church: e.target.value })} />
            <textarea aria-label="Message" required rows={3} placeholder="What would make HarmonieMD right for your team?" value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} />
            <button className="btn btn-primary" type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send'}</button>
            {state === 'error' && <p className="talk-err">That didn't send. Please use WhatsApp or email instead.</p>}
          </form>
        ))}
    </div>
  )
}
