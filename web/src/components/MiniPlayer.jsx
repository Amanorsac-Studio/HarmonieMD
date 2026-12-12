import { useStore } from '../store/useStore'
import { pauseAudio, resumeAudio, stopAllAudio } from '../audio/engine'
import { IconPlay, IconPause, IconStop, IconExternal } from './Icons'

export default function MiniPlayer() {
  const {
    isPlaying, isPaused, playheadPos, songDuration,
    currentSetlistId, currentSongId,
    db, setPage, setPlaying, setPaused,
  } = useStore()

  const sl = db.setlists.find(s => s.id === currentSetlistId)
  const song = sl?.songs.find(s => s.id === currentSongId)

  // Don't render if not playing or no song
  if (!isPlaying || !song) return null

  function fmt(secs) {
    const m = Math.floor(secs / 60), s = Math.floor(secs % 60)
    return `${m}:${String(s).padStart(2, '0')}`
  }

  const elapsed = playheadPos * (songDuration || 0)
  const total = songDuration || 0
  const pct = Math.min(100, Math.round(playheadPos * 100))

  function handlePause() { setPaused(true); pauseAudio() }
  function handleResume() { setPaused(false); resumeAudio() }
  function handleStop() { setPlaying(false); setPaused(false); stopAllAudio() }
  function handleGoToSong() { setPage('song', currentSetlistId, currentSongId) }

  return (
    <div className="mini-player" style={{
      position: 'fixed',
      bottom: 0, left: 0, right: 0,
      zIndex: 999,
      background: 'var(--surface)',
      borderTop: '1px solid var(--border)',
      padding: '0 20px',
      height: 64,
      display: 'flex',
      alignItems: 'center',
      gap: 16,
      boxShadow: 'var(--shadow-lg)',
    }}>
      {/* Playing indicator dot */}
      <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--green)', flexShrink: 0, animation: isPaused ? 'none' : 'pulse 1.5s infinite' }} />

      {/* Song info — click to go back to song */}
      <div style={{ minWidth: 0, cursor: 'pointer', flexShrink: 0, maxWidth: 200 }} onClick={handleGoToSong}>
        <div style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--text)' }}>
          {song.title}
        </div>
        <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 1 }}>
          Key of {song.key} · {sl?.title}
        </div>
      </div>

      {/* Progress bar — center */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <span style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--muted)', flexShrink: 0 }}>{fmt(elapsed)}</span>
        <div style={{ flex: 1, height: 4, background: 'var(--border)', borderRadius: 2, overflow: 'hidden', cursor: 'pointer' }}>
          <div style={{
            width: `${pct}%`,
            height: '100%',
            background: 'linear-gradient(90deg, var(--accent), var(--accent2))',
            borderRadius: 2,
            transition: 'width 0.1s linear',
          }} />
        </div>
        <span style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--muted)', flexShrink: 0 }}>{fmt(total)}</span>
      </div>

      {/* Controls */}
      <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'center' }}>
        {isPaused
          ? <button className="btn bplay" onClick={handleResume} style={{ padding: '5px 12px', fontSize: 11 }} title="Resume"><IconPlay size={12} /></button>
          : <button className="btn bpause" onClick={handlePause} style={{ padding: '5px 12px', fontSize: 11 }} title="Pause"><IconPause size={12} /></button>}
        <button className="btn bstop" onClick={handleStop} style={{ padding: '5px 10px', fontSize: 11 }} title="Stop"><IconStop size={11} /></button>
        <button className="btn" onClick={handleGoToSong} style={{ padding: '5px 10px', fontSize: 11, color: 'var(--accent)' }} title="Open song"><IconExternal size={12} /></button>
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }
      `}</style>
    </div>
  )
}
