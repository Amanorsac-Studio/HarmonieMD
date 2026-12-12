import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore'
import { ListSkeleton } from './Skeleton'

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days < 7) return `${days}d ago`
  return new Date(dateStr).toLocaleDateString()
}

export default function Announcements() {
  const { teamMember, announcements, announcementsLoaded, loadAnnouncements, createAnnouncement, deleteAnnouncement } = useStore()
  const isMD = teamMember?.role === 'md'
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState({ title: '', body: '', priority: 'normal' })
  const [saving, setSaving] = useState(false)

  useEffect(() => { loadAnnouncements() }, [])

  async function handleCreate() {
    if (!form.title.trim() || !form.body.trim()) return
    setSaving(true)
    await createAnnouncement(form.title, form.body, form.priority)
    setSaving(false)
    setModal(false)
    setForm({ title: '', body: '', priority: 'normal' })
  }

  async function handleDelete(id) {
    if (!confirm('Delete this announcement?')) return
    await deleteAnnouncement(id)
  }

  return (
    <div>
      <div className="page-hdr">
        <div>
          <h1>Notices</h1>
          <p>Team-wide messages from your Music Director</p>
        </div>
        <div className="page-hdr-r">
          {isMD && <button className="btn btn-primary" onClick={() => setModal(true)}>＋ New Announcement</button>}
        </div>
      </div>

      {!announcementsLoaded && announcements.length === 0 ? <ListSkeleton rows={3} square={false} label="Loading notices" /> : announcements.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--muted)' }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>📢</div>
          <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>No announcements yet</p>
          <p style={{ fontSize: 12, marginTop: 4 }}>
            {isMD ? 'Post your first announcement above.' : 'Your Music Director hasn\'t posted anything yet.'}
          </p>
        </div>
      ) : announcements.map(a => (
        <div key={a.id} style={{
          background: 'var(--panel)',
          border: `1px solid ${a.priority === 'urgent' ? 'var(--red)' : 'var(--border)'}`,
          borderRadius: 12,
          padding: '16px 18px',
          marginBottom: 10,
        }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ fontSize: 22, flexShrink: 0 }}>{a.priority === 'urgent' ? '🚨' : '📌'}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 15, fontWeight: 700 }}>{a.title}</span>
                {a.priority === 'urgent' && (
                  <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 20, background: 'var(--bad-bg)', border: '1px solid var(--red)', color: 'var(--red)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.5px' }}>Urgent</span>
                )}
              </div>
              <div style={{ fontSize: 13, color: 'var(--text)', marginTop: 8, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{a.body}</div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 10, display: 'flex', gap: 10 }}>
                <span>👤 {a.createdBy || 'Music Director'}</span>
                <span>🕐 {timeAgo(a.createdAt)}</span>
              </div>
            </div>
            {isMD && (
              <button className="ibtn red" onClick={() => handleDelete(a.id)} title="Delete" style={{ flexShrink: 0 }}>🗑</button>
            )}
          </div>
        </div>
      ))}

      {modal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(false)}>
          <div className="modal" style={{ width: 480, maxWidth: '95vw' }}>
            <h3>New Announcement</h3>
            <div className="mfield">
              <label>Title</label>
              <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Rehearsal this Saturday" autoFocus />
            </div>
            <div className="mfield">
              <label>Message</label>
              <textarea value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))}
                placeholder="Write your announcement here…"
                style={{ minHeight: 120, resize: 'vertical', lineHeight: 1.6 }} />
            </div>
            <div className="mfield">
              <label>Priority</label>
              <div style={{ display: 'flex', gap: 8 }}>
                {['normal', 'urgent'].map(p => (
                  <button key={p} onClick={() => setForm(f => ({ ...f, priority: p }))}
                    style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: `1px solid ${form.priority === p ? (p === 'urgent' ? 'var(--red)' : 'var(--accent)') : 'var(--border)'}`, background: form.priority === p ? (p === 'urgent' ? 'var(--bad-bg)' : 'var(--info-bg)') : 'transparent', color: form.priority === p ? (p === 'urgent' ? 'var(--red)' : 'var(--accent)') : 'var(--muted)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                    {p === 'urgent' ? '🚨 Urgent' : '📌 Normal'}
                  </button>
                ))}
              </div>
            </div>
            <div className="modal-btns">
              <button className="btn" onClick={() => setModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleCreate} disabled={saving}>
                {saving ? 'Posting…' : 'Post Announcement'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
