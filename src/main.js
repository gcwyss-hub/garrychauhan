import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource-variable/instrument-sans/wght.css'
import './style.css'
import { config } from './config.js'
import { setupForms } from './forms.js'

const $ = s => document.querySelector(s)
const $$ = s => [...document.querySelectorAll(s)]
const root = document.documentElement
const still = matchMedia('(prefers-reduced-motion: reduce)')
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (a, b, v) => { const x = clamp((v - a) / (b - a)); return x * x * (3 - 2 * x) }

// Garry's details come from one place: src/config.js
$$('[data-dealer]').forEach(e => { e.textContent = config.dealer.name })
$('[data-dealerfull]').textContent = config.dealer.fullName
$('[data-street]').textContent = config.dealer.street
$('[data-city]').textContent = config.dealer.city
$('#maps').href = config.dealer.maps
$$('[data-tel]').forEach(e => { e.textContent = config.phone; e.href = `tel:${config.phoneE164}` })
$$('[data-tel-href]').forEach(e => { e.href = `tel:${config.phoneE164}` })

/* ---------- 3D scene and scrolling ---------- */
const herowrap = $('.herowrap'), about = $('#about'), drive = $('#work'), photos = $('#photos'), look = $('#look'), book = $('#book'), askform = $('.askform')
const me = $('#me'), dock = $('#dock'), steps = $$('.step')
let scene = null, nightAt = t => smooth(.5, .66, t), angle = 'front', mode = '', queued = false, vh = innerHeight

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

function driveFrame(t) {
  const W = innerWidth, H = root.clientHeight
  const n = smooth(.56, .8, t) // by night the headline sits left and the painted words right
  if (W >= 900 || W > H) return { x: W * (.16 + .2 * n), y: H * (.2 - .1 * n), w: W * (.76 - .16 * n), h: H * (.72 + .1 * n) }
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
  dock.classList.toggle('up', a.top < vh * .55 && !over(b) && !over(p) && !over(askform.getBoundingClientRect()))

  const inHero = a.top > 0, inDrive = d.top < vh && d.bottom > 0, inPhotos = p.top < vh && p.bottom > 0 && look.offsetHeight > 0 && !(innerWidth < 900 && $('#photoform').getBoundingClientRect().top <= 0)
  let night = 0, dusk = 0, t = 0

  if (inDrive) {
    t = clamp(-d.top / Math.max(1, d.height - vh))
    night = nightAt(t)
    dusk = smooth(.24, .44, t)
    if (!root.classList.contains('no3d')) for (const s of steps) s.classList.toggle('on', d.top < vh * .15 && t >= +s.dataset.from && t < +s.dataset.to)
  }
  root.style.setProperty('--dark', night.toFixed(3))
  root.style.setProperty('--dusk', dusk.toFixed(3))

  if (!scene) return
  const next = inHero ? 'hero' : inDrive ? 'drive' : inPhotos ? 'angle' : ''
  if (!next) { if (mode) scene.stop(); mode = ''; return }
  if (next === 'hero') scene.set({ shot: 'hero', t: heroT, ...heroFrame() })
  if (next === 'drive') scene.set({ shot: 'drive', t, frame: driveFrame(t) })
  if (next === 'angle') scene.set({ shot: 'angle', angle, frame: lookFrame() })
  if (!mode) scene.start()
  mode = next
}
const ask = () => { if (!queued) { queued = true; requestAnimationFrame(update) } }

addEventListener('scroll', ask, { passive: true })
addEventListener('resize', () => { heroFrame(); scene?.resize(); ask() })
document.addEventListener('visibilitychange', () => {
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

const no3d = () => {
  const keep = $$('main>*,footer').find(e => e.getBoundingClientRect().bottom > innerHeight / 2), y = keep.getBoundingClientRect().top
  root.classList.add('no3d'); root.classList.remove('ready'); scene = null
  scrollBy({ top: keep.getBoundingClientRect().top - y, behavior: 'instant' }); ask()
}

async function start3d() {
  root.classList.add('stills')
  const save = navigator.connection?.saveData
  try {
    if (save || new URLSearchParams(location.search).has('no3d')) throw new Error('no-webgl')
    const mod = await import('./scene.js')
    nightAt = mod.nightAt
    const s = await mod.createScene($('#scene'), { base: import.meta.env.BASE_URL, reducedMotion: still.matches, onLost: () => root.classList.remove('ready'), onRestored: () => { root.classList.add('ready'); mode = ''; ask() } })
    scene = s
    if (import.meta.env.DEV) window.__scene = s
    update()
    root.classList.add('ready')
  } catch (e) {
    if (e.message !== 'no-webgl') console.warn('3D is off:', e.message)
    no3d()
  }
}

heroFrame(); if (!me.complete) { me.style.opacity = 0; const show = () => { me.style.opacity = ''; heroFrame(); ask() }; me.addEventListener('load', show, { once: true }); me.addEventListener('error', show, { once: true }) }
update()
if (document.readyState === 'complete') start3d(); else addEventListener('load', start3d, { once: true })

/* ---------- clips from his reels: load and play only while visible ---------- */
const reels = new IntersectionObserver(list => {
  for (const { target: v, isIntersecting } of list) {
    if (isIntersecting) {
      if (!v.src) v.src = v.dataset.src
      if (!still.matches) v.play().catch(() => {})
    } else v.pause()
  }
}, { threshold: .35 })
const posters = new IntersectionObserver(l => { for (const { target: v, isIntersecting } of l) if (isIntersecting) { v.poster = v.dataset.poster; posters.unobserve(v) } }, { rootMargin: '1500px' })
$$('.reels video').forEach(v => {
  posters.observe(v)
  reels.observe(v)
  if (still.matches) v.controls = true
})

/* ---------- owe and worth ---------- */
const worth = $('#worth'), owed = $('#owed'), money = n => '$' + n.toLocaleString('en-CA')
function balance() {
  const w = +worth.value, o = +owed.value, gap = w - o
  $('#worthout').textContent = money(w); $('#owedout').textContent = money(o)
  for (const i of [worth, owed]) i.style.setProperty('--v', `${i.value / i.max * 100}%`)
  $('#oweresult').textContent = !o ? `Nothing owing. The full ${money(w)} goes toward your next car.`
    : gap > 0 ? `The loan gets paid off and ${money(gap)} is left to put toward your next car.`
    : gap < 0 ? `You'd still owe ${money(-gap)}. It doesn't disappear. You pay it, or it gets added to the next loan.`
    : 'It comes out even. The loan is paid off and you start fresh.'
}
worth.addEventListener('input', balance); owed.addEventListener('input', balance); balance()

// The contact bar steps aside while someone types.
const field = e => e.target.matches?.('textarea,input:not([type=range]):not([type=file])')
document.addEventListener('focusin', e => { if (field(e)) root.classList.add('typing') })
document.addEventListener('focusout', () => root.classList.remove('typing'))

setupForms({ onAngle: a => { angle = a; ask() } })
