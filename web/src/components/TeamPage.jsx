import { useEffect, useState } from 'react'
import InviteCard from './InviteCard'
import TalkToUs from './TalkToUs'
import { PLANS, STORAGE_ADDON, BILLING_OPEN, SHOW_PLAN_SALES, planById, ghs, formatBytes, daysLeft } from '../lib/plans'
import { CONTACT, whatsappLink } from '../lib/contact'
import { useStore } from '../store/useStore'
import { IconCheck, IconMic, IconCrown, IconSparkle, IconUsers, IconX, IconPlus } from './Icons'
import MoreMenu from './MoreMenu'

export default function TeamPage() {
  const { db, team, teamMember, toggleAMD, removeMember, approveMember, getPlanCap, startCheckout, planInfo, loadPlan } = useStore()
  const [showUpgrade, setShowUpgrade] = useState(false)
  const [limitHit, setLimitHit] = useState(false)
  const [checkoutBusy, setCheckoutBusy] = useState(null)
  const [checkoutErr, setCheckoutErr] = useState('')
  const [showMomo, setShowMomo] = useState(false)
  const [showAmdInfo, setShowAmdInfo] = useState(false)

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
  // A new team (only the MD so far) sees the invite straight away; later it opens from Invite.
  const [inviting, setInviting] = useState(() => approved.length <= 1)

  async function handleApprove(mid) {
    const r = await approveMember(mid)
    if (r?.limitReached) { setLimitHit(true); setShowUpgrade(SHOW_PLAN_SALES) }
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

  const openPlan = () => { setLimitHit(false); setShowUpgrade(true) }
  const usage = [`${approved.length} of ${cap} members`, info?.storage_cap > 0 && `${formatBytes(info.storage_used)} of ${formatBytes(info.storage_cap)}`].filter(Boolean).join(' · ')
  const storageFull = storagePct >= 95

  return (
    <div className="ml-team">
      <div className="page-hdr ml-hdr">
        <h1>Team</h1>
        {isMD && team?.join_code && (
          <div className="page-hdr-r">
            <button type="button" className={`btn ${inviting ? '' : 'btn-primary '}ml-new`} aria-expanded={inviting} onClick={() => setInviting(v => !v)}>
              {inviting ? <><IconX size={15} /> Close</> : <><IconPlus size={16} /> Invite</>}
            </button>
          </div>
        )}
      </div>

      {inviting && <InviteCard team={team} />}

      {/* Plan: one line; prices and payment live behind the Plan button */}
      <div className="ml-list ml-plan">
        <div className="ml-row ml-member">
          <span className={`ml-plan-ic${plan === 'free' ? '' : ' on'}`}><IconCrown size={18} /></span>
          <div className="ml-row-main">
            <div className="ml-row-t"><span>{planName} plan</span></div>
            <div className={`ml-row-m${atCapacity || storageFull ? ' bad' : ''}`}>{usage}</div>
          </div>
          {isMD && SHOW_PLAN_SALES && (
            <button type="button" className="btn ml-plan-btn" onClick={openPlan}>
              {plan === 'team' ? 'Plan' : plan === 'trial' ? 'Keep it' : 'Upgrade'}
            </button>
          )}
        </div>
      </div>
      {plan === 'trial' && <p className="ml-note">{planLine}{!SHOW_PLAN_SALES && `. After that the team has room for ${PLANS[0].members} members and ${PLANS[0].storageGb} GB. Nobody is removed and nothing is deleted.`}</p>}

      {pending.length > 0 && (
        <>
          <div className="ml-sec-hdr"><span>Waiting for you · {pending.length}</span></div>
          {SHOW_PLAN_SALES
            ? atCapacity && <p className="ml-note bad">Your {planName} plan is full ({cap} members). Upgrade to approve more.</p>
            : (atCapacity || limitHit) && <p className="ml-note bad" role="status">This team is full ({cap} members). To approve someone new, first remove a member who has left.</p>}
          <div className="ml-list">
            {pending.map(m => (
              <div key={m.id} className="ml-row ml-member">
                <span className="ml-av">{m.initials}</span>
                <div className="ml-row-main">
                  <div className="ml-row-t"><span>{m.name}</span></div>
                  <div className="ml-row-m">{[m.part, 'asked to join'].filter(Boolean).join(' · ')}</div>
                </div>
                <button type="button" className="btn btn-primary ml-plan-btn" onClick={() => handleApprove(m.id)}><IconCheck size={13} /> Approve</button>
                <MoreMenu title={m.name} label={`More for ${m.name}`} items={[
                  { label: 'Decline', danger: true, onClick: () => handleRemove(m.id) },
                ]} />
              </div>
            ))}
          </div>
        </>
      )}

      <div className="ml-sec-hdr">
        <span>Members · {approved.length}</span>
        <button type="button" className="ml-link" aria-expanded={showAmdInfo} onClick={() => setShowAmdInfo(v => !v)}>What's an Assistant MD?</button>
      </div>
      {showAmdInfo && (
        <p className="ml-note"><IconMic size={13} /> An Assistant MD can record and upload vocal harmony tracks. Turn it on from a member's … menu.</p>
      )}
      <div className="ml-list">
        {approved.map(m => (
          <div key={m.id} className="ml-row ml-member">
            <span className={`ml-av${m.role === 'md' || m.isAMD ? ' confirmed' : ''}`}>{m.initials}</span>
            <div className="ml-row-main">
              <div className="ml-row-t"><span>{m.name}</span></div>
              <div className="ml-row-m">{[m.part, m.role === 'md' ? 'Music Director' : m.isAMD ? 'Assistant MD' : null].filter(Boolean).join(' · ')}</div>
            </div>
            {m.role !== 'md' && (
              <MoreMenu title={m.name} label={`More for ${m.name}`} items={[
                { label: m.isAMD ? 'Remove Assistant MD' : 'Make Assistant MD', onClick: () => handleToggleAMD(m.id) },
                { label: 'Remove from team', danger: true, onClick: () => handleRemove(m.id) },
              ]} />
            )}
          </div>
        ))}
      </div>

      {/* ── Upgrade modal ── */}
      {SHOW_PLAN_SALES && showUpgrade && (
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
