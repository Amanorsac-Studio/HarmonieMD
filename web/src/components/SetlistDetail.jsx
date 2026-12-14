import { useState, useEffect } from 'react'
import { useStore } from '../store/useStore'
import SongAssignments from './SongAssignments'
import ServiceOrder from './ServiceOrder'
import SongCover, { SetlistCover } from './SongCover'
import { useDragReorder, moved } from '../lib/useDragReorder'
import ConfirmModal, { isDontAskSet } from './ConfirmModal'
import { setlistUrl, shareMessage, whatsappShare } from '../lib/shareLink'
import MoreMenu from './MoreMenu'
import { IconPlay, IconPlus } from './Icons'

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
  // Sections sit behind tabs; practice progress stays folded away until asked for.
  const [tab, setTab] = useState('songs')
  const [showProgress, setShowProgress] = useState(false)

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

  const canShare = typeof navigator !== 'undefined' && !!navigator.share
  async function copyLink() {
    try { await navigator.clipboard.writeText(setlistUrl(sl.id)); setCopied(true); setTimeout(() => setCopied(false), 2000) }
    catch { window.prompt('Copy this link', setlistUrl(sl.id)) }
  }
  const tabs = [
    ['songs', `Songs${sl.songs.length ? ` ${sl.songs.length}` : ''}`],
    ['order', 'Order'],
    ['roster', 'Roster'],
    ...(isMD || sl.notes ? [['notes', 'Notes']] : []),
  ]
  const shownTab = tabs.some(([k]) => k === tab) ? tab : 'songs'
  const practisedAny = sl.songs.some(s => s.practiced > 0)

  return (
    <div className="ml-detail">
      {/* The setlist at a glance: what, when, and one button to start */}
      <div className="ml-hero">
        <SetlistCover setlist={sl} size={76} radius={16} />
        <div className="ml-hero-main">
          <h1 className="ml-hero-t">{sl.title}</h1>
          <div className="ml-hero-m">
            {sl.date || 'TBD'} · {sl.songs.length} song{sl.songs.length !== 1 ? 's' : ''}
            {sl.status !== 'published' && <span className="ml-tag">Draft</span>}
          </div>
        </div>
        <div className="ml-hero-r">
          <MoreMenu title={sl.title} label="More for this setlist" className="solid" items={[
            { label: sl.status === 'published' ? 'Unpublish' : 'Publish to the team', hidden: !isMD, onClick: togglePublish },
            { label: 'Share on WhatsApp', href: whatsappShare(shareMessage(sl, team?.name)) },
            { label: copied ? 'Link copied' : 'Copy link', onClick: copyLink },
            { label: 'Share…', hidden: !canShare, onClick: () => navigator.share({ title: sl.title, text: shareMessage(sl, team?.name).replace(/\n\S+$/, ''), url: setlistUrl(sl.id) }).catch(() => {}) },
            { label: 'Copy a service into this one', hidden: !isMD || db.setlists.length < 2, onClick: () => setModal('copy') },
          ]} />
          {sl.songs.length > 0 && (
            <button type="button" className="ml-play" onClick={() => setPage('song', sl.id, sl.songs[0].id)} aria-label="Open the player at the first song">
              <IconPlay size={22} />
            </button>
          )}
        </div>
      </div>

      {sl.desc && <p className="ml-desc">{sl.desc}</p>}
      {copied && <p className="ml-note">Link copied.</p>}
      {isMD && sl.status !== 'published' && (
        <p className="ml-note">Only you can see this draft. Publish it from <b>…</b> when the team should open it.</p>
      )}

      {pageErr && (
        <div style={{ background: 'var(--bad-bg)', border: '1px solid var(--red)', borderRadius: 8, padding: '10px 14px', marginBottom: 14, fontSize: 12, color: 'var(--red)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>{pageErr}</span>
          <span style={{ cursor: 'pointer', flexShrink: 0 }} onClick={() => setPageErr('')}>✕</span>
        </div>
      )}

      {/* Choir member: one short line to say if they're coming */}
      {!isMD && myAttendance && (
        <div className={`ml-rsvp ${myAttendance.status}`}>
          <span className="ml-rsvp-q">
            {myAttendance.status === 'confirmed' ? "You're serving" : myAttendance.status === 'declined' ? "You can't make it" : 'Will you be there?'}
          </span>
          <div className="ml-rsvp-b">
            <button type="button" className={myAttendance.status === 'confirmed' ? 'on yes' : ''} onClick={() => handleRespond('confirmed')}>I'll be there</button>
            <button type="button" className={myAttendance.status === 'declined' ? 'on no' : ''} onClick={() => handleRespond('declined')}>Can't make it</button>
          </div>
        </div>
      )}

      <div className="ml-tabs" role="tablist" aria-label="Setlist sections">
        {tabs.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={shownTab === k} className={shownTab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {shownTab === 'songs' && <>
        {sl.songs.length === 0 ? (
          <div className="ml-empty">
            <p className="ml-empty-t">No songs yet</p>
            <p>{isMD ? 'Add the songs for this service.' : 'Your Music Director will add them soon.'}</p>
          </div>
        ) : (
          <div className="ml-list">
            {sl.songs.map((song, i) => {
              const leaders = getLeaders(song.id)
              const drag = songDrag.rowProps(i)
              const meta = [song.key && song.key !== '?' && song.key, song.bpm ? `${song.bpm} BPM` : null, song.practiced ? `${song.practiced} practised` : null].filter(Boolean).map(x => String(x).replace(/ /g, '\u00a0')).join(' · ')
              return (
                <div key={song.id} {...drag} className={'ml-row ml-song' + (drag.className || '')}
                  role="button" tabIndex={0} onClick={() => setPage('song', sl.id, song.id)}
                  onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), setPage('song', sl.id, song.id))}>
                  {isMD && <span className="so-grip" title="Drag to reorder" aria-hidden="true">⋮⋮</span>}
                  <span className="ml-num">{i + 1}</span>
                  <SongCover song={song} size={48} radius={10} />
                  <div className="ml-row-main">
                    <div className="ml-row-t"><span>{song.title}</span></div>
                    <div className="ml-row-m">
                      {meta || 'Tap to open'}
                      {leaders.length > 0 && <span className="ml-lead">{leaders.map(l => l.member_name).join(', ')}</span>}
                    </div>
                  </div>
                  {isMD && <MoreMenu title={song.title} label={`More for ${song.title}`} items={[
                    { label: 'Open', onClick: () => setPage('song', sl.id, song.id) },
                    { label: 'Song leader', onClick: () => setAssignSong(song) },
                    { label: 'Edit title, key, BPM', onClick: () => { setForm({ title: song.title, key: song.key, bpm: song.bpm }); setModal({ type: 'edit', song }) } },
                    { label: 'Remove from setlist', danger: true, onClick: () => handleDeleteSong(song) },
                  ]} />}
                </div>
              )
            })}
          </div>
        )}
        {isMD && (
          <button type="button" className="ml-add" onClick={() => { setAddTab('new'); setModal('add') }}>
            <IconPlus size={16} /> Add song
          </button>
        )}
        {sl.songs.length > 0 && (
          <button type="button" className="ml-toggle" aria-expanded={showProgress} onClick={() => setShowProgress(v => !v)}>
            {showProgress ? 'Hide practice progress' : 'Show practice progress'}
          </button>
        )}
        {showProgress && (
          <div className="prog-sec ml-prog">
            {!practisedAny && <p style={{ fontSize: 12, color: 'var(--muted)' }}>Nobody has practised yet.</p>}
            {sl.songs.map(song => (
              <div key={song.id} className="prog-card">
                <div className="prog-card-l">{song.title}</div>
                <div className="prog-card-r">{song.practiced} member{song.practiced !== 1 ? 's' : ''} · {song.practiced > 0 ? 'Active' : 'No activity yet'}</div>
              </div>
            ))}
          </div>
        )}
      </>}

      {shownTab === 'order' && <ServiceOrder setlist={sl} isMD={isMD} />}

      {shownTab === 'roster' && <>
        <div className="ml-sec-hdr">
          <span className="ml-sec-sum">{confirmed.length} confirmed · {declined.length} declined · {invited.length} pending</span>
          {isMD && <button type="button" className="ml-link" onClick={() => setModal('roster')}><IconPlus size={14} /> Add</button>}
        </div>
        {attendance.length === 0 ? (
          <div className="ml-empty">
            <p>{isMD ? 'Add members so they can confirm.' : "Your Music Director hasn't added you to the roster yet."}</p>
          </div>
        ) : (
          <div className="ml-list">
            {attendance.map(a => {
              const away = awayOn(a.member_id, sl.serviceDate)
              return (
                <div key={a.id} className="ml-row ml-member">
                  <span className={`ml-av ${a.status}`}>{a.member_initials}</span>
                  <div className="ml-row-main">
                    <div className="ml-row-t"><span>{a.member_name}</span>{away && <span className="ml-tag warn" title={away.note || 'Blocked this date'}>Away</span>}</div>
                    {isMD ? (
                      <input className="pos-input ml-pos" list="hmd-positions" defaultValue={a.position} key={a.id + a.position} placeholder={a.member_part || 'Set position'}
                        aria-label={`Position for ${a.member_name}`}
                        onBlur={e => e.target.value.trim() !== a.position && setPosition(a.id, sl.id, e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && e.target.blur()} />
                    ) : <div className="ml-row-m">{a.position || a.member_part}</div>}
                  </div>
                  <span className={`ml-status ${a.status}`}>{a.status === 'confirmed' ? 'Confirmed' : a.status === 'declined' ? 'Declined' : 'Pending'}</span>
                  {isMD && <MoreMenu title={a.member_name} label={`More for ${a.member_name}`} items={[
                    { label: 'Remove from roster', danger: true, onClick: () => handleRemoveAttendee(a.id) },
                  ]} />}
                </div>
              )
            })}
          </div>
        )}
      </>}

      {shownTab === 'notes' && (
        <div>
          {editingNotes ? (
            <div>
              <textarea
                value={notesForm}
                onChange={e => setNotesForm(e.target.value)}
                placeholder="Service flow, key changes, special instructions, prayer points…"
                style={{ width: '100%', background: 'var(--panel)', border: '1px solid var(--accent)', borderRadius: 12, padding: '12px 16px', color: 'var(--text)', fontSize: 15, minHeight: 160, resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.6 }}
                autoFocus
              />
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
                <button className="btn" onClick={() => setEditingNotes(false)}>Cancel</button>
                <button className="btn btn-primary" onClick={async () => { await updateNotes(sl.id, notesForm); setEditingNotes(false) }}>Save</button>
              </div>
            </div>
          ) : sl.notes ? (
            <div className="ml-notes" onClick={isMD ? () => { setNotesForm(sl.notes || ''); setEditingNotes(true) } : undefined}>
              {sl.notes}
              {isMD && <span className="ml-notes-edit">Tap to edit</span>}
            </div>
          ) : (
            <button type="button" className="ml-add" onClick={() => { setNotesForm(''); setEditingNotes(true) }}>
              <IconPlus size={16} /> Add notes for the team
            </button>
          )}
        </div>
      )}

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
