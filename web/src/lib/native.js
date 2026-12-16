// The iPhone, iPad and Android apps (Capacitor) get a native shell: system
// fonts, a platform nav bar and tab bar, safe areas, haptics, the status bar
// following the theme, the Android back button and the keyboard. The website
// keeps its own look.
//
// For checking the app look in a browser, open the site with ?app=ios or
// ?app=android (remembered for the tab, cleared with ?app=web).
import { Capacitor } from '@capacitor/core'

const native = Capacitor.isNativePlatform()

function readOverride() {
  try {
    const q = new URLSearchParams(window.location.search).get('app')
    if (q === 'web') { sessionStorage.removeItem('hmd-app'); return null }
    if (q === 'ios' || q === 'android') { sessionStorage.setItem('hmd-app', q); return q }
    return sessionStorage.getItem('hmd-app')
  } catch { return null }
}

export const isNative = native
export const platform = native ? Capacitor.getPlatform() : (readOverride() || 'web')
export const isApp = platform === 'ios' || platform === 'android'
export const isIOS = platform === 'ios'
export const isAndroid = platform === 'android'

// Recording happens in the apps only: iPhone, iPad and Android (this code
// inside the app), and the desktop wrapper. Windows and Mac users record in
// the HarmonieMD desktop app. In a plain browser the timing between what you
// hear and what the mic captures can't be trusted, so the website takes
// finished recordings (drag and drop or a file picker) instead.
export const canRecordHere = native || (typeof window !== 'undefined' && !!window.harmonie?.isDesktop)

if (isApp) {
  const html = document.documentElement
  html.classList.add('app', platform)
  // Liquid glass look: on for everyone. ?glass=0 turns it off for this device
  // (remembered), ?glass=1 turns it back on.
  let glass = true
  try {
    const g = new URLSearchParams(location.search).get('glass')
    if (g != null) localStorage.setItem('hmd.glass', g === '0' ? '0' : '1')
    glass = localStorage.getItem('hmd.glass') !== '0'
  } catch { /* private mode: glass stays on */ }
  if (glass) html.classList.add('glass')
  // Edge to edge: the app draws under the status bar and home indicator and
  // pads with the safe-area insets itself.
  const vp = document.querySelector('meta[name=viewport]')
  if (vp) vp.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no')
}

// ---- safe areas -------------------------------------------------------------------
// The layout pads with env(safe-area-inset-*). If iOS ever reports 0 at the
// top in portrait (which would put the bar under the notch), fall back to the
// status bar height for this screen size.
function checkSafeArea() {
  if (!isIOS || !native) return
  const html = document.documentElement
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none'
  document.body.appendChild(probe)
  const top = probe.getBoundingClientRect().height
  probe.remove()
  const portrait = window.innerHeight > window.innerWidth
  if (top > 0 || !portrait) { html.style.removeProperty('--sat'); return }
  const h = Math.max(window.screen.height, window.screen.width)
  const isPad = Math.min(window.screen.height, window.screen.width) >= 744
  const fallback = isPad ? 24 : h >= 852 ? 59 : h >= 812 ? 47 : 20
  html.style.setProperty('--sat', `${fallback}px`)
}

const dark = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches

// ---- haptics ------------------------------------------------------------------
let hapticsMod = null
function withHaptics(fn) {
  if (!native) return
  ;(hapticsMod ||= import('@capacitor/haptics')).then(fn).catch(() => {})
}
/** 'selection' for tabs and pickers, 'light' | 'medium' for actions, 'success' | 'warning' | 'error' for outcomes. */
export function haptic(kind = 'light') {
  withHaptics(({ Haptics, ImpactStyle, NotificationType }) => {
    if (kind === 'selection') return Haptics.selectionChanged()
    if (kind === 'success' || kind === 'warning' || kind === 'error') {
      return Haptics.notification({ type: { success: NotificationType.Success, warning: NotificationType.Warning, error: NotificationType.Error }[kind] })
    }
    return Haptics.impact({ style: kind === 'medium' ? ImpactStyle.Medium : kind === 'heavy' ? ImpactStyle.Heavy : ImpactStyle.Light })
  })
}

// ---- status bar -----------------------------------------------------------------
let forceLightText = false   // the dark studio screens
async function applyStatusBar() {
  if (!native) return
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar')
    const lightText = forceLightText || dark()
    await StatusBar.setStyle({ style: lightText ? Style.Dark : Style.Light })
    if (isAndroid) {
      await StatusBar.setOverlaysWebView({ overlay: false })
      await StatusBar.setBackgroundColor({ color: forceLightText || lightText ? '#0B1511' : '#F7F6F2' })
    }
  } catch { /* plugin missing on an old build */ }
}
/** The studio is always dark: ask for light status-bar text while it is open. */
export function setDarkScreen(on) {
  if (forceLightText === on) return
  forceLightText = on
  applyStatusBar()
}

// ---- start-up ---------------------------------------------------------------------
let started = false
let backHandler = null
/** What the Android back button does before leaving the app: return true when handled. */
export function setBackHandler(fn) { backHandler = fn }
export function initNative() {
  if (!isApp || started) return
  started = true

  // Haptics for the controls people tap most.
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('button, [role=tab], a')
    if (!el || el.disabled) return
    if (el.matches('.nb-tabs button, .sidebar button, .seg button, .tab, [role=tab]')) haptic('selection')
    else if (el.matches('.btn-primary, .btn-teal, .login-btn, .aw-primary')) haptic('light')
  }, true)

  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', applyStatusBar)
  applyStatusBar()

  checkSafeArea()
  window.addEventListener('resize', () => requestAnimationFrame(checkSafeArea))

  // In the app only .app-content scrolls; the frame around it never should.
  // A field coming into view (or any scrollIntoView) still scrolls the frame's
  // overflow:hidden boxes, which slid the nav bar under the status bar clock and
  // pulled the hidden tab bar up. Put the frame straight back.
  const FRAME = 'html, body, #root, .app-shell, .app-main'
  const pin = (e) => {
    const el = e?.target === document ? document.scrollingElement : e?.target
    if (el?.matches?.(FRAME) && (el.scrollTop || el.scrollLeft)) { el.scrollTop = 0; el.scrollLeft = 0 }
    if (window.scrollY || window.scrollX) window.scrollTo(0, 0)
  }
  document.addEventListener('scroll', pin, { capture: true, passive: true })
  window.visualViewport?.addEventListener?.('resize', () => pin())

  if (!native) return

  import('@capacitor/keyboard').then(({ Keyboard }) => {
    const html = document.documentElement
    Keyboard.addListener('keyboardWillShow', (info) => {
      html.classList.add('kb-open')
      html.style.setProperty('--kb', `${info.keyboardHeight || 0}px`)
    })
    Keyboard.addListener('keyboardWillHide', () => { html.classList.remove('kb-open'); html.style.setProperty('--kb', '0px') })
    // Keep a field in view once the keyboard is up.
    Keyboard.addListener('keyboardDidShow', () => {
      const a = document.activeElement
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) a.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
    if (isIOS) Keyboard.setAccessoryBarVisible({ isVisible: true }).catch(() => {})
  }).catch(() => {})

  // Android: the system back button / gesture.
  import('@capacitor/app').then(({ App }) => {
    App.addListener('backButton', () => {
      // An open sheet or dialog closes first.
      const overlay = document.querySelector('.modal-overlay')
      if (overlay) { overlay.dispatchEvent(new MouseEvent('click', { bubbles: true })); return }
      if (backHandler && backHandler()) return
      App.minimizeApp()
    })
  }).catch(() => {})
}
