import { useEffect, useState } from 'react'
import InviteCard from './InviteCard'
import TalkToUs from './TalkToUs'
import { PLANS, STORAGE_ADDON, BILLING_OPEN, planById, ghs, formatBytes, daysLeft } from '../lib/plans'
import { CONTACT, whatsappLink } from '../lib/contact'
import { useStore } from '../store/useStore'
import { IconCheck, IconTrash, IconMic, IconCrown, IconSparkle, IconUsers, IconClock, IconX } from './Icons'

export default function TeamPage() {
  const { db, team, teamMember, toggleAMD, removeMember, approveMember, getPlanCap, startCheckout, planInfo, loadPlan } = useStore()
  const [showUpgrade, setShowUpgrade] = useState(false)
  const [limitHit, setLimitHit] = useState(false)
  const [checkoutBusy, setCheckoutBusy] = useState(null)
  const [checkoutErr, setCheckoutErr] = useState('')
  const [showMomo, setShowMomo] = useState(false)

  useEffect(() => { loadPlan() }, [team?.id, db.members.length, loadPlan])

  const pending = db.members.filter(m => m.status === 'pending')
  const approved = db.members.filter(m => m.status === 'approved')
  const info = planInfo && planInfo.team_id === team?.id ? planInfo : null
  const plan = info?.effective || team?.plan || 'free'
  const cap = getPlanCap()
  const isMD = teamMember?.role === 'md'
  const trialDays = plan === 'trial' ? daysLeft(info?.trial_ends_at) : 0
  const paidDays = info?.paid_until ? daysLeft(info.paid_until) : null
  const storagePct = info?.storage_cap ? Math.min(100, (info.storage_used / info.storage_cap) * 100) : 0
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

  async function handleUpgrade(tierId, provider) {
    setCheckoutErr('')
    setCheckoutBusy(tierId + provider)
    const r = await startCheckout(tierId, provider)
    setCheckoutBusy(null)
    if (r?.error) setCheckoutErr(r.error)
  }

  const planName = planById(plan).name
  const planLine = plan === 'trial'
    ? `${trialDays} day${trialDays === 1 ? '' : 's'} left · every feature, up to 30 members`
    : plan === 'free' ? 'Up to 5 members, free'
    : paidDays != null ? `Paid until ${new Date(info.paid_until).toLocaleDateString()}${paidDays <= 30 ? ` · ${paidDays} days left` : ''}`
    : 'Renews by card each year'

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
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>{planLine}</div>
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
        {info?.storage_cap > 0 && (
          <div style={{ flex: 1, minWidth: 160 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>
              <span>Storage</span>
              <span style={{ color: storagePct >= 95 ? 'var(--red)' : 'var(--text)' }}>{formatBytes(info.storage_used)} / {formatBytes(info.storage_cap)}</span>
            </div>
            <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
              <div style={{ width: `${storagePct}%`, height: '100%', borderRadius: 3, background: storagePct >= 95 ? 'var(--red)' : 'linear-gradient(90deg, var(--accent), var(--accent2))' }} />
            </div>
          </div>
        )}
        {isMD && (
          <button className="btn btn-primary" onClick={() => { setLimitHit(false); setShowUpgrade(true) }} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <IconSparkle size={13} /> {plan === 'team' ? 'Plan & storage' : plan === 'trial' ? 'Keep it after the trial' : 'Upgrade'}
          </button>
        )}
      </div>

      <InviteCard team={team} />

      {pending.length > 0 && (
        <>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, color: 'var(--yellow)', display: 'flex', alignItems: 'center', gap: 6 }}><IconClock size={14} /> Pending Approval ({pending.length})</div>
          {atCapacity && (
            <div style={{ background: 'var(--bad-bg)', border: '1px solid var(--red)', borderRadius: 8, padding: '8px 12px', marginBottom: 10, fontSize: 11, color: 'var(--red)' }}>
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
                ? `The ${planName} plan allows ${cap} approved members. A bigger plan lets you approve the rest of your team.`
                : plan === 'trial'
                  ? `Your free month has ${trialDays} day${trialDays === 1 ? '' : 's'} left. After it the team moves to Free (5 members, 1 GB). Nobody is removed and nothing is deleted.`
                  : 'Plans are paid once a year. Nobody is ever removed if you move to a smaller plan.'}
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
              {PLANS.map(t => {
                const isCurrent = t.id === plan
                return (
                  <div key={t.id} style={{
                    border: `1px solid ${isCurrent ? 'var(--accent)' : 'var(--border)'}`,
                    borderRadius: 12, padding: '16px 14px', background: isCurrent ? 'var(--info-bg)' : 'var(--panel2)',
                    display: 'flex', flexDirection: 'column', gap: 8,
                  }}>
                    <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                      {t.id !== 'free' && <IconCrown size={13} style={{ color: 'var(--accent)' }} />}{t.name}
                      {isCurrent && <span style={{ fontSize: 9, color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: 20, padding: '1px 7px', marginLeft: 'auto' }}>Current</span>}
                    </div>
                    <div>
                      <span style={{ fontSize: 24, fontWeight: 800 }}>{t.usdYear ? `$${t.usdYear}` : '$0'}</span>
                      {t.usdYear > 0 && <span style={{ fontSize: 11, color: 'var(--muted)' }}> a year</span>}
                      {t.usdYear > 0 && <div style={{ fontSize: 10, color: 'var(--muted)' }}>or GHS {ghs(t.usdYear).toLocaleString()} by mobile money</div>}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 5 }}><IconUsers size={12} /> Up to <b>{t.members}</b> members</div>
                    <div style={{ fontSize: 12, color: 'var(--text)' }}>{t.storageGb} GB for songs and parts</div>
                    <div style={{ fontSize: 10, color: 'var(--muted)', flex: 1 }}>{t.blurb}</div>
                    {t.id !== 'free' && BILLING_OPEN && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <button className="btn btn-primary" disabled={!!checkoutBusy} onClick={() => handleUpgrade(t.id, 'card')} style={{ fontSize: 12 }}>
                          {checkoutBusy === t.id + 'card' ? 'Opening…' : 'Pay by card'}
                        </button>
                        <button className="btn" disabled={!!checkoutBusy} onClick={() => handleUpgrade(t.id, 'momo')} style={{ fontSize: 12 }}>
                          {checkoutBusy === t.id + 'momo' ? 'Opening…' : 'Mobile money (Ghana)'}
                        </button>
                      </div>
                    )}
                    {t.id !== 'free' && !BILLING_OPEN && (
                      <a className="btn btn-primary" style={{ fontSize: 12, textAlign: 'center', textDecoration: 'none' }} target="_blank" rel="noopener noreferrer"
                         href={whatsappLink(`Hi, I'm the MD of ${team?.name || 'a team'} on HarmonieMD. I'd like the ${t.name} plan.`)}>
                        Get {t.name} on WhatsApp
                      </a>
                    )}
                  </div>
                )
              })}
            </div>

            <div style={{ marginTop: 12, fontSize: 11, color: 'var(--muted)' }}>
              Need more room? Extra storage is {STORAGE_ADDON.gb} GB for ${STORAGE_ADDON.usdYear}{BILLING_OPEN ? '' : ', arranged on WhatsApp'}.
              {BILLING_OPEN && <> <button className="linkbtn" disabled={!!checkoutBusy} onClick={() => handleUpgrade('storage', 'momo')}>Add by mobile money</button></>}
            </div>

            {checkoutErr && <div style={{ marginTop: 12, fontSize: 11, color: 'var(--red)' }}>{checkoutErr}</div>}

            <details className="momo-hand" open={showMomo} onToggle={e => setShowMomo(e.currentTarget.open)}>
              <summary>In Ghana? Pay with MTN MoMo · {CONTACT.momo.number}</summary>
              <ol>
                <li>Send the plan amount to <b>{CONTACT.momo.number}</b> ({CONTACT.momo.name}), or use the <a href={CONTACT.momo.url} target="_blank" rel="noopener noreferrer">MoMo request link</a>.</li>
                <li>Send the screenshot on <a href={whatsappLink(`MoMo payment for HarmonieMD. Team: ${team?.name || ''}. Team code: ${team?.join_code || ''}.`)} target="_blank" rel="noopener noreferrer">WhatsApp</a> with your team name.</li>
                <li>Your plan is switched on the same day.</li>
              </ol>
            </details>

            <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Questions, a bigger choir or something tailored to your church?</div>
              <TalkToUs compact team={team} topic="my team's plan" />
            </div>
            <div style={{ marginTop: 10, fontSize: 10, color: 'var(--muted)' }}>
              {BILLING_OPEN ? 'Cards are handled by Stripe and mobile money by Paystack. Your plan switches on as soon as the payment goes through.' : 'Online payments open soon. Until then we switch plans on by hand, usually the same day.'}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
