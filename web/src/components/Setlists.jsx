import { useState } from 'react'
import { useStore } from '../store/useStore'
import NextService from './NextService'
import { ListSkeleton } from './Skeleton'
import MoreMenu from './MoreMenu'
import { SetlistCover } from './SongCover'
import { IconChevronRight, IconPlus, IconSearch, IconX } from './Icons'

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

const today = () => new Date().toISOString().slice(0, 10)
const FILTERS = [['all', 'All'], ['upcoming', 'Upcoming'], ['drafts', 'Drafts'], ['published', 'Published']]

export default function Setlists() {
  const { teamMember, db, dbLoaded, setPage, createSetlist, updateSetlist, deleteSetlist } = useStore()
  const isMD = teamMember?.role === 'md'
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({})
  const [saving, setSaving] = useState(false)
  // Search and filters stay out of the way until asked for.
  const [finding, setFinding] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')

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

  function closeFind() { setFinding(false); setQuery(''); setFilter('all') }

  const q = query.trim().toLowerCase()
  const list = db.setlists.filter(sl => {
    if (q && !`${sl.title} ${sl.date || ''} ${sl.desc || ''}`.toLowerCase().includes(q)) return false
    if (filter === 'upcoming') return !!sl.serviceDate && sl.serviceDate >= today()
    if (filter === 'drafts') return sl.status !== 'published'
    if (filter === 'published') return sl.status === 'published'
    return true
  })
  const filters = FILTERS.filter(([k]) => isMD || k !== 'drafts')

  return (
    <div className="ml-setlists">
      <div className="page-hdr ml-hdr">
        <h1>Setlists</h1>
        <div className="page-hdr-r">
          {db.setlists.length > 0 && (
            <button type="button" className={`ml-round${finding ? ' on' : ''}`} onClick={() => finding ? closeFind() : setFinding(true)}
              aria-label={finding ? 'Close search' : 'Search and filter'} aria-expanded={finding}>
              {finding ? <IconX size={18} /> : <IconSearch size={18} />}
            </button>
          )}
          {isMD && <button type="button" className="btn btn-primary ml-new" onClick={openNew}><IconPlus size={16} /> New</button>}
        </div>
      </div>

      {finding && (
        <div className="ml-find">
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search setlists" aria-label="Search setlists" autoFocus />
          <div className="ml-chips" role="group" aria-label="Show">
            {filters.map(([k, l]) => (
              <button key={k} type="button" className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
        </div>
      )}

      {!finding && <NextService />}

      {!dbLoaded && db.setlists.length === 0 ? <ListSkeleton rows={3} label="Loading set lists" /> : db.setlists.length === 0 ? (
        <div className="ml-empty">
          <p className="ml-empty-t">No setlists yet</p>
          <p>{isMD ? 'Tap New to plan your first service.' : 'Your Music Director will create one soon.'}</p>
        </div>
      ) : list.length === 0 ? (
        <div className="ml-empty"><p>Nothing matches.</p></div>
      ) : (
        <div className="ml-list">
          {list.map(sl => (
            <div key={sl.id} className="ml-row" role="button" tabIndex={0}
              onClick={() => setPage('detail', sl.id)} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setPage('detail', sl.id))}>
              <SetlistCover setlist={sl} size={52} radius={12} />
              <div className="ml-row-main">
                <div className="ml-row-t">
                  <span>{sl.title}</span>
                  {sl.status !== 'published' && <span className="ml-tag">Draft</span>}
                </div>
                <div className="ml-row-m">{sl.date || 'TBD'} · {sl.songs.length} song{sl.songs.length !== 1 ? 's' : ''}</div>
              </div>
              {isMD
                ? <MoreMenu title={sl.title} label={`More for ${sl.title}`} items={[
                    { label: 'Open', onClick: () => setPage('detail', sl.id) },
                    { label: 'Edit details', onClick: () => openEdit(sl) },
                    { label: sl.status === 'published' ? 'Unpublish' : 'Publish', onClick: () => togglePublish(sl) },
                    { label: 'Delete setlist', danger: true, onClick: () => handleDelete(sl.id) },
                  ]} />
                : <IconChevronRight size={18} className="ml-chev" />}
            </div>
          ))}
        </div>
      )}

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
