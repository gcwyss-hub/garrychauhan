// Usage: node tools/shots.mjs <url> <outdir> <sizes e.g. 390x844,1440x900> <spots e.g. top,about,work:.2> [flags: no3d,reduced]
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const [url, out, sizes = '390x844', spots = 'top', flags = ''] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
await Promise.all(sizes.split(',').map(async size => {
  const [w, h] = size.split('x').map(Number), phone = w < 700
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, reducedMotion: flags.includes('reduced') ? 'reduce' : 'no-preference' })
  const p = await c.newPage()
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log(size, m.type(), m.text().slice(0, 300)) })
  p.on('pageerror', e => console.log(size, 'PAGEERROR', e.message.slice(0, 400)))
  p.on('requestfailed', r => console.log(size, 'FAILED', r.url().slice(-80)))
  p.on('response', r => { if (r.status() >= 400) console.log(size, r.status(), r.url().slice(-80)) })
  await p.goto(url + (flags.includes('no3d') ? '?no3d' : ''), { waitUntil: 'load' })
  await p.waitForFunction(() => /ready|no3d/.test(document.documentElement.className), null, { timeout: 20000 }).catch(() => console.log(size, 'scene never became ready'))
  await p.addStyleTag({ content: 'html{scroll-behavior:auto!important}' })
  for (const s of spots.split(',')) {
    const [id, t] = s.split(':')
    await p.evaluate(([id, t]) => {
      const e = document.getElementById(id), r = e.getBoundingClientRect(), top = r.top + scrollY
      scrollTo(0, t === undefined ? top : top + (r.height - innerHeight) * Number(t))
    }, [id, t])
    await p.waitForTimeout(1500)
    await p.screenshot({ path: `${out}/${w}x${h}-${id}${t ? '-' + t.replace('.', '') : ''}.jpg`, type: 'jpeg', quality: 82 })
  }
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  if (wide > 0) console.log(size, 'SIDEWAYS SCROLL by', wide)
}))
await b.close()
console.log('done')
