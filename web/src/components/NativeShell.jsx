// The app's own chrome for iPhone, iPad and Android (see lib/native.js):
// a platform nav bar whose title appears as the large title scrolls away,
// a tab bar on phones, a sidebar on iPad, push / pop / tab transitions,
// the iOS edge swipe back and pull to refresh.
import { Component, useEffect, useRef, useState } from 'react'
import { IconChevronLeft } from './Icons'
import CountBadge from './CountBadge'
import { haptic, isIOS } from '../lib/native'

const ArrowBack = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M19 12H5" /><path d="m12 19-7-7 7-7" />
  </svg>
)

/** Top bar. `title` fades in once the page's own large title has scrolled under it. */
export function NavBar({ title, back, backLabel, right, scrolled, alwaysTitle, dark }) {
  return (
    <header className={`nb${scrolled ? ' scrolled' : ''}${alwaysTitle ? ' always' : ''}${dark ? ' nb-dark' : ''}`}>
      <div className="nb-row">
        <div className="nb-left">
          {back && (
            <button type="button" className="nb-back" onClick={back} aria-label={`Back to ${backLabel || 'previous screen'}`}>
              {isIOS ? <><IconChevronLeft size={24} /><span className="nb-back-label">{backLabel}</span></> : <ArrowBack />}
            </button>
          )}
        </div>
        <div className="nb-title" aria-hidden={!scrolled && !alwaysTitle}>{title}</div>
        <div className="nb-right">{right}</div>
      </div>
    </header>
  )
}

/** Phone tab bar. items: [key, label, Icon, people waiting to join] */
export function TabBar({ items, current, onSelect, hidden }) {
  return (
    <nav className={`nb-tabs${hidden ? ' hidden' : ''}`} aria-label="Main">
      {items.map(([key, label, Ic, waiting]) => (
        <button key={key} type="button" className={current === key ? 'on' : ''} aria-current={current === key ? 'page' : undefined}
          onClick={() => onSelect(key)}>
          <span className="nb-tab-ic"><Ic size={22} /></span><span className="nb-tab-l">{label}</span><CountBadge count={waiting} label="waiting to join" />
        </button>
      ))}
    </nav>
  )
}

/** iPad: the same places down the side. */
export function Sidebar({ items, current, onSelect, header, footer }) {
  return (
    <aside className="sidebar" aria-label="Main">
      <div className="sb-head">{header}</div>
      <div className="sb-items">
        {items.map(([key, label, Ic, waiting]) => (
          <button key={key} type="button" className={current === key ? 'on' : ''} aria-current={current === key ? 'page' : undefined}
            onClick={() => onSelect(key)}>
            <Ic size={20} /><span>{label}</span><CountBadge count={waiting} label="waiting to join" />
          </button>
        ))}
      </div>
      {footer && <div className="sb-foot">{footer}</div>}
    </aside>
  )
}

/** One screen failing to draw shows a message in place; the tabs keep working. */
class ScreenBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null } }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error, info) { console.error('Screen failed to draw:', error, info?.componentStack) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="screen-err" role="alert">
        <b>This screen didn't load</b>
        <p>Your songs and recordings are safe. Try again, or pick another tab.</p>
        <button type="button" className="btn btn-primary" onClick={() => this.setState({ error: null })}>Try again</button>
      </div>
    )
  }
}

/**
 * The scrolling page area: reports when the large title has scrolled away,
 * pulls to refresh, and (iOS) swipes back from the left edge.
 */
export function AppContent({ children, onScrolled, onRefresh, onSwipeBack, transition, screenKey, className = '', style }) {
  const ref = useRef(null)
  const pageRef = useRef(null)
  const [pull, setPull] = useState(0)            // px pulled down
  const [refreshing, setRefreshing] = useState(false)
  const [swipeX, setSwipeX] = useState(0)

  // Large title scrolled under the bar?
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.scrollTop = 0
    onScrolled?.(false)
    const on = () => onScrolled?.(el.scrollTop > 34)
    el.addEventListener('scroll', on, { passive: true })
    return () => el.removeEventListener('scroll', on)
  }, [screenKey, onScrolled])

  // Pull to refresh and edge swipe share one set of touch handlers.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const THRESH = 70
    let mode = null, x0 = 0, y0 = 0, t0 = 0, armed = false, last = 0
    function start(e) {
      if (refreshing) return
      const t = e.touches[0]
      x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); armed = false; last = 0
      if (onSwipeBack && isIOS && x0 < 24) mode = 'swipe'
      else if (onRefresh && el.scrollTop <= 0) mode = 'pull-maybe'
      else mode = null
    }
    function move(e) {
      if (!mode) return
      const t = e.touches[0]
      const dx = t.clientX - x0, dy = t.clientY - y0
      if (mode === 'swipe') {
        if (dx > 0) { last = dx; setSwipeX(dx); if (e.cancelable) e.preventDefault() }
        return
      }
      if (mode === 'pull-maybe') {
        if (Math.abs(dx) > Math.abs(dy) || dy < 0 || el.scrollTop > 0) { mode = null; return }
        if (dy > 6) mode = 'pull'
      }
      if (mode === 'pull') {
        const d = Math.min(120, dy * 0.5)
        last = d
        setPull(d)
        if (d >= THRESH && !armed) { armed = true; haptic('light') }
        if (d < THRESH) armed = false
        if (e.cancelable) e.preventDefault()
      }
    }
    async function end() {
      const m = mode
      mode = null
      if (m === 'swipe') {
        const fast = last > 60 && Date.now() - t0 < 250
        if (last > window.innerWidth * 0.33 || fast) {
          setSwipeX(window.innerWidth)
          haptic('light')
          setTimeout(() => { setSwipeX(0); onSwipeBack() }, 180)
        } else setSwipeX(0)
        return
      }
      if (m === 'pull') {
        if (last >= THRESH && onRefresh) {
          setRefreshing(true)
          setPull(56)
          const t = Date.now()
          try { await onRefresh() } catch { /* the page shows its own error */ }
          await new Promise(r => setTimeout(r, Math.max(0, 650 - (Date.now() - t))))
          setRefreshing(false)
        }
        setPull(0)
      }
    }
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', end)
    }
  }, [onRefresh, onSwipeBack, refreshing])

  const dragging = pull > 0 && !refreshing
  return (
    <main ref={ref} className={`content app-content ${className}`} style={style}>
      {onRefresh && (
        <div className={`ptr${refreshing ? ' spinning' : ''}${pull >= 70 ? ' ready' : ''}`} style={{ height: pull }} aria-hidden={!refreshing}>
          <span className="ptr-spin" style={{ transform: refreshing ? undefined : `rotate(${pull * 4}deg)`, opacity: Math.min(1, pull / 50) }} />
          {refreshing && <span className="sr-only" role="status">Refreshing</span>}
        </div>
      )}
      <div ref={pageRef} key={screenKey}
        className={`app-page t-${transition}${dragging ? ' pulling' : ''}${swipeX ? ' swiping' : ''}`}
        style={swipeX ? { transform: `translateX(${swipeX}px)` } : undefined}>
        <ScreenBoundary>{children}</ScreenBoundary>
      </div>
    </main>
  )
}

/** Signed-out start screen in the app: what the website's homepage is on the web. */
export function AppWelcome({ onSignUp, onSignIn, onExplore }) {
  return (
    <div className="aw">
      <div className="aw-top">
        <img className="aw-icon" src="/app-icon.png" alt="" width="96" height="96" />
        <h1 className="aw-name">Harmonie<span>MD</span></h1>
        <p className="aw-tag">Learn your part. Rehearse together. Sing it right on Sunday.</p>
        <ul className="aw-points">
          <li><b>Every part on its own.</b> Soprano, alto, tenor, bass and band, at any speed.</li>
          <li><b>Set lists and service order</b> from your music director, on everyone's phone.</li>
          <li><b>Record your part</b> and send it to the team.</li>
        </ul>
      </div>
      <div className="aw-actions">
        <button type="button" className="aw-primary" onClick={onSignUp}>Create an account</button>
        <button type="button" className="aw-secondary" onClick={onSignIn}>Sign in</button>
        <button type="button" className="aw-link" onClick={onExplore}>Explore songs without an account</button>
      </div>
    </div>
  )
}

/** A bottom sheet (phones) / centred card (iPad) with a title and a Close button. */
export function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const prev = document.activeElement
    return () => prev?.focus?.()
  }, [])
  return (
    <div className="modal-overlay sheet-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-hdr">
          <span className="sheet-title">{title}</span>
          <button type="button" className="nb-text sheet-close" onClick={onClose}>Done</button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  )
}
