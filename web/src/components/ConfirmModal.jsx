import { useState } from 'react'
import { IconAlert } from './Icons'

// App-styled replacement for window.confirm() — matches the rest of the UI
// instead of the OS's native dialog, and can offer a persisted "don't ask
// again" checkbox for warnings that don't need to interrupt every time.
//
// `open` is any truthy value (e.g. the item being acted on) or null/false.
// `dontAskKey`, when set, is a localStorage key: checking the box on confirm
// skips future prompts for that key until cleared.
export default function ConfirmModal({
  open, title, message, confirmLabel = 'Confirm', danger = false,
  dontAskKey = null, onConfirm, onCancel,
}) {
  const [dontAsk, setDontAsk] = useState(false)
  if (!open) return null

  function handleConfirm() {
    if (dontAskKey && dontAsk) localStorage.setItem(dontAskKey, '1')
    onConfirm()
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onCancel()}>
      <div className="modal" style={{ width: 420, maxWidth: '92vw' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {danger && <IconAlert size={16} style={{ color: 'var(--red)' }} />}
          {title}
        </h3>
        <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, margin: '8px 0 18px' }}>{message}</p>

        {dontAskKey && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--muted)', marginBottom: 16, cursor: 'pointer' }}>
            <input type="checkbox" checked={dontAsk} onChange={e => setDontAsk(e.target.checked)} />
            Don't ask me again
          </label>
        )}

        <div className="modal-btns">
          <button className="btn" onClick={onCancel}>Cancel</button>
          <button className={`btn ${danger ? 'btn-red' : 'btn-primary'}`} onClick={handleConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}

// Reads a dontAskKey flag — call before opening a confirm to skip it entirely.
export function isDontAskSet(key) {
  return key ? localStorage.getItem(key) === '1' : false
}
