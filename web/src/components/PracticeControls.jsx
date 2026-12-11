import { useState } from 'react'
import { useStore } from '../store/useStore'
import { applyMuteSoloLive, setTrackVolLive, playAllTracks, doSeek } from '../audio/engine'
import { TRACK_MAP, VOICE_PARTS, voicePartOf } from '../lib/parts'
import { IconLoop } from './Icons'

const LABEL = { soprano: 'Soprano', alto: 'Alto', tenor: 'Tenor', bass: 'Bass' }
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

/**
 * Choir view's practice controls: every singer can hear every part. Pick a part
 * (yours is marked "You"), then hear Everything, Focus on that part, or the song
 * Without it to sing it yourself. Sections from the choir notes loop on a tap.
 */
export default function PracticeControls({ songId, song }) {
  const { teamMember, getSongAudio, updateSongChoir, updateSongTrack, songDuration, isLooping, loopStart, isPlaying,
    setLooping, setLoopStart, setLoopEnd, setPlaying, setPaused } = useStore()
  const audio = getSongAudio(songId)
  const parts = VOICE_PARTS.filter(p => audio.choir?.[p]?.hasAudio)
  const mine = voicePartOf(teamMember?.part)
  const [focus, setFocus] = useState(null)
  const [mode, setMode] = useState('all')
  const part = focus && parts.includes(focus) ? focus : (parts.includes(mine) ? mine : parts[0])

  function setChannel(key, patch) {
    updateSongChoir(songId, key, patch)
    for (const tk of TRACK_MAP[key] || []) {
      updateSongTrack(songId, tk, patch)
      if (patch.vol != null) setTrackVolLive(tk, patch.vol)
    }
  }

  function apply(nextMode, nextPart = part) {
    setMode(nextMode)
    for (const key of Object.keys(TRACK_MAP)) {
      if (!audio.choir?.[key]) continue
      const isPart = key === nextPart
      if (nextMode === 'all') setChannel(key, { vol: 0.85, muted: false, solo: false })
      else if (nextMode === 'focus') setChannel(key, { vol: isPart ? 1 : VOICE_PARTS.includes(key) ? 0.3 : 0.5, muted: false, solo: false })
      else setChannel(key, { vol: 0.85, muted: isPart, solo: false })
    }
    applyMuteSoloLive(songId)
  }

  // Sections the MD has placed in time, in song order; each runs to the next.
  const dur = songDuration || 0
  const marked = (song?.choirNotes?.rows || []).filter(r => r.at != null && r.at < dur).sort((a, b) => a.at - b.at)
  const sections = marked.map((r, i) => ({ label: r.sec, from: r.at, to: i + 1 < marked.length ? marked[i + 1].at : dur }))

  async function loopSection(s) {
    if (!dur) return
    const on = isLooping && Math.abs(loopStart - s.from / dur) < 0.0005
    if (on) { setLooping(false); return }
    setLoopStart(s.from / dur)
    setLoopEnd(Math.max(s.from + 1, s.to) / dur)
    setLooping(true)
    if (isPlaying) doSeek(songId, s.from)
    else {
      doSeek(songId, s.from)
      setPlaying(true); setPaused(false)
      await playAllTracks(songId, s.from)
    }
  }

  if (!parts.length && !sections.length) return null
  return (
    <div className="practice">
      {parts.length > 0 && (
        <>
          <div className="practice-parts" role="group" aria-label="Part to practise">
            {parts.map(p => (
              <button key={p} type="button" className={p === part ? 'on' : ''} aria-pressed={p === part}
                onClick={() => { setFocus(p); if (mode !== 'all') apply(mode, p) }}>
                {LABEL[p]}{p === mine && <span className="you">You</span>}
              </button>
            ))}
          </div>
          <div className="practice-mode" role="group" aria-label="What you hear">
            <button type="button" className={mode === 'all' ? 'on' : ''} aria-pressed={mode === 'all'} onClick={() => apply('all')}>Everything</button>
            <button type="button" className={mode === 'focus' ? 'on' : ''} aria-pressed={mode === 'focus'} onClick={() => apply('focus')}>Focus {LABEL[part]}</button>
            <button type="button" className={mode === 'without' ? 'on' : ''} aria-pressed={mode === 'without'} onClick={() => apply('without')}>Without {LABEL[part]}</button>
          </div>
        </>
      )}
      {sections.length > 0 && (
        <div className="practice-sections" role="group" aria-label="Sections: tap one to loop it">
          {sections.map((s, i) => {
            const on = isLooping && dur && Math.abs(loopStart - s.from / dur) < 0.0005
            return (
              <button key={i} type="button" className={on ? 'on' : ''} aria-pressed={!!on} onClick={() => loopSection(s)}
                title={`${clock(s.from)} to ${clock(s.to)}`}>
                {on && <IconLoop size={13} />}{s.label}
              </button>
            )
          })}
        </div>
      )}
      {sections.length > 0 && isLooping && (() => {
        const s = sections.find(x => dur && Math.abs(loopStart - x.from / dur) < 0.0005)
        return s ? <div className="practice-looping">Looping {s.label} · {clock(s.from)} to {clock(s.to)} · tap it again to stop</div> : null
      })()}
    </div>
  )
}
