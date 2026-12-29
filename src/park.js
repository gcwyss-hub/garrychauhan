// Park it: one empty spot, one Jeep, one clock.
import { $, root, still, el, say } from './common.js'
import { start, step, score, almost, TARGET, CAR, PENALTY } from './lib/drive.js'
import { outside, getFeed } from './lib/weather.js'
const secs = n => n.toFixed(1)

export async function park() {
  const box = $('#game'), canvas = $('#scene'), intro = $('#pintro'), end = $('#pend'), clock = $('#clock'), bump = $('#bump'), wheel = $('#wheel')
  const gone = why => { root.classList.add('no3d'); $('#phow').textContent = why; $('#pgo').hidden = true; for (const n of box.querySelectorAll('.touchhow,.keys')) n.remove() }
  const best = v => { try { if (v) localStorage.parkbest = v; return +localStorage.parkbest || 0 } catch { return 0 } }
  let s, car = start(), on = false, last = 0, view = .0, told = 0, near = 0; const keys = new Set(), touch = { gas: 0, steer: 0 }
  $('#pgo').disabled = true
  try {
    if (new URLSearchParams(location.search).has('no3d')) throw new Error('no-webgl')
    const mod = await import('./scene.js')
    s = await mod.createScene(canvas, { base: '../', reducedMotion: still.matches, onLost: () => gone('The 3D stopped. Load the page again to get it back.') })
  } catch (e) { if (e.message !== 'no-webgl') console.warn('3D is off:', e.message); gone("This browser can't show the 3D lot. Try it in Chrome or Safari."); return }
  root.style.setProperty('--dark', 1)
  const spot = () => ({ x: TARGET.x, z: TARGET.z, done: car.done })
  const put = () => s.set({ shot: 'park', day: .78, car: { ...car }, spot: spot(), view })
  put(); s.start(); s.jump(); root.classList.add('ready'); $('#pgo').disabled = false
  getFeed().then(f => { const w = outside(f, new Date(), location.search); s.set({ rain: w.rain, wet: w.wet, snow: w.snow }) })
  if (best()) $('#pbest').textContent = `Your best so far: ${secs(best())} seconds.`

  const input = () => { const k = (...n) => n.some(x => keys.has(x)); return { gas: touch.gas || (k('ArrowUp', 'KeyW') ? 1 : 0) - (k('ArrowDown', 'KeyS', 'Space') ? 1 : 0), steer: touch.steer || (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0) } }
  let left = 0
  function advance(dt) { left += dt; while (left > 1 / 120) { const b = car.bumps; step(car, input(), 1 / 120); left -= 1 / 120; if (car.bumps > b) hit() } }
  function hit() { bump.textContent = `Bump. +${PENALTY} seconds.`; navigator.vibrate?.(90); box.classList.remove('hit'); void box.offsetWidth; box.classList.add('hit'); clearTimeout(told); told = setTimeout(() => { bump.textContent = '' }, 1600) }
  function tick(now) {
    if (!on) return
    const dt = Math.min(.05, (now - last) / 1000); last = now; advance(dt)
    clock.textContent = secs(score(car)); wheel.style.setProperty('--turn', `${(car.steer / CAR.lock * 150).toFixed(1)}deg`); put()
    if (car.done) { finish(); return }
    near = almost(car) && !input().gas ? near + dt : 0; if (near > .6 && !bump.textContent) { bump.textContent = 'Almost. Get all four corners in.'; clearTimeout(told); told = setTimeout(() => { bump.textContent = '' }, 2200); near = 0 }
    requestAnimationFrame(tick)
  }
  function go() {
    car = start(); left = 0; view = 0; on = true; last = performance.now(); touch.gas = touch.steer = 0; keys.clear(); clock.textContent = '0.0'; bump.textContent = ''
    intro.hidden = true; end.hidden = true; root.classList.add('driving'); scrollTo({ top: 0, behavior: 'instant' }); say('#pstatus', ''); put(); s.jump(); requestAnimationFrame(tick); box.focus({ preventScroll: true })
  }
  function finish() {
    on = false; root.classList.remove('driving'); keys.clear(); const t = +secs(score(car)), old = best(), record = !old || t < old; if (record) best(t); navigator.vibrate?.([40, 60, 40])
    $('#pwon').textContent = `${secs(t)} seconds`; $('#psay').textContent = [car.bumps ? `That's with ${car.bumps === 1 ? 'one bump' : `${car.bumps} bumps`}.` : 'Not a scratch.', record ? (old ? 'Your best one yet.' : '') : `Your best is ${secs(old)}.`].filter(Boolean).join(' ')
    const turn = now => { if (on || !car.done) return; view = Math.min(.42, view + .008); put(); if (view < .42 && !still.matches) requestAnimationFrame(turn) }; if (still.matches) view = .42; requestAnimationFrame(turn)
    setTimeout(() => { if (car.done && !on) { end.hidden = false; $('#pshare').focus({ preventScroll: true }) } }, still.matches ? 0 : 700)
  }
  $('#pgo').addEventListener('click', go); $('#pagain').addEventListener('click', go)

  // hands: drag the steering wheel, or anywhere on the left half, and hold a pedal
  let grab = null
  box.addEventListener('pointerdown', e => { if (!on || e.pointerType === 'mouse' || e.target.closest('.pedals,.bar') || grab) return; grab = { id: e.pointerId, x: e.clientX }; try { box.setPointerCapture(e.pointerId) } catch {} })
  box.addEventListener('pointermove', e => { if (grab?.id === e.pointerId) touch.steer = Math.max(-1, Math.min(1, (e.clientX - grab.x) / 74)) })
  for (const n of ['pointerup', 'pointercancel']) box.addEventListener(n, e => { if (grab?.id === e.pointerId) { grab = null; touch.steer = 0 } })
  for (const b of box.querySelectorAll('[data-gas]')) {
    const off = () => { if (b.classList.contains('down')) { b.classList.remove('down'); touch.gas = 0 } }
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId) } catch {} b.classList.add('down'); touch.gas = +b.dataset.gas })
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, off)
    b.addEventListener('contextmenu', e => e.preventDefault())
  }
  const DRIVE = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']
  addEventListener('keydown', e => { if (!on || e.metaKey || e.ctrlKey || e.altKey || !DRIVE.includes(e.code)) return; e.preventDefault(); keys.add(e.code) })
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); touch.gas = touch.steer = 0 })
  document.addEventListener('visibilitychange', () => { if (document.hidden) { keys.clear(); s.stop() } else { last = performance.now(); s.start() } })
  addEventListener('resize', () => { s.resize(); put() })
  new IntersectionObserver(([e]) => { $('#dock').classList.toggle('up', e.intersectionRatio < .35) }, { threshold: [0, .35, .4] }).observe(box)
  new IntersectionObserver(([e]) => { e.isIntersecting && !document.hidden ? s.start() : s.stop() }).observe(box)

  // the story picture, 1080 x 1920, straight from the 3D lot
  async function story() {
    const out = document.createElement('canvas'), g = out.getContext('2d'); out.width = 1080; out.height = 1920; await document.fonts.load('200px Anton')
    const old = canvas.style.cssText; canvas.style.cssText = 'width:540px;height:960px;right:auto;max-width:none'; s.resize(); s.set({ shot: 'park', day: .78, car: { ...car }, spot: spot(), view: .30 })
    const ok = s.snap(c => {
      const G = g.createLinearGradient(0, 0, 0, 1920); G.addColorStop(0, '#04060d'); G.addColorStop(.4, '#0a1430'); G.addColorStop(1, '#0f1b38'); g.fillStyle = G; g.fillRect(0, 0, 1080, 1920); g.drawImage(c, 0, 210, 1080, 1920)
      const T = g.createLinearGradient(0, 0, 0, 1920); T.addColorStop(0, 'rgba(4,6,13,1)'); T.addColorStop(.14, 'rgba(4,6,13,.96)'); T.addColorStop(.45, 'rgba(4,6,13,.2)'); T.addColorStop(.6, 'rgba(4,6,13,0)'); T.addColorStop(1, 'rgba(4,6,13,.9)'); g.fillStyle = T; g.fillRect(0, 0, 1080, 1920)
    })
    canvas.style.cssText = old; s.resize(); put(); s.jump(); if (!ok) return null
    const big = secs(score(car)); g.fillStyle = '#fff'; g.textAlign = 'left'
    const slant = (text, size, y, x = 84) => { g.save(); g.transform(1, 0, -.14, 1, x + y * .0, y); g.font = `${size}px Anton, Impact, sans-serif`; g.fillText(text, 0, 0); g.restore() }
    g.font = "84px 'Instrument Serif', Georgia, serif"; g.fillText('I parked it in', 84, 300); let f = 400; g.font = `${f}px Anton`; f = Math.min(f, f * 900 / g.measureText(big).width); slant(big, f, 300 + f * 1.02); slant('SECONDS', 118, 300 + f * 1.02 + 146)
    g.font = "84px 'Instrument Serif', Georgia, serif"; g.fillText('Beat me.', 84, 1610); g.font = "600 36px 'Instrument Sans Variable', sans-serif"; g.fillText('gcwyss-hub.github.io/garrychauhan/park', 84, 1690)
    return new Promise(r => out.toBlob(r, 'image/jpeg', .92))
  }
  $('#pshare').addEventListener('click', async () => {
    const b = $('#pshare'); b.disabled = true
    try {
      const blob = await story(); if (!blob) throw new Error('no picture')
      const file = new File([blob], 'parked.jpg', { type: 'image/jpeg' })
      if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] })
      else { const a = el('a', { href: URL.createObjectURL(blob), download: 'parked.jpg' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); say('#pstatus', 'Saved as parked.jpg. Add it to your story.') }
    } catch (e) { if (e.name !== 'AbortError') say('#pstatus', "Saving didn't work here. Take a screenshot instead.", true) }
    b.disabled = false
  })
  if (import.meta.env.DEV || location.search.includes('dev')) window.__park = { scene: s, car: () => car, put, set(o) { Object.assign(car, o); put() }, story }
}
