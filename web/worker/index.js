// harmoniemd Worker: serves the web app (static assets) and, for shared
// set list links (/s/<id>), adds a WhatsApp/Facebook/iMessage preview:
// the set list title, date and team name, read with the public key
// through hmd_setlist_preview (migration 016). Everything else is the
// app itself, which opens the set list once the person is signed in.

const UUID = /^\/s\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function niceDate(p) {
  if (p.service_date && /^\d{4}-\d{2}-\d{2}$/.test(p.service_date)) {
    const [y, m, d] = p.service_date.split('-').map(Number)
    const dt = new Date(Date.UTC(y, m - 1, d))
    const times = (p.service_times || []).filter(Boolean).join(' and ')
    return `${DAYS[dt.getUTCDay()]} ${d} ${MONTHS[m - 1]}${times ? `, ${times}` : ''}`
  }
  return p.date_text || ''
}

async function preview(env, id) {
  try {
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/hmd_setlist_preview`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_id: id }),
      cf: { cacheTtl: 60 },
    })
    if (!r.ok) return null
    return await r.json()
  } catch { return null }
}


export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const m = UUID.exec(url.pathname)
    if (!m || request.method !== 'GET') return env.ASSETS.fetch(request)

    // The app shell, whatever the path: the app reads /s/<id> itself.
    const shell = await env.ASSETS.fetch(new Request(new URL('/', url), request))
    const p = await preview(env, m[1].toLowerCase())
    if (!p || !p.title) return shell

    const when = niceDate(p)
    const title = `${p.title}${when ? ` · ${when}` : ''}`
    const parts = [p.team ? `${p.team} on HarmonieMD.` : 'On HarmonieMD.']
    if (p.songs) parts.push(`${p.songs} song${p.songs === 1 ? '' : 's'}.`)
    if (p.location) parts.push(`At ${p.location}.`)
    parts.push('Tap to see the set list, confirm you are coming and practise your part.')
    const desc = parts.join(' ')
    const image = `${url.origin}/og-setlist.jpg`

    const head = [
      ['og:title', title], ['og:description', desc], ['og:type', 'website'], ['og:url', url.href],
      ['og:image', image], ['og:image:width', '1200'], ['og:image:height', '630'], ['og:site_name', 'HarmonieMD'],
    ].map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`).join('')
      + `<meta name="twitter:card" content="summary_large_image"><meta name="description" content="${esc(desc)}">`

    const res = new HTMLRewriter()
      .on('title', { element(el) { el.setInnerContent(`${title} | HarmonieMD`) } })
      .on('head', { element(el) { el.append(head, { html: true }) } })
      .transform(shell)
    const out = new Response(res.body, res)
    out.headers.set('Cache-Control', 'public, max-age=60')
    return out
  },
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
