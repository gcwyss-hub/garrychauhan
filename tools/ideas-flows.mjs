// Tries the six big ideas like a visitor: the start button, the Jeep coming apart, the rub, the weather, the parking game and the lights.
// Leaving the site is blocked, so no message is ever sent. node tools/ideas-flows.mjs <url> [phone|desktop]
import { chromium } from 'playwright-core'
const [url, kind = 'phone', only = ''] = process.argv.slice(2), phone = kind === 'phone'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'] })
let bad = 0
const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); if (!v) bad++ }
const feed = (condition, temp) => { const n = new Date(), at = h => new Date(+n + h * 36e5).toISOString(); return { properties: { currentConditions: { timestamp: { en: at(-.3) }, condition: { en: condition }, temperature: { value: { en: temp } } }, riseSet: { sunrise: { en: at(-4) }, sunset: { en: at(4) } } } } }
async function visit(path, { started = true, sky = null, notes = null, calm = false, wait = true } = {}) {
  const c = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: phone, hasTouch: phone, reducedMotion: calm ? 'reduce' : 'no-preference', acceptDownloads: true })
  c.setDefaultTimeout(9000)
  await c.route(u => !/^(localhost|127\.0\.0\.1|gcwyss-hub\.github\.io)$/.test(u.hostname), r => (sky && /weather\.gc\.ca/.test(r.request().url()) ? r.fulfill({ json: sky, headers: { 'access-control-allow-origin': '*' } }) : r.abort()))
  if (notes) await c.route('**/notes.json*', r => r.fulfill({ json: notes }))
  await c.addInitScript(s => {
    if (s) sessionStorage.started = 1
    window.__opened = []; window.__shared = []; window.__noise = []
    window.open = u => { window.__opened.push(u); return { opener: null } }
    navigator.canShare = d => !!d?.files?.length; navigator.share = async d => { window.__shared.push((d.files || []).map(f => [f.name, f.size])) }
    const A = AudioBufferSourceNode.prototype, go = A.start; A.start = function (...a) { window.__noise.push([this.buffer.duration, this.context.state]); return go.apply(this, a) }
  }, started)
  const p = await c.newPage(); p.on('pageerror', e => ok(path + ' no page error', false, e.message))
  // the local preview answers a missing file with a web page, so look for that too
  p.on('response', r => { if (r.request().resourceType() !== 'document' && /text\/html/.test(r.headers()['content-type'] || '')) ok(path + ' no missing file', false, r.url()) })
  p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) ok(path + ' no console error', false, m.text().slice(0, 220)) })
  await p.goto(url + path, { waitUntil: 'load' }); if (wait) await p.waitForSelector('html.ready', { timeout: 40000 }); return p
}
const has = (p, c) => p.evaluate(c => document.documentElement.classList.contains(c), c)
const v = (p, n) => p.evaluate(n => +getComputedStyle(document.documentElement).getPropertyValue(n), n)
const seen = (p, s) => p.locator(s).evaluate(e => { const c = getComputedStyle(e); return c.visibility !== 'hidden' && +c.opacity > .5 && e.getClientRects().length > 0 })
const push = (p, s) => (phone ? p.tap(s) : p.click(s))

const engine = async () => {
  const p = await visit('', { started: false }); await p.waitForSelector('#push.ready')
  ok('start: opens dark with one button', await has(p, 'dim') && await seen(p, '#push') && !(await seen(p, '.name')) && await v(p, '--dark') === 1)
  await push(p, '#push'); await p.waitForTimeout(3600)
  const n = await p.evaluate(() => window.__noise); ok('start: the engine is heard, from the tap', n.length === 1 && n[0][0] > 5 && n[0][1] === 'running', JSON.stringify(n))
  ok('start: lights on, there he is', !(await has(p, 'dim')) && await seen(p, '.name') && await seen(p, '.herocopy') && !(await p.isVisible('#push')))
  await p.reload(); await p.waitForSelector('html.ready'); ok('start: only once per visit', !(await has(p, 'dim')) && await seen(p, '.name')); await p.context().close()
}
const quiet = async () => {
  const p = await visit('', { started: false }); await p.waitForSelector('#push.ready'); await push(p, '#mute'); ok('start: sound can be turned off', await p.textContent('#mute') === 'Sound off')
  await push(p, '#push'); await p.waitForTimeout(2600); ok('start: and it stays silent', (await p.evaluate(() => window.__noise.length)) === 0 && !(await has(p, 'dim'))); await p.context().close()
  const q = await visit('', { started: false }); await push(q, '#skipstart'); await q.waitForTimeout(300); ok('start: Skip works', !(await has(q, 'dim')) && (await q.evaluate(() => window.__noise.length)) === 0); await q.context().close()
  const r = await visit('', { started: false }); await r.mouse.wheel(0, 500); await r.waitForTimeout(500); ok('start: scrolling past it is fine', !(await has(r, 'dim'))); await r.context().close()
  const k = await visit('', { started: false }); await k.waitForSelector('#push.ready'); await k.focus('#push'); await k.keyboard.press('Enter'); await k.waitForTimeout(2300); ok('start: works from the keyboard', !(await has(k, 'dim'))); await k.context().close()
  const d = await visit('?no3d', { started: false, wait: false }); await d.waitForTimeout(1200); ok('start: no button without 3D', !(await has(d, 'dim')) && await seen(d, '.name')); await d.context().close()
}
const apart = async () => {
  const p = await visit(''), at = t => p.evaluate(t => { const e = document.querySelector('#apart'); scrollTo({ top: e.getBoundingClientRect().top + scrollY + t * (e.offsetHeight - innerHeight), behavior: 'instant' }) }, t)
  const parts = await p.locator('#apart a[href]').evaluateAll(a => a.map(x => x.getAttribute('href'))), found = new Set(); let two = 0
  for (let t = .02; t < 1; t += .035) { await at(t); await p.waitForTimeout(260); const on = await p.evaluate(() => [...document.querySelectorAll('#apart .part')].filter(e => +getComputedStyle(e).opacity > .5 && getComputedStyle(e).visibility !== 'hidden').map(e => e.dataset.part)); on.forEach(x => found.add(x)); if (on.length > 1) two++ }
  ok('apart: all eight steps show', found.size === 8, [...found].join()); ok('apart: one at a time', two === 0, two); ok('apart: every part has a page', new Set(parts).size >= 8, parts.join())
  await at(.5); await p.waitForTimeout(700)
  const target = await p.evaluate(() => { for (const e of document.querySelectorAll('#apart a.part .btn')) { const r = e.getBoundingClientRect(), s = getComputedStyle(e.closest('.part')); if (+s.opacity > .5 && s.visibility !== 'hidden' && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) return [r.x + r.width / 2, r.y + r.height / 2, e.closest('a').href] } })
  ok('apart: its button can be pressed', !!target); if (target) { await p.mouse.click(target[0], target[1]); await p.waitForURL(target[2]); ok('apart: and it goes there', true) } await p.context().close()
}
const weather = async () => {
  const words = async (sky, n) => { const p = await visit('', { sky }); await p.waitForTimeout(1500); const r = { line: (await p.textContent('#now')).trim(), grey: await v(p, '--grey'), dark: await v(p, '--dark') }; await p.context().close(); return r }
  const [rain, sun, none] = await Promise.all([words(feed('Light Rain', 7.6)), words(feed('Sunny', 21)), words(null)])
  ok('weather: rain is told and seen', rain.line === "It's 8° and raining in Vancouver." && rain.grey > .7 && rain.dark < .1, JSON.stringify(rain))
  ok('weather: sun is blue sky', sun.line === "It's 21° and sunny in Vancouver." && sun.grey === 0 && sun.dark < .1, JSON.stringify(sun)); ok('weather: no answer, no made-up line', none.line === '', JSON.stringify(none))
}
const rub = async () => {
  const p = await visit('work/?dev', { wait: false }); await p.locator('#rub').scrollIntoViewIfNeeded(); await p.waitForFunction(() => window.__rub?.state().playing, null, { timeout: 12000 }); ok('rub: the phone video plays without sound', await p.evaluate(() => !__rub.v.paused && __rub.v.muted))
  const r = await p.locator('#rub').boundingBox(); await p.mouse.move(r.x + r.width * .2, r.y + r.height * .3); await p.mouse.down(); await p.mouse.move(r.x + r.width * .8, r.y + r.height * .3, { steps: 10 }); ok('rub: a finger is felt', (await p.evaluate(() => __rub.state().touched)) === true); await p.mouse.up()
  await p.click('#rubshow'); await p.waitForTimeout(1500); ok('rub: the button brings the video into view', await p.evaluate(() => { const r = document.querySelector('#rub').getBoundingClientRect(); return r.top > -4 || r.bottom <= innerHeight + 4 && r.height > innerHeight })); ok('rub: the whole edit at once', (await p.evaluate(() => __rub.state().whole)) > .98 && !/whole/.test(await p.textContent('#rubshow')), await p.textContent('#rubshow'))
  await p.click('#rubshow'); await p.waitForTimeout(1500); ok('rub: and back', (await p.evaluate(() => __rub.state().whole)) < .02); await p.context().close()
}
// drives with the real keys: down the lane, left, straight into the yellow spot
const parkit = async () => {
  const p = await visit('park/?dev'); ok('park: nothing covers Start', await p.evaluate(() => { const r = document.querySelector('#pgo').getBoundingClientRect(); return document.querySelector('#pgo').contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }))
  await push(p, '#pgo'); await p.waitForTimeout(400); ok('park: the clock waits for you', (await p.textContent('#clock')) === '0.0')
  if (phone) ok('park: nothing covers the pedals and wheel', await p.evaluate(() => ['.goer', '[data-gas="-1"]', '#wheel'].every(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.bottom <= innerHeight && (e.contains(t) || t?.closest('.game3d') && !t.closest('.dock')) })))
  await p.evaluate(() => { const down = new Set(), key = (c, on) => { if (on === down.has(c)) return; on ? down.add(c) : down.delete(c); dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: c, bubbles: true })) }
    const T = { x: -18.5, z: -5.52 }; const f = () => { const c = __park.car(); if (c.done) { for (const k of [...down]) key(k, false); return }
      const turning = c.z < T.z + 3.5, near = turning && c.h < -Math.PI + .6, gap = c.x - T.x, s = turning ? (near ? (-Math.PI - c.h) * 2.5 + (c.z - T.z) * .6 : -1) : 0, want = !turning ? 4.2 : near ? Math.max(0, Math.min(2.2, gap * 1.1)) : 2.2
      const tap = Math.random() < Math.abs(s); key('ArrowLeft', s < 0 && tap); key('ArrowRight', s > 0 && tap); key('ArrowUp', !(near && gap < .15) && c.v < want); key('ArrowDown', (near && gap < .15 && c.v > .1) || c.v > want + 1); requestAnimationFrame(f) }; f() })
  await p.waitForSelector('#pend:not([hidden])', { timeout: 70000 }); const won = await p.textContent('#pwon'); console.log('      parked:', won, '/', await p.textContent('#psay')); ok('park: it can really be parked', /^\d+\.\d seconds$/.test(won))
  if (phone) { await p.tap('#pshare'); await p.waitForFunction(() => window.__shared.length, null, { timeout: 9000 }); const s = await p.evaluate(() => window.__shared[0]); ok('park: the story picture is made', s[0][0] === 'parked.jpg' && s[0][1] > 40000, JSON.stringify(s)) }
  else { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#pshare')]); ok('park: the story picture downloads', d.suggestedFilename() === 'parked.jpg') }
  await push(p, '#pagain'); await p.waitForTimeout(400); ok('park: go again', await p.isHidden('#pend') && (await p.textContent('#clock')) === '0.0'); await p.reload(); await p.waitForSelector('html.ready'); ok('park: remembers your best', /best so far/.test(await p.textContent('#pbest'))); await p.context().close()
  const q = await visit('park/?no3d', { wait: false }); await q.waitForSelector('html.no3d'); ok('park: honest without 3D', /can't show/.test(await q.textContent('#phow')) && await q.isHidden('#pgo')); await q.context().close()
}
const lights = async () => {
  const to = p => p.evaluate(() => document.querySelector('#lights').scrollIntoView({ behavior: 'instant' }))
  const e = await visit(''); await to(e); await e.waitForTimeout(900); ok('lights: empty is said honestly', (await e.textContent('#lightline')) === 'No lights yet. Be the first.' && await e.locator('#hits button').count() === 0)
  await push(e, '#leave'); await e.click('#lightform [data-via=whatsapp]'); ok('lights: an empty note is stopped', /few words/.test(await e.textContent('#lightstatus')) && !(await e.evaluate(() => window.__opened.length)))
  await e.fill('#lnote', 'Test <b>note</b> & more'); await e.fill('#lname', 'Tester'); await e.click('#lightform [data-via=whatsapp]'); const u = await e.evaluate(() => decodeURIComponent(window.__opened.at(-1) || ''))
  ok('lights: WhatsApp has the note', u.startsWith('https://wa.me/12368634207?text=') && u.includes('Tester') && u.includes('& more'), u); ok('lights: says only you see it', /only you can see it/.test(await e.textContent('#lightstatus')))
  await e.keyboard.press('Escape'); await e.waitForTimeout(600); ok('lights: yours is on, count stays honest', await e.locator('#hits button').count() === 1 && (await e.textContent('#lightline')) === "One light so far, and it's yours." && /Only you/.test(await e.textContent('#lightnote'))); await e.context().close()
  const p = await visit('', { notes: Array.from({ length: 12 }, (_, i) => ({ name: `Test ${i + 1}`, note: `Test note ${i + 1}` })) }); await to(p); await p.waitForTimeout(2200); const h = p.locator('#hits button:not([hidden])'), n = await h.count(); ok('lights: all twelve are on the lot', n === 12, n)
  let good = 0, last = ''; for (let i = 0; i < n; i++) { const r = await h.nth(i).boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2, hit = await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('#hits button'), [x, y]); if (hit) { await p.mouse.click(x, y); last = await p.textContent('#lightnote'); if (last.startsWith(`Test note ${i + 1}Test`)) good++ } }
  ok('lights: every one can be tapped', good === n, `${good} of ${n}`); ok('lights: the note is shown', /Test note \d+Test \d+/.test(last), last); await p.context().close()
}
// A phone set to show pages at 75% counts as 587 wide. His face has to stay on it while the words come up.
const hi = async () => { if (!phone) return
  const p = await visit(''); for (const [width, height] of [[587, 985], [390, 664], [360, 560]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(500)
    const r = await p.evaluate(() => { const h = document.querySelector('#about h2'), f = document.querySelector('#about figure'); scrollTo({ top: h.getBoundingClientRect().top + scrollY - f.offsetHeight * .55, behavior: 'instant' }); const a = f.getBoundingClientRect(), t = h.getBoundingClientRect(); return { photo: Math.round(a.top), title: Math.round(t.top), face: Math.round(a.top + a.height * .36), wide: document.documentElement.scrollWidth - innerWidth } })
    ok(`hi: his face stays on the screen at ${width}`, r.photo >= -1 && r.title > r.face && r.wide <= 0, JSON.stringify(r)) } await p.context().close() }
const calm = async () => { const p = await visit('', { calm: true, started: false }); await p.waitForTimeout(500); ok('calm: no dark start for people who asked for less motion', !(await has(p, 'dim')) && await seen(p, '.name')); await p.context().close() }

const run = f => f().catch(e => ok(f.name, false, e.message.slice(0, 300)))
const lanes = [[parkit], [engine, quiet, calm, hi], [apart, weather, rub, lights]].map(l => l.filter(f => !only || only.split(',').includes(f.name)))
await Promise.all(lanes.map(async l => { for (const f of l) await run(f) }))
console.log(bad ? `${bad} FAILED` : 'all ok'); await b.close(); process.exit(bad ? 1 : 0)
