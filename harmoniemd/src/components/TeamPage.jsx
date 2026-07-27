import { useStore } from '../store/useStore'

export default function TeamPage() {
  const { db, team, toggleAMD, removeMember, approveMember } = useStore()

  const pending = db.members.filter(m => m.status === 'pending')
  const approved = db.members.filter(m => m.status === 'approved')

  async function handleApprove(mid) { await approveMember(mid) }
  async function handleToggleAMD(mid) { await toggleAMD(mid) }
  async function handleRemove(mid) {
    if (!confirm('Remove this member?')) return
    await removeMember(mid)
  }

  return (
    <div>
      <div className="page-hdr">
        <div><h1>Team</h1><p>Manage choir members and permissions</p></div>
      </div>

      <div style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', marginBottom: 20 }}>
        <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 6 }}>Your Team Join Code</div>
        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--accent)', fontFamily: 'monospace', letterSpacing: '1px' }}>{team?.join_code}</div>
        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>Share this code with choir members so they can join {team?.name}.</div>
      </div>

      {pending.length > 0 && (
        <>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, color: 'var(--yellow)' }}>⏳ Pending Approval ({pending.length})</div>
          {pending.map(m => (
            <div key={m.id} className="member-row" style={{ borderColor: 'var(--yellow)' }}>
              <div className="m-av">{m.initials}</div>
              <div className="m-info">
                <div className="m-name">{m.name}</div>
                <div className="m-part">{m.part} · requested to join</div>
              </div>
              <div className="m-actions">
                <button className="btn btn-primary" onClick={() => handleApprove(m.id)}>✓ Approve</button>
                <button className="ibtn red" onClick={() => handleRemove(m.id)} title="Decline">🗑</button>
              </div>
            </div>
          ))}
          <div style={{ height: 20 }} />
        </>
      )}

      <div style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 16px', marginBottom: 20, fontSize: 12, color: 'var(--muted)' }}>
        🎤 <strong style={{ color: 'var(--accent2)' }}>Assistant MD</strong> privilege allows a choir member to record and upload vocal harmony tracks. Toggle it below.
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
                {m.isAMD ? '✅ Asst. MD' : '＋ Make Asst. MD'}
              </button>
              <button className="ibtn red" onClick={() => handleRemove(m.id)} title="Remove">🗑</button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
