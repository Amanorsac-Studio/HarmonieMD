import { useStore } from '../store/useStore'
import { applyMuteSoloLive, setTrackVolLive, hotAddTrack } from '../audio/engine'

const TRACK_MAP = {
  song: ['song'],
  soprano: ['soprano_l', 'soprano_r'],
  alto: ['alto_l', 'alto_r'],
  tenor: ['tenor_l', 'tenor_r'],
}

export default function FaderCard({ songId, choirKey, canUpload }) {
  const { updateSongChoir, updateSongTrack, getSongAudio } = useStore()
  const songAudio = getSongAudio(songId)
  const c = songAudio.choir[choirKey]

  function handleVol(e) {
    const val = parseFloat(e.target.value)
    updateSongChoir(songId, choirKey, { vol: val })
    const keys = TRACK_MAP[choirKey] || []
    keys.forEach(tk => {
      updateSongTrack(songId, tk, { vol: val })
      setTrackVolLive(tk, val)
    })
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

  async function handleUpload(e) {
    if (!e.target.files[0]) return
    const targetTrack = choirKey === 'song' ? 'song' : `${choirKey}_l`
    await hotAddTrack(songId, targetTrack, e.target.files[0])
    updateSongChoir(songId, choirKey, { hasAudio: true })
  }

  if (!c) return null
  const hasEQ = c.bass !== 0 || c.mid !== 0 || c.treble !== 0

  return (
    <div className={`fcard${c.solo ? ' fc-solo' : ''}${c.muted ? ' fc-mute' : ''}`}>
      <div className="fc-name" style={{ color: c.color }}>{c.label}</div>

      <div className="vfader-wrap">
        <div className="vfader-bg" />
        <div className="vfader-fill" style={{ height: `${Math.round(c.vol * 100)}%`, background: c.color }} />
        <input className="vslider" type="range" min="0" max="1" step="0.01" value={c.vol} onChange={handleVol} />
      </div>
      <div className="vpct">{Math.round(c.vol * 100)}%</div>

      <div className="fbtns">
        <button className={`xbtn${c.muted ? ' on-m' : ''}`} onClick={handleMute}>M</button>
        <button className={`xbtn${c.solo ? ' on-s' : ''}`} onClick={handleSolo}>S</button>
        {canUpload && <button className="xbtn" onClick={() => document.getElementById(`cf-${choirKey}`)?.click()}>⬆</button>}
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
                onChange={e => updateSongChoir(songId, choirKey, { [band]: parseInt(e.target.value) })} />
              <div className="eqnum">{c[band] > 0 ? '+' : ''}{c[band]}</div>
            </div>
          ))}
        </div>
      </div>

      <div className={`sdot${c.hasAudio ? ' on' : ''}`} />
      {canUpload && (
        <input id={`cf-${choirKey}`} type="file" accept="audio/*" style={{ display: 'none' }} onChange={handleUpload} />
      )}
    </div>
  )
}
