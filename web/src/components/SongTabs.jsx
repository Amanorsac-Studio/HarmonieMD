// The song screen's lower half as tabs (Harmony notes, Chord chart, Choir
// notes, Mixer, Vocal reverb). Every panel stays mounted and only the chosen
// one shows, so a half-written chart or choir-notes edit survives a tab switch.
import { useEffect, useRef, useState } from 'react'
import { haptic } from '../lib/native'

const KEY = 'hmd.songTab'
const remembered = () => { try { return localStorage.getItem(KEY) } catch { return null } }

/** tabs: [{ key, label, node }] — pass only the tabs this song has. */
// remember={false}: always open on the first tab (Choir Mode opens on Mixer).
export default function SongTabs({ tabs, remember = true }) {
  const [pick, setPick] = useState(() => (remember ? remembered() : null))
  const current = tabs.some(t => t.key === pick) ? pick : tabs[0]?.key
  const rowRef = useRef(null)
  const [edge, setEdge] = useState({ l: false, r: false })
  const measure = () => {
    const el = rowRef.current
    if (el) setEdge({ l: el.scrollLeft > 4, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 })
  }
  useEffect(() => {
    const el = rowRef.current
    const on = el?.querySelector('[aria-selected="true"]')
    // Bring the chosen tab into view sideways only (scrollIntoView would also move the page).
    if (on) {
      const l = on.offsetLeft - 8, r = on.offsetLeft + on.offsetWidth + 8
      if (l < el.scrollLeft) el.scrollLeft = l
      else if (r > el.scrollLeft + el.clientWidth) el.scrollLeft = r - el.clientWidth
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [current, tabs.length])
  if (!tabs.length) return null
  const choose = (k) => {
    if (k === current) return
    haptic('selection'); setPick(k)
    if (remember) try { localStorage.setItem(KEY, k) } catch { /* fine: it just won't be remembered */ }
  }
  return (
    <section className="sv-tabs-wrap">
      <div ref={rowRef} onScroll={measure} className={`sv-tabs${edge.l ? ' fl' : ''}${edge.r ? ' fr' : ''}`} role="tablist" aria-label="Song tools">
        {tabs.map(t => (
          <button key={t.key} type="button" role="tab" id={`svt-${t.key}`} aria-controls={`svp-${t.key}`}
            aria-selected={t.key === current} className={t.key === current ? 'on' : ''} onClick={() => choose(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map(t => (
        <div key={t.key} role="tabpanel" id={`svp-${t.key}`} aria-labelledby={`svt-${t.key}`} hidden={t.key !== current} className="sv-panel">
          {t.node}
        </div>
      ))}
    </section>
  )
}
