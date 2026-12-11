const { chromium } = require('playwright')
const path = require('path')
const { tables, filterRows, wav, cover, ME, T } = require('./mock.cjs')
const OUT = path.join(__dirname, 'out')
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const exp = Math.floor(Date.now() / 1000) + 3600 * 24 * 300
const user = { id: ME, aud: 'authenticated', role: 'authenticated', email: 'ama@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const jwtTok = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, exp, role: 'authenticated', aud: 'authenticated' })}.sig`
const session = { access_token: jwtTok, refresh_token: 'r', token_type: 'bearer', expires_in: 3600 * 24 * 300, expires_at: exp, user }
const plan = { tier: 'team', effective: 'team', member_cap: 30, members: 8, storage_used: 2.4e9, storage_cap: 25e9, trial_ends_at: null, plan_paid_until: '2027-12-01T00:00:00Z', extra_storage_gb: 0 }
const unknown = new Set()

async function setup(ctx) {
  await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v) } catch {} }, ['harmoniemd-auth', JSON.stringify(session)])
  await ctx.route('https://krqpqiazohafojnjybuz.supabase.co/**', async (route) => {
    const req = route.request(), url = req.url(), u = new URL(url)
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    if (u.pathname.startsWith('/auth/v1/user')) return json(user)
    if (u.pathname.startsWith('/auth/v1/token')) return json(session)
    if (u.pathname.startsWith('/rest/v1/rpc/hmd_team_plan')) return json(plan)
    if (u.pathname.startsWith('/rest/v1/rpc/')) { unknown.add(u.pathname); return json(null) }
    const m = /^\/rest\/v1\/([a-z_]+)/.exec(u.pathname)
    if (m) {
      if (req.method() !== 'GET' && req.method() !== 'HEAD') return json([])
      if (!(m[1] in tables)) unknown.add(m[1])
      const rows = filterRows(tables[m[1]] || [], url)
      if ((req.headers()['accept'] || '').includes('vnd.pgrst.object')) return json(rows[0] || null, rows[0] ? 200 : 406)
      return json(rows)
    }
    const cv = /covers\/(s\d+)\.svg$/.exec(u.pathname)
    if (cv) return route.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: cover(cv[1]) })
    if (u.pathname.startsWith('/storage/')) { unknown.add('storage ' + u.pathname); return route.fulfill({ status: 404, body: '' }) }
    unknown.add(u.pathname); return json({})
  })
  await ctx.route('https://harmoniemd.amanorsac.studio/**', async (route) => {
    const u = new URL(route.request().url())
    if (u.pathname.startsWith('/api/usage')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"r2_bytes":0}' })
    const m = /\/api\/audio\/[^/]+\/(s\d+)\/([a-z_]+)-/.exec(u.pathname)
    if (m) return route.fulfill({ status: 200, contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' }, body: wav(+m[1].slice(1), m[2]) })
    unknown.add('site ' + u.pathname); return route.fulfill({ status: 404, body: '' })
  })
}

module.exports = { setup, unknown, OUT }
if (require.main === module) (async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true })
  await setup(ctx)
  const page = await ctx.newPage()
  page.on('pageerror', e => console.log('pageerror', e.message)); page.on('console', m => { if (m.type()==='error') console.log('console', m.text().slice(0,300)) }); page.on('request', r => { if (r.url().includes('/rest/')) console.log('REQ', r.method(), decodeURIComponent(r.url()).slice(40,200)) })
  await page.goto('http://localhost:4173/')
  await page.waitForTimeout(3000)
  await page.screenshot({ path: path.join(OUT, 'probe.png') })
  console.log('unknown:', [...unknown])
  console.log((await page.locator('body').innerText()).slice(0, 600))
  await browser.close()
})()
