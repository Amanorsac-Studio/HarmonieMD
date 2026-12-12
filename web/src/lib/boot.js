// The boot splash from index.html. It stays up while the app works out who is
// signed in and loads their first screen, then fades away, so nobody sees a
// "Loading…" page or an empty list that fills in a moment later.
let done = false
export function bootReady() {
  if (done) return
  done = true
  const el = typeof document !== 'undefined' && document.getElementById('boot')
  if (!el) return
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el.classList.remove('breath')
    el.classList.add('out')
    setTimeout(() => el.remove(), 600)
  }))
}
/** Long boots (slow network) get a gentle breathing mark instead of a frozen one. */
export function bootStart({ isApp }) {
  const el = typeof document !== 'undefined' && document.getElementById('boot')
  if (!el) return
  // The website has no native launch screen to match: get out of the way at once.
  if (!isApp) { bootReady(); return }
  setTimeout(() => { if (!done) el.classList.add('breath') }, 900)
  // Never trap anyone behind the splash.
  setTimeout(bootReady, 6000)
}
