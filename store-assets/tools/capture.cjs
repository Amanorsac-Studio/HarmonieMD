const { chromium } = require('playwright')
const path = require('path')
const { setup, unknown, OUT } = require('./shoot.cjs')
const devices = {
  iphone: { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  ipad: { viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}
;(async () => {
  const only = process.argv[2]
  const browser = await chromium.launch()
  for (const [name, opts] of Object.entries(devices)) {
    if (only && only !== name) continue
    const ctx = await browser.newContext(opts)
    await setup(ctx)
    const page = await ctx.newPage()
    page.on('pageerror', e => console.log(name, 'pageerror', e.message))
    const shot = async (n) => { await page.waitForTimeout(1500); await page.screenshot({ path: path.join(OUT, `${name}-${n}.png`) }); console.log('shot', name, n) }
    const nav = (label) => page.locator('button:visible').filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) }).last().click()
    await page.goto('http://localhost:4173/'); await page.waitForTimeout(2500)
    await shot('2-setlists')
    await page.getByText('Open ›').first().click(); await shot('3-setlist')
    await nav('Explore'); await shot('1-explore')
    await nav('Team'); await shot('5-team')
    await nav('(Services|Setlists)'); await page.getByText('Open ›').first().click(); await page.waitForTimeout(1200)
    await page.locator('button:visible', { hasText: 'Open Player' }).first().click(); await page.waitForTimeout(4000); await shot('4-studio')
    await page.locator('button:visible', { hasText: 'Classic View' }).first().click(); await page.waitForTimeout(3000); await shot('6-practice')
    await ctx.close()
  }
  console.log('unknown:', [...unknown])
  await browser.close()
})()
