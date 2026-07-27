import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore'
import { playAllTracks, stopAllAudio, pauseAudio, resumeAudio, toggleLoopAudio, setReverbLive, setPitchLive, ensureSongLoaded, resetAudioEngine } from '../audio/engine'
import Timeline from './Timeline'
import TrackRow from './TrackRow'
import EditWindow from './EditWindow'

const TRACK_GROUPS = [
  { label: 'Song Track', color: 'var(--song)', keys: ['song'] },
  { label: 'Soprano', color: 'var(--soprano)', keys: ['soprano_l', 'soprano_r'] },
  { label: 'Alto', color: 'var(--alto)', keys: ['alto_l', 'alto_r'] },
  { label: 'Tenor', color: 'var(--tenor)', keys: ['tenor_l', 'tenor_r'] },
]

export default function MDMode() {
  const {
    teamMember, isPlaying, isPaused, isLooping,
    pitchShift, globalReverb,
    setPlaying, setPaused, setPitch, setReverb,
    setPage, currentSetlistId, currentSongId, db,
    getSongAudio, resetTransportForNewSong,
  } = useStore()

  const isMD = teamMember?.role === 'md'
  const isAMD = teamMember?.role === 'amd'
  const sl = db.setlists.find(s => s.id === currentSetlistId)
  const song = sl?.songs.find(s => s.id === currentSongId)
  const songAudio = getSongAudio(currentSongId)
  const tracks = songAudio.tracks
  const prevSongRef = useRef(null)
  const [view, setView] = useState('editor') // 'editor' (default) | 'classic'

  useEffect(() => {
    if (!currentSongId) return
    if (prevSongRef.current !== currentSongId) {
      stopAllAudio()
      resetTransportForNewSong()
      prevSongRef.current = currentSongId
      ensureSongLoaded(currentSongId)
    }
  }, [currentSongId])

  async function handlePlay() { setPlaying(true); setPaused(false); await playAllTracks(currentSongId) }
  function handlePause() { setPaused(true); pauseAudio() }
  function handleResume() { setPaused(false); resumeAudio() }
  function handleStop() { setPlaying(false); setPaused(false); stopAllAudio() }
  function handlePitch(e) { const v = parseInt(e.target.value); setPitch(v); setPitchLive(v) }
  function handleReverb(e) { const v = parseFloat(e.target.value); setReverb(v); setReverbLive(v) }
  function handleEmergencyReset() { resetAudioEngine(); alert('Audio engine reset. Press Play again if needed.') }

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
        onClose={() => setView('classic')}
      />
    )
  }

  // ── CLASSIC VIEW (toggleable preview of the compact mixer) ──
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => setPage('detail', currentSetlistId)}>← Back</button>
        {song && <>
          <span style={{ fontSize: 14, fontWeight: 700 }}>{song.title}</span>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>Key of {song.key} · {song.bpm} BPM</span>
        </>}
        <button className="btn btn-primary" style={{ marginLeft: isAMD ? 0 : 'auto' }} onClick={() => setView('editor')}>🎛 Multi-Track Editor</button>
        {isAMD && <span className="lock-hint">🎤 Asst. MD — vocal tracks only</span>}
      </div>

      <div className="transport">
        {!isPlaying
          ? <button className="btn bplay" onClick={handlePlay}>▶ Play all</button>
          : isPaused
            ? <button className="btn bplay" onClick={handleResume}>▶ Resume</button>
            : <button className="btn bpause" onClick={handlePause}>⏸ Pause</button>}
        {isPlaying && <button className="btn bstop" onClick={handleStop}>■ Stop</button>}
        <button className={`btn${isLooping ? ' bloop' : ''}`} onClick={() => toggleLoopAudio(currentSongId)}>
          ↩ Loop {isLooping ? 'ON' : 'OFF'}
        </button>
        <button className="btn" title="If audio freezes, click to reset" onClick={handleEmergencyReset} style={{ fontSize: 10, opacity: 0.6 }}>⚠ Reset Audio</button>
        <div className="pitch-ctrl">
          <label>Song Pitch</label>
          <input type="range" min="-6" max="6" step="1" value={pitchShift} onChange={handlePitch} />
          <span className="pitch-val">{pitchShift > 0 ? '+' : ''}{pitchShift}st</span>
        </div>
        <span style={{ fontSize: 10, color: 'var(--muted)', marginLeft: 'auto' }}>⎵ Spacebar = Play/Pause</span>
      </div>

      <div style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px', marginBottom: 14 }}>
        <Timeline songId={currentSongId} />
      </div>

      <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 14 }}>
        ●ARM a track before recording, then use ⏺ in the Multi-Track Editor. Recording a new take replaces any take in the same time range — non-overlapping takes elsewhere on the track are kept. Double-click a track to open the editor.
      </div>

      <div className="reverb-bar">
        <label>🎚 Vocal Reverb</label>
        <input type="range" min="0" max="1" step="0.01" value={globalReverb} onChange={handleReverb} />
        <span className="reverb-pct">{Math.round(globalReverb * 100)}%</span>
      </div>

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

      {TRACK_GROUPS.map(group => (
        <div key={group.label}>
          <div className="glabel">
            <div className="gdot" style={{ background: group.color }} />
            {group.label}
            {!isMD && group.label === 'Song Track' && <span style={{ fontSize: 9, color: 'var(--muted)', marginLeft: 2 }}>🔒 MD managed</span>}
            {group.keys.length === 2 && <span style={{ color: group.color, fontSize: 9, marginLeft: 2 }}>L + R</span>}
          </div>
          {group.keys.map(key => (
            <TrackRow
              key={key}
              songId={currentSongId}
              trackKey={key}
              canUpload={isMD || (isAMD && key !== 'song')}
              canRecord={isMD || (isAMD && key !== 'song')}
              onOpenEditor={() => setView('editor')}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
