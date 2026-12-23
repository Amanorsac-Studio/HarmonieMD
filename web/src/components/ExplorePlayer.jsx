import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore'
import { playAllTracks, stopAllAudio, pauseAudio, resumeAudio, toggleLoopAudio, ensureSongLoaded } from '../audio/engine'
import Timeline from './Timeline'
import Mixer from './Mixer'
import SongCover from './SongCover'
import SongSafety from './SongSafety'
import { pushRecent } from '../lib/recent'
import {
  IconPlay, IconPause, IconStop, IconLoop, IconChevronLeft,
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

  useEffect(() => {
    if (song) pushRecent({ id: song.id, kind: 'explore', title: song.title, key: song.key, bpm: song.bpm, coverImageUrl: song.coverImageUrl })
  }, [song?.id])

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
    <div className="sv">
      <div className="sv-head">
        <button className="btn web-back" onClick={() => { stopAllAudio(); setPage('explore') }} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <IconChevronLeft size={13} /> Back to Explore
        </button>
        <div className="sv-id">
          <SongCover song={song} size={72} radius={14} />
          <div className="sv-id-text">
            <h1 className="sv-title">{song.title}</h1>
            <div className="sv-meta">
              <span>Key of {song.key || '?'}</span><span aria-hidden="true">·</span><span>{song.bpm || '—'} BPM</span>
            </div>
            <div className="sv-meta" style={{ alignItems: 'center' }}>
              {song.category && <span className="sv-cat">{song.category}</span>}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><IconUsers size={12} /> {song.teamName}</span>
              {song.creatorName && <span>by {song.creatorName}</span>}
            </div>
          </div>
          <SongSafety song={song} />
        </div>
        <div className="sv-rate">
          <StarRating
            value={song.avgRating} count={song.ratingCount}
            mine={myRatings[song.id]} onRate={handleRate}
            disabled={!authUser}
          />
          {!authUser && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>Sign in to rate this song.</div>}
          {rateErr && <div style={{ fontSize: 11, color: 'var(--red)', marginTop: 4 }}>{rateErr}</div>}
        </div>
      </div>

      <div className="sv-card">
        <div className="sv-transport">
          {!isPlaying
            ? <button className="btn bplay sv-play" onClick={handlePlay} disabled={isLoadingAudio}><IconPlay size={14} /> Play</button>
            : isPaused
              ? <button className="btn bplay sv-play" onClick={handleResume}><IconPlay size={14} /> Resume</button>
              : <button className="btn bpause sv-play" onClick={handlePause}><IconPause size={14} /> Pause</button>}
          {isPlaying && <button className="btn bstop" onClick={handleStop}><IconStop size={12} /> Stop</button>}
          <button className={`btn${isLooping ? ' bloop' : ''}`} onClick={() => toggleLoopAudio(explorerSongId)} aria-pressed={isLooping}><IconLoop size={13} /> Loop{isLooping ? ' on' : ''}</button>
        </div>
        {isLoadingAudio && <div className="sv-status" role="status"><IconRefresh size={12} style={{ animation: 'spin 1s linear infinite' }} /> Loading…</div>}
        <div style={{ marginTop: 12 }}><Timeline songId={explorerSongId} /></div>
      </div>

      <Mixer key={explorerSongId} songId={explorerSongId} channels={CHOIR_KEYS} />
    </div>
  )
}
