import { useState } from 'react'
import { useStore } from '../store/useStore'
import NextService from './NextService'
import { ListSkeleton } from './Skeleton'

function Modal({ title, onClose, onSave, children }) {
  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <h3>{title}</h3>
        {children}
        <div className="modal-btns">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={onSave}>Save</button>
        </div>
      </div>
    </div>
  )
}

export default function Setlists() {
  const { teamMember, db, dbLoaded, setPage, createSetlist, updateSetlist, deleteSetlist } = useStore()
  const isMD = teamMember?.role === 'md'
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({})
  const [saving, setSaving] = useState(false)

  function openNew() { setForm({ title: '', date: '', desc: '' }); setModal('new') }
  function openEdit(sl) { setForm({ title: sl.title, date: sl.date, desc: sl.desc }); setModal(sl.id) }

  async function saveNew() {
    if (!form.title.trim() || saving) return
    setSaving(true)
    await createSetlist(form.title, form.date || 'TBD', form.desc || '')
    setSaving(false)
    setModal(null)
  }

  async function saveEdit() {
    if (saving) return
    setSaving(true)
    await updateSetlist(modal, { title: form.title, date: form.date, desc: form.desc })
    setSaving(false)
    setModal(null)
  }

  async function togglePublish(sl) {
    await updateSetlist(sl.id, { status: sl.status === 'published' ? 'draft' : 'published' })
  }

  async function handleDelete(id) {
    if (!confirm('Delete this setlist?')) return
    await deleteSetlist(id)
  }

  return (
    <div>
      <div className="page-hdr">
        <div><h1>Setlists</h1><p>Manage your service setlists</p></div>
        <div className="page-hdr-r">
          {isMD
            ? <button className="btn btn-primary" onClick={openNew}>＋ New Setlist</button>
            : <span className="lock-hint">🔒 Only the MD can create setlists</span>}
        </div>
      </div>

      <NextService />

      {!dbLoaded && db.setlists.length === 0 ? <ListSkeleton rows={3} label="Loading set lists" /> : db.setlists.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--muted)' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>🎼</div>
          <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>No setlists yet</p>
          <p style={{ fontSize: 12, marginTop: 4 }}>Your Music Director will create one soon</p>
        </div>
      ) : db.setlists.map(sl => (
        <div key={sl.id} className="sl-card" onClick={() => setPage('detail', sl.id)}>
          <div className="sl-icon">🎼</div>
          <div className="sl-info">
            <div className="sl-title">
              {sl.title}
              <span className={`badge ${sl.status === 'published' ? 'badge-pub' : 'badge-draft'}`}>
                {sl.status === 'published' ? 'Published' : 'Draft'}
              </span>
            </div>
            <div className="sl-meta">
              <span>📅 {sl.date}</span>
              <span>🎵 {sl.songs.length} song{sl.songs.length !== 1 ? 's' : ''}</span>
            </div>
            {sl.desc && <div className="sl-desc">{sl.desc}</div>}
          </div>
          <div className="sl-actions" onClick={e => e.stopPropagation()}>
            {isMD && <>
              <button className="ibtn" onClick={() => togglePublish(sl)} title={sl.status === 'published' ? 'Unpublish' : 'Publish'}>
                {sl.status === 'published' ? '👁' : '🚫'}
              </button>
              <button className="ibtn red" onClick={() => handleDelete(sl.id)} title="Delete">🗑</button>
              <button className="btn" onClick={() => openEdit(sl)}>✏️</button>
            </>}
            <button className="btn btn-teal" onClick={() => setPage('detail', sl.id)}>Open ›</button>
          </div>
        </div>
      ))}

      {modal === 'new' && (
        <Modal title="New Setlist" onClose={() => setModal(null)} onSave={saveNew}>
          <div className="mfield"><label>Title</label><input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Sunday — Morning Service" /></div>
          <div className="mfield"><label>Date</label><input value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} placeholder="June 29, 2026" /></div>
          <div className="mfield"><label>Description</label><textarea value={form.desc} onChange={e => setForm(f => ({ ...f, desc: e.target.value }))} placeholder="Notes…" /></div>
        </Modal>
      )}
      {modal && modal !== 'new' && (
        <Modal title="Edit Setlist" onClose={() => setModal(null)} onSave={saveEdit}>
          <div className="mfield"><label>Title</label><input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} /></div>
          <div className="mfield"><label>Date</label><input value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></div>
          <div className="mfield"><label>Description</label><textarea value={form.desc} onChange={e => setForm(f => ({ ...f, desc: e.target.value }))} /></div>
        </Modal>
      )}
    </div>
  )
}
