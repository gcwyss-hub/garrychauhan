// Park it: one empty spot, one Jeep, one clock.
import { $, root, still, el, say } from './common.js'
import { start, step, score, almost, TARGET, CAR, PENALTY } from './lib/drive.js'
import { outside, getFeed } from './lib/weather.js'
const secs = n => n.toFixed(1), clamp = v => Math.max(-1, Math.min(1, v))
const LOST = 'The 3D stopped. Load the page again to get it back.', FAILED = "The lot didn't load. Check your connection and load the page again.", BROWSER = "This browser can't show the 3D lot. Try it in Chrome or Safari."

export async function park() {
  const box = $('#game'), canvas = $('#scene'), intro = $('#pintro'), end = $('#pend'), clock = $('#clock'), bump = $('#bump'), wheel = $('#wheel'), how = $('#phow').textContent
  const best = v => { try { if (v) localStorage.parkbest = v; return +localStorage.parkbest || 0 } catch { return 0 } }
  let s, car = start(), on = false, last = 0, view = .0, told = 0, near = 0, seen = true, quiet = 0; const keys = new Set(), touch = { gas: 0, steer: 0 }
  // the start card, with the reason on it when there is no 3D
  const gone = why => { on = false; car = start(); root.classList.remove('driving', 'ready'); root.classList.add('no3d'); end.hidden = true; intro.hidden = false; $('#phow').textContent = why; $('#pgo').hidden = true }
  const back = () => { root.classList.remove('no3d'); if (!s) return; s.resize(); put(); s.jump(); root.classList.add('ready'); $('#phow').textContent = how; $('#pgo').hidden = false; $('#pgo').disabled = false }
  // the contact bar stays away while the game fills the screen
  new IntersectionObserver(([e]) => { $('#dock').classList.toggle('up', e.intersectionRatio < .35) }, { threshold: [0, .35, .4] }).observe(box)
  $('#phow').textContent = 'Getting the lot.'
  try {
    if (new URLSearchParams(location.search).has('no3d')) throw new Error('no-webgl')
    const mod = await import('./scene.js')
    s = await mod.createScene(canvas, { base: '../', reducedMotion: still.matches, onLost: () => gone(LOST), onRestored: back })
  } catch (e) { if (e.message !== 'no-webgl') console.warn('3D is off:', e.message); gone(e.message === 'no-webgl' ? BROWSER : FAILED); return }
  const spot = () => ({ x: TARGET.x, z: TARGET.z, done: car.done })
  function put() { s.set({ shot: 'park', day: .78, car: { ...car }, spot: spot(), view }) }
  put(); s.start(); if (s.lost) gone(LOST); else back()
  getFeed().then(f => { const w = outside(f, new Date(), location.search); s.set({ rain: w.rain, wet: w.wet, snow: w.snow }) }).catch(() => {})
  if (best()) $('#pbest').textContent = `Your best so far: ${secs(best())} seconds.`

  const covered = () => root.classList.contains('menuopen')
  const input = () => { const k = (...n) => n.some(x => keys.has(x)); return { gas: touch.gas || (k('ArrowUp', 'KeyW') ? 1 : 0) - (k('ArrowDown', 'KeyS', 'Space') ? 1 : 0), steer: touch.steer || (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0) } }
  let left = 0
  function advance(dt) { left += dt; while (left > 1 / 120) { const b = car.bumps; step(car, input(), 1 / 120); left -= 1 / 120; if (car.bumps > b) hit() } }
  function hit() { bump.textContent = `Bump. +${PENALTY} seconds.`; navigator.vibrate?.(90); box.classList.remove('hit'); void box.offsetWidth; box.classList.add('hit'); clearTimeout(told); told = setTimeout(() => { bump.textContent = '' }, 1600) }
  function tick(now) {
    if (!on) return
    // the clock waits while the menu covers the game or the game is scrolled away
    if (covered() || !seen) { keys.clear(); last = now; requestAnimationFrame(tick); return }
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now; advance(dt)
    clock.textContent = secs(score(car)); wheel.style.setProperty('--turn', `${(car.steer / CAR.lock * 150).toFixed(1)}deg`); put()
    if (car.done) { finish(); return }
    near = almost(car) && !input().gas ? near + dt : 0; if (near > .6 && !bump.textContent) { bump.textContent = 'Almost. Get all four corners in.'; clearTimeout(told); told = setTimeout(() => { bump.textContent = '' }, 2200); near = 0 }
    requestAnimationFrame(tick)
  }
  function go() {
    const fresh = !on
    car = start(); left = 0; view = 0; on = true; quiet = 0; last = performance.now(); touch.gas = touch.steer = 0; keys.clear(); clock.textContent = '0.0'; bump.textContent = ''
    intro.hidden = true; end.hidden = true; root.classList.add('driving'); scrollTo({ top: 0, behavior: 'instant' }); say('#pstatus', ''); put(); s.jump(); if (fresh) requestAnimationFrame(tick); box.focus({ preventScroll: true })
  }
  function halt() { on = false; car = start(); view = 0; keys.clear(); touch.gas = touch.steer = 0; bump.textContent = ''; root.classList.remove('driving'); intro.hidden = false; put(); s.jump(); $('#pgo').focus({ preventScroll: true }) }
  function finish() {
    on = false; quiet = performance.now() + 1500; root.classList.remove('driving'); keys.clear(); const t = +secs(score(car)), old = best(), record = !old || t < old; if (record) best(t); navigator.vibrate?.([40, 60, 40])
    $('#pwon').textContent = `${secs(t)} seconds`; $('#psay').textContent = [car.bumps ? `That's with ${car.bumps === 1 ? 'one bump' : `${car.bumps} bumps`}.` : 'Not a scratch.', record ? (old ? 'Your best one yet.' : '') : `Your best is ${secs(old)}.`].filter(Boolean).join(' ')
    const turn = () => { if (on || !car.done) return; view = Math.min(.42, view + .008); put(); if (view < .42 && !still.matches) requestAnimationFrame(turn) }; if (still.matches) view = .42; requestAnimationFrame(turn)
    setTimeout(() => { if (car.done && !on) { end.hidden = false; $('#pshare').focus({ preventScroll: true }) } }, still.matches ? 0 : 700)
  }
  for (const id of ['#pgo', '#pagain', '#preset']) $(id).addEventListener('click', go)

  // hands: drag the steering wheel, or anywhere on the left half, and hold a pedal. Holding one side of the wheel steers too.
  let grab = null
  box.addEventListener('pointerdown', e => {
    if (!on || e.pointerType === 'mouse' || e.target.closest('.pedals,.bar,button') || grab) return
    const g = grab = { id: e.pointerId, x: e.clientX, from: e.clientX, moved: false }, w = e.target.closest('.wheel')?.getBoundingClientRect(); try { box.setPointerCapture(e.pointerId) } catch {}
    if (w) setTimeout(() => { if (grab !== g || g.moved) return; touch.steer = clamp((g.from - w.x - w.width / 2) / 50); g.x -= touch.steer * 74 }, 150)
  })
  box.addEventListener('pointermove', e => { if (grab?.id !== e.pointerId || !grab.moved && Math.abs(e.clientX - grab.from) < 6) return; grab.moved = true; touch.steer = clamp((e.clientX - grab.x) / 74) })
  for (const n of ['pointerup', 'pointercancel']) box.addEventListener(n, e => { if (grab?.id === e.pointerId) { grab = null; touch.steer = 0 } })
  for (const b of box.querySelectorAll('[data-gas]')) {
    // a pedal that is still held keeps working when the other one is let go
    const off = () => { if (b.classList.contains('down')) { b.classList.remove('down'); touch.gas = +(box.querySelector('[data-gas].down')?.dataset.gas || 0) } }
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId) } catch {} b.classList.add('down'); touch.gas = +b.dataset.gas })
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, off)
    b.addEventListener('contextmenu', e => e.preventDefault())
  }
  const DRIVE = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']
  // the last taps on the brake key must not press a button on the card that just opened
  const swallow = e => { if (on || !DRIVE.includes(e.code) || performance.now() > quiet) return false; e.preventDefault(); quiet = Math.max(quiet, performance.now() + 700); return true }
  addEventListener('keydown', e => {
    if (covered() || swallow(e) || !on || !seen) return
    if (e.code === 'Escape') { e.preventDefault(); halt(); return }
    if (e.metaKey || e.ctrlKey || e.altKey || !DRIVE.includes(e.code) || e.target.closest?.('a,button,dialog')) return
    e.preventDefault(); keys.add(e.code)
  })
  addEventListener('keyup', e => { swallow(e); keys.delete(e.code) }); addEventListener('blur', () => { keys.clear(); touch.gas = touch.steer = 0 })
  document.addEventListener('visibilitychange', () => { if (document.hidden) { keys.clear(); s.stop() } else { last = performance.now(); if (seen) s.start() } })
  addEventListener('resize', () => { s.resize(); put() })
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; seen && !document.hidden ? s.start() : s.stop() }).observe(box)

  // the story picture, 1080 x 1920, straight from the 3D lot
  async function story() {
    const out = document.createElement('canvas'), g = out.getContext('2d'); out.width = 1080; out.height = 1920; await document.fonts.load('200px Anton')
    const old = canvas.style.cssText; canvas.style.cssText = 'width:540px;height:960px;right:auto;max-width:none'; s.resize(2); s.set({ shot: 'park', day: .78, car: { ...car }, spot: spot(), view: .30 })
    const ok = s.snap(c => {
      const G = g.createLinearGradient(0, 0, 0, 1920); G.addColorStop(0, '#04060d'); G.addColorStop(.4, '#0a1430'); G.addColorStop(1, '#0f1b38'); g.fillStyle = G; g.fillRect(0, 0, 1080, 1920); g.drawImage(c, 0, 210, 1080, 1920)
      const T = g.createLinearGradient(0, 0, 0, 1920); T.addColorStop(0, 'rgba(4,6,13,1)'); T.addColorStop(.14, 'rgba(4,6,13,.96)'); T.addColorStop(.45, 'rgba(4,6,13,.2)'); T.addColorStop(.6, 'rgba(4,6,13,0)'); T.addColorStop(1, 'rgba(4,6,13,.9)'); g.fillStyle = T; g.fillRect(0, 0, 1080, 1920)
    })
    canvas.style.cssText = old; s.resize(); put(); s.jump(); if (!ok) return null
    const big = secs(score(car)); g.fillStyle = '#fff'; g.textAlign = 'left'
    const slant = (text, size, y, x = 84) => { g.save(); g.transform(1, 0, -.14, 1, x, y); g.font = `${size}px Anton, Impact, sans-serif`; g.fillText(text, 0, 0); g.restore() }
    g.font = "84px 'Instrument Serif', Georgia, serif"; g.fillText('I parked it in', 84, 300); let f = 400; g.font = `${f}px Anton`; f = Math.min(f, f * 900 / g.measureText(big).width); slant(big, f, 300 + f * 1.02); slant('SECONDS', 118, 300 + f * 1.02 + 146)
    g.font = "84px 'Instrument Serif', Georgia, serif"; g.fillText('Beat me.', 84, 1610); g.font = "600 36px 'Instrument Sans Variable', sans-serif"; g.fillText('gcwyss-hub.github.io/garrychauhan/park', 84, 1690)
    return new Promise(r => out.toBlob(r, 'image/jpeg', .92))
  }
  $('#pshare').addEventListener('click', async () => {
    const b = $('#pshare'), phone = matchMedia('(pointer:coarse)').matches; b.disabled = true
    try {
      const blob = await story(); if (!blob) throw new Error('no picture')
      const file = new File([blob], 'parked.jpg', { type: 'image/jpeg' })
      if (phone && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] })
      else {
        const a = el('a', { href: URL.createObjectURL(blob), download: 'parked.jpg' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
        // apps like Instagram can refuse a download without telling the page
        say('#pstatus', phone ? 'Look for parked.jpg in your downloads. Not there? Open this page in Chrome, or take a screenshot.' : 'Saved as parked.jpg. Add it to your story.')
      }
    } catch (e) { if (e.name !== 'AbortError') say('#pstatus', "Saving didn't work here. Take a screenshot instead.", true) }
    b.disabled = false
  })
  if (import.meta.env.DEV || location.search.includes('dev')) window.__park = { scene: s, car: () => car, on: () => on, touch, put, set(o) { Object.assign(car, o); put() }, story }
}
