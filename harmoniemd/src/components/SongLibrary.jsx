import { useState } from 'react'
import { useStore } from '../store/useStore'

export default function SongLibrary() {
  const { db, teamMember, updateSong, deleteSongFromLibrary } = useStore()
  const isMD = teamMember?.role === 'md'
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({})

  const library = db.library || []
  const filtered = library.filter(s =>
    s.title.toLowerCase().includes(search.toLowerCase()) ||
    s.key?.toLowerCase().includes(search.toLowerCase())
  )

  // Find which setlists each song appears in
  function getSetlists(songId) {
    return db.setlists.filter(sl => sl.songs.some(s => s.id === songId))
  }

  function openEdit(song) { setForm({ title: song.title, key: song.key, bpm: song.bpm }); setEditing(song) }

  async function handleSave() {
    await updateSong(editing.id, form.title, form.key, parseInt(form.bpm) || 0)
    setEditing(null)
  }

  async function handleDelete(song) {
    const inSetlists = getSetlists(song.id)
    const msg = inSetlists.length > 0
      ? `"${song.title}" is in ${inSetlists.length} setlist(s). Deleting it will remove it from all of them. Continue?`
      : `Delete "${song.title}" from the library?`
    if (!confirm(msg)) return
    await deleteSongFromLibrary(song.id)
  }

  return (
    <div>
      <div className="page-hdr">
        <div>
          <h1>Song Library</h1>
          <p>{library.length} song{library.length !== 1 ? 's' : ''} in your team's library</p>
        </div>
      </div>

      {/* Search */}
      <div style={{ marginBottom: 16 }}>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="🔍 Search songs by title or key…"
          style={{ width: '100%', background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 16px', color: 'var(--text)', fontSize: 13 }}
        />
      </div>

      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>🎵</div>
          <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>
            {search ? 'No songs match your search' : 'No songs in the library yet'}
          </p>
          <p style={{ fontSize: 12, marginTop: 4 }}>Songs are added automatically when you add them to a setlist.</p>
        </div>
      ) : filtered.map(song => {
        const inSetlists = getSetlists(song.id)
        return (
          <div key={song.id} style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12, padding: '14px 16px', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{song.title}</div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <span>Key of {song.key}</span>
                  <span>{song.bpm} BPM</span>
                </div>
                {/* Setlist appearances */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  {inSetlists.length === 0 ? (
                    <span style={{ fontSize: 10, color: 'var(--muted)', fontStyle: 'italic' }}>Not in any setlist</span>
                  ) : inSetlists.map(sl => (
                    <span key={sl.id} style={{ fontSize: 10, padding: '2px 8px', borderRadius: 20, background: 'var(--panel2)', border: '1px solid var(--border)', color: 'var(--muted)' }}>
                      📋 {sl.title}
                    </span>
                  ))}
                </div>
              </div>
              {isMD && (
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button className="ibtn" onClick={() => openEdit(song)} title="Edit">✏️</button>
                  <button className="ibtn red" onClick={() => handleDelete(song)} title="Delete from library">🗑</button>
                </div>
              )}
            </div>
          </div>
        )
      })}

      {/* Edit modal */}
      {editing && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setEditing(null)}>
          <div className="modal">
            <h3>Edit Song</h3>
            <div className="mfield"><label>Title</label><input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} autoFocus /></div>
            <div className="mfield"><label>Key</label><input value={form.key} onChange={e => setForm(f => ({ ...f, key: e.target.value }))} /></div>
            <div className="mfield"><label>BPM</label><input type="number" value={form.bpm} onChange={e => setForm(f => ({ ...f, bpm: e.target.value }))} /></div>
            <div className="modal-btns">
              <button className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSave}>Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
