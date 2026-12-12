// Range sliders draw their filled part from a CSS variable (--p, see global.css),
// because WebKit has no ::-moz-range-progress. Keep it in step with the value,
// whether the person drags it or React sets it.
function paint(el) {
  const min = +el.min || 0, max = el.max === '' ? 100 : +el.max, v = +el.value
  el.style.setProperty('--p', `${max > min ? ((v - min) / (max - min)) * 100 : 0}%`)
}
function paintAll(root) {
  if (root.matches?.('input[type=range]')) paint(root)
  root.querySelectorAll?.('input[type=range]').forEach(paint)
}
export function initRangeFill() {
  if (typeof document === 'undefined') return
  document.addEventListener('input', e => { if (e.target?.type === 'range') paint(e.target) }, true)
  const mo = new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'attributes') { if (m.target.type === 'range') paint(m.target) }
      else m.addedNodes.forEach(n => { if (n.nodeType === 1) paintAll(n) })
    }
  })
  mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['value', 'min', 'max'] })
  paintAll(document)
}
