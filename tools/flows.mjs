// Clicks through every form like a visitor. Leaving the page is blocked, so no message is ever sent.
// node tools/flows.mjs <url> [phone|desktop]
import { chromium } from 'playwright-core'
import sharp from 'sharp'
const [url, kind = 'phone'] = process.argv.slice(2), phone = kind === 'phone'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] })
const c = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: phone, hasTouch: phone, timezoneId: 'Asia/Kolkata' })
let left = 0, bad = 0
await c.route(u => !/^(localhost|127\.0\.0\.1|gcwyss-hub\.github\.io)$/.test(u.hostname), r => { left++; return r.abort() })
await c.addInitScript(() => {
  sessionStorage.started = 1; window.__opened = []; window.__shared = []
  window.open = u => { window.__opened.push(u); return { opener: null } }
  if (!location.search.includes('noshare')) {
    navigator.canShare = d => !!d?.files?.length
    navigator.share = async d => { window.__shared.push({ n: d.files?.length || 0, names: [...(d.files || [])].map(f => f.name), sizes: [...(d.files || [])].map(f => f.size), text: d.text }) }
  } else { navigator.canShare = undefined; navigator.share = undefined }
})
const ok = (name, cond, extra = '') => { console.log(cond ? 'ok  ' : 'FAIL', name, extra); if (!cond) bad++ }
const pic = (color, w = 2400, h = 1800) => sharp({ create: { width: w, height: h, channels: 3, background: color } }).jpeg().toBuffer()
const [red, blue, green] = await Promise.all([pic('#c22'), pic('#22c'), pic('#2c2', 1200, 3000)])
c.setDefaultTimeout(7000)
async function fresh(q = '') {
  const p = await c.newPage()
  p.on('pageerror', e => { ok('no page error', false, e.message) })
  p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) ok('no console error', false, m.text().slice(0, 200)) })
  await p.goto(url + (q || '?no3d'), { waitUntil: 'load' }); await p.waitForSelector('#times button')
  return p
}
const last = p => p.evaluate(() => decodeURIComponent(window.__opened.at(-1) || ''))

const ask = async () => {
  const p = await fresh()
  await p.click('#askform [data-via=whatsapp]')
  ok('empty question is stopped', (await p.textContent('#askstatus')).includes('Type your question') && !(await last(p)))
  await p.click('#askchips button:nth-child(2)')
  await p.fill('#askname', 'Test & Co <b>'); await p.click('#askform [data-via=whatsapp]')
  const u = await last(p); ok('question opens WhatsApp to his number', u.startsWith('https://wa.me/12368634207?text=') && u.includes('owe money') && u.includes('Test & Co'), u)
  ok('name carried to the other forms', await p.inputValue('#bookname') === 'Test & Co <b>' && await p.inputValue('#photoname') === 'Test & Co <b>')
  await p.locator('#faq summary').nth(2).click(); ok('answers open', await p.locator('#faq details').nth(2).evaluate(d => d.open))
  await p.close()
}
const book = async () => {
  const p = await fresh()
  await p.click('#bookform [data-via=whatsapp]'); ok('booking needs a time', (await p.textContent('#timestatus')).includes('Pick a time'))
  await p.click('#reasons button:nth-child(2)'); await p.click('#days button:nth-child(3)'); await p.click('#times button:nth-child(4)')
  await p.fill('#bookname', 'Tester'); await p.fill('#booknote', 'Ram 1500')
  const picked = await p.textContent('#picked'); await p.click('#bookform [data-via=whatsapp]')
  const u = await last(p); ok('booking text matches the choice', u.includes('test drive') && u.includes('Ram 1500') && u.includes(picked.match(/at (.*)\./)[1]), picked + ' -> ' + u)
  ok('days and times', await p.locator('#days button').count() >= 13 && await p.locator('#times button').count() > 5)
  for (const n of [1, 5]) { await p.click(`#days button:nth-child(${n})`); ok('day ' + n + ' has times', await p.locator('#times button').count() > 0) }
  ok('hours shown', (await p.textContent('#hours')).includes('Mon'), await p.textContent('#opennow'))
  await p.close()
}
const shoot = async () => {
  const p = await fresh('?no3d')
  await p.click('#photosend'); ok('empty appraisal is stopped', (await p.textContent('#sendstatus')).includes('Add a photo'))
  await p.setInputFiles('#file', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: red })
  await p.waitForFunction(() => document.querySelectorAll('#slots img').length === 1)
  ok('moves to the next angle', await p.textContent('#slotname') === 'Driver side')
  await p.setInputFiles('#files', [{ name: 'b.jpg', mimeType: 'image/jpeg', buffer: blue }, { name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nope') }, { name: 'c.jpg', mimeType: 'image/jpeg', buffer: green }])
  await p.waitForFunction(() => document.querySelectorAll('#slots img').length === 3)
  ok('one broken file is reported, others kept', /2 added.*1 couldn/.test(await p.textContent('#photostatus')), await p.textContent('#photostatus'))
  await p.click('#slots button:nth-child(2)'); await p.click('#removephoto'); ok('remove works', await p.locator('#slots img').count() === 2)
  await p.fill('#car', '2019 Jeep Cherokee'); await p.fill('#km', '85000'); await p.fill('#carnotes', 'small dent'); await p.fill('#photoname', 'Tester')
  await p.click('#photosend'); ok('two clear steps appear', await p.isVisible('#stepchat') && await p.isVisible('#sharebtn'), await p.textContent('#sharebtn'))
  const link = decodeURIComponent(await p.getAttribute('#stepchat', 'href')); ok('chat has the car details', link.includes('2019 Jeep Cherokee') && link.includes('85,000'), link)
  await p.click('#sharebtn'); await p.waitForTimeout(400)
  const s = await p.evaluate(() => window.__shared[0]); ok('photos shared as smaller JPEGs', s?.n === 2 && s.sizes.every(x => x > 500 && x < 1.5e6), JSON.stringify(s))
  await p.close()
}
const noshare = async () => {
  const p = await fresh('?no3d&noshare')
  await p.setInputFiles('#file', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: red }); await p.waitForSelector('#slots img'); await p.fill('#car', 'Civic'); await p.click('#photosend')
  ok('browser without sharing gets honest steps', await p.isVisible('#stepattach') && !(await p.isVisible('#sharebtn'))); await p.close()
}
const trade = async () => {
  const p = await fresh()
  const set = (id, v) => p.$eval(id, (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) }, v)
  const r = () => p.textContent('#oweresult')
  await set('#worth', 30000); await set('#owed', 20000); ok('left over', (await r()).includes('$10,000 is left'))
  await set('#owed', 41000); ok('still owing', (await r()).includes('$11,000')); await set('#owed', 0); ok('nothing owing', (await r()).includes('$30,000'))
  await set('#owed', 30000); ok('even', (await r()).includes('even')); await p.close()
}
await Promise.all([ask(), book(), shoot(), noshare(), trade()].map(x => x.catch(e => ok('flow finished', false, e.message.slice(0, 300)))))
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL OK', `(${left} outside requests blocked)`); process.exit(bad ? 1 : 0)
