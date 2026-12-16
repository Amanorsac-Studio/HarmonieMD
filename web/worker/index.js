// harmoniemd Worker: serves the web app (static assets), stores songs and
// parts in HarmonieMD's own R2 bucket (/api/audio/...), and, for shared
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

// ── Audio files in R2 ────────────────────────────────────────────────
// Key: <team id>/<song id>/<lane>-<time>.<ext>. Reading is open, like the
// Supabase bucket it replaces (the names cannot be guessed and Explore
// plays public songs to guests). Writing and deleting need the person's
// Supabase sign-in; hmd_r2_access (migration 017) says whether their role
// allows this lane and how much room the team has.
const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const AUDIO = new RegExp(`^/api/audio/(${ID})/(${ID})/([a-z_]+)-(\\d{10,16})\\.(wav|mp3|m4a|aac|ogg|flac|webm)$`, 'i')
const USAGE = new RegExp(`^/api/usage/(${ID})$`, 'i')
const MAX_BYTES = 50 * 1024 * 1024
const TYPES = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac', webm: 'audio/webm' }
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, range',
  'Access-Control-Expose-Headers': 'content-length, content-range, accept-ranges, etag',
  'Access-Control-Max-Age': '86400',
}
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

async function access(env, request, team, song, track, write) {
  const auth = request.headers.get('Authorization') || ''
  if (!/^Bearer\s+\S+/.test(auth)) return { ok: false, status: 401, reason: 'SIGN_IN' }
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/hmd_r2_access`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_KEY, Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_team: team, p_song: song, p_track: track, p_write: write }),
  })
  if (r.status === 401 || r.status === 403) return { ok: false, status: 401, reason: 'SIGN_IN' }
  if (!r.ok) return { ok: false, status: 503, reason: 'CHECK_FAILED' }
  const a = await r.json().catch(() => null)
  if (!a?.ok) return { ok: false, status: 403, reason: a?.reason || 'NOT_ALLOWED' }
  return a
}

async function teamBytes(env, team) {
  let total = 0, cursor
  do {
    const page = await env.AUDIO.list({ prefix: `${team}/`, cursor, limit: 1000 })
    for (const o of page.objects) total += o.size
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)
  return total
}

async function audioApi(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (!env.AUDIO) return reply(503, { error: 'STORAGE_NOT_READY' })

  const u = USAGE.exec(url.pathname)
  if (u && request.method === 'GET') {
    const a = await access(env, request, u[1].toLowerCase(), null, null, false)
    if (!a.ok) return reply(a.status, { error: a.reason })
    return reply(200, { r2_bytes: await teamBytes(env, u[1].toLowerCase()) })
  }

  const m = AUDIO.exec(url.pathname)
  if (!m) return reply(404, { error: 'NOT_FOUND' })
  const [, teamRaw, songRaw, track, , extRaw] = m
  const team = teamRaw.toLowerCase(), song = songRaw.toLowerCase(), ext = extRaw.toLowerCase()
  const key = url.pathname.slice('/api/audio/'.length).toLowerCase()

  if (request.method === 'GET' || request.method === 'HEAD') {
    const obj = await env.AUDIO.get(key, { range: request.headers, onlyIf: request.headers })
    if (!obj) return reply(404, { error: 'NOT_FOUND' })
    const h = new Headers(CORS)
    obj.writeHttpMetadata(h)
    h.set('etag', obj.httpEtag)
    h.set('accept-ranges', 'bytes')
    h.set('cache-control', 'public, max-age=31536000, immutable')   // a new recording gets a new name
    if (!('body' in obj) || !obj.body) return new Response(null, { status: 304, headers: h })
    if (obj.range && request.headers.get('range')) {
      const off = obj.range.offset ?? 0
      const len = obj.range.length ?? obj.size - off
      h.set('content-range', `bytes ${off}-${off + len - 1}/${obj.size}`)
      h.set('content-length', String(len))
      return new Response(request.method === 'HEAD' ? null : obj.body, { status: 206, headers: h })
    }
    h.set('content-length', String(obj.size))
    return new Response(request.method === 'HEAD' ? null : obj.body, { headers: h })
  }

  if (request.method === 'PUT') {
    const size = Number(request.headers.get('content-length') || 0)
    if (!size) return reply(411, { error: 'LENGTH_REQUIRED' })
    if (size > MAX_BYTES) return reply(413, { error: 'TOO_LARGE' })
    const a = await access(env, request, team, song, track, true)
    if (!a.ok) return reply(a.status, { error: a.reason })
    const used = (await teamBytes(env, team)) + Number(a.legacy_used || 0)
    if (used + size > Number(a.storage_cap || 0)) return reply(413, { error: 'STORAGE_FULL', used, cap: a.storage_cap })
    await env.AUDIO.put(key, request.body, { httpMetadata: { contentType: TYPES[ext] || 'application/octet-stream' } })
    return reply(200, { ok: true, path: `r2/${key}`, size })
  }

  if (request.method === 'DELETE') {
    const a = await access(env, request, team, song, null, true)
    if (!a.ok) return reply(a.status, { error: a.reason })
    await env.AUDIO.delete(key)
    return reply(200, { ok: true })
  }
  return reply(405, { error: 'METHOD' })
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


// Installers that live in the studio's private downloads bucket rather
// than in this repo's preview release. Only the exact files named here are
// served; nothing else in that bucket can be reached through this Worker.
const BUCKET_DOWNLOADS = {
  '/download/HarmonieMD-macOS.pkg': { key: 'HarmonieMD/HarmonieMD-0.1.0-macOS.pkg', as: 'HarmonieMD-0.1.0-macOS.pkg', type: 'application/octet-stream' },
}

async function bucketDownload(request, env, file) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 })
  const obj = request.method === 'HEAD' ? await env.INSTALLERS.head(file.key) : await env.INSTALLERS.get(file.key)
  if (!obj) return new Response('That download is not available right now.', { status: 404 })
  const h = new Headers()
  h.set('Content-Type', file.type)
  h.set('Content-Disposition', `attachment; filename="${file.as}"`)
  h.set('Content-Length', String(obj.size))
  h.set('Cache-Control', 'public, max-age=300')
  return new Response(request.method === 'HEAD' ? null : obj.body, { headers: h })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const dl = BUCKET_DOWNLOADS[url.pathname]
    if (dl) return bucketDownload(request, env, dl)
    if (url.pathname.startsWith('/api/')) {
      try { return await audioApi(request, env, url) }
      catch (e) { console.error(e); return reply(500, { error: 'SERVER' }) }
    }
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
