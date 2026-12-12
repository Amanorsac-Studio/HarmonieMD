import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore'
import { playAllTracks, stopAllAudio, pauseAudio, resumeAudio, toggleLoopAudio, ensureSongLoaded, refreshSongFromCloud, drawTrackTimeline, doSeek, setReverbLive } from '../audio/engine'
import Timeline from './Timeline'
import FaderCard from './FaderCard'
import ChartPanel from './ChartPanel'
import ChoirNotesPanel from './ChoirNotesPanel'
import HarmonyPanel from './HarmonyPanel'
import PracticeControls from './PracticeControls'
import {
  IconPlay, IconPause, IconStop, IconLoop, IconChevronLeft, IconChevronRight,
  IconCheck, IconMusic, IconRefresh, IconSliders,
} from './Icons'

const CHOIR_KEYS = ['song', 'soprano', 'alto', 'tenor', 'bass']
// Mixer cards for split stems; shown only for songs that have them. [choir key, track key]
const STEM_CARDS = [['instrumental', 'instrumental'], ['lead', 'lead_vocal'], ['backing', 'backing_vocals']]
// Compact per-part strips shown below the main timeline — song is already
// the main timeline above, so just the harmony parts here.
const PART_STRIPS = [
  ['soprano_l', 'Soprano', '#7C6AC9'],
  ['alto_l', 'Alto', '#0F8C80'],
  ['tenor_l', 'Tenor', '#B7791F'],
  ['bass_l', 'Bass', '#C2571A'],
]

function PartStrip({ songId, trackKey, label, color }) {
  const canvasRef = useRef(null)
  const { isPlaying, isPaused, isLooping, loopStart, loopEnd, playheadPos, songDuration, getSongAudio } = useStore()
  const songAudio = getSongAudio(songId)

  useEffect(() => {
    drawTrackTimeline(canvasRef.current, songId, trackKey, color, { ruler: false, emptyLabel: false })
  }, [playheadPos, isPlaying, isPaused, isLooping, loopStart, loopEnd, songAudio.waveData, songId, trackKey])

  function seek(e) {
    const rect = canvasRef.current.getBoundingClientRect()
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    doSeek(songId, frac * (songDuration || 60))
  }

  const hasAudio = !!songAudio.waveData[trackKey]
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ width: 60, fontSize: 10, fontWeight: 700, color, flexShrink: 0 }}>{label}</div>
      <canvas ref={canvasRef} onClick={seek}
        style={{ flex: 1, height: 26, borderRadius: 5, cursor: 'pointer', display: 'block', opacity: hasAudio ? 1 : 0.35 }} />
    </div>
  )
}

export default function ChoirView() {
  const {
    teamMember, db, isPlaying, isPaused, isLooping,
    setPlaying, setPaused, setPage,
    currentSetlistId, currentSongId, songReturnTo,
    practicedSongs, markPracticed,
    resetTransportForNewSong,
    getSongAudio, globalReverb, setReverb,
    playheadPos, songDuration,
  } = useStore()

  function goBack() {
    if (songReturnTo === 'library') setPage('library')
    else setPage('detail', currentSetlistId)
  }

  const isMD = teamMember?.role === 'md'
  const sl = currentSetlistId ? db.setlists.find(s => s.id === currentSetlistId) : null
  // Opened straight from the Library (no setlist) — there's no playlist to
  // page through, just the one song, sourced from the library list instead.
  const songs = sl?.songs || []
  const songIdx = songs.findIndex(s => s.id === currentSongId)
  const song = sl ? songs[songIdx] : (db.library || []).find(s => s.id === currentSongId)
  const isPracticed = song && practicedSongs[currentSongId]
  const prevSongRef = useRef(null)
  const songAudio = getSongAudio(currentSongId)
  const isLoadingAudio = songAudio.loading
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updateMsg, setUpdateMsg] = useState('')
  const playFromRef = useRef(0)

  useEffect(() => {
    if (!currentSongId) return
    if (prevSongRef.current !== currentSongId) {
      stopAllAudio()
      resetTransportForNewSong()
      prevSongRef.current = currentSongId
      // Local-first: loads instantly from the on-device cache and stops
      // there. It no longer auto-checks the cloud on every open — that
      // round-trip made a song you'd already played feel like it was
      // "downloading" again each time. Use "Check for updates" instead.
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
  function navSong(id) { prevSongRef.current = null; setPage('song', currentSetlistId, id) }
  function handleReverb(e) { const v = parseFloat(e.target.value); setReverb(v); setReverbLive(v) }

  async function handleCheckUpdate() {
    setCheckingUpdate(true); setUpdateMsg('')
    const res = await refreshSongFromCloud(currentSongId)
    setCheckingUpdate(false)
    setUpdateMsg(res?.error ? "Couldn't check — try again" : res?.changed ? 'Updated!' : 'Already up to date')
    setTimeout(() => setUpdateMsg(''), 3000)
  }

  return (
    <div>
      <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12, padding: '14px 16px', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn web-back" onClick={goBack} style={{ flexShrink: 0 }}>← {songReturnTo === 'library' ? 'Library' : 'Setlist'}</button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{song?.title || 'No song'}</div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {song && <><span>Key of {song.key}</span><span>{song.bpm} BPM</span></>}
              {sl ? <span style={{ color: 'var(--accent2)' }}>{songIdx + 1} of {songs.length}</span>
                  : <span style={{ color: 'var(--accent2)' }}>Opened from Library</span>}
            </div>
          </div>
          {sl && (
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              <button className="btn" disabled={songIdx <= 0} onClick={() => navSong(songs[songIdx - 1].id)} style={{ padding: '6px 10px' }} title="Previous song"><IconChevronLeft size={14} /></button>
              <button className="btn" disabled={songIdx >= songs.length - 1} onClick={() => navSong(songs[songIdx + 1].id)} style={{ padding: '6px 10px' }} title="Next song"><IconChevronRight size={14} /></button>
            </div>
          )}
        </div>
        {sl && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            {songs.map((s, i) => (
              <button key={s.id} onClick={() => navSong(s.id)}
                style={{ padding: '4px 10px', borderRadius: 20, border: `1px solid ${s.id === currentSongId ? 'var(--accent)' : 'var(--border)'}`, background: s.id === currentSongId ? 'var(--accent)' : 'transparent', color: s.id === currentSongId ? '#fff' : 'var(--muted)', fontSize: 11, cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: 'inherit' }}>
                {i + 1}. {s.title}
              </button>
            ))}
          </div>
        )}
      </div>

      <div style={{ background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 12, padding: '14px 16px', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {!isPlaying
            ? <button className="btn bplay" onClick={handlePlay} disabled={isLoadingAudio} style={{ padding: '7px 18px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}><IconPlay size={13} /> Play</button>
            : isPaused
              ? <button className="btn bplay" onClick={handleResume} style={{ padding: '7px 18px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}><IconPlay size={13} /> Resume</button>
              : <button className="btn bpause" onClick={handlePause} style={{ padding: '7px 18px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}><IconPause size={13} /> Pause</button>}
          {isPlaying && <button className="btn bstop" onClick={handleStop} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><IconStop size={12} /> Stop</button>}
          <button className={`btn${isLooping ? ' bloop' : ''}`} onClick={() => toggleLoopAudio(currentSongId)} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><IconLoop size={12} /> Loop {isLooping ? 'ON' : 'OFF'}</button>
          <button className="btn" onClick={handleCheckUpdate} disabled={checkingUpdate || isLoadingAudio} title="Check the cloud for changes the MD made"
            style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
            <IconRefresh size={12} style={checkingUpdate ? { animation: 'spin 1s linear infinite' } : undefined} /> {checkingUpdate ? 'Checking…' : 'Check for updates'}
          </button>
          {updateMsg && <span style={{ fontSize: 11, color: 'var(--accent2)' }}>{updateMsg}</span>}
          {isLoadingAudio && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--accent2)' }}>
              <IconRefresh size={12} style={{ animation: 'spin 1s linear infinite' }} /> Loading from this device…
            </span>
          )}
        </div>
        {(songAudio.failedParts || []).length > 0 && (
          <div role="status" style={{ marginTop: 10, padding: '8px 12px', borderRadius: 8, background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', color: 'var(--warn-fg)', fontSize: 12.5 }}>
            {songAudio.failedParts.length === 1 ? 'One part' : `${songAudio.failedParts.length} parts`} couldn't play on this device ({songAudio.failedParts.join(', ').replace(/_/g, ' ')}). Ask your music director to upload them as WAV or MP3.
          </div>
        )}
        <PracticeControls songId={currentSongId} song={song} />
        <div style={{ marginTop: 12 }}><Timeline songId={currentSongId} /></div>
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {PART_STRIPS.map(([trackKey, label, color]) => (
            <PartStrip key={trackKey} songId={currentSongId} trackKey={trackKey} label={label} color={color} />
          ))}
        </div>
      </div>

      {!isMD && sl && (
        <div style={{ background: isPracticed ? 'var(--ok-bg)' : 'var(--panel)', border: `1px solid ${isPracticed ? 'var(--green)' : 'var(--border)'}`, borderRadius: 10, padding: '12px 16px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ color: isPracticed ? 'var(--green)' : 'var(--accent2)' }}>{isPracticed ? <IconCheck size={20} /> : <IconMusic size={20} />}</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: isPracticed ? 'var(--green)' : 'var(--text)' }}>{isPracticed ? 'Marked as practiced' : 'Done practicing?'}</div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{isPracticed ? 'Your MD can see this' : 'Let your MD know you worked on it'}</div>
          </div>
          {!isPracticed && <button className="btn btn-teal" onClick={async () => { const r = await markPracticed(currentSongId, currentSetlistId); if (r?.error) alert(r.error) }} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><IconCheck size={12} /> Mark Practiced</button>}
        </div>
      )}

      <HarmonyPanel song={song} />
      <ChartPanel song={song} isMD={isMD} />
      <ChoirNotesPanel song={song} isMD={isMD} />

      <div className="reverb-bar" style={{ marginBottom: 16 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}><IconSliders size={12} /> Vocal Reverb</label>
        <input type="range" min="0" max="1" step="0.01" value={globalReverb} onChange={handleReverb} />
        <span className="reverb-pct">{Math.round(globalReverb * 100)}%</span>
      </div>

      <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.6px', color: 'var(--muted)', marginBottom: 10 }}>Mixer</div>
      <div className="choir-grid">
        {CHOIR_KEYS.map(k => <FaderCard key={k} songId={currentSongId} choirKey={k} />)}
        {STEM_CARDS.filter(([, tk]) => useStore.getState().getSongAudio(currentSongId).tracks[tk]?.hasAudio)
          .map(([k]) => <FaderCard key={k} songId={currentSongId} choirKey={k} />)}
      </div>
    </div>
  )
}
