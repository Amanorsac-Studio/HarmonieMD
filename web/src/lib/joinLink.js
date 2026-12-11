// Invite links look like https://<site>/join/GRACE7. The code is kept through
// sign-up (which may involve an email confirmation) and fills in the join form.
const KEY = 'hmd_join_code'

function capture() {
  if (typeof window === 'undefined') return
  const m = /^\/join\/([A-Za-z0-9-]{3,24})\/?$/.exec(window.location.pathname)
  if (!m) return
  try { localStorage.setItem(KEY, m[1].toUpperCase()) } catch { /* private mode: the code is shown, they can type it */ }
  window.history.replaceState(null, '', '/')
}
capture()

export function pendingJoinCode() {
  try { return localStorage.getItem(KEY) || '' } catch { return '' }
}
export function clearPendingJoinCode() {
  try { localStorage.removeItem(KEY) } catch { /* nothing kept */ }
}
