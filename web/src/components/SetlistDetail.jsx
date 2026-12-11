import { useState, useEffect } from 'react'
import { useStore } from '../store/useStore'
import SongAssignments from './SongAssignments'
import ServiceOrder from './ServiceOrder'
import SongCover from './SongCover'
import { useDragReorder, moved } from '../lib/useDragReorder'
import ConfirmModal, { isDontAskSet } from './ConfirmModal'
import { setlistUrl, shareMessage, whatsappShare } from '../lib/shareLink'

const REMOVE_SONG_DONT_ASK_KEY = 'hmd_hide_setlist_remove_confirm'

export default function SetlistDetail() {
  const {
    teamMember, team, db, dbError, setPage, currentSetlistId,
    updateSetlist, addSong, deleteSong, updateSong, addExistingSongToSetlist, updateNotes,
    loadAssignments, assignmentsBySong,
    loadAttendance, attendance, inviteMember, removeFromSetlist, respondAttendance, setPosition, copyService,
    loadAvailability, awayOn, reorderSetlistSongs,
  } = useStore()

  const isMD = teamMember?.role === 'md'
  const sl = db.setlists.find(s => s.id === currentSetlistId)
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({})
  const [assignSong, setAssignSong] = useState(null)
  const [addTab, setAddTab] = useState('new')
  const [editingNotes, setEditingNotes] = useState(false)
  const [notesForm, setNotesForm] = useState('') // 'new' | 'library'
  const [libSearch, setLibSearch] = useState('')
  const [pageErr, setPageErr] = useState('')
  const [removeConfirm, setRemoveConfirm] = useState(null) // song pending removal
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!sl) return
    sl.songs.forEach(s => loadAssignments(s.id))
    loadAttendance(sl.id)
    loadAvailability()
  }, [sl?.id])

  // Declared before the early return below: hooks must run on every render.
  const songDrag = useDragReorder((from, to) => sl && reorderSetlistSongs(sl.id, moved(sl.songs.map(x => x.setlistSongId), from, to)), isMD)

  if (!sl) return <p>Setlist not found.</p>

  const approvedMembers = db.members.filter(m => m.status === 'approved' && m.role !== 'md')
  const library = db.library || []

  // Songs not already in this setlist
  const songIdsInSetlist = new Set(sl.songs.map(s => s.id))
  const availableFromLibrary = library.filter(s =>
    !songIdsInSetlist.has(s.id) &&
    (libSearch === '' || s.title.toLowerCase().includes(libSearch.toLowerCase()) || s.key?.toLowerCase().includes(libSearch.toLowerCase()))
  )

  function getLeaders(songId) {
    return ((assignmentsBySong || {})[songId] || []).filter(a => a.assignment_type === 'leader')
  }

  const myAttendance = attendance.find(a => a.member_id === teamMember?.id)

  async function togglePublish() {
    await updateSetlist(sl.id, { status: sl.status === 'published' ? 'draft' : 'published' })
  }

  async function handleAddNew() {
    if (!form.title?.trim()) return
    await addSong(sl.id, form.title, form.key || '?', parseInt(form.bpm) || 0)
    setModal(null); setForm({})
  }

  async function handleAddFromLibrary(songId) {
    await addExistingSongToSetlist(sl.id, songId)
    setModal(null); setLibSearch('')
  }

  async function handleEditSong() {
    if (!form.title?.trim()) return
    await updateSong(modal.song.id, form.title, form.key || '?', parseInt(form.bpm) || 0)
    setModal(null)
  }

  function handleDeleteSong(song) {
    setPageErr('')
    if (isDontAskSet(REMOVE_SONG_DONT_ASK_KEY)) { doRemoveSong(song); return }
    setRemoveConfirm(song)
  }
  async function doRemoveSong(song) {
    const res = await deleteSong(song.id, song.setlistSongId)
    if (res?.error) setPageErr(res.error)
  }

  async function handleInvite(memberId) { await inviteMember(sl.id, memberId) }
  async function handleRemoveAttendee(attendanceId) { await removeFromSetlist(attendanceId, sl.id) }
  async function handleRespond(status) {
    if (!myAttendance) return
    const r = await respondAttendance(myAttendance.id, sl.id, status)
    if (r?.error) setPageErr(r.error)
  }

  const confirmed = attendance.filter(a => a.status === 'confirmed')
  const declined = attendance.filter(a => a.status === 'declined')
  const invited = attendance.filter(a => a.status === 'invited')

  return (
    <div>
      <div className="page-hdr">
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {sl.title}
            <span className={`badge ${sl.status === 'published' ? 'badge-pub' : 'badge-draft'}`}>
              {sl.status === 'published' ? 'Published' : 'Draft'}
            </span>
          </h1>
          <p>{sl.date}</p>
        </div>
        <div className="page-hdr-r">
          {isMD && <button className="btn" onClick={togglePublish}>{sl.status === 'published' ? '🚫 Unpublish' : '✅ Publish'}</button>}
        </div>
      </div>

      <div className="share-row">
        <a className="btn share-wa" href={whatsappShare(shareMessage(sl, team?.name))} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
        <button className="btn" onClick={async () => {
          try { await navigator.clipboard.writeText(setlistUrl(sl.id)); setCopied(true); setTimeout(() => setCopied(false), 2000) }
          catch { window.prompt('Copy this link', setlistUrl(sl.id)) }
        }}>{copied ? 'Link copied' : 'Copy link'}</button>
        {typeof navigator !== 'undefined' && navigator.share && (
          <button className="btn" onClick={() => navigator.share({ title: sl.title, text: shareMessage(sl, team?.name).replace(/\n\S+$/, ''), url: setlistUrl(sl.id) }).catch(() => {})}>More…</button>
        )}
        {isMD && sl.status !== 'published' && <span className="share-hint">Publish it first so the team can open it.</span>}
      </div>

      {sl.desc && <div className="detail-desc">{sl.desc}</div>}

      {pageErr && (
        <div style={{ background: 'var(--bad-bg)', border: '1px solid var(--red)', borderRadius: 8, padding: '10px 14px', marginBottom: 14, fontSize: 12, color: 'var(--red)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>{pageErr}</span>
          <span style={{ cursor: 'pointer', flexShrink: 0 }} onClick={() => setPageErr('')}>✕</span>
        </div>
      )}

      {/* Choir Member RSVP */}
      {!isMD && myAttendance && (
        <div style={{ background: myAttendance.status === 'confirmed' ? 'var(--ok-bg)' : myAttendance.status === 'declined' ? 'var(--bad-bg)' : 'var(--panel)', border: `1px solid ${myAttendance.status === 'confirmed' ? 'var(--green)' : myAttendance.status === 'declined' ? 'var(--red)' : 'var(--border)'}`, borderRadius: 10, padding: '12px 16px', marginBottom: 18, display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ fontSize: 20 }}>{myAttendance.status === 'confirmed' ? '✅' : myAttendance.status === 'declined' ? '❌' : '📋'}</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>
              {myAttendance.status === 'confirmed' ? "You're confirmed for this service" : myAttendance.status === 'declined' ? "You've declined this service" : 'Will you be at this service?'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{sl.date}</div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn" style={{ borderColor: 'var(--green)', color: 'var(--green)', background: myAttendance.status === 'confirmed' ? 'var(--ok-bg)' : 'transparent' }} onClick={() => handleRespond('confirmed')}>✓ I'll be there</button>
            <button className="btn" style={{ borderColor: 'var(--red)', color: 'var(--red)', background: myAttendance.status === 'declined' ? 'var(--bad-bg)' : 'transparent' }} onClick={() => handleRespond('declined')}>✗ Can't make it</button>
          </div>
        </div>
      )}

      <ServiceOrder setlist={sl} isMD={isMD} />

      {/* Songs */}
      <div className="songs-hdr">
        <h2>Songs ({sl.songs.length})</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {isMD
            ? <button className="btn btn-primary" onClick={() => { setAddTab('new'); setModal('add') }}>＋ Add Song</button>
            : <span className="lock-hint">🔒 MD only</span>}
          {sl.songs.length > 0 && (
            <button className="btn btn-teal" onClick={() => setPage('song', sl.id, sl.songs[0].id)}>🎤 Open Player</button>
          )}
        </div>
      </div>

      {sl.songs.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>
          <div style={{ fontSize: 24, marginBottom: 8 }}>🎵</div>
          <p>{isMD ? 'Add your first song above' : 'No songs added yet'}</p>
        </div>
      ) : sl.songs.map((song, i) => {
        const leaders = getLeaders(song.id)
        return (
          <div key={song.id} {...songDrag.rowProps(i)} className={'song-row' + (songDrag.rowProps(i).className || '')}>
            {isMD && <span className="so-grip" title="Drag to reorder" aria-hidden="true">⋮⋮</span>}
            <div className="snum">{i + 1}</div>
            <SongCover song={song} size={44} />
            <div className="sinfo" style={{ flex: 1 }}>
              <div className="stitle" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {song.title}
                {leaders.map(l => (
                  <span key={l.id} style={{ fontSize: 12, padding: '3px 10px', borderRadius: 20, background: 'var(--info-bg)', border: '1px solid var(--accent)', color: 'var(--accent)', fontWeight: 600 }}>
                    🎤 {l.member_name}
                  </span>
                ))}
              </div>
              <div className="smeta">
                <span>Key of {song.key}</span>
                <span>{song.bpm} BPM</span>
                <span>👤 {song.practiced} practiced</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              {isMD && <>
                <button className="ibtn" onClick={() => setAssignSong(song)} title="Song leader">🎤</button>
                <button className="ibtn" onClick={() => { setForm({ title: song.title, key: song.key, bpm: song.bpm }); setModal({ type: 'edit', song }) }} title="Edit">✏️</button>
                <button className="ibtn red" onClick={() => handleDeleteSong(song)} title="Remove">🗑</button>
              </>}
              <button className="btn btn-teal" onClick={() => setPage('song', sl.id, song.id)}>🎧 Open</button>
            </div>
          </div>
        )
      })}

      {/* Attendance */}
      <div style={{ marginTop: 28 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ fontSize: 15, fontWeight: 600 }}>
            Service Roster
            <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400, marginLeft: 8 }}>
              {confirmed.length} confirmed · {declined.length} declined · {invited.length} pending
            </span>
          </h2>
          {isMD && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {db.setlists.length > 1 && <button className="btn" onClick={() => setModal('copy')} title="Bring in the service order and team from another service">Copy a service</button>}
              <button className="btn btn-primary" onClick={() => setModal('roster')}>＋ Add Member</button>
            </div>
          )}
        </div>

        {attendance.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '24px 20px', color: 'var(--muted)', background: 'var(--panel)', borderRadius: 10, border: '1px solid var(--border)' }}>
            <p style={{ fontSize: 12 }}>{isMD ? 'Add members to the roster so they can confirm attendance.' : "Your Music Director hasn't added you to the roster yet."}</p>
          </div>
        ) : attendance.map(a => (
          <div key={a.id} style={{ background: 'var(--panel)', border: `1px solid ${a.status === 'confirmed' ? 'var(--green)' : a.status === 'declined' ? 'var(--red)' : 'var(--border)'}`, borderRadius: 10, padding: '10px 14px', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--panel2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: a.status === 'confirmed' ? 'var(--green)' : a.status === 'declined' ? 'var(--red)' : 'var(--muted)', flexShrink: 0 }}>{a.member_initials}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{a.member_name}</div>
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>{a.member_part}</div>
            </div>
            {isMD ? (
              <input className="pos-input" list="hmd-positions" defaultValue={a.position} key={a.id + a.position} placeholder="Set position"
                aria-label={`Position for ${a.member_name}`}
                onBlur={e => e.target.value.trim() !== a.position && setPosition(a.id, sl.id, e.target.value)}
                onKeyDown={e => e.key === 'Enter' && e.target.blur()} />
            ) : a.position && <span className="pos-chip">{a.position}</span>}
            {awayOn(a.member_id, sl.serviceDate) && (
              <span title={awayOn(a.member_id, sl.serviceDate).note || 'Blocked this date'} style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 20, background: 'var(--warn-bg)', color: 'var(--warn-fg)', border: '1px dashed var(--warn-line)' }}>Away</span>
            )}
            <span style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 20, background: a.status === 'confirmed' ? 'var(--ok-bg)' : a.status === 'declined' ? 'var(--bad-bg)' : 'var(--panel2)', color: a.status === 'confirmed' ? 'var(--green)' : a.status === 'declined' ? 'var(--red)' : 'var(--muted)', border: `1px solid ${a.status === 'confirmed' ? 'var(--green)' : a.status === 'declined' ? 'var(--red)' : 'var(--border)'}` }}>
              {a.status === 'confirmed' ? '✓ Confirmed' : a.status === 'declined' ? '✗ Declined' : '⏳ Pending'}
            </span>
            {isMD && <button className="ibtn red" onClick={() => handleRemoveAttendee(a.id)} title="Remove">🗑</button>}
          </div>
        ))}
      </div>

      {/* Practice Progress */}
      <div className="prog-sec">
        <h2>Practice Progress</h2>
        {sl.songs.length === 0
          ? <p style={{ fontSize: 12, color: 'var(--muted)' }}>No songs yet.</p>
          : sl.songs.map(song => (
            <div key={song.id} className="prog-card">
              <div className="prog-card-l">{song.title}</div>
              <div className="prog-card-r">{song.practiced} member{song.practiced !== 1 ? 's' : ''} · {song.practiced > 0 ? 'Active' : 'No activity yet'}</div>
            </div>
          ))}
      </div>

      {/* Add Song Modal */}
      {modal === 'add' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal" style={{ width: 480, maxWidth: '95vw' }}>
            <h3>Add Song</h3>
            {dbError && <div style={{ background: 'var(--bad-bg)', border: '1px solid var(--red)', borderRadius: 8, padding: '10px 12px', marginBottom: 12, fontSize: 12, color: 'var(--red)' }}>{dbError}</div>}
            {/* Tabs */}
            <div style={{ display: 'flex', gap: 4, marginBottom: 18, background: 'var(--panel2)', borderRadius: 8, padding: 4 }}>
              <button onClick={() => setAddTab('new')} style={{ flex: 1, padding: '7px 12px', borderRadius: 6, border: 'none', background: addTab === 'new' ? 'var(--accent)' : 'transparent', color: addTab === 'new' ? '#fff' : 'var(--muted)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>＋ New Song</button>
              <button onClick={() => setAddTab('library')} style={{ flex: 1, padding: '7px 12px', borderRadius: 6, border: 'none', background: addTab === 'library' ? 'var(--accent)' : 'transparent', color: addTab === 'library' ? '#fff' : 'var(--muted)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>📚 From Library ({availableFromLibrary.length + songIdsInSetlist.size > library.length ? library.length - sl.songs.length : availableFromLibrary.length})</button>
            </div>

            {addTab === 'new' ? (
              <>
                <div className="mfield"><label>Title</label><input value={form.title || ''} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Amazing Grace" autoFocus /></div>
                <div className="mfield"><label>Key</label><input value={form.key || ''} onChange={e => setForm(f => ({ ...f, key: e.target.value }))} placeholder="C, Bb, G…" /></div>
                <div className="mfield"><label>BPM</label><input type="number" value={form.bpm || ''} onChange={e => setForm(f => ({ ...f, bpm: e.target.value }))} placeholder="72" /></div>
                <div className="modal-btns">
                  <button className="btn" onClick={() => setModal(null)}>Cancel</button>
                  <button className="btn btn-primary" onClick={handleAddNew}>Add Song</button>
                </div>
              </>
            ) : (
              <>
                <input value={libSearch} onChange={e => setLibSearch(e.target.value)} placeholder="🔍 Search library…"
                  style={{ width: '100%', background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 12px', color: 'var(--text)', fontSize: 12, marginBottom: 12 }} />
                <div style={{ maxHeight: 300, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {availableFromLibrary.length === 0 ? (
                    <p style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', padding: 24 }}>
                      {library.length === 0 ? 'No songs in library yet.' : 'All library songs are already in this setlist.'}
                    </p>
                  ) : availableFromLibrary.map(song => (
                    <div key={song.id} onClick={() => handleAddFromLibrary(song.id)}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 10, background: 'var(--panel)', border: '1px solid var(--border)', cursor: 'pointer', transition: 'border-color .15s' }}
                      onMouseOver={e => e.currentTarget.style.borderColor = 'var(--accent)'}
                      onMouseOut={e => e.currentTarget.style.borderColor = 'var(--border)'}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{song.title}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>Key of {song.key} · {song.bpm} BPM</div>
                      </div>
                      <span style={{ fontSize: 11, color: 'var(--accent)' }}>＋ Add</span>
                    </div>
                  ))}
                </div>
                <div className="modal-btns" style={{ marginTop: 16 }}>
                  <button className="btn" onClick={() => setModal(null)}>Cancel</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Edit Song Modal */}
      {modal?.type === 'edit' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal">
            <h3>Edit Song</h3>
            <div className="mfield"><label>Title</label><input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} autoFocus /></div>
            <div className="mfield"><label>Key</label><input value={form.key} onChange={e => setForm(f => ({ ...f, key: e.target.value }))} /></div>
            <div className="mfield"><label>BPM</label><input type="number" value={form.bpm} onChange={e => setForm(f => ({ ...f, bpm: e.target.value }))} /></div>
            <div className="modal-btns">
              <button className="btn" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleEditSong}>Save</button>
            </div>
          </div>
        </div>
      )}

      <datalist id="hmd-positions">
        {['Worship leader', 'Soprano', 'Alto', 'Tenor', 'Bass', 'Keys', 'Acoustic guitar', 'Electric guitar', 'Bass guitar', 'Drums', 'Sound', 'Slides'].map(p => <option key={p} value={p} />)}
      </datalist>

      {/* Copy a service */}
      {modal === 'copy' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal">
            <h3>Copy a service</h3>
            <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 16 }}>Brings in that service's order and its team with their positions. Everyone is asked to confirm again. Nothing here is removed.</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflowY: 'auto' }}>
              {db.setlists.filter(x => x.id !== sl.id).map(x => (
                <button key={x.id} className="btn" style={{ justifyContent: 'space-between', textAlign: 'left' }} onClick={async () => {
                  setModal(null)
                  const ok = await copyService(x.id, sl.id)
                  setPageErr(ok ? '' : "Couldn't copy that service. Please try again.")
                }}>
                  <span style={{ fontWeight: 600 }}>{x.title}</span>
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>{x.serviceDate || x.date || ''}</span>
                </button>
              ))}
            </div>
            <div className="modal-btns"><button className="btn" onClick={() => setModal(null)}>Cancel</button></div>
          </div>
        </div>
      )}

      {/* Roster Modal */}
      {modal === 'roster' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal">
            <h3>Add to Service Roster</h3>
            <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 16 }}>Select members to invite. They can confirm or decline.</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflowY: 'auto' }}>
              {approvedMembers.map(m => {
                const alreadyAdded = attendance.some(a => a.member_id === m.id)
                return (
                  <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 8, background: alreadyAdded ? 'var(--panel2)' : 'var(--panel)', border: `1px solid ${alreadyAdded ? 'var(--accent2)' : 'var(--border)'}`, cursor: alreadyAdded ? 'default' : 'pointer', opacity: alreadyAdded ? .6 : 1 }}
                    onClick={() => !alreadyAdded && handleInvite(m.id)}>
                    <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--panel2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: 'var(--accent)' }}>{m.initials}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{m.name}</div>
                      <div style={{ fontSize: 10, color: 'var(--muted)' }}>{m.part}</div>
                    </div>
                    {awayOn(m.id, sl.serviceDate) && <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--warn-fg)' }} title={awayOn(m.id, sl.serviceDate).note || ''}>Away{awayOn(m.id, sl.serviceDate).note ? ` · ${awayOn(m.id, sl.serviceDate).note}` : ''}</span>}
                    {alreadyAdded ? <span style={{ fontSize: 11, color: 'var(--accent2)' }}>✓ Added</span> : <span style={{ fontSize: 11, color: 'var(--muted)' }}>＋ Add</span>}
                  </div>
                )
              })}
            </div>
            <div className="modal-btns"><button className="btn btn-primary" onClick={() => setModal(null)}>Done</button></div>
          </div>
        </div>
      )}

      {/* MD Notes */}
      <div style={{ marginTop: 28 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ fontSize: 15, fontWeight: 600 }}>📝 MD Notes</h2>
          {isMD && !editingNotes && (
            <button className="btn" onClick={() => { setNotesForm(sl.notes || ''); setEditingNotes(true) }}>✏️ Edit</button>
          )}
        </div>
        {editingNotes ? (
          <div>
            <textarea
              value={notesForm}
              onChange={e => setNotesForm(e.target.value)}
              placeholder="Service flow, key changes, special instructions, prayer points…"
              style={{ width: '100%', background: 'var(--panel)', border: '1px solid var(--accent)', borderRadius: 10, padding: '12px 16px', color: 'var(--text)', fontSize: 13, minHeight: 140, resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.6 }}
              autoFocus
            />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
              <button className="btn" onClick={() => setEditingNotes(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={async () => { await updateNotes(sl.id, notesForm); setEditingNotes(false) }}>Save Notes</button>
            </div>
          </div>
        ) : sl.notes ? (
          <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', fontSize: 13, color: 'var(--text)', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
            {sl.notes}
          </div>
        ) : (
          <div style={{ background: 'var(--panel)', border: '1px dashed var(--border)', borderRadius: 10, padding: '20px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 12 }}>
            {isMD ? 'No notes yet — click Edit to add service notes.' : 'No notes from the Music Director yet.'}
          </div>
        )}
      </div>

      {assignSong && <SongAssignments song={assignSong} onClose={() => setAssignSong(null)} />}

      <ConfirmModal
        open={removeConfirm}
        title="Remove from setlist?"
        message={removeConfirm ? `"${removeConfirm.title}" will stay in your team's Library and any other setlists it's part of — this only takes it off "${sl.title}".` : ''}
        confirmLabel="Remove"
        dontAskKey={REMOVE_SONG_DONT_ASK_KEY}
        onCancel={() => setRemoveConfirm(null)}
        onConfirm={() => { const song = removeConfirm; setRemoveConfirm(null); doRemoveSong(song) }}
      />
    </div>
  )
}
