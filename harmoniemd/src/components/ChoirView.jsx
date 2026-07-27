import { useEffect, useRef } from 'react'
import { useStore } from '../store/useStore'
import { playAllTracks, stopAllAudio, pauseAudio, resumeAudio, toggleLoopAudio, ensureSongLoaded } from '../audio/engine'
import Timeline from './Timeline'
import FaderCard from './FaderCard'

const CHOIR_KEYS = ['song', 'soprano', 'alto', 'tenor']

export default function ChoirView() {
  const {
    teamMember, db, isPlaying, isPaused, isLooping,
    setPlaying, setPaused, setPage,
    currentSetlistId, currentSongId,
    practicedSongs, markPracticed,
    resetTransportForNewSong,
  } = useStore()

  const isMD = teamMember?.role === 'md'
  const isAMD = teamMember?.role === 'amd'
  const canUpload = isMD || isAMD
  const sl = db.setlists.find(s => s.id === currentSetlistId)
  const songs = sl?.songs || []
  const songIdx = songs.findIndex(s => s.id === currentSongId)
  const song = songs[songIdx]
  const isPracticed = song && practicedSongs[currentSongId]
  const prevSongRef = useRef(null)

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
  function navSong(id) { prevSongRef.current = null; setPage('song', currentSetlistId, id) }

  return (
    <div>
      <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12, padding: '14px 16px', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => setPage('detail', currentSetlistId)} style={{ flexShrink: 0 }}>← Setlist</button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{song?.title || 'No song'}</div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {song && <><span>Key of {song.key}</span><span>{song.bpm} BPM</span></>}
              <span style={{ color: 'var(--accent2)' }}>{songIdx + 1} of {songs.length}</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button className="btn" disabled={songIdx <= 0} onClick={() => navSong(songs[songIdx - 1].id)} style={{ padding: '6px 10px' }}>◀</button>
            <button className="btn" disabled={songIdx >= songs.length - 1} onClick={() => navSong(songs[songIdx + 1].id)} style={{ padding: '6px 10px' }}>▶</button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          {songs.map((s, i) => (
            <button key={s.id} onClick={() => navSong(s.id)}
              style={{ padding: '4px 10px', borderRadius: 20, border: `1px solid ${s.id === currentSongId ? 'var(--accent)' : 'var(--border)'}`, background: s.id === currentSongId ? 'var(--accent)' : 'transparent', color: s.id === currentSongId ? '#fff' : 'var(--muted)', fontSize: 11, cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: 'inherit' }}>
              {i + 1}. {s.title}
            </button>
          ))}
        </div>
      </div>

      <div style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 12, padding: '14px 16px', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {!isPlaying
            ? <button className="btn bplay" onClick={handlePlay} style={{ padding: '7px 18px', fontSize: 13 }}>▶ Play</button>
            : isPaused
              ? <button className="btn bplay" onClick={handleResume} style={{ padding: '7px 18px', fontSize: 13 }}>▶ Resume</button>
              : <button className="btn bpause" onClick={handlePause} style={{ padding: '7px 18px', fontSize: 13 }}>⏸ Pause</button>}
          {isPlaying && <button className="btn bstop" onClick={handleStop}>■ Stop</button>}
          <button className={`btn${isLooping ? ' bloop' : ''}`} onClick={() => toggleLoopAudio(currentSongId)}>↩ Loop {isLooping ? 'ON' : 'OFF'}</button>
        </div>
        <div style={{ marginTop: 12 }}><Timeline songId={currentSongId} /></div>
      </div>

      {!isMD && (
        <div style={{ background: isPracticed ? '#064e3b' : 'var(--panel)', border: `1px solid ${isPracticed ? 'var(--green)' : 'var(--border)'}`, borderRadius: 10, padding: '12px 16px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ fontSize: 20 }}>{isPracticed ? '✅' : '🎵'}</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: isPracticed ? 'var(--green)' : 'var(--text)' }}>{isPracticed ? 'Marked as practiced' : 'Done practicing?'}</div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{isPracticed ? 'Your MD can see this' : 'Let your MD know you worked on it'}</div>
          </div>
          {!isPracticed && <button className="btn btn-teal" onClick={() => markPracticed(currentSongId)}>✓ Mark Practiced</button>}
        </div>
      )}

      <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.6px', color: 'var(--muted)', marginBottom: 10 }}>Mixer</div>
      <div className="choir-grid">
        {CHOIR_KEYS.map(k => <FaderCard key={k} songId={currentSongId} choirKey={k} canUpload={canUpload} />)}
      </div>
    </div>
  )
}
