// Opens every page at several sizes, takes full pictures, reports errors and sideways scroll. node tools/pages-check.mjs <url> <out> <sizes> [pages]
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const [url, out, sizes, only] = process.argv.slice(2); mkdirSync(out, { recursive: true })
const PAGES = only ? only.split(',') : ['find', 'buying', 'first-car', 'trade-in', 'work', 'play', 'questions', 'park', 'credit']
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const size of sizes.split(',')) await Promise.all(PAGES.map(async id => {
  const [w, h] = size.split('x').map(Number), phone = w < 700, tag = `${id} ${size}`
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone }), p = await c.newPage()
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log(tag, m.type(), m.text().slice(0, 200)) })
  p.on('pageerror', e => console.log(tag, 'PAGEERROR', e.message.slice(0, 300)))
  p.on('response', r => { if (r.status() >= 400) console.log(tag, r.status(), r.url().slice(-70)) })
  await p.goto(`${url}${id === 'home' ? '' : id + '/'}`, { waitUntil: 'load' })
  if (id === 'play') await p.waitForSelector('html.ready', { timeout: 40000 }).catch(() => console.log(tag, 'NOT READY'))
  await p.addStyleTag({ content: 'html{scroll-behavior:auto!important}' })
  await p.screenshot({ path: `${out}/${id}-${w}-top.jpg`, type: 'jpeg', quality: 80 })
  const H = await p.evaluate(async () => { const H = document.documentElement.scrollHeight; for (let y = 0; y < H; y += innerHeight * .7) { scrollTo(0, y); await new Promise(r => setTimeout(r, 90)) } scrollTo(0, 0); return H })
  await p.waitForTimeout(300)
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0) console.log(tag, 'SIDEWAYS by', wide)
  await p.addStyleTag({ content: '.dock{display:none!important}' })
  await p.screenshot({ path: `${out}/${id}-${w}-full.jpg`, type: 'jpeg', quality: 72, fullPage: true })
  const small = await p.evaluate(() => [...document.querySelectorAll('a,button,select,input')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && r.height < 40 && !e.closest('p,li,.sr,footer') && e.type !== 'file' && getComputedStyle(e).visibility !== 'hidden' }).map(e => (e.textContent || e.id).trim().slice(0, 24) + ' ' + Math.round(e.getBoundingClientRect().height)))
  console.log(tag, 'height', H, small.length ? 'small: ' + small.join(' | ') : ''); await c.close()
}))
await b.close()
