const { chromium } = require('playwright')
const path = require('path')
const { setup, unknown, OUT } = require('./shoot.cjs')
const devices = {
  iphone: { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  ipad: { viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}
// The app look (?app=ios). Chromium has no safe areas, so stand in the
// device's status bar / home indicator insets and draw a plain status bar.
const insets = { iphone: [62, 34], ipad: [24, 20] }
function chrome([top, bottom]) {
  const css = `html.app{--sat:${top}px!important;--sab:${bottom}px!important}
  #fake-sb{position:fixed;top:0;left:0;right:0;height:${top}px;z-index:99999;pointer-events:none;display:flex;align-items:center;justify-content:space-between;padding:0 ${top > 40 ? 34 : 22}px ${top > 40 ? 4 : 0}px;font:600 ${top > 40 ? 17 : 13}px -apple-system,'SF Pro Text',system-ui,sans-serif;color:#000}
  .theme-dark-screen ~ #fake-sb,body.dark-sb #fake-sb{color:#fff}
  #fake-sb .r{display:flex;gap:6px;align-items:center}`
  const bar = `<span>9:41</span><span class="r"><svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="currentColor"/><rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="currentColor"/><rect x="10" y="3" width="3" height="9" rx="1" fill="currentColor"/><rect x="15" y="0" width="3" height="12" rx="1" fill="currentColor"/></svg><svg width="16" height="12" viewBox="0 0 16 12"><path d="M8 11.5 5.6 9a3.4 3.4 0 0 1 4.8 0L8 11.5Zm-4.2-4.3L2.2 5.6a8.2 8.2 0 0 1 11.6 0l-1.6 1.6a5.9 5.9 0 0 0-8.4 0ZM.4 3.8-1 2.2a10.8 10.8 0 0 1 18 0l-1.4 1.6A8.6 8.6 0 0 0 .4 3.8Z" fill="currentColor"/></svg><svg width="27" height="13" viewBox="0 0 27 13"><rect x=".5" y=".5" width="23" height="12" rx="3.5" stroke="currentColor" opacity=".4" fill="none"/><rect x="2" y="2" width="20" height="9" rx="2" fill="currentColor"/><rect x="25" y="4.5" width="1.5" height="4" rx=".75" fill="currentColor" opacity=".4"/></svg></span>`
  return [css, bar]
}
;(async () => {
  const only = process.argv[2]
  const browser = await chromium.launch()
  for (const [name, opts] of Object.entries(devices)) {
    if (only && only !== name) continue
    const ctx = await browser.newContext(opts)
    await setup(ctx)
    await ctx.addInitScript(([css, bar]) => { document.addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st)
      const sb = document.createElement('div'); sb.id = 'fake-sb'; sb.innerHTML = bar; document.body.appendChild(sb)
      new MutationObserver(() => document.body.classList.toggle('dark-sb', !!document.querySelector('.theme-dark-screen, .edit-window'))).observe(document.body, { subtree: true, childList: true, attributes: true })
    }) }, chrome(insets[name]))
    const page = await ctx.newPage()
    page.on('pageerror', e => console.log(name, 'pageerror', e.message))
    const shot = async (n) => { await page.waitForTimeout(1500); await page.screenshot({ path: path.join(OUT, `${name}-${n}.png`) }); console.log('shot', name, n) }
    const nav = (label) => page.locator('.nb-tabs button:visible, .sidebar button:visible').filter({ hasText: label }).first().click()
    await page.goto('http://localhost:4173/?app=ios'); await page.waitForTimeout(2500)
    await shot('2-setlists')
    await page.getByText(/^Open( ›)?$/).first().click(); await shot('3-setlist')
    await nav('Explore'); await shot('1-explore')
    await nav('Team'); await shot('5-team')
    await nav('Setlists'); await page.getByText(/^Open( ›)?$/).first().click(); await page.waitForTimeout(1200)
    // Tapping a song opens it in the studio (MD mode); Choir Mode is the practice view.
    await page.getByText('O Come, All Ye Faithful').first().click(); await page.waitForTimeout(4000)
    // On the iPad, fit the song to the width so the tracks fill the screen.
    if (name === 'ipad') { await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'Fit')?.click()); await page.waitForTimeout(800) }
    await shot('4-studio')
    // On the phone layout the mode switch sits under the top bar, so press it from the page itself.
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'Choir Mode')?.click()); await page.waitForTimeout(3000); await shot('6-practice')
    await ctx.close()
  }
  console.log('unknown:', [...unknown])
  await browser.close()
})()
