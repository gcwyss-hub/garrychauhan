// Takes the pictures of the 3D Jeep that the pages use. node tools/tiles.mjs <dev server url>
import { chromium } from 'playwright-core'
import sharp from 'sharp'
const url = process.argv[2]
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const jobs = [ // name, width, height, turn, tilt, sun, paint, where the car sits (parts of the picture)
  ['rear', 1080, 1920, 222, 5, 0, 'black', [.03, .5, .94, .34], 78],
  ['tile-find', 720, 960, 24, 4, .7, 'black', [.03, .2, .94, .46], 80],
  ['tile-trade', 720, 960, 222, 5, 0, 'black', [.03, .22, .94, .5], 78],
  ['tile-play', 720, 960, 52, 9, .3, '#f2d500', [.03, .24, .94, .46], 78],
]
await Promise.all(jobs.map(async ([name, w, h, az, el, sun, paint, f, q]) => {
  const p = await b.newPage({ viewport: { width: w / 2, height: h / 2 }, deviceScaleFactor: 2, reducedMotion: 'reduce' })
  p.on('pageerror', e => console.log(name, e.message))
  await p.goto(url + 'play/?dev&weather=clear&time=13', { waitUntil: 'load' }); await p.waitForSelector('html.ready', { timeout: 40000 })
  await p.addStyleTag({ content: '.bar,.dock,.toy>*{visibility:hidden!important}.toy{height:100vh!important}.band,.nextup,footer{display:none!important}' })
  await p.evaluate(([az, el, sun, paint, f]) => { document.querySelector('#sun').value = Math.min(100, sun / .62 * 100); document.querySelector('#sun').dispatchEvent(new Event('input')); window.__toy.scene.set({ paint }); window.__toy.scene.resize(); const W = innerWidth, H = innerHeight; window.__toy.view(az, el, { x: W * f[0], y: H * f[1], w: W * f[2], h: H * f[3] }) }, [az, el, sun, paint, f])
  await p.waitForTimeout(1500)
  const i = await sharp(await p.screenshot()).resize(w, h).webp({ quality: q }).toFile(`public/img/${name}.webp`); console.log(name, i.size); await p.close()
}))
{ // the parking game, on its way to the yellow spot
  const p = await b.newPage({ viewport: { width: 360, height: 480 }, deviceScaleFactor: 2 }); await p.goto(url + 'park/?dev&weather=clear&time=21', { waitUntil: 'load' }); await p.waitForSelector('html.ready', { timeout: 40000 })
  await p.addStyleTag({ content: '.bar,.dock,.game>*:not(canvas),.hud,.pcard,.pads{visibility:hidden!important}' })
  await p.evaluate(() => { document.querySelector('#pgo').click(); window.__park.set({ x: -11.2, z: -3.2, h: -2.25, v: 0, time: 0, going: false }) }); await p.waitForTimeout(2600)
  const i = await sharp(await p.screenshot()).resize(720, 960).webp({ quality: 78 }).toFile('public/img/tile-park.webp'); console.log('tile-park', i.size)
}
await b.close()
const crop = async (src, out, o) => { const i = await sharp(src).extract(o).resize(720, 960).webp({ quality: 74 }).toFile(`public/img/${out}.webp`); console.log(out, i.size) }
if (process.argv[3]) { // the photo tiles, from the full-size stills (kept private)
  const d = process.argv[3]
  await crop(`${d}/reb_31.2.png`, 'tile-buying', { left: 300, top: 1300, width: 1500, height: 2000 })
  await crop(`${d}/rub_5.2.png`, 'tile-first', { left: 60, top: 1000, width: 1650, height: 2200 })
  await crop(`${d}/reb_30.4.png`, 'tile-questions', { left: 380, top: 1420, width: 1380, height: 1840 })
  await crop(`${d}/rub_17.9.png`, 'tile-book', { left: 420, top: 980, width: 1560, height: 2080 })
  await crop(`${d}/coins.png`, 'tile-work', { left: 30, top: 556, width: 1020, height: 1360 })
}
