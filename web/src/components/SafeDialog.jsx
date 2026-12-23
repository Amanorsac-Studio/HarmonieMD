import { createPortal } from 'react-dom'

/** A small dialog above everything else, a bottom sheet on phones. */
export default function SafeDialog({ label, onClose, children }) {
  return createPortal(
    <div className="modal-overlay more-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal safe-modal" role="dialog" aria-modal="true" aria-label={label}
        onKeyDown={e => e.key === 'Escape' && onClose()}>{children}</div>
    </div>, document.body)
}
