import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore'
import { playAllTracks, stopAllAudio, pauseAudio, resumeAudio, toggleLoopAudio, ensureSongLoaded } from '../audio/engine'
import Timeline from './Timeline'
import FaderCard from './FaderCard'
import {
  IconPlay, IconPause, IconStop, IconLoop, IconChevronLeft, IconMusic,
  IconStar, IconUsers, IconRefresh,
} from './Icons'

const CHOIR_KEYS = ['song', 'soprano', 'alto', 'tenor', 'bass']

function StarRating({ value, count, mine, onRate, disabled }) {
  const [hover, setHover] = useState(0)
  const display = hover || mine || 0
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <div style={{ display: 'flex', gap: 2 }} onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map(n => (
          <span
            key={n}
            onMouseEnter={() => !disabled && setHover(n)}
            onClick={() => !disabled && onRate(n)}
            style={{ cursor: disabled ? 'default' : 'pointer', color: n <= (mine ? display : Math.round(value)) ? '#fbbf24' : 'var(--border)', display: 'flex' }}
          >
            <IconStar size={16} filled={n <= (mine ? display : Math.round(value))} />
          </span>
        ))}
      </div>
      <span style={{ fontSize: 11, color: 'var(--muted)' }}>
        {value > 0 ? `${value.toFixed(1)} (${count} rating${count !== 1 ? 's' : ''})` : 'No ratings yet'}
      </span>
    </div>
  )
}

// Standalone player for a public Explore song — no setlist, no MD mode, no
// upload. Works for guests (browsing, no account) and signed-in users
// (browsing + rating). Reuses the same mixer/timeline as Choir Mode.
export default function ExplorePlayer() {
  const {
    authUser, explorerSongs, explorerSongId, myRatings, rateSong, setPage,
    isPlaying, isPaused, isLooping, setPlaying, setPaused,
    getSongAudio, resetTransportForNewSong,
  } = useStore()

  const song = explorerSongs.find(s => s.id === explorerSongId)
  const songAudio = getSongAudio(explorerSongId)
  const isLoadingAudio = songAudio.loading
  const prevSongRef = useRef(null)
  const [rateErr, setRateErr] = useState('')

  useEffect(() => {
    if (!explorerSongId) return
    if (prevSongRef.current !== explorerSongId) {
      stopAllAudio()
      resetTransportForNewSong()
      prevSongRef.current = explorerSongId
      ensureSongLoaded(explorerSongId).catch(() => {})
    }
  }, [explorerSongId])

  useEffect(() => () => stopAllAudio(), [])

  async function handlePlay() { setPlaying(true); setPaused(false); await playAllTracks(explorerSongId) }
  function handlePause() { setPaused(true); pauseAudio() }
  function handleResume() { setPaused(false); resumeAudio() }
  function handleStop() { setPlaying(false); setPaused(false); stopAllAudio() }

  async function handleRate(n) {
    setRateErr('')
    const res = await rateSong(explorerSongId, n)
    if (res?.error) setRateErr(res.error)
  }

  if (!song) {
    return (
      <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)' }}>
        <p>Song not found.</p>
        <button className="btn" style={{ marginTop: 12 }} onClick={() => setPage('explore')}>← Back to Explore</button>
      </div>
    )
  }

  return (
    <div>
      <button className="btn web-back" onClick={() => { stopAllAudio(); setPage('explore') }} style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
        <IconChevronLeft size={13} /> Back to Explore
      </button>

      <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12, padding: '16px', marginBottom: 12, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ width: 84, height: 84, borderRadius: 10, overflow: 'hidden', flexShrink: 0, background: 'var(--panel2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {song.coverImageUrl
            ? <img src={song.coverImageUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : <IconMusic size={28} style={{ color: 'var(--muted)' }} />}
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: 19 }}>{song.title}</h1>
            <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 9px', borderRadius: 20, background: 'var(--panel2)', color: 'var(--accent2)' }}>{song.category}</span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <span>Key of {song.key || '?'}</span>
            <span>{song.bpm || '—'} BPM</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><IconUsers size={11} /> {song.teamName}</span>
            {song.creatorName && <span>by {song.creatorName}</span>}
          </div>
          <div style={{ marginTop: 10 }}>
            <StarRating
              value={song.avgRating} count={song.ratingCount}
              mine={myRatings[song.id]} onRate={handleRate}
              disabled={!authUser}
            />
            {!authUser && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>Sign in to rate this song.</div>}
            {rateErr && <div style={{ fontSize: 11, color: 'var(--red)', marginTop: 4 }}>{rateErr}</div>}
          </div>
        </div>
      </div>

      <div style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 12, padding: '14px 16px', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {!isPlaying
            ? <button className="btn bplay" onClick={handlePlay} disabled={isLoadingAudio} style={{ padding: '7px 18px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}><IconPlay size={13} /> Play</button>
            : isPaused
              ? <button className="btn bplay" onClick={handleResume} style={{ padding: '7px 18px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}><IconPlay size={13} /> Resume</button>
              : <button className="btn bpause" onClick={handlePause} style={{ padding: '7px 18px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}><IconPause size={13} /> Pause</button>}
          {isPlaying && <button className="btn bstop" onClick={handleStop} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><IconStop size={12} /> Stop</button>}
          <button className={`btn${isLooping ? ' bloop' : ''}`} onClick={() => toggleLoopAudio(explorerSongId)} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><IconLoop size={12} /> Loop {isLooping ? 'ON' : 'OFF'}</button>
          {isLoadingAudio && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--accent2)' }}>
              <IconRefresh size={12} style={{ animation: 'spin 1s linear infinite' }} /> Loading…
            </span>
          )}
        </div>
        <div style={{ marginTop: 12 }}><Timeline songId={explorerSongId} /></div>
      </div>

      <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.6px', color: 'var(--muted)', marginBottom: 10 }}>Mixer</div>
      <div className="choir-grid">
        {CHOIR_KEYS.map(k => <FaderCard key={k} songId={explorerSongId} choirKey={k} />)}
      </div>
    </div>
  )
}
