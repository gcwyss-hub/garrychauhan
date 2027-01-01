import { config } from './config.js'
import { setupForms } from './forms.js'
import { $, $$, root, still, common, oweSliders } from './common.js'
import { outside, getFeed } from './lib/weather.js'
import { setupStart } from './start.js'
import { setupLights } from './lights.js'

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (a, b, v) => { const x = clamp((v - a) / (b - a)); return x * x * (3 - 2 * x) }

// Garry's details come from one place: src/config.js
$('[data-dealerfull]').textContent = config.dealer.fullName
$('[data-street]').textContent = config.dealer.street
$('[data-city]').textContent = config.dealer.city
$('#maps').href = config.dealer.maps
common()

/* ---------- 3D scene and scrolling ---------- */
const herowrap = $('.herowrap'), about = $('#about'), drive = $('#work'), photos = $('#photos'), look = $('#look'), book = $('#book'), askform = $('.askform')
const apart = $('#apart'), lights = $('#lights'), lstage = $('#lstage'), partLinks = $$('.part'), me = $('#me'), dock = $('#dock'), steps = $$('.step')
// the sun is known right away, the weather comes a moment later. A bad query string can never blank the page.
let sky; try { sky = outside(null, new Date(), location.search) } catch { sky = outside(null, new Date(), '') }
let dayShown = sky.day
let scene = null, nightAt = t => smooth(.5, .66, t), angle = 'front', mode = '', queued = false, vh = innerHeight

const start = setupStart({ scene: () => scene, wake: () => { tellSky(); ask() } })
const lamps = setupLights(() => ask())

const EYE = .095, PERSON_M = 1.28 // where his eyes are in the cutout, and how many metres of him it shows

function heroFrame() {
  // Measured without the scroll effects, so the ground stays under him.
  const h = me.offsetHeight, w = me.offsetWidth, W = innerWidth, wide = W >= 900
  const top = $('.hero').offsetHeight - h, x = me.offsetLeft - w * .52 + w * .5
  const horizonY = top + h * EYE
  root.style.setProperty('--horizon', `${horizonY}px`)
  return {
    horizonY, personPx: h / PERSON_M, personX: x,
    frame: wide ? { x: W * .44, y: horizonY - h * .06, w: W * .54, h: h * .7 } : { x: W * .3, y: horizonY - h * .04, w: W * .9, h: h * .6 },
  }
}

function apartFrame() {
  const W = innerWidth, H = root.clientHeight
  if (H < 500 && W > H) return { x: W * .40, y: H * .15, w: W * .57, h: H * .75 }
  return W >= 900 || W > H ? { x: W * .44, y: H * .32, w: W * .54, h: H * .6 } : H < 700 ? { x: W * .04, y: H * .53, w: W * .92, h: H * .35 } : { x: W * .04, y: H * .41, w: W * .92, h: H * .47 }
}
function lightFrame() {
  const W = innerWidth, H = root.clientHeight
  return W >= 900 || W > H ? H < 500 ? { x: W * .42, y: H * .2, w: W * .55, h: H * .52 } : { x: W * .36, y: H * .2, w: W * .62, h: H * .62 } : { x: W * .1, y: H * .3, w: W * .8, h: H * .4 }
}
// the real time of day and the real weather, on the front of the page
function tellSky() {
  const dark = start.dark()
  scene?.set({ day: dark ? .74 : sky.day, wet: sky.wet, rain: sky.rain, snow: sky.snow, grey: sky.grey, haze: sky.haze, ...(dark && !root.classList.contains('cranking') ? { lamp: 0 } : {}) })
  if (!scene) dayShown = dark ? .74 : sky.day
  $('meta[name=theme-color]').content = dark || sky.day > .6 ? '#04060d' : '#005399'
  $('#now').textContent = sky.line; root.classList.toggle('weathered', !dark && (sky.grey > 0 || sky.day > .05))
}
const onFrame = api => { if (mode === 'lights') lamps.place(api, lights.getBoundingClientRect().top); if (mode !== 'hero' && mode) return; const d = api.today(); if (Math.abs(d - dayShown) > .002) { dayShown = d; if (mode === 'hero') paintSky(d) } }
function paintSky(d, grey = sky.grey) {
  const n = nightAt(d); root.style.setProperty('--dark', n.toFixed(3)); root.style.setProperty('--dusk', (smooth(.2, .42, d) * (1 - .75 * grey)).toFixed(3)); root.style.setProperty('--grey', (grey * (1 - n * .8)).toFixed(3)); root.style.setProperty('--dim', smooth(.12, .6, d).toFixed(3))
}

function driveFrame(t) {
  const W = innerWidth, H = root.clientHeight
  const n = smooth(.56, .8, t) // by night the headline sits left and the painted words right
  if (W >= 900 || W > H) return { x: W * (.3 + .06 * n), y: H * (.3 - .2 * n), w: W * (.66 - .06 * n), h: H * (.62 + .2 * n) }
  return { x: W * .02, y: H * (.3 + .02 * n), w: W * .96, h: H * (.6 - .03 * n) }
}

function lookFrame() {
  const r = look.getBoundingClientRect(), pad = innerWidth >= 900 ? .08 : .03
  return { x: r.left + r.width * pad, y: Math.max(0, r.top) + r.height * .14, w: r.width * (1 - 2 * pad), h: r.height * .78 }
}

function update() {
  queued = false
  vh = innerHeight
  const a = about.getBoundingClientRect(), d = drive.getBoundingClientRect(), p = photos.getBoundingClientRect()
  const heroT = clamp(1 - a.top / vh)
  root.style.setProperty('--hero', heroT.toFixed(4))
  root.classList.toggle('past', a.top <= 0)
  const b = book.getBoundingClientRect()
  const over = r => r.top < vh * .6 && r.bottom > vh * .4
  dock.classList.toggle('up', !start.dark() && a.top < vh * .55 && !over(b) && !over(p) && !over(askform.getBoundingClientRect()))

  const inHero = a.top > 0, inDrive = d.top < vh && d.bottom > 0, inPhotos = p.top < vh && p.bottom > 0 && look.offsetHeight > 0 && !(innerWidth < 900 && innerWidth < innerHeight && $('#photoform').getBoundingClientRect().top <= 0)
  const e = apart.getBoundingClientRect(), l = lights.getBoundingClientRect(), inApart = e.height > 0 && e.top < vh && e.bottom > 0, inLights = l.top < vh && l.bottom > 0
  let night = 0, dusk = 0, t = 0; place = null
  if (e.top < vh * 3 && e.height) scene?.addEngine()
  if (l.top < vh * 3) lamps.load()

  if (inDrive) {
    t = clamp(-d.top / Math.max(1, d.height - vh)); if (d.top < 0 && d.bottom > vh) place = { el: drive, t }
    night = nightAt(t)
    dusk = smooth(.24, .44, t)
    if (!root.classList.contains('no3d')) for (const s of steps) s.classList.toggle('on', d.top < vh * .15 && t >= +s.dataset.from && t < +s.dataset.to)
  }
  if (inApart) {
    t = clamp(-e.top / Math.max(1, e.height - vh)); if (e.top < 0 && e.bottom > vh) place = { el: apart, t }
    const { from, to, n } = scene?.stops || { from: .11, to: .9, n: 6 }, i = t < from * .8 ? -1 : t >= to ? n : Math.min(n - 1, Math.max(0, Math.floor((t - from) / (to - from) * n)))
    const seen = e.top < vh * .3 && e.bottom > vh * .7; for (const p of partLinks) p.classList.toggle('on', seen && +p.dataset.part === i)
  }
  if (inHero) paintSky(dayShown)
  else {
    root.style.setProperty('--dark', (inLights ? 1 : night).toFixed(3)); root.style.setProperty('--dusk', dusk.toFixed(3))
    root.style.setProperty('--grey', inDrive ? (sky.grey * (1 - night)).toFixed(3) : 0)
  }

  if (!scene) return
  const next = inHero ? 'hero' : inDrive ? 'drive' : inApart ? 'apart' : inPhotos ? 'angle' : inLights ? 'lights' : ''
  if (!next) { if (mode) scene.stop(); mode = ''; return }
  if (next === 'hero') scene.set({ shot: 'hero', t: heroT, ...heroFrame() })
  if (next === 'drive') scene.set({ shot: 'drive', t, frame: driveFrame(t) })
  if (next === 'apart') scene.set({ shot: 'apart', t, tall: innerWidth < root.clientHeight ? 1 : 0, frame: apartFrame() })
  if (next === 'lights') { scene.set({ shot: 'lights', notes: lamps.count(), pick: lamps.pick(), frame: lightFrame() }) }
  if (next === 'angle') scene.set({ shot: 'angle', angle, frame: lookFrame() })
  if (!mode) scene.start()
  mode = next
}
let place = null, width = innerWidth // which of the two long 3D parts is on the screen, and how far through it
function ask() { if (!queued) { queued = true; requestAnimationFrame(update) } }

addEventListener('scroll', ask, { passive: true })
addEventListener('resize', () => {
  if (innerWidth !== width) { width = innerWidth; const p = place; if (p) scrollTo({ top: p.el.getBoundingClientRect().top + scrollY + p.t * (p.el.offsetHeight - innerHeight), behavior: 'instant' }) } // the phone was turned
  heroFrame(); scene?.resize(); ask()
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh()
  if (!scene) return
  if (document.hidden) { scene.stop(); mode = '' } else ask()
})
if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
  addEventListener('pointermove', e => {
    if (still.matches || root.classList.contains('past')) return
    const x = e.clientX / innerWidth * 2 - 1, y = e.clientY / innerHeight * 2 - 1
    root.style.setProperty('--px', x.toFixed(3)); root.style.setProperty('--py', y.toFixed(3))
    scene?.set({ pointer: { x, y } })
  }, { passive: true })
}

// a link like #book has to land there even when the page changes height because there is no 3D
let moved = false; for (const n of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(n, () => { moved = true }, { once: true, passive: true })
const no3d = () => {
  const to = !moved && performance.getEntriesByType('navigation')[0]?.type === 'navigate' && location.hash.length > 1 && document.getElementById(location.hash.slice(1))
  const keep = $$('main>*,footer').find(e => e.getBoundingClientRect().bottom > innerHeight / 2), y = keep.getBoundingClientRect().top
  start.skip(); root.classList.add('no3d'); root.classList.remove('ready'); scene = null; tellSky(); lamps.draw()
  if (to) to.scrollIntoView({ behavior: 'instant' }); else scrollBy({ top: keep.getBoundingClientRect().top - y, behavior: 'instant' })
  if (!to && keep.getBoundingClientRect().bottom < innerHeight / 2) keep.scrollIntoView({ behavior: 'instant' }) // a long part became short: stay in it
  ask()
}

// The phone took the 3D away. It often gives it back within a moment. If not, the page goes on without it.
let lost = 0
const giveUp = () => { clearTimeout(lost); lost = setTimeout(() => (document.hidden ? giveUp() : no3d()), 4000) }
async function start3d() {
  root.classList.add('stills')
  const save = navigator.connection?.saveData
  try {
    if (save || new URLSearchParams(location.search).has('no3d')) throw new Error('no-webgl')
    const mod = await import('./scene.js')
    nightAt = mod.nightAt
    const s = await mod.createScene($('#scene'), { base: import.meta.env.BASE_URL, reducedMotion: still.matches, onProgress: p => start.progress(p), onFrame, onLost: () => { root.classList.remove('ready'); giveUp() }, onRestored: () => { clearTimeout(lost); if (!scene) return; root.classList.add('ready'); start.ready(); mode = ''; ask() } })
    scene = s; tellSky(); s.jump()
    if (import.meta.env.DEV) window.__scene = s
    update()
    if (s.lost) giveUp(); else { root.classList.add('ready'); start.ready() }
  } catch (e) {
    if (e.message !== 'no-webgl') console.warn('3D is off:', e.message)
    no3d()
  }
}

// Moving through the parts with the keyboard brings each one forward.
partLinks.forEach(p => p.addEventListener('focusin', () => {
  if (p.classList.contains('on') || !p.matches(':focus-within,:focus-visible')) return
  const { from, to, n } = scene?.stops || { from: .11, to: .9, n: 6 }, i = +p.dataset.part, t = i >= n ? .97 : from + (to - from) / n * (i + .5)
  scrollTo({ top: apart.getBoundingClientRect().top + scrollY + t * (apart.offsetHeight - innerHeight), behavior: 'instant' })
}))
// The weather can fail once: then the last answer stays, as long as it isn't old.
let good = null, goodAt = 0
function refresh() { getFeed().then(f => { if (f) { good = f; goodAt = Date.now() } sky = outside(f || (Date.now() - goodAt < 4 * 36e5 ? good : null), new Date(), location.search); tellSky(); ask() }) }
tellSky(); refresh(); setInterval(() => { if (!document.hidden) refresh() }, 6e5)

const noMe = () => { me.style.visibility = 'hidden' }; me.addEventListener('error', noMe); if (me.complete && !me.naturalWidth) noMe() // better no picture than a broken one
heroFrame(); if (!me.complete) { me.style.opacity = 0; const show = () => { me.style.opacity = ''; heroFrame(); ask() }; me.addEventListener('load', show, { once: true }); me.addEventListener('error', show, { once: true }) }
update()
if (document.readyState === 'complete') start3d(); else addEventListener('load', start3d, { once: true })

oweSliders()
setupForms({ onAngle: a => { angle = a; ask() } })
