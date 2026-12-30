// Clicks through every tool on every page like a visitor. Leaving the site is blocked, so no message is ever sent.
// node tools/pages-flows.mjs <url> [phone|desktop]
import { chromium } from 'playwright-core'
const [url, kind = 'phone'] = process.argv.slice(2), phone = kind === 'phone'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const c = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: phone, hasTouch: phone, acceptDownloads: true })
let bad = 0, left = 0
const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); if (!v) bad++ }
await c.route(u => !/^(localhost|127\.0\.0\.1|gcwyss-hub\.github\.io)$/.test(u.hostname), r => { left++; return r.abort() })
await c.addInitScript(() => {
  sessionStorage.started = 1; window.__opened = []; window.__shared = []
  window.open = u => { window.__opened.push(u); return { opener: null } }
  navigator.canShare = d => !!d?.files?.length || !!d?.text
  navigator.share = async d => { window.__shared.push({ text: d.text, files: (d.files || []).map(f => [f.name, f.size]) }) }
})
c.setDefaultTimeout(8000)
const go = async id => {
  const p = await c.newPage(); p.on('pageerror', e => ok(id + ' no page error', false, e.message))
  // the local preview answers a missing file with a web page, so look for that too
  p.on('response', r => { if (r.request().resourceType() !== 'document' && /text\/html/.test(r.headers()['content-type'] || '')) ok(id + ' no missing file', false, r.url()) })
  p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) ok(id + ' no console error', false, m.text().slice(0, 200)) })
  await p.goto(url + id + (id && '/'), { waitUntil: 'load' }); return p
}
const last = p => p.evaluate(() => decodeURIComponent(window.__opened.at(-1) || ''))
const wa = u => u.startsWith('https://wa.me/12368634207?text=')
const text = (p, s) => p.textContent(s).then(t => t.trim())

const find = async () => {
  const p = await go('find'), n = await p.locator('.pick').count(); ok('find: every blank is a menu', n >= 6, n)
  const before = await text(p, '#idea')
  for (let i = 0; i < n; i++) { const s = p.locator('.pick').nth(i).locator('select').first(), k = await s.locator('option').count(); for (let j = 0; j < k; j++) { await s.selectOption({ index: j }); const t = await p.locator('.pick .blank').nth(i).textContent(); if (!t.trim()) ok(`find: blank ${i}/${j} has words`, false) } }
  const missed = () => p.evaluate(() => [...document.querySelectorAll('.pick')].flatMap(k => [...k.querySelector('.blank').getClientRects()].filter(r => r.width > 1).flatMap(r => [.15, .5, .85].map(f => { const x = r.left + r.width * f, y = r.top + r.height / 2; scrollTo(0, 0); return k.contains(document.elementFromPoint(x, y)) ? '' : k.dataset.name }))).filter(Boolean))
  for (const w of phone ? [320, 360, 375, 390, 430] : [768, 1024, 1180, 1440, 1920]) { await p.setViewportSize({ width: w, height: 1400 }); await p.waitForTimeout(150); const m = await missed(); ok(`find: every line of yellow words can be tapped at ${w}`, !m.length, m.join()) }
  ok('find: the advice changes', await text(p, '#idea') !== before)
  await p.fill('#findnote', 'Under 25k & quiet'); await p.fill('#yourname', 'Tester <b>'); await p.click('#findform [data-via=whatsapp]')
  const u = await last(p); ok('find: WhatsApp has the sentence, note and name', wa(u) && u.includes('Under 25k & quiet') && u.includes('Tester <b>'), u); console.log('     ', u.slice(38, 330).replace(/\n/g, ' / '))
  ok('find: says what happens', /WhatsApp/.test(await text(p, '#sendstatus')), await text(p, '#sendstatus')); await p.close()
}
const buying = async () => {
  const p = await go('buying'), box = p.locator('#ticks input'), n = await box.count(); ok('buying: 12 things to tick', n === 12, n)
  for (const i of [0, 3, 11]) await p.locator('#ticks label').nth(i).click()
  await p.reload(); ok('buying: ticks stay after a reload', (await p.locator('#ticks input:checked').count()) === 3)
  await p.click('#sharelist'); const s = await p.evaluate(() => window.__shared.at(-1)); ok('buying: shares the list with a link', s?.text.includes('Two keys') && s.text.includes('/garrychauhan/buying/'), JSON.stringify(s))
  await p.click('#clearlist'); ok('buying: clears', (await p.locator('#ticks input:checked').count()) === 0)
  await p.locator('.check video').first().scrollIntoViewIfNeeded(); await p.waitForTimeout(900)
  ok('buying: the tire clip plays', await p.locator('.check video').first().evaluate(v => !v.paused && v.muted && v.currentTime > 0)); await p.close()
}
const first = async () => {
  const p = await go('first-car'), base = await p.locator('#bringlist li').count(), all = p.locator('#situations button'), n = await all.count()
  for (let i = 0; i < n; i++) { await all.nth(i).click(); ok('first car: "' + await all.nth(i).textContent() + '" changes something', (await p.locator('#bringlist li').count()) + (await p.locator('#knowlist li').count()) > 0 && await all.nth(i).getAttribute('aria-pressed') === 'true') }
  ok('first car: the list grew', await p.locator('#bringlist li').count() > base)
  await p.fill('#yourname', 'Tester'); await p.click('#bringform [data-via=whatsapp]'); const u = await last(p); ok('first car: WhatsApp message', wa(u) && u.includes('work permit') && u.includes('Tester'), u); console.log('     ', u.slice(38, 400).replace(/\n/g, ' / '))
  for (let i = 0; i < n; i++) await all.nth(i).click(); ok('first car: back to the short list', await p.locator('#bringlist li').count() === base); await p.close()
}
const trade = async () => {
  const p = await go('trade-in')
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 8; i++) { ok(`quiz ${round + 1}: question ${i + 1}`, (await text(p, '#qcount')) === `${i + 1} of 8`, await text(p, '#qcount')); await p.click(`#qbuttons [data-a="${round ? 1 : [1, 0, 1, 0, 1, 0, 1, 0][i]}"]`); if ((await text(p, '#qanswer')).length < 20) ok('quiz: explains', false); await p.click('#qnext') }
    const s = await text(p, '#qask'); ok('quiz: score', s.startsWith(round ? '4 of 8' : '8 of 8'), s); await p.click('#qnext')
  }
  const say = () => p.evaluate(() => document.querySelector('.owe,[id^=owe]')?.closest('section').textContent.replace(/\s+/g, ' ')), a = await say()
  const r = p.locator('input[type=range]'); await r.nth(0).focus(); for (let i = 0; i < 12; i++) await p.keyboard.press('ArrowRight'); ok('sliders: the answer changes', await say() !== a)
  ok('trade-in: links to the photo form', await p.locator('a[href$="#photos"]').count() > 0); await p.close()
}
const work = async () => {
  const p = await go('work'); await p.click('#workform [data-via=whatsapp]'); ok('work: empty is stopped', /Pick one/.test(await text(p, '#sendstatus')) && !(await last(p)))
  await p.click('#kinds button:nth-child(1)'); await p.click('#kinds button:nth-child(3)'); ok('work: only one kind at a time', await p.locator('#kinds [aria-pressed=true]').count() === 1)
  await p.fill('#idea2', 'A site for my shop'); await p.click('#workform [data-via=whatsapp]'); const u = await last(p); ok('work: WhatsApp message', wa(u) && u.includes('3D') && u.includes('A site for my shop'), u)
  const v = p.locator('.shots video'), n = await v.count(); ok('work: four clips', n === 4, n)
  for (let i = 0; i < n; i++) { await v.nth(i).scrollIntoViewIfNeeded(); await p.waitForTimeout(700); ok(`work: clip ${i + 1} plays, no sound`, await v.nth(i).evaluate(x => !x.paused && x.muted)) } await p.close()
}
const questions = async () => {
  const p = await go('questions'), all = await p.locator('.qlist details').count(), seen = () => p.locator('.qlist details:not([hidden])').count(); ok('questions: 24 answers', all === 24, all)
  for (const [w, min] of [['loan', 2], ['tires', 1], ['work permit', 1], ['can I bring my family', 1], ['hindi', 1], ['TRADING', 1]]) { await p.fill('#search', w); const n = await seen(); ok(`questions: "${w}" finds ${n}`, n >= min && n < all, await text(p, '#found')) }
  await p.fill('#search', 'spaceship'); ok('questions: nothing found is honest', await seen() === 0 && /haven't answered/.test(await text(p, '#found')) && await p.inputValue('#own') === 'spaceship')
  await p.fill('#search', ''); ok('questions: all back', await seen() === all && await p.inputValue('#own') === '')
  await p.click('#qform [data-via=whatsapp]'); ok('questions: empty is stopped', /Type your question/.test(await text(p, '#sendstatus')) && !(await last(p)))
  await p.fill('#own', 'Do you have a red one?'); await p.click('#qform [data-via=whatsapp]'); ok('questions: WhatsApp message', wa(await last(p)) && (await last(p)).includes('red one')); await p.close()
}
const play = async () => {
  const p = await go('play'); await p.waitForSelector('html.ready', { timeout: 40000 }); await p.waitForTimeout(500)
  const shot = async () => { const x = await p.locator('#scene').boundingBox(); return (await p.screenshot({ clip: { x: 0, y: 200, width: Math.min(x.width, 380), height: 300 } })).toString('base64') }
  const a = await shot(), m = phone ? 195 : 800; await p.mouse.move(m, 400); await p.mouse.down(); await p.mouse.move(m - 120, 400, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(700); ok('play: dragging turns it', await shot() !== a)
  const n = await p.locator('#paints button').count(); for (let i = 0; i < n; i++) { const q = p.locator('#paints button').nth(i); await q.click(); ok('play: ' + await q.getAttribute('aria-label'), await q.getAttribute('aria-pressed') === 'true' && await p.locator('#paints [aria-pressed=true]').count() === 1) }
  await p.locator('#sun').evaluate(e => { e.value = 100; e.dispatchEvent(new Event('input', { bubbles: true })) }); ok('play: night comes', +(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dark'))) > .9)
  if (phone) { await p.click('#snap'); await p.waitForTimeout(900); const s = await p.evaluate(() => window.__shared.at(-1)); ok('play: the picture is made', s?.files[0]?.[1] > 20000, JSON.stringify(s)) }
  else { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#snap')]); if (process.argv[4]) await d.saveAs(process.argv[4]); ok('play: the picture downloads', d.suggestedFilename() === 'jeep.jpg') }
  await p.click('#inside'); ok('play: look inside', await text(p, '#inside') === 'Step outside'); await p.click('#inside'); ok('play: step outside', await text(p, '#inside') === 'Look inside'); await p.close()
  const q = await c.newPage(); await q.goto(url + 'play/?no3d', { waitUntil: 'load' }); await q.waitForSelector('html.no3d'); ok('play: honest without 3D', /can't show/.test(await text(q, '#toyhint')) && await q.locator('#controls').isHidden()); await q.close()
}
const menu = async () => {
  const p = await go('buying'); await p.mouse.wheel(0, 700); await p.waitForTimeout(700); const open = p.locator('[data-menu]:visible').last(); await open.click(); ok('menu opens', await p.locator('dialog[open]').count() === 1)
  await p.keyboard.press('Escape'); ok('Escape closes it', await p.locator('dialog[open]').count() === 0)
  await open.click(); const links = await p.locator('dialog[open] nav a').evaluateAll(a => a.map(x => x.href)); ok('menu has every page', links.length >= 9, links.length)
  await p.locator('dialog[open] nav a', { hasText: 'Questions' }).click(); await p.waitForURL('**/questions/'); ok('menu goes to the page', true); await p.close()
  const seen = new Set(), queue = ['']
  while (queue.length) { const id = queue.shift(); if (seen.has(id)) continue; seen.add(id); const q = await c.newPage(); await q.goto(url + id + (id ? '/' : '?no3d'), { waitUntil: 'load' })
    const r = await q.evaluate(() => ({ title: document.title, desc: document.querySelector('meta[name=description]')?.content.length, og: document.querySelector('meta[property="og:image"]')?.content, h1: document.querySelectorAll('h1').length, noalt: [...document.images].filter(i => !i.hasAttribute('alt')).length, broken: [...document.images].filter(i => i.complete && !i.naturalWidth && i.loading !== 'lazy').map(i => i.src), links: [...document.querySelectorAll('a[href]')].map(a => a.href), ids: [...document.querySelectorAll('[id]')].map(e => e.id).filter((x, i, a) => a.indexOf(x) !== i) }))
    ok(`page /${id}`, r.title && r.desc > 40 && r.og?.startsWith('https://') && r.h1 === 1 && !r.noalt && !r.broken.length && !r.ids.length, JSON.stringify({ ...r, links: 0 }))
    for (const h of r.links) if (h.startsWith(url)) { const u = new URL(h), path = u.href.slice(url.length).split(/[?#]/)[0].replace(/\/$/, ''); if (path && !path.includes('.')) queue.push(path); if (u.hash && !path) { const e = await q.evaluate(x => !!document.querySelector(x), u.hash).catch(() => false); if (!id && !e) ok('anchor ' + u.hash, false) } }
    await q.close() }
  ok('every page is reachable from the front', seen.size === 10, [...seen].join(' '))
}
await Promise.all([menu, find, buying, first, trade, work, questions, play].map(f => f().catch(e => ok(f.name, false, e.message.slice(0, 300)))))
console.log(bad ? `${bad} FAILED` : 'all ok', `(${left} outside requests blocked)`); await b.close(); process.exit(bad ? 1 : 0)
