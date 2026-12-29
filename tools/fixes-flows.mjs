// The glitches that were found and fixed, tried again like a visitor. Leaving the site is blocked, so no message is ever sent.
// node tools/fixes-flows.mjs <url> [phone|desktop] [home,broken,park,play,forms,work]
import { chromium } from 'playwright-core'
const [url, kind = 'phone', only = ''] = process.argv.slice(2), phone = kind === 'phone'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
let bad = 0
const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); if (!v) bad++ }
async function visit(path, wait = 'html.ready') {
  const c = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: phone, hasTouch: phone }); c.setDefaultTimeout(9000)
  await c.route(u => !/^(localhost|127\.0\.0\.1|gcwyss-hub\.github\.io)$/.test(u.hostname), r => r.abort())
  await c.addInitScript(() => { sessionStorage.started = 1; window.__opened = []; window.open = u => { window.__opened.push(u); return { opener: null } }
    const g = HTMLCanvasElement.prototype.getContext; window.__gl = []; HTMLCanvasElement.prototype.getContext = function (t, ...a) { const x = g.call(this, t, ...a); if (/webgl/.test(t) && x && !window.__gl.includes(x)) window.__gl.push(x); return x } })
  const p = await c.newPage(); p.on('pageerror', e => ok(path + ' no page error', false, e.message)); await p.goto(url + path, { waitUntil: 'load' }); if (wait) await p.waitForSelector(wait, { timeout: 30000 }); return p
}
const cls = (p, c) => p.evaluate(c => document.documentElement.classList.contains(c), c), done = p => p.context().close()
const lose = p => p.evaluate(() => { window.__lost = window.__gl.map(g => g.getExtension('WEBGL_lose_context')); window.__lost.forEach(x => x.loseContext()) }), back = p => p.evaluate(() => window.__lost.forEach(x => x.restoreContext()))
const shown = (p, s) => p.locator(s).evaluate(e => { const c = getComputedStyle(e); return c.visibility !== 'hidden' && +c.opacity > .5 && e.getClientRects().length > 0 })
const push = (p, s) => (phone ? p.tap(s) : p.click(s))

async function home() {
  const p = await visit(''); await lose(p); await p.waitForTimeout(700); ok('home: the page still works when the phone drops the 3D', await cls(p, 'no3d') || !(await cls(p, 'ready')) || await shown(p, '.name'))
  await back(p); await p.waitForTimeout(2500); ok('home: the 3D comes back', await cls(p, 'ready') && !(await cls(p, 'no3d'))); await done(p)
  const q = await visit('?no3d', 'html.no3d'); ok('home: without 3D every section is there', await q.locator('.about').isVisible() && await q.locator('#book').count() === 1 && await shown(q, '.name')); await done(q)
}
async function park() {
  const p = await visit('park/?dev'); await push(p, '#pgo'); await p.waitForTimeout(300); ok('park: the round starts', await cls(p, 'driving'))
  await p.evaluate(() => window.__park.set({ time: 9, going: true })); await push(p, '#preset'); await p.waitForTimeout(300); ok('park: Start again sets the clock back', await p.evaluate(() => window.__park.car().time) < 1 && await cls(p, 'driving'))
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); ok('park: Escape ends the round and goes to Start', !(await cls(p, 'driving')) && await p.evaluate(() => document.activeElement.id) === 'pgo')
  await push(p, '#pgo'); await p.waitForTimeout(200); await lose(p); await p.waitForTimeout(700); ok('park: losing the 3D says so', !(await cls(p, 'driving')) && (await p.textContent('#phow')).length > 20 && !(await p.locator('#pgo').isVisible()))
  await back(p); await p.waitForTimeout(2500); ok('park: and it can be played again', await p.locator('#pgo').isVisible() && await p.locator('#pgo').isEnabled()); await done(p)
}
async function play() {
  const p = await visit('play/?dev'); const v = () => p.evaluate(() => JSON.stringify(window.__toy.state?.() ?? window.__toy.state)); await lose(p); await p.waitForTimeout(600); await back(p); await p.waitForTimeout(2500); ok('play: the Jeep comes back', await cls(p, 'ready'), await v()); await done(p)
}
async function work() {
  const p = await visit('work/', 'body'), v = p.locator('.shots video').first(); await v.scrollIntoViewIfNeeded(); await p.waitForTimeout(1500); const still = () => v.evaluate(e => e.paused)
  ok('work: a clip plays by itself', !(await still())); await (phone ? v.tap() : v.click()); await p.waitForTimeout(300); ok('work: a tap stops it', await still()); await (phone ? v.tap() : v.click()); await p.waitForTimeout(500); ok('work: another tap plays it', !(await still()))
  await p.evaluate(() => scrollTo(0, 0)); await p.locator('#rub, .rub').first().scrollIntoViewIfNeeded(); await p.waitForTimeout(1500); await push(p, '#rubpause'); await p.waitForTimeout(400); ok('work: Rub it can be paused', await p.evaluate(() => [...document.querySelectorAll('.rub video')].every(x => x.paused)))
  await lose(p); await p.waitForTimeout(900); ok('work: Rub it never turns into a black box', await p.evaluate(() => { const r = document.querySelector('.rub'), c = r.querySelector('canvas'); return (!c || getComputedStyle(c).opacity === '0') && [...r.querySelectorAll('video')].some(v => +getComputedStyle(v).opacity > .5) })); await done(p)
  const q = await visit('work/', 'body'); ok('work: no interest rate in the coin clip', await q.evaluate(async () => { const x = document.querySelector('video[src*=coins],video[data-src*=coins]') || [...document.querySelectorAll('video')].find(v => /coins/.test(v.outerHTML)); if (!x) return false; if (!x.src) x.src = x.dataset.src; x.preload = 'auto'; x.load(); for (let i = 0; i < 60 && !x.duration; i++) await new Promise(r => setTimeout(r, 100)); return x.duration < 3.15 })); await done(q)
}
async function forms() {
  const p = await visit('questions/', 'body'); await p.fill('#own', 'Is the tire tread fine?'); const s = p.locator('form:has(#own) .btn, #own ~ * .btn, .btn:has-text("Send on WhatsApp")').first(); await s.evaluate(e => { e.click(); e.click() }); await p.waitForTimeout(400)
  ok('forms: a double tap opens one chat', await p.evaluate(() => window.__opened.length) <= 1 && await p.evaluate(() => window.__opened.length) >= 1, await p.evaluate(() => window.__opened.length)); await done(p)
  if (phone) { const q = await visit('find/', 'body'); const f = q.locator('input[type=text], input:not([type])').last(); await f.scrollIntoViewIfNeeded(); await f.focus(); await q.waitForTimeout(500); ok('forms: the bar steps aside while you type', await q.locator('.dock').evaluate(e => e.getBoundingClientRect().top >= innerHeight)); await done(q) }
}
async function broken() {
  const c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(); await c.route('**/assets/*.js', r => r.abort()); await p.goto(url, { waitUntil: 'load' }); await p.waitForTimeout(800)
  ok('home: readable even if the scripts never arrive', await shown(p, '.name') && await shown(p, '.herocopy') && !(await cls(p, 'dim'))); await c.close()
}
const lanes = [[home, broken], [park], [play, forms], [work]].map(l => l.filter(f => !only || only.split(',').includes(f.name)))
await Promise.all(lanes.map(async l => { for (const f of l) try { await f() } catch (e) { ok(f.name, false, e.message.slice(0, 300)) } }))
await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0)
