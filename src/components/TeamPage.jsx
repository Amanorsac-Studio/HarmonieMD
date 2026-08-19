import { useState } from 'react'
import { useStore } from '../store/useStore'
import { IconCheck, IconTrash, IconMic, IconCrown, IconSparkle, IconUsers, IconClock, IconX } from './Icons'

const TIERS = [
  { id: 'free', name: 'Free',  price: 0,  cap: 5,  blurb: 'For small teams getting started' },
  { id: 'pro',  name: 'Pro',   price: 29, cap: 15, blurb: 'For growing worship teams' },
  { id: 'team', name: 'Team',  price: 49, cap: 30, blurb: 'For full choirs & large ministries' },
]

export default function TeamPage() {
  const { db, team, toggleAMD, removeMember, approveMember, getPlanCap, startCheckout } = useStore()
  const [showUpgrade, setShowUpgrade] = useState(false)
  const [limitHit, setLimitHit] = useState(false)
  const [checkoutBusy, setCheckoutBusy] = useState(null)
  const [checkoutErr, setCheckoutErr] = useState('')

  const pending = db.members.filter(m => m.status === 'pending')
  const approved = db.members.filter(m => m.status === 'approved')
  const plan = team?.plan || 'free'
  const cap = getPlanCap()
  const atCapacity = approved.length >= cap

  async function handleApprove(mid) {
    const r = await approveMember(mid)
    if (r?.limitReached) { setLimitHit(true); setShowUpgrade(true) }
    else if (r?.error) alert(r.error)
  }
  async function handleToggleAMD(mid) { await toggleAMD(mid) }
  async function handleRemove(mid) {
    if (!confirm('Remove this member?')) return
    await removeMember(mid)
  }

  async function handleUpgrade(tierId) {
    setCheckoutErr('')
    setCheckoutBusy(tierId)
    const r = await startCheckout(tierId)
    setCheckoutBusy(null)
    if (r?.error) setCheckoutErr(r.error)
  }

  const planName = TIERS.find(t => t.id === plan)?.name || 'Free'

  return (
    <div>
      <div className="page-hdr">
        <div><h1>Team</h1><p>Manage choir members and permissions</p></div>
      </div>

      {/* ── Plan / usage card ── */}
      <div style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ color: plan === 'free' ? 'var(--muted)' : 'var(--accent)' }}><IconCrown size={20} /></span>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{planName} plan</div>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>{plan === 'free' ? 'Free forever' : plan === 'pro' ? '$29 / month' : '$49 / month'}</div>
          </div>
        </div>
        <div style={{ flex: 1, minWidth: 160 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><IconUsers size={11} /> Members</span>
            <span style={{ color: atCapacity ? 'var(--red)' : 'var(--text)' }}>{approved.length} / {cap}</span>
          </div>
          <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
            <div style={{ width: `${Math.min(100, (approved.length / cap) * 100)}%`, height: '100%', borderRadius: 3, background: atCapacity ? 'var(--red)' : 'linear-gradient(90deg, var(--accent), var(--accent2))' }} />
          </div>
        </div>
        {plan !== 'team' && (
          <button className="btn btn-primary" onClick={() => { setLimitHit(false); setShowUpgrade(true) }} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <IconSparkle size={13} /> Upgrade
          </button>
        )}
      </div>

      <div style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', marginBottom: 20 }}>
        <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 6 }}>Your Team Join Code</div>
        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--accent)', fontFamily: 'monospace', letterSpacing: '1px' }}>{team?.join_code}</div>
        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>Share this code with choir members so they can join {team?.name}.</div>
      </div>

      {pending.length > 0 && (
        <>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, color: 'var(--yellow)', display: 'flex', alignItems: 'center', gap: 6 }}><IconClock size={14} /> Pending Approval ({pending.length})</div>
          {atCapacity && (
            <div style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid var(--red)', borderRadius: 8, padding: '8px 12px', marginBottom: 10, fontSize: 11, color: 'var(--red)' }}>
              Your {planName} plan is full ({cap} members). Upgrade to approve more.
            </div>
          )}
          {pending.map(m => (
            <div key={m.id} className="member-row" style={{ borderColor: 'var(--yellow)' }}>
              <div className="m-av">{m.initials}</div>
              <div className="m-info">
                <div className="m-name">{m.name}</div>
                <div className="m-part">{m.part} · requested to join</div>
              </div>
              <div className="m-actions">
                <button className="btn btn-primary" onClick={() => handleApprove(m.id)} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><IconCheck size={12} /> Approve</button>
                <button className="ibtn red" onClick={() => handleRemove(m.id)} title="Decline"><IconTrash size={13} /></button>
              </div>
            </div>
          ))}
          <div style={{ height: 20 }} />
        </>
      )}

      <div style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 16px', marginBottom: 20, fontSize: 12, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 8 }}>
        <IconMic size={14} style={{ color: 'var(--accent2)', flexShrink: 0 }} />
        <span><strong style={{ color: 'var(--accent2)' }}>Assistant MD</strong> privilege allows a choir member to record and upload vocal harmony tracks. Toggle it below.</span>
      </div>

      {approved.map(m => (
        <div key={m.id} className="member-row">
          <div className="m-av">{m.initials}</div>
          <div className="m-info">
            <div className="m-name">{m.name}{m.role === 'md' && <span style={{ color: 'var(--accent)', marginLeft: 6, fontSize: 11 }}>· Music Director</span>}</div>
            <div className="m-part">
              {m.part}
              {m.isAMD && <span style={{ color: 'var(--accent2)', marginLeft: 6 }}>· Assistant MD</span>}
            </div>
          </div>
          {m.role !== 'md' && (
            <div className="m-actions">
              <button className={`amd-toggle ${m.isAMD ? 'on' : 'off'}`} onClick={() => handleToggleAMD(m.id)}>
                {m.isAMD ? '✓ Asst. MD' : '＋ Make Asst. MD'}
              </button>
              <button className="ibtn red" onClick={() => handleRemove(m.id)} title="Remove"><IconTrash size={13} /></button>
            </div>
          )}
        </div>
      ))}

      {/* ── Upgrade modal ── */}
      {showUpgrade && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowUpgrade(false)}>
          <div className="modal" style={{ maxWidth: 640 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}><IconSparkle size={16} /> {limitHit ? 'Team is full — upgrade to add more' : 'Upgrade your team'}</h3>
              <button className="ibtn" onClick={() => setShowUpgrade(false)}><IconX size={14} /></button>
            </div>
            <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 16 }}>
              {limitHit
                ? `The ${planName} plan allows ${cap} approved members. Pick a bigger plan to approve the rest of your team.`
                : 'Grow your worship team with more member seats.'}
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
              {TIERS.map(t => {
                const isCurrent = t.id === plan
                const isDowngrade = TIERS.findIndex(x => x.id === t.id) < TIERS.findIndex(x => x.id === plan)
                return (
                  <div key={t.id} style={{
                    border: `1px solid ${isCurrent ? 'var(--accent)' : 'var(--border)'}`,
                    borderRadius: 12, padding: '16px 14px', background: isCurrent ? 'rgba(124,106,247,0.06)' : 'var(--panel2)',
                    display: 'flex', flexDirection: 'column', gap: 8,
                  }}>
                    <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                      {t.id !== 'free' && <IconCrown size={13} style={{ color: 'var(--accent)' }} />}{t.name}
                      {isCurrent && <span style={{ fontSize: 9, color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: 20, padding: '1px 7px', marginLeft: 'auto' }}>Current</span>}
                    </div>
                    <div><span style={{ fontSize: 24, fontWeight: 800 }}>${t.price}</span><span style={{ fontSize: 11, color: 'var(--muted)' }}> / month</span></div>
                    <div style={{ fontSize: 12, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 5 }}><IconUsers size={12} /> Up to <b>{t.cap}</b> members</div>
                    <div style={{ fontSize: 10, color: 'var(--muted)', flex: 1 }}>{t.blurb}</div>
                    {!isCurrent && !isDowngrade && t.id !== 'free' && (
                      <button className="btn btn-primary" disabled={checkoutBusy === t.id} onClick={() => handleUpgrade(t.id)} style={{ fontSize: 12 }}>
                        {checkoutBusy === t.id ? 'Opening checkout…' : `Upgrade to ${t.name}`}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>

            {checkoutErr && <div style={{ marginTop: 12, fontSize: 11, color: 'var(--red)' }}>{checkoutErr}</div>}
            <div style={{ marginTop: 12, fontSize: 10, color: 'var(--muted)' }}>
              Payments are handled securely by Stripe. Your plan activates automatically after checkout.
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
