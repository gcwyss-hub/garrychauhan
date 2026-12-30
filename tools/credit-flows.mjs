// Fills in the credit app like a customer, with a made-up person. Other websites are blocked, so nothing is ever sent.
// node tools/credit-flows.mjs <url> [phone|desktop] [folder for the finished PDF and pictures]
import { chromium } from 'playwright-core'
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
const [url, kind = 'phone', out] = process.argv.slice(2), phone = kind === 'phone'; if (out) mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: 'chrome', headless: true }); let bad = 0
const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); if (!v) bad++ }
async function visit(ua, share = phone) {
  const c = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, acceptDownloads: true, ...(ua ? { userAgent: ua } : {}) }); c.setDefaultTimeout(8000)
  const asked = []; c.on('request', r => asked.push({ url: r.url(), method: r.method(), body: r.postData() || '' }))
  await c.route(u => !/^(localhost|127\.0\.0\.1|gcwyss-hub\.github\.io)$/.test(u.hostname), r => r.abort())
  await c.addInitScript(share => { window.__shared = []; if (share) { navigator.canShare = d => !!d?.files?.length; navigator.share = async d => { for (const f of d.files) window.__shared.push({ name: f.name, type: f.type, text: d.text || '', data: await new Promise(r => { const x = new FileReader(); x.onload = () => r(x.result.split(',')[1]); x.readAsDataURL(f) }) }) } } else { navigator.canShare = undefined; navigator.share = undefined } }, share)
  const p = await c.newPage(); p.on('pageerror', e => ok('no page error', false, e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|example\.com/.test(m.text())) ok('no console error', false, m.text().slice(0, 250)) }); p.on('dialog', d => d.accept())
  await p.goto(url + 'credit/', { waitUntil: 'load' }); return { p, c, asked }
}
const push = (p, s) => (phone ? p.tap(s) : p.click(s)), seen = (p, s) => p.locator(s).isVisible(), why = p => p.locator('.why').evaluateAll(l => l.map(x => x.id.slice(4)))
// a made-up card, drawn here
const card = (p, w, h, label, color) => p.evaluate(([w, h, label, color]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = '#123'; g.font = `600 ${w / 16}px sans-serif`; g.fillText(label, w * .06, h * .2); g.font = `${w / 34}px sans-serif`; for (let i = 0; i < 8; i++) g.fillText(`Made-up line ${i + 1}, only for testing`, w * .06, h * (.32 + i * .07)); return c.toDataURL('image/jpeg', .9).split(',')[1] }, [w, h, label, color]).then(s => Buffer.from(s, 'base64'))
const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Vancouver', dateStyle: 'long' })
// a loop drawn with a finger (real touches) or a mouse
async function stroke(p, pts) {
  await p.locator('#pad').evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await p.waitForTimeout(250); const y0 = await p.evaluate(() => scrollY), b = await p.locator('#pad').boundingBox(), P = pts.map(([x, y]) => ({ x: b.x + b.width * x, y: b.y + b.height * y }))
  if (phone) { const t = await p.context().newCDPSession(p), s = (type, q) => t.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [q] : [] }); await s('touchStart', P[0]); for (const q of P.slice(1)) await s('touchMove', q); await s('touchEnd') } else { await p.mouse.move(P[0].x, P[0].y); await p.mouse.down(); for (const q of P.slice(1)) await p.mouse.move(q.x, q.y); await p.mouse.up() }
  await p.waitForTimeout(150); return Math.abs(await p.evaluate(() => scrollY) - y0)
}
const sign = p => stroke(p, Array.from({ length: 40 }, (_, i) => [.12 + i * .017, .5 + .28 * Math.sin(i / 3)])), dot = p => stroke(p, [[.5, .5], [.505, .5]])
// the words of the permission, put back together from the lines in the PDF
const said = s => { const l = [...s.matchAll(/\/[BR] 10\.5 Tf 54 [\d.]+ Td \((.*?)\) Tj/g)].map(m => m[1].replace(/\\([()\\])/g, '$1')), i = l.findIndex(x => x.startsWith('I give ')); return l.slice(i).join('').replace(/\s+/g, '') }
const person = { fullname: 'Zoé Test Person', bday: '9', byear: '1995', cell: '604 555 0100', email: 'test@example.com', sin: '046454286', street: '1 Test Street, unit 4', city: 'Surrey', postal: 'v3t1a1', homepay: '1500', homeyears: '1', homemonths: '4', employer: 'Test Company', jobtitle: 'Driver', income: '5200', jobyears: '0', jobmonths: '8', otherincome: 'Child tax', otheramount: '450', vehicle: 'Used SUV', down: '2000' }
const fill = async (p, a = person) => { for (const [id, v] of Object.entries(a)) { await p.locator('#' + id).fill(v); await p.locator('#' + id).blur() } await p.selectOption('#bmonth', '4'); await push(p, '#home button[data-id=rent]') }

async function full() {
  const { p, c, asked } = await visit(); if (out) await p.screenshot({ path: `${out}/top-${kind}.png` })
  await push(p, '#make'); await p.waitForTimeout(700); const first = await why(p); ok('empty: every needed box is marked', first.length === 15 && first[0] === 'fullname', first.join()); ok('empty: no file', !(await seen(p, '#ready')))
  ok('empty: the first one is on the screen', await p.waitForFunction(() => { const r = document.querySelector('#why-fullname').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight }, null, { timeout: 4000 }).then(() => true, () => false)); if (out) await p.screenshot({ path: `${out}/wrong-${kind}.png` })
  ok('boxes for the place before are hidden', !(await seen(p, '#homebefore')) && !(await seen(p, '#jobbefore')))
  await fill(p); ok('under 3 years: both boxes come', await seen(p, '#homebefore') && await seen(p, '#jobbefore')); ok('numbers are tidied', await p.inputValue('#sin') === '046 454 286' && await p.inputValue('#homepay') === '$1,500' && await p.inputValue('#cell') === '604-555-0100' && await p.inputValue('#postal') === 'V3T 1A1')
  await p.fill('#sin', '046 454 287'); await push(p, '#make'); await p.waitForTimeout(300); ok('left to fix: SIN, the places before, the signature', (await why(p)).join() === 'sin,homebefore,jobbefore,sign', (await why(p)).join())
  await p.fill('#sin', '046454286'); await p.fill('#homebefore', '22 Old Road, Delta BC, 3 years'); await p.fill('#jobbefore', 'Old Company, 2 years'); await dot(p); ok('a dot is not a signature', (await why(p)).join() === 'sign'); await push(p, '#signclear'); ok('signing does not scroll the page', await sign(p) < 2); if (out) await p.screenshot({ path: `${out}/sign-${kind}.png` }); ok('fixing a box takes the mark away', !(await why(p)).length, (await why(p)).join())
  await p.setInputFiles('#licence', [{ name: 'front.jpg', mimeType: 'image/jpeg', buffer: await card(p, 1600, 1000, 'SAMPLE LICENCE', '#cde4f5') }]); await p.locator('#licencelist li').first().waitFor()
  await p.setInputFiles('#stubs', [{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: await card(p, 1200, 2600, 'SAMPLE PAY STUB', '#fff') }, { name: 'virus.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }]); await p.waitForTimeout(700); ok('a wrong file is refused, the good one stays', await p.locator('#stubslist li').count() === 1 && /Only photos and PDFs/.test(await p.textContent('#paperstatus')), await p.textContent('#paperstatus'))
  await p.setInputFiles('#stubs', [{ name: 'stub.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%made up\n%%EOF') }]); await p.locator('#stubslist li').nth(1).waitFor()
  if (out) await p.locator('#stubslist').scrollIntoViewIfNeeded().then(() => p.screenshot({ path: `${out}/papers-${kind}.png` }))
  await push(p, '#make'); await p.locator('#ready').waitFor(); await p.waitForTimeout(700); if (out) await p.screenshot({ path: `${out}/ready-${kind}.png` })
  const chat = await p.getAttribute('#openchat', 'href'); ok('the chat link has the name and nothing private', chat.startsWith('https://wa.me/12368634207?text=') && !/046|454|1995|5200|5,200|Surrey|example|555/.test(decodeURIComponent(chat.split('text=')[1])), chat)
  let got; if (phone) { await push(p, '#sharefile'); await p.waitForFunction(() => window.__shared.length === 2); got = await p.evaluate(() => window.__shared) } else { ok('computer: save instead of share', !(await seen(p, '#sharefile')) && await seen(p, '#saveit')); const dl = []; p.on('download', d => dl.push(d)); await push(p, '#saveit [data-save]'); for (let i = 0; i < 40 && dl.length < 2; i++) await p.waitForTimeout(100); got = await Promise.all(dl.map(async d => ({ name: d.suggestedFilename(), data: readFileSync(await d.path()).toString('base64') }))) }
  ok('two files: the app and the PDF pay stub', got.length === 2 && got.some(f => f.name === 'Credit app - Zoé Test Person.pdf') && got.some(f => f.name === 'Pay stub 2 - Zoé Test Person.pdf'), got.map(f => f.name).join())
  const pdf = Buffer.from(got.find(f => /^Credit/.test(f.name)).data, 'base64'), s = pdf.toString('latin1'); if (out) writeFileSync(`${out}/app-${kind}.pdf`, pdf)
  for (const t of ['Zo\\351 Test Person', 'April 9, 1995', '604-555-0100', 'test@example.com', '046 454 286', 'Rent', '$1,500', '1 year, 4 months', '22 Old Road', 'Test Company', '8 months', 'Old Company', '$5,200 before tax', 'Child tax, $450 a month', 'Used SUV', '$2,000', 'Permission to check my credit', 'Marine Chrysler Dodge Jeep Ltd. \\(Dealer #9121\\)', 'Signature', 'Date signed, at ', 'Sent as separate files: Pay stub 2.', day]) if (!s.includes(t)) ok('PDF has ' + t, false)
  ok('PDF: the signature is drawn above the line, under the bold permission', / w 1 J 1 j [\d. ]+ m [\d. ]+ c/.test(s) && /\/B 10\.5 Tf[^\n]*I give Marine/.test(s))
  ok('page and PDF say the same words', await p.evaluate(() => document.querySelector('#permit').textContent.replace(/\s+/g, '')) === said(s), said(s).slice(0, 200))
  ok('PDF: 4 pages, photos inside', /\/Count 4 /.test(s) && s.match(/DCTDecode/g).length === 2, s.match(/\/Count \d+/)?.[0])
  ok('more files: says to check for all of them', /all 2 files|Add all 2 files/.test(await p.textContent('#sharestatus')), await p.textContent('#sharestatus'))
  await p.fill('#income', '6000'); await p.locator('#income').press('End'); await p.keyboard.type('00'); ok('changing an answer takes the old file away, and keeps saying so', !(await seen(p, '#ready')) && /make a new file/.test(await p.textContent('#sendstatus')))
  ok('changing an answer takes the signature away', await p.evaluate(() => document.querySelector('#signclear').hidden) && /sign again/.test(await p.textContent('#signstatus'))); await push(p, '#make'); await p.waitForTimeout(400); ok('a new file needs a new signature', (await why(p)).join() === 'sign' && !(await seen(p, '#ready')), (await why(p)).join())
  await sign(p); ok('signing again takes the note away', !(await p.textContent('#signstatus'))); await push(p, '#make'); await p.locator('#ready').waitFor()
  const kept = await p.evaluate(async () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, (await indexedDB.databases?.()) || [], await caches.keys()])); ok('nothing is kept in the browser', !/046|1995|Zo|example\.com|5200|6000/.test(kept), kept)
  ok('nothing was sent anywhere', asked.every(r => r.method === 'GET' && !r.body && (r.url.startsWith(url.replace(/garrychauhan\/$/, '')) || r.url.startsWith('blob:') || r.url.startsWith('data:'))) && !asked.some(r => /046|Zo%C3|example\.com/.test(r.url)), asked.filter(r => r.method !== 'GET' || !r.url.startsWith(url)).map(r => r.url.slice(0, 90)).join())
  ok('the browser itself refuses to send to another site', await p.evaluate(() => { const l = []; addEventListener('securitypolicyviolation', e => l.push(e.violatedDirective)); return fetch('https://example.com/?x=1').then(() => false, () => new Promise(r => setTimeout(() => r(l.includes('connect-src')), 100))) }))
  await push(p, '#clear'); await p.waitForTimeout(500); ok('clear empties everything', await p.evaluate(() => [...document.querySelectorAll('#creditform input:not([type=checkbox]),#creditform textarea')].every(i => !i.value) && document.querySelector('#signclear').hidden && document.querySelector('#initialsbox').hidden && !document.querySelector('.papers li') && document.querySelector('#ready').hidden && document.querySelector('#province').value === 'BC')); await c.close()
}
async function small() {
  const { p, c } = await visit(); await fill(p, { ...person, sin: '', homeyears: '5', homemonths: '', jobyears: '4', jobmonths: '', otherincome: '', otheramount: '', vehicle: '', down: '' }); await push(p, '#signswap'); ok('initials: the drawing box makes room', !(await seen(p, '#pad')) && await seen(p, '#initials')); await push(p, '#make'); await p.waitForTimeout(300); ok('initials: empty is stopped, and the box says why', (await why(p)).join() === 'sign' && await p.getAttribute('#initials', 'aria-describedby') === 'why-sign', (await why(p)).join())
  await p.fill('#initials', '👍'); await push(p, '#make'); await p.waitForTimeout(300); ok('initials: an emoji is not a signature', /English letters/.test(await p.textContent('#why-sign')) && await p.inputValue('#initials') === '👍'); await p.fill('#initials', 'ZTP'); await push(p, '#make'); await p.locator('#ready').waitFor()
  ok('works without SIN, papers and car', /driver's licence and your last 3 pay stubs/.test(await p.textContent('#missing'))); await c.close()
  const q = await visit('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0'); ok('inside Instagram: says to open the normal browser', await seen(q.p, '#inapp') && /Safari/.test(await q.p.textContent('#inapp'))); if (out) await q.p.screenshot({ path: `${out}/insta-${kind}.png` }); await q.c.close()
}
// the phone turns, the day changes
async function later() {
  const { p, c } = await visit(); await stroke(p, Array.from({ length: 12 }, (_, i) => [.5 + i * .002, .9 - i * .07])); await push(p, '#make'); await p.waitForTimeout(300); ok('a swipe to scroll is not a signature', (await why(p)).includes('sign'))
  await sign(p); await push(p, '#signswap'); ok('initials: no Clear it from the drawing', !(await seen(p, '#signclear'))); await push(p, '#signswap'); ok('switching twice starts empty', !(await seen(p, '#signclear'))); await sign(p)
  const ink = () => p.evaluate(() => { const c = document.querySelector('#pad canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 99) { const x = (i >> 2) % c.width, y = Math.floor((i >> 2) / c.width); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) } return [x0, x1, y0, y1] })
  const a = await ink(); await p.setViewportSize(phone ? { width: 844, height: 390 } : { width: 700, height: 900 }); await p.waitForTimeout(400); const z = await ink(), shape = i => (i[1] - i[0]) / (i[3] - i[2]); ok('turning the phone keeps the whole signature', z[1] > z[0] && Math.abs(shape(a) / shape(z) - 1) < .06, JSON.stringify([a, z])); await p.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }); await p.waitForTimeout(400); const y = await ink(); ok('and back again', Math.abs(shape(a) / shape(y) - 1) < .06, JSON.stringify([a, y]))
  await p.evaluate(() => { const D = Date; window.Date = class extends D { constructor(...x) { x.length ? super(...x) : super(D.now() + 864e5) } } }); await push(p, '#make'); await p.waitForTimeout(400); ok('signed yesterday: asks to sign again, the old one is gone', /another day/.test(await p.textContent('#why-sign')) && !(await seen(p, '#signclear'))); await sign(p); ok('a new one gets the new date', (await p.textContent('#signday')) !== day && !(await why(p)).includes('sign')); await c.close()
}
// they look at another page and come back, before and after saving
async function back() {
  const { p, c } = await visit(); await fill(p); await sign(p); const all = () => p.evaluate(() => [...document.querySelectorAll('#creditform input:not([type=file]),#creditform textarea')].map(i => i.value).join('|'))
  const was = await all(); await p.goto(url + 'first-car/'); await p.goBack(); await p.waitForTimeout(600); const now = await all(); ok('coming back: all the answers are there, or none', now === was || !now.replaceAll('|', ''), now)
  await p.fill('#fullname', 'Someone Else'); await push(p, '#make'); await p.waitForTimeout(300); ok('another name needs another signature', (await why(p)).includes('sign'))
  await p.fill('#email', 'wrong'); await sign(p); await push(p, '#make'); await p.waitForTimeout(300); const m = await why(p); await p.fill('#email', 'test@example.com'); ok('fixing a marked box keeps the signature', m.includes('email') && !m.includes('sign') && await seen(p, '#signclear'), m.join()); await c.close()
}
// every way in
async function ways() {
  const { p, c } = await visit(); for (const from of ['', 'first-car/', 'buying/', 'questions/']) { await p.goto(url + from, { waitUntil: 'domcontentloaded' }); ok(`link from ${from || 'home'}`, await p.locator('main a[href$="credit/"], footer a[href$="credit/"]').count() > 0 && await p.locator('dialog.menu a[href$="credit/"]').count() === 1) } await c.close()
}
await Promise.all([full, small, later, back, ways].map(f => f().catch(e => ok(f.name, false, e.message.slice(0, 400)))))
await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0)
