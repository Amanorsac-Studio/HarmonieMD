import { useState, useRef, useEffect } from 'react'
import { useStore } from '../store/useStore'
import { ensureSongLoaded, refreshSongFromCloud, playAllTracks, stopAllAudio, uploadTrackFileDirect, looksLikeAudio } from '../audio/engine'
import { IconPlay, IconStop, IconPencil, IconTrash, IconMusic, IconListMusic, IconRefresh, IconGlobe, IconUpload, IconCheck, IconAlert } from './Icons'
import ConfirmModal from './ConfirmModal'
import SongCover from './SongCover'
import { matchFilesToTracks } from '../lib/matchParts'

export const SONG_CATEGORIES = [
  'Praise & Worship', 'Hymn', 'Gospel', 'Contemporary', 'Traditional',
  'Christmas', 'Easter', 'Acapella', 'Other',
]

// Compact waveform preview drawn from the song's stored peak data — no audio
// download needed. Shows playback progress as a color sweep when playing.
function MiniWaveform({ peaks, progress = 0, playing = false }) {
  if (!peaks || peaks.length === 0) return null
  const BARS = 64
  const step = peaks.length / BARS
  const bars = []
  for (let i = 0; i < BARS; i++) {
    let peak = 0
    const start = Math.floor(i * step), end = Math.floor((i + 1) * step)
    for (let j = start; j < end && j < peaks.length; j++) if (peaks[j] > peak) peak = peaks[j]
    bars.push(peak)
  }
  const playedBars = playing ? Math.floor(progress * BARS) : -1
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 1.5, height: 22, marginTop: 8 }}>
      {bars.map((p, i) => {
        const h = Math.max(2, p * 20)
        const isPlayed = i <= playedBars
        return (
          <div key={i} style={{
            width: 2.5, height: h, borderRadius: 1,
            background: isPlayed ? 'var(--accent)' : 'var(--border)',
            opacity: isPlayed ? 1 : 0.7,
            transition: 'background .1s linear',
          }} />
        )
      })}
    </div>
  )
}

// Tracks offered in the Library upload modal (matches the editor's lanes)
const UPLOAD_TRACKS = [
  ['song',      'Song (main track)'],
  ['soprano_l', 'Soprano 1'],
  ['soprano_r', 'Soprano 2'],
  ['alto_l',    'Alto 1'],
  ['alto_r',    'Alto 2'],
  ['tenor_l',   'Tenor 1'],
  ['tenor_r',   'Tenor 2'],
  ['bass_l',    'Bass 1'],
  ['bass_r',    'Bass 2'],
]

export default function SongLibrary() {
  const {
    db, dbError, teamMember, updateSong, deleteSongFromLibrary, createLibrarySong,
    unpublishSong, publishSongToExplorer, setSongCover,
    isPlaying, isPaused, playheadPos, songDuration,
    setPlaying, setPaused, resetTransportForNewSong,
    openSongFrom,
  } = useStore()
  const isMD = teamMember?.role === 'md'
  const [search, setSearch] = useState('')
  const [rowErr, setRowErr] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState(null) // song pending delete

  // ── Publish-to-Explore modal state ──
  const [publishing, setPublishing] = useState(null) // song being published
  const [pCategory, setPCategory] = useState('')
  const [pImage, setPImage] = useState(null)
  const [pImagePreview, setPImagePreview] = useState('')
  const [pBusy, setPBusy] = useState(false)
  const [pErr, setPErr] = useState('')

  function openPublish(song) {
    setPublishing(song)
    setPCategory(song.category || '')
    setPImage(null); setPImagePreview(song.coverImageUrl || ''); setPErr('')
  }
  function closePublish() { if (!pBusy) setPublishing(null) }
  function pickImage(file) {
    setPImage(file)
    setPImagePreview(file ? URL.createObjectURL(file) : '')
  }
  async function handlePublish() {
    setPErr('')
    if (!pCategory) { setPErr('Please choose a category.'); return }
    if (!pImage && !publishing.coverImageUrl) { setPErr('A cover image is required to publish.'); return }
    setPBusy(true)
    const res = await publishSongToExplorer(publishing.id, { category: pCategory, imageFile: pImage })
    setPBusy(false)
    if (res.error) setPErr(res.error)
    else setPublishing(null)
  }
  async function handleUnpublish(song) {
    if (!confirm(`Remove "${song.title}" from the public Explore page?`)) return
    const res = await unpublishSong(song.id)
    if (res?.error) setRowErr(res.error)
  }
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({})
  const [playingId, setPlayingId] = useState(null)
  const [loadingId, setLoadingId] = useState(null)
  const playReq = useRef(0)

  // ── New Song modal (metadata only — audio is added afterward via Edit) ──
  const [creating, setCreating] = useState(false)
  const [cForm, setCForm] = useState({})
  const [cBusy, setCBusy] = useState(false)
  const [cErr, setCErr] = useState('')

  function openCreate() { setCreating(true); setCForm({}); setCErr('') }
  function closeCreate() { if (!cBusy) setCreating(false) }
  async function handleCreate() {
    setCErr('')
    if (!cForm.title?.trim()) { setCErr('Please enter a song title.'); return }
    setCBusy(true)
    const res = await createLibrarySong(cForm.title.trim(), cForm.key?.trim() || '?', parseInt(cForm.bpm) || 0)
    setCBusy(false)
    if (res.error) { setCErr(res.error); return }
    setCreating(false)
    openEdit(res.song) // straight into Edit so they can add audio right away
  }

  // ── Edit modal: song details + per-track audio upload ──
  const [eFiles, setEFiles] = useState({})     // trackKey -> File
  const [eMatch, setEMatch] = useState(null)   // what the last multi-file drop matched
  const [eStatus, setEStatus] = useState({})   // trackKey -> 'uploading' | 'done' | 'error: …'
  const [eBusy, setEBusy] = useState(false)
  const [eErr, setEErr] = useState('')
  const [eDragOver, setEDragOver] = useState(null) // trackKey currently dragged over

  // Several files at once (a DAW export folder): each goes to its lane by name.
  function addManyFiles(list) {
    const files = Array.from(list || []).filter(f => looksLikeAudio(f))
    if (!files.length) { setEMatch({ count: 0, unused: [] }); return }
    const { assigned, unused } = matchFilesToTracks(files)
    setEFiles(f => ({ ...f, ...assigned }))
    setEStatus(s => { const n = { ...s }; for (const k of Object.keys(assigned)) n[k] = undefined; return n })
    setEMatch({ count: Object.keys(assigned).length, unused: unused.map(f => f.name) })
  }

  async function handleSaveEdit() {
    setEErr('')
    if (!form.title?.trim()) { setEErr('Title is required.'); return }
    setEBusy(true)
    await updateSong(editing.id, form.title, form.key, parseInt(form.bpm) || 0)

    const files = UPLOAD_TRACKS.map(([k]) => [k, eFiles[k]]).filter(([, f]) => f)
    let anyFail = false
    for (const [trackKey, file] of files) {
      setEStatus(s => ({ ...s, [trackKey]: 'uploading' }))
      try {
        await uploadTrackFileDirect(editing.id, trackKey, file)
        setEStatus(s => ({ ...s, [trackKey]: 'done' }))
        setEFiles(f => ({ ...f, [trackKey]: null }))
      } catch (e) {
        anyFail = true
        setEStatus(s => ({ ...s, [trackKey]: 'error: ' + (e.message || e) }))
      }
    }
    setEBusy(false)
    if (anyFail) setEErr('Some tracks failed — fix the files marked red and press Save again.')
    else setEditing(null)
  }

  const library = db.library || []
  const filtered = library.filter(s =>
    s.title.toLowerCase().includes(search.toLowerCase()) ||
    s.key?.toLowerCase().includes(search.toLowerCase())
  )

  // If playback stops from anywhere else (mini player, etc.), clear our row state
  useEffect(() => { if (!isPlaying) setPlayingId(null) }, [isPlaying])
  useEffect(() => () => { /* leaving the library page */ }, [])

  function getSetlists(songId) {
    return db.setlists.filter(sl => sl.songs.some(s => s.id === songId))
  }

  // ── Click a song to open it in MD/Choir mode ──
  // Works with or without a setlist — if the song's in one, that setlist
  // supplies prev/next navigation; otherwise it opens standalone.
  const [opener, setOpener] = useState(null) // song being opened
  function openInMode(song, mode) {
    const inSetlists = getSetlists(song.id)
    openSongFrom('library', inSetlists[0]?.id || null, song.id, mode)
  }

  // ── Play a song straight from the library ──
  async function handlePlayStop(song) {
    if (playingId === song.id) {
      stopAllAudio()
      setPlayingId(null)
      return
    }
    const req = ++playReq.current
    stopAllAudio()
    resetTransportForNewSong()
    setLoadingId(song.id)
    try {
      await ensureSongLoaded(song.id)
      refreshSongFromCloud(song.id).catch(() => {})
      if (playReq.current !== req) return // user clicked another song meanwhile
      const clips = Object.values(useStore.getState().getSongAudio(song.id).tracks).flatMap(t => t.clips || [])
      if (clips.length === 0) { alert('No audio uploaded for this song yet.'); return }
      setPlaying(true); setPaused(false)
      await playAllTracks(song.id)
      setPlayingId(song.id)
    } finally {
      if (playReq.current === req) setLoadingId(null)
    }
  }

  function openEdit(song) {
    setForm({ title: song.title, key: song.key, bpm: song.bpm })
    setEFiles({}); setEStatus({}); setEErr(''); setEMatch(null)
    setEditing(song)
  }

  function handleDelete(song) {
    setRowErr('')
    setDeleteConfirm(song)
  }
  async function doDelete(song) {
    if (playingId === song.id) { stopAllAudio(); setPlayingId(null) }
    const res = await deleteSongFromLibrary(song.id)
    if (res?.error) setRowErr(res.error)
  }
  function deleteConfirmMessage(song) {
    if (!song) return ''
    const inSetlists = getSetlists(song.id)
    const parts = [`This removes "${song.title}" and all its audio from the entire app`]
    parts.push(inSetlists.length > 0 ? `, including ${inSetlists.length} setlist(s) it's in` : '')
    if (song.isPublic) parts.push(' and takes it off the public Explore page')
    parts.push('. This cannot be undone.')
    return parts.join('')
  }

  const progress = songDuration > 0 ? Math.min(1, playheadPos) : 0

  return (
    <div>
      <div className="page-hdr">
        <div>
          <h1>Song Library</h1>
          <p>{library.length} song{library.length !== 1 ? 's' : ''} in your team's library — press play to listen</p>
        </div>
        {isMD && (
          <div className="page-hdr-r">
            <button className="btn btn-primary" onClick={openCreate} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              ＋ New Song
            </button>
          </div>
        )}
      </div>

      {rowErr && (
        <div style={{ background: 'var(--bad-bg)', border: '1px solid var(--red)', borderRadius: 8, padding: '10px 14px', marginBottom: 14, fontSize: 12, color: 'var(--red)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>{rowErr}</span>
          <span style={{ cursor: 'pointer', flexShrink: 0 }} onClick={() => setRowErr('')}>✕</span>
        </div>
      )}

      {/* Search */}
      <div style={{ marginBottom: 16 }}>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search songs by title or key…"
          style={{ width: '100%', background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 16px', color: 'var(--text)', fontSize: 13 }}
        />
      </div>

      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)' }}>
          <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'center' }}><IconMusic size={32} /></div>
          <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>
            {search ? 'No songs match your search' : 'No songs in the library yet'}
          </p>
          <p style={{ fontSize: 12, marginTop: 4 }}>
            {isMD ? 'Click "＋ New Song" above to create one and upload its audio, or add songs from a setlist.'
                  : 'Songs appear here when your Music Director adds them.'}
          </p>
        </div>
      ) : filtered.map(song => {
        const inSetlists = getSetlists(song.id)
        const isThisPlaying = playingId === song.id
        const isThisLoading = loadingId === song.id
        return (
          <div key={song.id} style={{ background: 'var(--panel)', border: `1px solid ${isThisPlaying ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 12, padding: '14px 16px', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              {/* Play / stop */}
              <button
                type="button"
                className={`lib-cover${isThisPlaying ? ' playing' : ''}`}
                onClick={() => handlePlayStop(song)}
                disabled={isThisLoading}
                aria-label={(isThisPlaying ? 'Stop ' : 'Play ') + song.title}
                title={isThisPlaying ? 'Stop' : 'Play'}
              >
                <SongCover song={song} size={64} />
                <span className="lib-cover-btn">
                  {isThisLoading ? <IconRefresh size={15} style={{ animation: 'spin 1s linear infinite' }} />
                    : isThisPlaying ? <IconStop size={14} /> : <IconPlay size={14} />}
                </span>
              </button>

              <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => setOpener(song)} title="Open in MD or Choir Mode">
                <div style={{ fontSize: 15, fontWeight: 700 }}>{song.title}</div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <span>Key of {song.key}</span>
                  <span>{song.bpm} BPM</span>
                  {isThisLoading && <span style={{ color: 'var(--accent2)' }}>Downloading to this device…</span>}
                  {!song.hasAudio && <span style={{ fontStyle: 'italic' }}>No audio uploaded yet</span>}
                </div>

                {/* Waveform preview (doubles as a progress indicator while playing) */}
                {song.previewPeaks ? (
                  <MiniWaveform peaks={song.previewPeaks} progress={progress} playing={isThisPlaying} />
                ) : isThisPlaying && (
                  <div style={{ marginTop: 8, height: 4, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
                    <div style={{ width: `${progress * 100}%`, height: '100%', background: 'linear-gradient(90deg, var(--accent), var(--accent2))', transition: 'width 0.1s linear' }} />
                  </div>
                )}

                {/* Setlist appearances */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  {inSetlists.length === 0 ? (
                    <span style={{ fontSize: 10, color: 'var(--muted)', fontStyle: 'italic' }}>Not in any setlist</span>
                  ) : inSetlists.map(sl => (
                    <span key={sl.id} style={{ fontSize: 10, padding: '2px 8px', borderRadius: 20, background: 'var(--panel2)', border: '1px solid var(--border)', color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <IconListMusic size={10} /> {sl.title}
                    </span>
                  ))}
                </div>
              </div>
              {isMD && (
                <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'center' }}>
                  <button
                    className="btn"
                    onClick={() => song.isPublic ? handleUnpublish(song) : openPublish(song)}
                    title={song.isPublic ? `Public (${song.category || 'Other'}) — visible on Explore. Click to unpublish.` : 'Private — only your team. Click to publish to Explore.'}
                    style={{ fontSize: 10, display: 'flex', alignItems: 'center', gap: 5, color: song.isPublic ? 'var(--green)' : 'var(--muted)', borderColor: song.isPublic ? 'var(--green)' : undefined }}
                  >
                    <IconGlobe size={12} /> {song.isPublic ? 'Public' : 'Private'}
                  </button>
                  <label className="btn" title={song.coverImageUrl ? 'Change the cover picture' : 'Add a cover picture (album art)'} style={{ fontSize: 12, cursor: 'pointer' }}>
                    {song.coverImageUrl ? 'Change cover' : 'Add cover'}
                    <input type="file" accept="image/*" hidden onChange={async e => {
                      const f = e.target.files?.[0]; e.target.value = ''
                      if (!f) return
                      const res = await setSongCover(song.id, f)
                      if (res.error) alert(res.error)
                    }} />
                  </label>
                  <button className="ibtn" onClick={() => openEdit(song)} title="Edit (also where you upload audio)"><IconPencil size={13} /></button>
                  <button className="ibtn red" onClick={() => handleDelete(song)} title="Delete from library"><IconTrash size={13} /></button>
                </div>
              )}
            </div>
          </div>
        )
      })}

      {/* Publish to Explore modal */}
      {publishing && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && closePublish()}>
          <div className="modal" style={{ width: 460, maxWidth: '95vw' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><IconGlobe size={16} /> Publish — {publishing.title}</h3>
            <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 16px', lineHeight: 1.5 }}>
              Everyone using HarmonieMD will be able to play this song (with harmonies) on the Explore page.
              A category and cover image are required.
            </p>

            <div className="mfield">
              <label>Category</label>
              <select value={pCategory} onChange={e => setPCategory(e.target.value)}
                style={{ width: '100%', background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 8, padding: '9px 12px', color: 'var(--text)', fontSize: 13 }}>
                <option value="" disabled>Choose a category…</option>
                {SONG_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            <div className="mfield">
              <label>Cover image {publishing?.coverImageUrl ? '(using the song\'s cover; choose a file to replace it)' : '(required)'}</label>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <div style={{
                  width: 72, height: 72, borderRadius: 10, flexShrink: 0, overflow: 'hidden',
                  background: 'var(--panel2)', border: '1px solid var(--border)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  {pImagePreview
                    ? <img src={pImagePreview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <IconMusic size={20} style={{ color: 'var(--muted)' }} />}
                </div>
                <input type="file" accept="image/*" disabled={pBusy}
                  onChange={e => pickImage(e.target.files?.[0] || null)}
                  style={{ flex: 1, fontSize: 11, color: 'var(--muted)', minWidth: 0 }} />
              </div>
            </div>

            {pErr && <div style={{ background: 'var(--bad-bg)', border: '1px solid var(--red)', borderRadius: 8, padding: '8px 12px', marginTop: 6, fontSize: 12, color: 'var(--red)' }}>{pErr}</div>}

            <div className="modal-btns" style={{ marginTop: 16 }}>
              <button className="btn" onClick={closePublish} disabled={pBusy}>Cancel</button>
              <button className="btn btn-primary" onClick={handlePublish} disabled={pBusy}>
                {pBusy ? 'Publishing…' : 'Publish to Explore'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Song modal — metadata only; add audio from Edit right after */}
      {creating && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && closeCreate()}>
          <div className="modal">
            <h3>New Song</h3>
            <div className="mfield"><label>Title</label><input value={cForm.title || ''} onChange={e => setCForm(f => ({ ...f, title: e.target.value }))} placeholder="Amazing Grace" autoFocus /></div>
            <div style={{ display: 'flex', gap: 10 }}>
              <div className="mfield" style={{ flex: 1 }}><label>Key</label><input value={cForm.key || ''} onChange={e => setCForm(f => ({ ...f, key: e.target.value }))} placeholder="C, Bb, G…" /></div>
              <div className="mfield" style={{ flex: 1 }}><label>BPM</label><input type="number" value={cForm.bpm || ''} onChange={e => setCForm(f => ({ ...f, bpm: e.target.value }))} placeholder="72" /></div>
            </div>
            {cErr && <div style={{ background: 'var(--bad-bg)', border: '1px solid var(--red)', borderRadius: 8, padding: '8px 12px', marginBottom: 4, fontSize: 12, color: 'var(--red)' }}>{cErr}</div>}
            <div className="modal-btns">
              <button className="btn" onClick={closeCreate} disabled={cBusy}>Cancel</button>
              <button className="btn btn-primary" onClick={handleCreate} disabled={cBusy}>{cBusy ? 'Creating…' : 'Create & Add Audio'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit modal — details + audio upload */}
      {editing && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && !eBusy && setEditing(null)}>
          <div className="modal" style={{ width: 520, maxWidth: '95vw', maxHeight: '90vh', overflowY: 'auto' }}>
            <h3>Edit Song</h3>
            <div className="mfield"><label>Title</label><input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} autoFocus /></div>
            <div style={{ display: 'flex', gap: 10 }}>
              <div className="mfield" style={{ flex: 1 }}><label>Key</label><input value={form.key} onChange={e => setForm(f => ({ ...f, key: e.target.value }))} /></div>
              <div className="mfield" style={{ flex: 1 }}><label>BPM</label><input type="number" value={form.bpm} onChange={e => setForm(f => ({ ...f, bpm: e.target.value }))} /></div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '14px 0 8px' }}>
              <IconUpload size={14} />
              <span style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.5px', color: 'var(--muted)' }}>Audio tracks</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 10, lineHeight: 1.5 }}>
              Optional — pick files for the tracks you have. Uploading to a track <b>replaces</b> its existing audio.
              Export every part from bar 1 so they line up.
            </div>

            <div className={`daw-drop${eDragOver === '*' ? ' over' : ''}`}
              onDragOver={e => { e.preventDefault(); if (!eBusy) setEDragOver('*') }}
              onDragLeave={() => setEDragOver(d => d === '*' ? null : d)}
              onDrop={e => { e.preventDefault(); setEDragOver(null); if (!eBusy) addManyFiles(e.dataTransfer.files) }}>
              <strong>Drop all the parts at once</strong>
              <span>Files are matched by name: "Sop 1", "Alto 2", "Tenor", "Full mix"… WAV, MP3, M4A or FLAC.</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <label className="btn" style={{ cursor: 'pointer' }}>Choose files
                  <input type="file" multiple hidden accept="audio/*,.wav,.mp3,.m4a,.flac,.aif,.aiff" disabled={eBusy}
                    onChange={e => { addManyFiles(e.target.files); e.target.value = '' }} />
                </label>
                <label className="btn" style={{ cursor: 'pointer' }}>Choose a folder
                  <input type="file" hidden webkitdirectory="" directory="" disabled={eBusy}
                    onChange={e => { addManyFiles(e.target.files); e.target.value = '' }} />
                </label>
              </div>
              {eMatch && (
                <span role="status" className="daw-drop-result">
                  {eMatch.count ? `Matched ${eMatch.count} part${eMatch.count > 1 ? 's' : ''}. Check them below, then Save.` : 'No audio files found there.'}
                  {eMatch.unused.length > 0 && ` Not used: ${eMatch.unused.join(', ')}. Drag any of them onto the right row.`}
                </span>
              )}
            </div>

            {UPLOAD_TRACKS.map(([trackKey, label]) => {
              const st = eStatus[trackKey]
              const failed = typeof st === 'string' && st.startsWith('error')
              const isDragOver = eDragOver === trackKey
              return (
                <div key={trackKey}
                  onDragOver={e => { e.preventDefault(); if (!eBusy) setEDragOver(trackKey) }}
                  onDragLeave={() => setEDragOver(d => d === trackKey ? null : d)}
                  onDrop={e => {
                    e.preventDefault(); setEDragOver(null)
                    if (eBusy) return
                    const file = e.dataTransfer.files?.[0]
                    if (looksLikeAudio(file)) {
                      setEFiles(f => ({ ...f, [trackKey]: file })); setEStatus(s => ({ ...s, [trackKey]: undefined }))
                    }
                  }}
                  style={{ borderRadius: 8, background: isDragOver ? 'var(--info-bg)' : 'var(--panel2)', border: `1px solid ${isDragOver ? 'var(--accent)' : failed ? 'var(--red)' : 'var(--border)'}`, marginBottom: 6, overflow: 'hidden', transition: 'background .1s, border-color .1s' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px' }}>
                    <div style={{ width: 110, fontSize: 12, fontWeight: 600, flexShrink: 0 }}>{label}</div>
                    <input
                      type="file" accept="audio/*,.wav,.mp3,.m4a,.flac,.aif,.aiff" disabled={eBusy}
                      onChange={e => { setEFiles(f => ({ ...f, [trackKey]: e.target.files?.[0] || null })); setEStatus(s => ({ ...s, [trackKey]: undefined })) }}
                      style={{ flex: 1, fontSize: 11, color: 'var(--muted)', minWidth: 0 }}
                    />
                    <div style={{ width: 18, flexShrink: 0, display: 'flex', justifyContent: 'center' }}>
                      {st === 'uploading' && <IconRefresh size={13} style={{ animation: 'spin 1s linear infinite' }} />}
                      {st === 'done' && <IconCheck size={13} style={{ color: 'var(--green)' }} />}
                      {failed && <IconAlert size={13} style={{ color: 'var(--red)' }} />}
                    </div>
                  </div>
                  {eFiles[trackKey] && !failed && st !== 'done' && (
                    <div style={{ fontSize: 11, color: 'var(--accent)', padding: '0 10px 8px 130px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {eFiles[trackKey].name} · {(eFiles[trackKey].size / 1048576).toFixed(1)} MB
                      <button type="button" className="daw-x" aria-label={`Remove ${eFiles[trackKey].name}`} disabled={eBusy}
                        onClick={() => setEFiles(f => ({ ...f, [trackKey]: null }))}>×</button>
                    </div>
                  )}
                  {failed && (
                    <div style={{ fontSize: 11, color: 'var(--red)', padding: '0 10px 8px 10px' }}>
                      {st.replace(/^error:\s*/, '')}
                    </div>
                  )}
                </div>
              )
            })}
            <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: -2, marginBottom: 8 }}>Tip: drag an audio file straight onto a row.</div>

            {eErr && <div style={{ background: 'var(--bad-bg)', border: '1px solid var(--red)', borderRadius: 8, padding: '8px 12px', margin: '10px 0 0', fontSize: 12, color: 'var(--red)' }}>{eErr}</div>}

            <div className="modal-btns" style={{ marginTop: 14 }}>
              <button className="btn" onClick={() => setEditing(null)} disabled={eBusy}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSaveEdit} disabled={eBusy}>{eBusy ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Open in MD / Choir mode picker */}
      {opener && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setOpener(null)}>
          <div className="modal" style={{ width: 380, maxWidth: '92vw' }}>
            <h3>Open "{opener.title}"</h3>
            <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 16px' }}>
              {getSetlists(opener.id)[0]
                ? `Opens via "${getSetlists(opener.id)[0].title}".`
                : "Not in a setlist yet — opens standalone (prev/next song browsing won't be available)."}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {isMD && (
                <button className="btn btn-primary" onClick={() => { setOpener(null); openInMode(opener, 'md') }} style={{ justifyContent: 'center' }}>
                  🎚️ Open in MD Mode
                </button>
              )}
              <button className="btn btn-teal" onClick={() => { setOpener(null); openInMode(opener, 'choir') }} style={{ justifyContent: 'center' }}>
                🎤 Open in Choir Mode
              </button>
            </div>
            <div className="modal-btns" style={{ marginTop: 16 }}>
              <button className="btn" onClick={() => setOpener(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={deleteConfirm}
        title="Delete this song?"
        message={deleteConfirmMessage(deleteConfirm)}
        confirmLabel="Delete Permanently"
        danger
        onCancel={() => setDeleteConfirm(null)}
        onConfirm={() => { const song = deleteConfirm; setDeleteConfirm(null); doDelete(song) }}
      />
    </div>
  )
}
