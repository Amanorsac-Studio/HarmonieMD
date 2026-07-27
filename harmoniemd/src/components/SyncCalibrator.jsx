import { useState } from 'react'
import { useStore } from '../store/useStore'
import { runSyncCalibration } from '../audio/engine'

// One-tap sync calibration. Headphones ON. Plays 4 clicks one second apart;
// the user claps along with each click; the engine measures where the claps
// actually landed vs. where the clicks were scheduled and saves the offset.
export default function SyncCalibrator() {
  const { manualLatencyOffset, setManualLatencyOffset } = useStore()
  const [phase, setPhase] = useState('idle') // idle | running | done | error
  const [result, setResult] = useState(null)

  async function handleCalibrate() {
    setPhase('running')
    setResult(null)
    const res = await runSyncCalibration()
    if (res.error) { setResult(res.error); setPhase('error') }
    else {
      setResult(`Measured ${res.measuredMs}ms total delay (${res.samples} claps detected). Sync offset set automatically.`)
      setPhase('done')
    }
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--panel2)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 16px', marginBottom: 14, flexWrap: 'wrap' }}>
      <label style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px', whiteSpace: 'nowrap' }}>
        🎯 Recording Sync
      </label>

      <button className="btn" onClick={handleCalibrate} disabled={phase === 'running'}>
        {phase === 'running' ? '👏 Clap with each click…' : '🎧 Calibrate (headphones on)'}
      </button>

      <input
        type="range" min="-0.3" max="0.3" step="0.005"
        value={manualLatencyOffset || 0}
        onChange={e => setManualLatencyOffset(parseFloat(e.target.value))}
        style={{ flex: 1, minWidth: 120 }}
      />
      <span style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--accent)', minWidth: 56, textAlign: 'right' }}>
        {(manualLatencyOffset || 0) > 0 ? '+' : ''}{Math.round((manualLatencyOffset || 0) * 1000)}ms
      </span>

      {result && (
        <div style={{ width: '100%', fontSize: 11, color: phase === 'error' ? 'var(--red)' : 'var(--green, #34d399)' }}>
          {result}
        </div>
      )}
      {phase === 'idle' && (
        <div style={{ width: '100%', fontSize: 10, color: 'var(--muted)' }}>
          Put on headphones, click Calibrate, and clap once with each of the 4 clicks. If recordings still land late, nudge the slider right; if early, left.
        </div>
      )}
    </div>
  )
}
