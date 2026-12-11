import { useState } from 'react'

/**
 * Drag-and-drop reordering for a list of rows.
 * `rowProps(i)` goes on each row; `onMove(from, to)` gets the row's new index.
 * A line shows where the row will land (class "drop-before" / "drop-after").
 */
export function useDragReorder(onMove, enabled = true) {
  const [from, setFrom] = useState(-1)
  const [over, setOver] = useState(-1)     // slot 0..n: the gap the row would drop into

  function rowProps(i) {
    if (!enabled) return {}
    return {
      draggable: true,
      onDragStart: e => { setFrom(i); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(i)) } catch { /* some browsers refuse */ } },
      onDragOver: e => {
        if (from < 0) return
        e.preventDefault()
        const r = e.currentTarget.getBoundingClientRect()
        setOver(e.clientY < r.top + r.height / 2 ? i : i + 1)
      },
      onDrop: e => {
        e.preventDefault()
        if (from >= 0 && over >= 0) {
          const to = over > from ? over - 1 : over
          if (to !== from) onMove(from, to)
        }
        setFrom(-1); setOver(-1)
      },
      onDragEnd: () => { setFrom(-1); setOver(-1) },
      className: (from === i ? ' dragging' : '') + (from >= 0 && over === i ? ' drop-before' : '') + (from >= 0 && over === i + 1 ? ' drop-after' : ''),
    }
  }
  return { rowProps, dragging: from >= 0 }
}

/** The same move on an array, returning a new one. */
export function moved(list, from, to) {
  const out = list.slice()
  const [x] = out.splice(from, 1)
  out.splice(to, 0, x)
  return out
}
