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
const person = { fullname: 'Zoé Test Person', bday: '9', byear: '1995', cell: '604 555 0100', email: 'test@example.com', sin: '046454286', street: '1 Test Street, unit 4', city: 'Surrey', postal: 'v3t1a1', homepay: '1500', homeyears: '1', homemonths: '4', employer: 'Test Company', jobtitle: 'Driver', income: '5200', jobyears: '0', jobmonths: '8', otherincome: 'Child tax', otheramount: '450', vehicle: 'Used SUV', down: '2000' }
const fill = async (p, a = person) => { for (const [id, v] of Object.entries(a)) { await p.locator('#' + id).fill(v); await p.locator('#' + id).blur() } await p.selectOption('#bmonth', '4'); await push(p, '#home button[data-id=rent]') }

async function full() {
  const { p, c, asked } = await visit(); if (out) await p.screenshot({ path: `${out}/top-${kind}.png` })
  await push(p, '#make'); await p.waitForTimeout(700); const first = await why(p); ok('empty: every needed box is marked', first.length === 15 && first[0] === 'fullname', first.join()); ok('empty: no file', !(await seen(p, '#ready')))
  ok('empty: the first one is on the screen', await p.locator('#why-fullname').evaluate(e => { const r = e.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight })); if (out) await p.screenshot({ path: `${out}/wrong-${kind}.png` })
  ok('boxes for the place before are hidden', !(await seen(p, '#homebefore')) && !(await seen(p, '#jobbefore')))
  await fill(p); ok('under 3 years: both boxes come', await seen(p, '#homebefore') && await seen(p, '#jobbefore')); ok('numbers are tidied', await p.inputValue('#sin') === '046 454 286' && await p.inputValue('#homepay') === '$1,500' && await p.inputValue('#cell') === '604-555-0100' && await p.inputValue('#postal') === 'V3T 1A1')
  await p.fill('#sin', '046 454 287'); await push(p, '#make'); await p.waitForTimeout(300); ok('left to fix: SIN, the places before, the tick', (await why(p)).join() === 'sin,homebefore,jobbefore,agree', (await why(p)).join())
  await p.fill('#sin', '046454286'); await p.fill('#homebefore', '22 Old Road, Delta BC, 3 years'); await p.fill('#jobbefore', 'Old Company, 2 years'); await p.locator('label.agree').click({ position: { x: 16, y: 16 } }); ok('fixing a box takes the mark away', !(await why(p)).length, (await why(p)).join())
  await p.setInputFiles('#licence', [{ name: 'front.jpg', mimeType: 'image/jpeg', buffer: await card(p, 1600, 1000, 'SAMPLE LICENCE', '#cde4f5') }]); await p.locator('#licencelist li').first().waitFor()
  await p.setInputFiles('#stubs', [{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: await card(p, 1200, 2600, 'SAMPLE PAY STUB', '#fff') }, { name: 'virus.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }]); await p.waitForTimeout(700); ok('a wrong file is refused, the good one stays', await p.locator('#stubslist li').count() === 1 && /Only photos and PDFs/.test(await p.textContent('#paperstatus')), await p.textContent('#paperstatus'))
  await p.setInputFiles('#stubs', [{ name: 'stub.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%made up\n%%EOF') }]); await p.locator('#stubslist li').nth(1).waitFor()
  if (out) await p.locator('#stubslist').scrollIntoViewIfNeeded().then(() => p.screenshot({ path: `${out}/papers-${kind}.png` }))
  await push(p, '#make'); await p.locator('#ready').waitFor(); await p.waitForTimeout(700); if (out) await p.screenshot({ path: `${out}/ready-${kind}.png` })
  const chat = await p.getAttribute('#openchat', 'href'); ok('the chat link has the name and nothing private', chat.startsWith('https://wa.me/12368634207?text=') && !/046|454|1995|5200|5,200|Surrey|example|555/.test(decodeURIComponent(chat.split('text=')[1])), chat)
  let got; if (phone) { await push(p, '#sharefile'); await p.waitForFunction(() => window.__shared.length === 2); got = await p.evaluate(() => window.__shared) } else { ok('computer: save instead of share', !(await seen(p, '#sharefile')) && await seen(p, '#saveit')); const dl = []; p.on('download', d => dl.push(d)); await push(p, '#saveit [data-save]'); for (let i = 0; i < 40 && dl.length < 2; i++) await p.waitForTimeout(100); got = await Promise.all(dl.map(async d => ({ name: d.suggestedFilename(), data: readFileSync(await d.path()).toString('base64') }))) }
  ok('two files: the app and the PDF pay stub', got.length === 2 && got.some(f => f.name === 'Credit app - Zoé Test Person.pdf') && got.some(f => f.name === 'Pay stub 2 - Zoé Test Person.pdf'), got.map(f => f.name).join())
  const pdf = Buffer.from(got.find(f => /^Credit/.test(f.name)).data, 'base64'), s = pdf.toString('latin1'); if (out) writeFileSync(`${out}/app-${kind}.pdf`, pdf)
  for (const t of ['Zo\\351 Test Person', 'April 9, 1995', '604-555-0100', 'test@example.com', '046 454 286', 'Rent', '$1,500', '1 year, 4 months', '22 Old Road', 'Test Company', '8 months', 'Old Company', '$5,200 before tax', 'Child tax, $450 a month', 'Used SUV', '$2,000', 'This is not a yes to a credit check']) if (!s.includes(t)) ok('PDF has ' + t, false)
  ok('PDF: 3 pages, photos inside', /\/Count 3 /.test(s) && s.match(/DCTDecode/g).length === 2, s.match(/\/Count \d+/)?.[0])
  await p.fill('#income', '6000'); ok('changing an answer takes the old file away', !(await seen(p, '#ready'))); await push(p, '#make'); await p.locator('#ready').waitFor()
  const kept = await p.evaluate(async () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, (await indexedDB.databases?.()) || [], await caches.keys()])); ok('nothing is kept in the browser', !/046|1995|Zo|example\.com|5200|6000/.test(kept), kept)
  ok('nothing was sent anywhere', asked.every(r => r.method === 'GET' && !r.body && (r.url.startsWith(url.replace(/garrychauhan\/$/, '')) || r.url.startsWith('blob:') || r.url.startsWith('data:'))) && !asked.some(r => /046|Zo%C3|example\.com/.test(r.url)), asked.filter(r => r.method !== 'GET' || !r.url.startsWith(url)).map(r => r.url.slice(0, 90)).join())
  ok('the browser itself refuses to send to another site', await p.evaluate(() => { const l = []; addEventListener('securitypolicyviolation', e => l.push(e.violatedDirective)); return fetch('https://example.com/?x=1').then(() => false, () => new Promise(r => setTimeout(() => r(l.includes('connect-src')), 100))) }))
  await push(p, '#clear'); await p.waitForTimeout(500); ok('clear empties everything', await p.evaluate(() => [...document.querySelectorAll('#creditform input:not([type=checkbox]),#creditform textarea')].every(i => !i.value) && !document.querySelector('#agree').checked && !document.querySelector('.papers li') && document.querySelector('#ready').hidden && document.querySelector('#province').value === 'BC')); await c.close()
}
async function small() {
  const { p, c } = await visit(); await fill(p, { ...person, sin: '', homeyears: '5', homemonths: '', jobyears: '4', jobmonths: '', otherincome: '', otheramount: '', vehicle: '', down: '' }); await p.locator('label.agree').click({ position: { x: 16, y: 16 } }); await push(p, '#make'); await p.locator('#ready').waitFor()
  ok('works without SIN, papers and car', /driver's licence and your last 3 pay stubs/.test(await p.textContent('#missing'))); await c.close()
  const q = await visit('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0'); ok('inside Instagram: says to open the normal browser', await seen(q.p, '#inapp') && /Safari/.test(await q.p.textContent('#inapp'))); if (out) await q.p.screenshot({ path: `${out}/insta-${kind}.png` }); await q.c.close()
}
// every way in
async function ways() {
  const { p, c } = await visit(); for (const from of ['', 'first-car/', 'buying/', 'questions/']) { await p.goto(url + from, { waitUntil: 'domcontentloaded' }); ok(`link from ${from || 'home'}`, await p.locator('main a[href$="credit/"], footer a[href$="credit/"]').count() > 0 && await p.locator('dialog.menu a[href$="credit/"]').count() === 1) } await c.close()
}
await Promise.all([full, small, ways].map(f => f().catch(e => ok(f.name, false, e.message.slice(0, 400)))))
await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0)
