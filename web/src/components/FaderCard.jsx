import { useState, useEffect } from 'react'
import { useStore } from '../store/useStore'
import { applyMuteSoloLive, setTrackVolLive, setChannelEqLive } from '../audio/engine'

const TRACK_MAP = {
  song: ['song'],
  soprano: ['soprano_l', 'soprano_r'],
  alto: ['alto_l', 'alto_r'],
  tenor: ['tenor_l', 'tenor_r'],
  bass: ['bass_l', 'bass_r'],
  instrumental: ['instrumental'],
  lead: ['lead_vocal'],
  backing: ['backing_vocals'],
}

export default function FaderCard({ songId, choirKey }) {
  const { updateSongChoir, updateSongTrack, getSongAudio } = useStore()
  const songAudio = getSongAudio(songId)
  const c = songAudio.choir[choirKey]

  // Dragging the slider fires many events per second. Committing each one to
  // the Zustand store re-renders the WHOLE app (every component subscribes
  // to the full store, not a selector) — that's the visible jank/lag people
  // feel as "the fader acting weird." So: live audio + local visual state
  // update on every tick (cheap), store commit only once on release.
  const [localVol, setLocalVol] = useState(c?.vol ?? .85)
  useEffect(() => { setLocalVol(c?.vol ?? .85) }, [c?.vol])

  function handleVolInput(e) {
    const val = parseFloat(e.target.value)
    setLocalVol(val)
    const keys = TRACK_MAP[choirKey] || []
    keys.forEach(tk => setTrackVolLive(tk, val))
  }
  function commitVol() {
    updateSongChoir(songId, choirKey, { vol: localVol })
    const keys = TRACK_MAP[choirKey] || []
    keys.forEach(tk => updateSongTrack(songId, tk, { vol: localVol }))
  }

  function handleMute() {
    const newMuted = !c.muted
    updateSongChoir(songId, choirKey, { muted: newMuted })
    const keys = TRACK_MAP[choirKey] || []
    keys.forEach(tk => updateSongTrack(songId, tk, { muted: newMuted }))
    applyMuteSoloLive(songId)
  }

  function handleSolo() {
    const newSolo = !c.solo
    updateSongChoir(songId, choirKey, { solo: newSolo })
    const keys = TRACK_MAP[choirKey] || []
    keys.forEach(tk => updateSongTrack(songId, tk, { solo: newSolo }))
    applyMuteSoloLive(songId)
  }

  function toggleEQ() { updateSongChoir(songId, choirKey, { eqOpen: !c.eqOpen }) }

  if (!c) return null
  const hasEQ = c.bass !== 0 || c.mid !== 0 || c.treble !== 0

  return (
    <div className={`fcard${c.solo ? ' fc-solo' : ''}${c.muted ? ' fc-mute' : ''}`}>
      <div className="fc-name" style={{ color: c.color }}>{c.label}</div>

      <div className="vfader-wrap">
        <div className="vfader-bg" />
        <div className="vfader-fill" style={{ height: `${Math.round(localVol * 100)}%`, background: c.color }} />
        <input
          className="vslider" type="range" min="0" max="1" step="0.01" value={localVol}
          onChange={handleVolInput}
          onMouseUp={commitVol} onTouchEnd={commitVol} onKeyUp={commitVol}
        />
      </div>
      <div className="vpct">{Math.round(localVol * 100)}%</div>

      <div className="fbtns">
        <button className={`xbtn${c.muted ? ' on-m' : ''}`} onClick={handleMute}>M</button>
        <button className={`xbtn${c.solo ? ' on-s' : ''}`} onClick={handleSolo}>S</button>
        <button className={`eq-btn${c.eqOpen ? ' eq-on' : ''}`} onClick={toggleEQ}>
          EQ{hasEQ && <div className="eq-dot" />}
        </button>
      </div>

      <div className={`eq-panel${c.eqOpen ? ' open' : ''}`}>
        <div className="eq-inner">
          {[['treble', 'Hi'], ['mid', 'Mid'], ['bass', 'Lo']].map(([band, lbl]) => (
            <div key={band} className="eq-row">
              <div className="eqlbl">{lbl}</div>
              <input type="range" min="-12" max="12" step="1" value={c[band]}
                onChange={e => {
                  const db = parseInt(e.target.value)
                  updateSongChoir(songId, choirKey, { [band]: db })
                  setChannelEqLive(TRACK_MAP[choirKey] || [], band, db)
                }} />
              <div className="eqnum">{c[band] > 0 ? '+' : ''}{c[band]}</div>
            </div>
          ))}
        </div>
      </div>

      <div className={`sdot${c.hasAudio ? ' on' : ''}`} />
    </div>
  )
}
