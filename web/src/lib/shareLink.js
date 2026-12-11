// Shared set list links: https://harmoniemd.amanorsac.studio/s/<set list id>
// Posted in WhatsApp they show a preview (the Worker adds it). Opened, the
// app remembers the set list through sign-in and opens it once the person
// is on the team. The Android app opens these links too (see
// AndroidManifest.xml), and hands them over through @capacitor/app.
import { supabase } from './supabase'

export const SITE = 'https://harmoniemd.amanorsac.studio'
const KEY = 'hmd_open_setlist'
const PATH = /^\/s\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i

function remember(pathname) {
  const m = PATH.exec(pathname || '')
  if (!m) return false
  try { localStorage.setItem(KEY, m[1].toLowerCase()) } catch { /* private mode */ }
  window.dispatchEvent(new Event('hmd-open-setlist'))
  return true
}

if (typeof window !== 'undefined' && remember(window.location.pathname)) {
  window.history.replaceState(null, '', '/')
}

// Android app: a tapped link arrives as an "app URL open" event.
if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
  import('@capacitor/app').then(({ App }) => {
    const take = (u) => {
      try {
        const url = new URL(u)
        if (remember(url.pathname)) return
        const j = /^\/join\/([A-Za-z0-9-]{3,24})\/?$/.exec(url.pathname)
        if (j) { localStorage.setItem('hmd_join_code', j[1].toUpperCase()); window.location.reload() }
      } catch { /* not a link we know */ }
    }
    App.getLaunchUrl().then(r => r?.url && take(r.url)).catch(() => {})
    App.addListener('appUrlOpen', e => take(e.url))
  }).catch(() => {})
}

export function pendingSetlist() {
  try { return localStorage.getItem(KEY) || '' } catch { return '' }
}
export function clearPendingSetlist() {
  try { localStorage.removeItem(KEY) } catch { /* nothing kept */ }
}

export function setlistUrl(id) { return `${SITE}/s/${id}` }

export function whenText(sl) {
  if (sl?.serviceDate) {
    const d = new Date(sl.serviceDate + 'T12:00:00')
    const day = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
    const times = (sl.serviceTimes || []).filter(Boolean).join(' and ')
    return times ? `${day}, ${times}` : day
  }
  return sl?.date || ''
}

export function shareMessage(sl, teamName) {
  const when = whenText(sl)
  const lines = [`*${sl.title}*${when ? ` · ${when}` : ''}`]
  if (sl.callTime) lines.push(`Call time ${sl.callTime}${sl.location ? ` at ${sl.location}` : ''}`)
  else if (sl.location) lines.push(sl.location)
  lines.push('', `Open the set list, confirm you're coming and practise your part${teamName ? ` (${teamName})` : ''}:`, setlistUrl(sl.id))
  return lines.join('\n')
}

export function whatsappShare(text) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

// Title and date for a link someone opened before signing in.
export async function previewSetlist(id) {
  try {
    const { data, error } = await supabase.rpc('hmd_setlist_preview', { p_id: id })
    return error ? null : data
  } catch { return null }
}
