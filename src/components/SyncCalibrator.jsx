import { useState } from 'react'
import { useStore } from '../store/useStore'
import { runSyncCalibration } from '../audio/engine'
import { IconCheck, IconAlert, IconRefresh, IconGauge } from './Icons'

// Recording sync calibration.
//
// The app measures this machine's real audio latency by playing test tones and
// listening for them coming back through the mic. The user's only job is to
// let the sound physically reach the microphone.
export default function SyncCalibrator() {
  const { manualLatencyOffset, setManualLatencyOffset, roundTripLatency, setRoundTripLatency, latencyCalibratedAt } = useStore()
  const [phase, setPhase] = useState('idle') // idle | running | done | error
  const [msg, setMsg] = useState('')
  const [progress, setProgress] = useState(0)

  const calibrated = typeof roundTripLatency === 'number' && roundTripLatency > 0

  async function handleCalibrate() {
    setPhase('running'); setMsg(''); setProgress(0)
    const res = await runSyncCalibration({ onProgress: setProgress })
    if (res.error) { setMsg(res.error); setPhase('error'); return }
    setMsg(
      `Measured ${res.measuredMs}ms round-trip latency — ${res.confidence} reading ` +
      `(${res.detected}/${res.total} tones, ±${res.spreadMs}ms). Recordings will now line up automatically.`
    )
    setPhase('done')
  }

  const totalMs = Math.round(((roundTripLatency || 0) + (manualLatencyOffset || 0)) * 1000)

  return (
    <div style={{ background: 'var(--panel2)', border: `1px solid ${calibrated ? 'var(--border)' : 'var(--yellow)'}`, borderRadius: 8, padding: '12px 16px', marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <label style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 5 }}>
          <IconGauge size={13} /> Recording Sync
        </label>

        {calibrated ? (
          <span style={{ fontSize: 11, color: 'var(--green)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <IconCheck size={12} /> Calibrated · {totalMs}ms compensation
          </span>
        ) : (
          <span style={{ fontSize: 11, color: 'var(--yellow)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <IconAlert size={12} /> Not calibrated — takes may land late
          </span>
        )}

        <button className={`btn${calibrated ? '' : ' btn-primary'}`} onClick={handleCalibrate} disabled={phase === 'running'}
          style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
          {phase === 'running'
            ? <><IconRefresh size={12} style={{ animation: 'spin 1s linear infinite' }} /> Measuring… {Math.round(progress * 100)}%</>
            : <>{calibrated ? 'Re-calibrate' : 'Calibrate now'}</>}
        </button>
      </div>

      {phase === 'running' && (
        <div style={{ marginTop: 10, height: 4, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
          <div style={{ width: `${progress * 100}%`, height: '100%', background: 'var(--accent)', transition: 'width .15s linear' }} />
        </div>
      )}

      {msg && (
        <div style={{ marginTop: 10, fontSize: 11, lineHeight: 1.5, color: phase === 'error' ? 'var(--red)' : 'var(--green)' }}>
          {msg}
        </div>
      )}

      {phase === 'idle' && (
        <div style={{ marginTop: 8, fontSize: 10, color: 'var(--muted)', lineHeight: 1.5 }}>
          Turn your speakers up so the microphone can hear the test tones (or hold one headphone earcup against the mic),
          then press Calibrate and stay quiet for ~5 seconds. Nothing to clap or tap — the app measures your hardware itself.
          {calibrated && latencyCalibratedAt && <> Last calibrated {new Date(latencyCalibratedAt).toLocaleDateString()}.</>}
        </div>
      )}

      {/* Fine-tune, for the rare case where the automatic figure still feels a hair off */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
        <span style={{ fontSize: 10, color: 'var(--muted)', whiteSpace: 'nowrap' }}>Fine-tune</span>
        <input
          type="range" min="-0.15" max="0.15" step="0.005"
          value={manualLatencyOffset || 0}
          onChange={e => setManualLatencyOffset(parseFloat(e.target.value))}
          style={{ flex: 1, minWidth: 100 }}
        />
        <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--accent)', minWidth: 52, textAlign: 'right' }}>
          {(manualLatencyOffset || 0) > 0 ? '+' : ''}{Math.round((manualLatencyOffset || 0) * 1000)}ms
        </span>
        {(calibrated || manualLatencyOffset) && (
          <button className="btn" style={{ fontSize: 10 }} onClick={() => { setRoundTripLatency(null); setManualLatencyOffset(0); setPhase('idle'); setMsg('') }}>
            Reset
          </button>
        )}
      </div>
      <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 6 }}>
        If takes still land late, drag right; if early, drag left.
      </div>
    </div>
  )
}
