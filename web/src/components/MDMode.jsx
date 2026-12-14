import ChoirNotesPanel from './ChoirNotesPanel'
import { canRecordHere } from '../lib/native'
import HarmonyPanel from './HarmonyPanel'
import ChartPanel from './ChartPanel'
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore'
import { playAllTracks, stopAllAudio, pauseAudio, resumeAudio, toggleLoopAudio, setReverbLive, setPitchLive, ensureSongLoaded, refreshSongFromCloud, resetAudioEngine, saveSongToCloud, doSeek } from '../audio/engine'
import Timeline from './Timeline'
import TrackRow from './TrackRow'
import EditWindow from './EditWindow'
import SongTabs from './SongTabs'
import MoreMenu from './MoreMenu'

// Phones and tablets: no spacebar, no double-click — word the hints for fingers
const TOUCH = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches
// Phone-width screens get the tabbed Classic view; wider screens keep the long page.
const PHONE_Q = '(max-width: 700px)'
function usePhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE_Q).matches)
  useEffect(() => {
    const mq = window.matchMedia?.(PHONE_Q)
    if (!mq) return
    const on = () => setPhone(mq.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  return phone
}
import {
  IconPlay, IconPause, IconStop, IconLoop, IconSliders, IconAlert, IconMic,
  IconLock, IconCloudUp, IconRefresh, IconChevronLeft,
} from './Icons'

const TRACK_GROUPS = [
  { label: 'Song Track', color: 'var(--song)', keys: ['song'] },
  { label: 'Soprano', color: 'var(--soprano)', keys: ['soprano_l', 'soprano_r'] },
  { label: 'Alto', color: 'var(--alto)', keys: ['alto_l', 'alto_r'] },
  { label: 'Tenor', color: 'var(--tenor)', keys: ['tenor_l', 'tenor_r'] },
  { label: 'Bass', color: 'var(--bass)', keys: ['bass_l', 'bass_r'] },
  // Split stems; a group only shows for songs that have audio in it.
  { label: 'Instrumental', color: '#5E6863', keys: ['instrumental'], stem: true },
  { label: 'Lead vocal', color: '#C2410C', keys: ['lead_vocal'], stem: true },
  { label: 'Backing vocals', color: '#2563A8', keys: ['backing_vocals'], stem: true },
]

export default function MDMode() {
  const {
    teamMember, isPlaying, isPaused, isLooping,
    pitchShift, globalReverb, worshipSchemaMissing,
    setPlaying, setPaused, setPitch, setReverb,
    setPage, currentSetlistId, currentSongId, songReturnTo, db,
    getSongAudio, resetTransportForNewSong,
    unsavedBySong, syncingBySong,
    playheadPos, songDuration,
  } = useStore()

  function goBack() {
    if (songReturnTo === 'library') setPage('library')
    else if (songReturnTo === 'explore') setPage('explore')
    else setPage('detail', currentSetlistId)
  }

  const isUnsaved = !!unsavedBySong[currentSongId]
  const isSyncing = !!syncingBySong[currentSongId]

  const isMD = teamMember?.role === 'md'
  const isAMD = teamMember?.role === 'amd'
  const sl = currentSetlistId ? db.setlists.find(s => s.id === currentSetlistId) : null
  // Opened straight from the Library (no setlist) — fall back to the library
  // listing for the song's title/key/bpm.
  const song = sl ? sl.songs.find(s => s.id === currentSongId) : (db.library || []).find(s => s.id === currentSongId)
  const songAudio = getSongAudio(currentSongId)
  const tracks = songAudio.tracks
  const prevSongRef = useRef(null)
  const playFromRef = useRef(0)
  const [view, setView] = useState('editor') // 'editor' (default) | 'classic'
  const phone = usePhone()
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updateMsg, setUpdateMsg] = useState('')

  useEffect(() => {
    if (!currentSongId) return
    if (prevSongRef.current !== currentSongId) {
      stopAllAudio()
      resetTransportForNewSong()
      prevSongRef.current = currentSongId
      // Local-first, and stays that way — no automatic cloud round-trip on
      // every open (that was making an already-cached song look like it was
      // re-downloading each time). Use "Check for updates" instead.
      ensureSongLoaded(currentSongId).catch(() => {})
    }
  }, [currentSongId])

  async function handlePlay() {
    playFromRef.current = playheadPos * (songDuration || 60)
    setPlaying(true); setPaused(false)
    await playAllTracks(currentSongId)
  }
  function handlePause() { setPaused(true); pauseAudio() }
  function handleResume() { setPaused(false); resumeAudio() }
  function handleStop() {
    setPlaying(false); setPaused(false); stopAllAudio()
    doSeek(currentSongId, playFromRef.current)
  }
  function handlePitch(e) { const v = parseInt(e.target.value); setPitch(v); setPitchLive(v) }
  function handleReverb(e) { const v = parseFloat(e.target.value); setReverb(v); setReverbLive(v) }
  function handleEmergencyReset() { resetAudioEngine(); alert('Audio engine reset. Press Play again if needed.') }
  async function handleCheckUpdate() {
    setCheckingUpdate(true); setUpdateMsg('')
    const res = await refreshSongFromCloud(currentSongId)
    setCheckingUpdate(false)
    setUpdateMsg(res?.error ? "Couldn't check — try again" : res?.changed ? 'Updated!' : 'Already up to date')
    setTimeout(() => setUpdateMsg(''), 3000)
  }

  // Spacebar handled in classic view only (editor has its own handler)
  useEffect(() => {
    if (view !== 'classic') return
    function onKeyDown(e) {
      if (e.code !== 'Space') return
      const tag = document.activeElement?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      e.preventDefault()
      if (!isPlaying) handlePlay()
      else if (isPaused) handleResume()
      else handlePause()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isPlaying, isPaused, currentSongId, view])

  // ── DEFAULT VIEW: full multi-track editor ──
  if (view === 'editor') {
    return (
      <EditWindow
        songId={currentSongId}
        bpm={song?.bpm ? Number(song.bpm) : null}
        songTitle={song?.title}
        onClose={() => setView('classic')}
        onBack={goBack}
        backLabel={songReturnTo === 'library' ? 'Library' : songReturnTo === 'explore' ? 'Explore' : 'Setlist'}
        onCheckUpdate={handleCheckUpdate}
        checkingUpdate={checkingUpdate}
        updateMsg={updateMsg}
      />
    )
  }

  // Shared pieces of the Classic view
  const helpText = (
    canRecordHere
          ? <>ARM a track before recording, then press Record in the Multi-Track Editor. A new take replaces any take in the same time range — non-overlapping takes elsewhere on the track are kept. {TOUCH ? 'Tap Multi-Track Editor to move, trim or split takes.' : 'Double-click a track to open the editor.'}</>
          : <>Drop a recorded part on its track, or {TOUCH ? 'tap' : 'click'} the track to choose a file (WAV, MP3, M4A, FLAC, AIFF or OGG). Export it from the very start of the song so it lines up, then fine-tune its position in the Multi-Track Editor{TOUCH ? '' : ' (double-click a track)'}. To record, use the HarmonieMD app on Windows, Mac, iPhone, iPad or Android: a browser can't keep what you hear and what the mic captures in time.</>
  )
  const reverbBar = (
      <div className="reverb-bar">
        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}><IconSliders size={12} /> Vocal Reverb</label>
        <input type="range" min="0" max="1" step="0.01" value={globalReverb} onChange={handleReverb} />
        <span className="reverb-pct">{Math.round(globalReverb * 100)}%</span>
      </div>
  )
  const trackList = (
    <>
      {isMD && (
        <>
          <div className="glabel"><div className="gdot" style={{ background: 'var(--song)' }} />Song Track</div>
          <div className="yt-row">
            <span style={{ color: 'var(--red)', fontSize: 16 }}>▶</span>
            <input className="yt-input" placeholder="Paste YouTube URL (optional)…"
              value={tracks.song?.ytUrl || ''}
              onChange={e => useStore.getState().updateSongTrack(currentSongId, 'song', { ytUrl: e.target.value })} />
          </div>
        </>
      )}

      {TRACK_GROUPS.filter(g => !g.stem || g.keys.some(k => tracks[k]?.hasAudio)).map(group => (
        <div key={group.label}>
          <div className="glabel">
            <div className="gdot" style={{ background: group.color }} />
            {group.label}
            {!isMD && group.label === 'Song Track' && <span style={{ fontSize: 9, color: 'var(--muted)', marginLeft: 2, display: 'flex', alignItems: 'center', gap: 3 }}><IconLock size={9} /> MD managed</span>}
            {group.keys.length === 2 && <span style={{ color: group.color, fontSize: 9, marginLeft: 2 }}>L + R</span>}
          </div>
          {group.keys.map(key => (
            <TrackRow
              key={key}
              songId={currentSongId}
              trackKey={key}
              canUpload={isMD || (isAMD && key !== 'song')}
              canRecord={canRecordHere && (isMD || (isAMD && key !== 'song'))}
              onOpenEditor={() => setView('editor')}
            />
          ))}
        </div>
      ))}
    </>
  )
  const backText = songReturnTo === 'library' ? 'Library' : songReturnTo === 'explore' ? 'Explore' : 'Back'
  const saveBtn = (isUnsaved || isSyncing) && (
    <button className="btn btn-primary" disabled={isSyncing} onClick={async () => {
        const r = await saveSongToCloud(currentSongId)
        if (r?.failed) alert(`${r.failed} part${r.failed > 1 ? 's' : ''} didn't upload${r.error ? `: ${r.error}` : ''}. Nothing was removed; press Save to try again.`)
      }} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
      {isSyncing ? <><IconRefresh size={12} style={{ animation: 'spin 1s linear infinite' }} /> Saving…</> : <><IconCloudUp size={12} /> Save to team</>}
    </button>
  )
  const playBtn = !isPlaying
    ? <button className="btn bplay" onClick={handlePlay} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><IconPlay size={13} /> Play all</button>
    : isPaused
      ? <button className="btn bplay" onClick={handleResume} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><IconPlay size={13} /> Resume</button>
      : <button className="btn bpause" onClick={handlePause} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><IconPause size={13} /> Pause</button>

  // ── CLASSIC VIEW on a phone: compact header, one row of controls, tabs ──
  if (phone) {
    return (
      <div className="theme-dark studio-surface mdc">
        <div className="mdc-head">
          <button className="btn web-back" onClick={goBack} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><IconChevronLeft size={13} /> {backText}</button>
          {song && <div className="mdc-title"><b>{song.title}</b><span>Key of {song.key} · {song.bpm} BPM</span></div>}
          <MoreMenu title={song?.title || 'Song'} label="More song options" items={[
            { label: checkingUpdate ? 'Checking for updates…' : 'Check for updates', onClick: () => { if (!checkingUpdate) handleCheckUpdate() } },
            { label: 'Reset audio (if playback freezes)', onClick: handleEmergencyReset },
          ]} />
        </div>
        {isAMD && <div className="lock-hint mdc-amd"><IconMic size={12} /> Asst. MD — vocal tracks only</div>}
        <div className="mdc-actions">
          <button className="btn btn-primary" onClick={() => setView('editor')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, flex: 1 }}><IconSliders size={13} /> Multi-Track Editor</button>
          {saveBtn}
        </div>

        <div className="transport mdc-transport">
          {playBtn}
          {isPlaying && <button className="btn bstop" onClick={handleStop} aria-label="Stop" style={{ display: 'flex', alignItems: 'center', gap: 6 }}><IconStop size={12} /></button>}
          <button className={`btn${isLooping ? ' bloop' : ''}`} onClick={() => toggleLoopAudio(currentSongId)} aria-pressed={isLooping} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <IconLoop size={12} /> Loop
          </button>
          <div className="pitch-ctrl">
            <label>Pitch</label>
            <input type="range" min="-6" max="6" step="1" value={pitchShift} onChange={handlePitch} aria-label="Song pitch" />
            <span className="pitch-val">{pitchShift > 0 ? '+' : ''}{pitchShift}st</span>
          </div>
        </div>
        {updateMsg && <div className="mdc-msg">{updateMsg}</div>}

        <div className="mdc-timeline">
          <Timeline songId={currentSongId} />
        </div>

        <SongTabs remember={false} tabs={[
          { key: 'tracks', label: 'Tracks', node: <div className="mdc-tracks">{trackList}<details className="mdc-help"><summary>How adding parts works</summary><p>{helpText}</p></details></div> },
          song && { key: 'harmony', label: 'Harmony', node: <HarmonyPanel song={song} embedded /> },
          song && !worshipSchemaMissing && { key: 'chords', label: 'Chords', node: <ChartPanel song={song} isMD={isMD} embedded /> },
          song && { key: 'notes', label: 'Choir notes', node: <ChoirNotesPanel song={song} isMD={isMD} embedded /> },
          { key: 'reverb', label: 'Reverb', node: reverbBar },
        ].filter(Boolean)} />
      </div>
    )
  }

  // ── CLASSIC VIEW (toggleable preview of the compact mixer) ──
  return (
    <div className="theme-dark studio-surface">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <button className="btn web-back" onClick={goBack} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><IconChevronLeft size={13} /> {backText}</button>
        {song && <>
          <span style={{ fontSize: 14, fontWeight: 700 }}>{song.title}</span>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>Key of {song.key} · {song.bpm} BPM</span>
        </>}
        <button className="btn btn-primary" style={{ marginLeft: isAMD ? 0 : 'auto', display: 'flex', alignItems: 'center', gap: 6 }} onClick={() => setView('editor')}><IconSliders size={13} /> Multi-Track Editor</button>
        {saveBtn}
        {isAMD && <span className="lock-hint" style={{ display: 'flex', alignItems: 'center', gap: 5 }}><IconMic size={12} /> Asst. MD — vocal tracks only</span>}
      </div>

      <div className="transport">
        {playBtn}
        {isPlaying && <button className="btn bstop" onClick={handleStop} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><IconStop size={12} /> Stop</button>}
        <button className={`btn${isLooping ? ' bloop' : ''}`} onClick={() => toggleLoopAudio(currentSongId)} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <IconLoop size={12} /> Loop {isLooping ? 'ON' : 'OFF'}
        </button>
        <button className="btn" title="If audio freezes, click to reset" onClick={handleEmergencyReset} style={{ fontSize: 10, opacity: 0.6, display: 'flex', alignItems: 'center', gap: 5 }}><IconAlert size={11} /> Reset Audio</button>
        <button className="btn" onClick={handleCheckUpdate} disabled={checkingUpdate} title="Check the cloud for changes made elsewhere"
          style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }}>
          <IconRefresh size={11} style={checkingUpdate ? { animation: 'spin 1s linear infinite' } : undefined} /> {checkingUpdate ? 'Checking…' : 'Check for updates'}
        </button>
        {updateMsg && <span style={{ fontSize: 11, color: 'var(--accent2)' }}>{updateMsg}</span>}
        <div className="pitch-ctrl">
          <label>Song Pitch</label>
          <input type="range" min="-6" max="6" step="1" value={pitchShift} onChange={handlePitch} />
          <span className="pitch-val">{pitchShift > 0 ? '+' : ''}{pitchShift}st</span>
        </div>
        {!TOUCH && <span style={{ fontSize: 10, color: 'var(--muted)', marginLeft: 'auto' }}>⎵ Spacebar = Play/Pause</span>}
      </div>

      <div style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px', marginBottom: 14 }}>
        <Timeline songId={currentSongId} />
      </div>

      <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 14 }}>
        {helpText}
      </div>

      {song && <HarmonyPanel song={song} />}
      {song && !worshipSchemaMissing && <ChartPanel song={song} isMD={isMD} />}
      {song && <ChoirNotesPanel song={song} isMD={isMD} />}

      {reverbBar}

      {trackList}
    </div>
  )
}
