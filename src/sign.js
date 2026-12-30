// The box to sign in: draw with a finger or a mouse, or type initials instead. It remembers lines, not a picture, so it stays sharp on paper.
import { $, el } from './common.js'

/** onChange runs after every stroke, letter or clear. today() and now() give the day and the time to put next to it. */
export function signBox(onChange, today, now) {
  const pad = $('#pad'), c = pad.querySelector('canvas'), g = c.getContext('2d'), typed = $('#initials'), swap = $('#signswap'), wipe = $('#signclear'), box = $('#initialsbox'), hint = $('#padhint')
  let strokes = [], line = null, finger = null, day = '', time = ''
  const size = () => ({ w: pad.clientWidth, h: pad.clientHeight })
  const typing = () => !box.hidden
  const long = () => strokes.reduce((n, s) => n + s.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - s[i][0], p[1] - s[i][1]), 0), 0)
  // one straight line up or down is a thumb that wanted to scroll, not a signature
  const swipe = l => { const h = size().h, s = l.filter(p => p[1] > 0 && p[1] < h); if (s.length < 2) return true; const a = s[0], b = s.at(-1), dx = b[0] - a[0], dy = b[1] - a[1], len = s.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - s[i][0], p[1] - s[i][1]), 0); return Math.abs(dy) > 2 * Math.abs(dx) && Math.hypot(dx, dy) > .9 * len }
  const zoomed = () => (window.visualViewport?.scale || 1) > 1.05
  function path(s) { g.beginPath(); g.moveTo(...s[0]); if (s.length === 1) g.lineTo(s[0][0] + .1, s[0][1]); s.slice(1).forEach((p, i) => { const q = s[i]; g.quadraticCurveTo(q[0], q[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2) }); if (s.length > 1) g.lineTo(...s.at(-1)); g.stroke() }
  function draw() {
    hint.hidden = strokes.length > 0; wipe.hidden = !strokes.length || typing()
    const { w, h } = size(), k = Math.min(3, devicePixelRatio || 1); if (!w) return
    if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k) }
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); g.lineWidth = 2.6; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#0a0e15'; strokes.forEach(path)
  }
  const at = e => { const r = pad.getBoundingClientRect(); return [Math.max(0, Math.min(r.width, e.clientX - r.left)), Math.max(0, Math.min(r.height, e.clientY - r.top))].map(n => Math.round(n * 10) / 10) }
  const done = () => { [day, time] = api.value() ? [today(), now()] : ['', '']; $('#signday').textContent = day || today(); onChange() }
  pad.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button) return
    if (finger !== null) { if (line.length > 8 || zoomed()) return; strokes = strokes.filter(s => s !== line) } // a resting thumb makes room for the finger that signs
    if (day && day !== today()) strokes = [] // old ink never gets a new date
    finger = e.pointerId; pad.setPointerCapture?.(finger); line = [at(e)]; strokes.push(line); draw(); e.preventDefault()
  })
  pad.addEventListener('pointermove', e => { if (e.pointerId !== finger) return; for (const x of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = at(x), q = line.at(-1); if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1) line.push(p) } draw() })
  const up = e => { if (e.pointerId !== finger) return; if (e.type === 'pointercancel') strokes = strokes.filter(s => s !== line); finger = line = null; draw(); done() }
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up)
  pad.addEventListener('touchstart', e => { if (!zoomed()) e.preventDefault() }, { passive: false }) // older iPhones would scroll the page instead
  window.visualViewport?.addEventListener('resize', () => { pad.style.touchAction = zoomed() ? 'pinch-zoom' : '' }) // someone who zoomed in can zoom out again
  wipe.addEventListener('click', () => { strokes = []; draw(); done(); swap.focus({ preventScroll: true }) })
  swap.addEventListener('click', () => { const t = !typing(); strokes = []; typed.value = ''; box.hidden = !t; pad.hidden = t; swap.textContent = t ? 'Sign with my finger instead' : 'Type my initials instead'; draw(); done(); if (t) typed.focus() })
  typed.addEventListener('input', done)
  // the box changes size when the phone turns: the signature stays as it is, and only shrinks when it no longer fits
  new ResizeObserver(() => { const { w, h } = size(); if (!w) return; const all = strokes.flat(), k = Math.min(1, w / Math.max(1, ...all.map(p => p[0])), h / Math.max(1, ...all.map(p => p[1]))); if (k < 1) { strokes = strokes.map(s => s.map(([x, y]) => [x * k, y * k])); if (line) line = strokes.at(-1) } draw() }).observe(pad)
  const api = {
    /** { strokes, w, h } or { initials }, null while it is empty, only a dot or only a swipe */
    value() { if (typing()) { const initials = typed.value.trim(); return initials ? { initials } : null } return long() > 40 && strokes.some(s => !swipe(s)) ? { strokes, ...size() } : null },
    /** the day it was signed, '' when it isn't */
    day: () => day,
    time: () => time,
    clear() { strokes = []; typed.value = ''; box.hidden = true; pad.hidden = false; swap.textContent = 'Type my initials instead'; day = time = ''; $('#signday').textContent = today(); draw() },
  }
  return api
}
