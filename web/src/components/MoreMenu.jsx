// The one place secondary actions live: a quiet "…" button that opens a short
// list (a bottom sheet on phones, a small card elsewhere). Screens show only
// what most people need; everything else stays one tap away here.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconMore } from './Icons'

/**
 * items: [{ label, onClick, icon?, danger?, hidden?, href? }]
 * Hidden items are left out; with nothing left, no button shows.
 */
export default function MoreMenu({ items, title, label = 'More', className = '', size = 18 }) {
  const [open, setOpen] = useState(false)
  const [dark, setDark] = useState(false)   // opened from a dark screen (the editor): keep the sheet dark too
  const shown = (items || []).filter(x => x && !x.hidden)
  useEffect(() => {
    if (!open) return
    const onKey = e => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  if (!shown.length) return null
  return (
    <>
      <button type="button" className={`more-btn ${className}`} aria-label={label} aria-haspopup="dialog"
        onClick={e => { e.stopPropagation(); setDark(!!e.currentTarget.closest('.theme-dark')); setOpen(true) }}>
        <IconMore size={size} />
      </button>
      {open && createPortal(
        <div className={`modal-overlay more-overlay${dark ? ' theme-dark' : ''}`} onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) setOpen(false) }}>
          <div className="modal more-sheet" role="dialog" aria-modal="true" aria-label={title || label}>
            {title && <div className="more-title">{title}</div>}
            <div className="more-list">
              {shown.map((x, i) => {
                const inner = <>{x.icon && <span className="more-ic">{x.icon}</span>}<span>{x.label}</span></>
                const cls = `more-item${x.danger ? ' danger' : ''}`
                return x.href
                  ? <a key={i} className={cls} href={x.href} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>{inner}</a>
                  : <button key={i} type="button" className={cls} onClick={() => { setOpen(false); x.onClick?.() }}>{inner}</button>
              })}
            </div>
            <button type="button" className="more-cancel" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>,
        // On the body, so a blurred toolbar or a scrolled panel can't clip it.
        document.body,
      )}
    </>
  )
}
