// The picture WhatsApp and Instagram show for the link: the real hero, 1200x630. node tools/og.mjs <url>
import { chromium } from 'playwright-core'
import sharp from 'sharp'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] })
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 })
await p.addInitScript(() => { sessionStorage.started = 1 })
await p.goto(process.argv[2], { waitUntil: 'load' })
await p.addStyleTag({ content: '.top,.herocopy,.dock{display:none!important}.hero::after{opacity:.35}.name{padding-top:14px!important;font-size:176px!important}.me{height:424px!important}' })
await p.evaluate(() => dispatchEvent(new Event('resize')))
await p.waitForSelector('html.ready', { timeout: 20000 }); await p.waitForTimeout(2000)
const s = await p.screenshot(); await b.close()
const i = await sharp(s).resize(1200, 630).jpeg({ quality: 84, mozjpeg: true }).toFile('public/og.jpg')
console.log('og.jpg', Math.round(i.size / 1024), 'KB')
