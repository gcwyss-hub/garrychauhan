// The 3D Jeep as a toy: drag to turn, change the paint, move the sun, look inside, save a picture.
import { $, root, still, el, say } from './common.js'
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const smooth = (a, b, v) => { const x = clamp((v - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) }
const PAINTS = [['Black', '#15171b', 'black'], ['White', '#f1f2f2', '#dfe1e2'], ['Red', '#c4141c', '#a30c12'], ['Blue', '#1c5fc4', '#0f45a0'], ['Yellow', '#fff800', '#f2d500'], ['Green', '#4c5a3c', '#3a472c']]
const LOST = 'The 3D stopped. Load the page again to get it back.', FAILED = "The Jeep didn't load. Check your connection and load the page again.", BROWSER = "This browser can't show the 3D Jeep. Try it in Chrome or Safari.", SEAT = "This is the driver's seat. Step outside to turn it."

export async function play() {
  const toy = $('#toy'), sun = $('#sun'), canvas = $('#scene'), hint = $('#toyhint'), how = [...hint.childNodes]
  const gone = why => { root.classList.add('no3d'); root.classList.remove('ready'); $('#controls').hidden = true; hint.textContent = why }
  const back = () => { root.classList.remove('no3d'); if (!s) return; $('#controls').hidden = false; tell(); s.resize(); put(); root.classList.add('ready') }
  let s, nightAt, az = 38, elv = 3.5, inside = false, touched = still.matches, visible = true, kept = 0
  const tell = () => (inside ? hint.replaceChildren(SEAT) : hint.replaceChildren(...how))
  try {
    if (new URLSearchParams(location.search).has('no3d')) throw new Error('no-webgl')
    const mod = await import('./scene.js'); nightAt = mod.nightAt
    s = await mod.createScene(canvas, { base: '../', reducedMotion: still.matches, onLost: () => gone(LOST), onRestored: back })
  } catch (e) { if (e.message !== 'no-webgl') console.warn('3D is off:', e.message); gone(e.message === 'no-webgl' ? BROWSER : FAILED); return }

  const frame = () => {
    const W = innerWidth, H = toy.offsetHeight, top = hint.getBoundingClientRect().bottom + scrollY, low = $('#controls').offsetTop
    const side = W > H && H < 500
    return side ? { x: W * .42, y: H * .24, w: W * .56, h: H * .5 } : W >= 900 ? { x: W * .2, y: H * .3, w: W * .72, h: Math.max(160, low - H * .3 - 10) } : { x: W * .03, y: top + 14, w: W * .94, h: Math.max(120, low - top - 34) }
  }
  const t = () => sun.value / 100 * .62 // the light stops changing at .6, so the slider ends there
  function put() {
    root.style.setProperty('--dark', nightAt(t()).toFixed(3)); root.style.setProperty('--dusk', smooth(.24, .44, t()).toFixed(3))
    sun.style.setProperty('--v', `${sun.value}%`)
    s.set(inside ? { shot: 'angle', angle: 'inside', frame: { x: 0, y: 0, w: innerWidth, h: toy.offsetHeight } } : { shot: 'free', az, el: elv, t: t(), frame: frame() })
  }

  const paints = $('#paints')
  paints.append(...PAINTS.map(([label, dot, paint], i) => {
    const b = el('button', { type: 'button', title: label, onclick() { s.set({ paint }); [...paints.children].forEach(x => x.setAttribute('aria-pressed', String(x === b))) } }, el('i'))
    b.style.setProperty('--c', dot); b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', String(!i)); return b
  }))
  if (import.meta.env.DEV || location.search.includes('dev')) window.__toy = { scene: s, state: () => ({ az, elv, inside, sun: +sun.value }), view(a, e, f) { touched = true; az = a; elv = e; s.set({ shot: 'free', az, el: elv, t: t(), frame: f }) } }
  put(); s.start(); if (s.lost) gone(LOST); else back()

  sun.addEventListener('input', () => { if (inside) look(false); put() })
  // the words and the paint only show what works from where you are
  function look(v) { inside = v; toy.classList.toggle('inside', v); $('#inside').textContent = v ? 'Step outside' : 'Look inside'; tell(); put() }
  $('#inside').addEventListener('click', () => { if (inside) sun.value = kept; else { kept = sun.value; sun.value = 0 } look(!inside) })

  // turning it: a finger goes sideways (up and down still scrolls the page), a mouse goes both ways. A tap turns it a bit to that side.
  let grab = null, speed = 0
  toy.addEventListener('pointerdown', e => {
    if (grab || e.button || e.target.closest('.controls,a,button,input')) return
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, x0: e.clientX, y0: e.clientY, from: e.timeStamp }; speed = 0; touched = true; try { toy.setPointerCapture(e.pointerId) } catch {} toy.classList.add('held')
  })
  toy.addEventListener('pointermove', e => {
    if (grab?.id !== e.pointerId || inside) return
    const dx = e.clientX - grab.x, dy = e.clientY - grab.y, dt = Math.max(1, e.timeStamp - grab.at), k = innerWidth < 700 ? .55 : .3
    az -= dx * k; if (e.pointerType === 'mouse') elv = clamp(elv + dy * .16, 0, 38)
    speed = speed * .6 + -dx * k / dt * .4; grab = { ...grab, x: e.clientX, y: e.clientY, at: e.timeStamp }; put()
  })
  const drop = e => {
    if (grab?.id !== e.pointerId) return
    if (e.timeStamp - grab.at > 80) speed = 0
    if (e.type === 'pointerup' && !inside && e.timeStamp - grab.from < 400 && Math.hypot(e.clientX - grab.x0, e.clientY - grab.y0) < 6) { speed = 0; az += e.clientX < innerWidth / 2 ? -30 : 30; put() }
    grab = null; toy.classList.remove('held')
  }
  toy.addEventListener('pointerup', drop); toy.addEventListener('pointercancel', drop)
  addEventListener('keydown', e => {
    if (e.target.matches?.('input,textarea,select') || inside || root.classList.contains('menuopen') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    touched = true; az += e.key === 'ArrowLeft' ? -15 : 15; put()
  })

  // it turns slowly by itself until someone touches it, and rolls on a little after a push
  let last = performance.now()
  const tick = now => {
    const dt = Math.min(50, now - last); last = now
    if (visible && !document.hidden && !inside && !grab && !s.lost) {
      if (!touched) { az += dt * .009; put() }
      else if (Math.abs(speed) > .004 && !still.matches) { az += speed * dt; speed *= Math.exp(-dt / 260); put() }
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? s.start() : s.stop() }).observe(toy)
  document.addEventListener('visibilitychange', () => { document.hidden || !visible ? s.stop() : s.start() })
  addEventListener('resize', () => { s.resize(); if (!s.lost) put() })

  $('#snap').addEventListener('click', async () => {
    const out = document.createElement('canvas'), g = out.getContext('2d'), phone = matchMedia('(pointer:coarse)').matches
    const ok = s.snap(c => {
      // without the buttons the lower part is only bare ground, so the picture ends a little under the Jeep
      const w = c.width, h = Math.min(c.height, Math.round(toy.offsetHeight * c.width / innerWidth), Math.round(w * 1.6)); out.width = w; out.height = h
      const sky = (stops, a) => { const G = g.createLinearGradient(0, 0, 0, h); stops.forEach(([p, col]) => G.addColorStop(p, col)); g.globalAlpha = a; g.fillStyle = G; g.fillRect(0, 0, w, h); g.globalAlpha = 1 }
      sky([[0, '#004b8f'], [.22, '#0f5daa'], [.44, '#2a75c2'], [.62, '#5a9bdb']], 1)
      sky([[0, '#0b1d45'], [.26, '#2b3a74'], [.46, '#8a5a7d'], [.6, '#e08a5c'], [.68, '#f3b36f']], inside ? 0 : smooth(.24, .44, t()))
      sky([[0, '#04060d'], [.4, '#081024'], [.64, '#0f1b38']], inside ? 0 : nightAt(t()))
      g.drawImage(c, 0, 0)
      // the slant pushes the name to the right by its height, so take that back
      g.fillStyle = '#fff'; g.textAlign = 'center'; const f = Math.min(w * .11, h * .1), y = h * .1 + f * .6; g.font = `${f}px Anton, Impact, sans-serif`; g.setTransform(1, 0, -.14, 1, w / 2 + .14 * (y - f * .43), 0); g.fillText('GARRY CHAUHAN', 0, y)
    })
    put(); if (!ok) return
    try {
      const blob = await new Promise(r => out.toBlob(r, 'image/jpeg', .9)), file = new File([blob], 'jeep.jpg', { type: 'image/jpeg' })
      if (phone && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return }
      const a = el('a', { href: URL.createObjectURL(blob), download: 'jeep.jpg' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
      say('#toystatus', phone ? 'Look for jeep.jpg in your downloads. Not there? Open this page in Chrome, or take a screenshot.' : 'Saved as jeep.jpg.')
    } catch (e) { if (e.name !== 'AbortError') say('#toystatus', "Saving didn't work here. Take a screenshot instead.", true) }
  })
}
