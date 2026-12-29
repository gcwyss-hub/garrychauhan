// The first look at the site: a dark lot and one button. Push it and the Jeep starts.
import { $, root } from './common.js'

export function setupStart({ scene, wake }) {
  const push = $('#push'), ring = push.querySelector('.ring'), mute = $('#mute')
  let gone = !root.classList.contains('dim'), wanted = false, sound = true, audio = null, bytes = null
  window.garryReady = true
  const load = () => { bytes ||= fetch(`${import.meta.env.BASE_URL}media/start.m4a`).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null) }
  mute.addEventListener('click', () => { sound = !sound; mute.textContent = sound ? 'Sound on' : 'Sound off' })

  // phones only allow sound that a tap asked for, so the player is made inside the tap
  function unlock() { const C = window.AudioContext || window.webkitAudioContext; if (!C || audio || !sound) return; try { audio = new C(); audio.resume?.()?.catch?.(() => {}) } catch { audio = null } }
  function noise() {
    unlock(); load(); if (!audio) return
    bytes.then(b => b && audio.decodeAudioData(b.slice(0))).then(buf => { if (!buf) return; const s = audio.createBufferSource(); s.buffer = buf; s.connect(audio.destination); s.start(); s.onended = () => audio.close() }).catch(() => {})
  }
  const at = (ms, f) => setTimeout(f, ms)
  // someone on a keyboard loses the button they were on, so the next one gets the focus
  function open(...also) { const keys = $('#ignite').querySelector(':focus-visible'); root.classList.remove('dim', ...also); root.classList.add('waking'); at(1900, () => root.classList.remove('waking')); if (keys) $('.herocopy .btn').focus({ preventScroll: true }) }
  function go(quiet) {
    if (gone) return; gone = true
    try { sessionStorage.started = 1 } catch {}
    const s = scene()
    if (quiet || !s) { open(); audio?.close?.(); s?.set({ lamp: null, shake: 0 }); wake(); return }
    push.classList.add('on'); if (sound) noise(); navigator.vibrate?.([60, 90, 60, 90, 60, 90, 240])
    root.classList.add('cranking'); s.set({ shake: 0.7 })
    for (let i = 0; i < 9; i++) at(i * 100, () => s.set({ lamp: i % 2 ? 0.115 : 0.16 }))   // the lights dip while it turns over, too little to count as flashing
    at(920, () => s.set({ lamp: 1, shake: 1.8 })); at(1010, () => s.set({ lamp: 0.35 })); at(1090, () => s.set({ lamp: 1 })); at(1500, () => s.set({ shake: 0.8 }))
    at(1900, () => { open('cranking'); s.set({ shake: 0.35, slow: 1.05 }); wake() })
    at(4300, () => { let k = 1; const fade = () => { k -= 0.04; const x = scene(); if (!x) return; if (k <= 0) { x.set({ lamp: null, shake: 0, slow: 2.2 }); return } x.set({ shake: 0.35 * k, ...(x.today() < 0.4 ? { lamp: k } : {}) }); requestAnimationFrame(fade) }; fade() })
  }
  push.addEventListener('click', () => { if (gone) return; if (scene()) return go(false); wanted = true; push.classList.add('wait'); unlock(); load() })
  $('#skipstart').addEventListener('click', () => go(true))
  if (!gone) at(9000, () => { if (!scene()) go(true) })   // slow connection: never leave anyone in the dark
  if (!gone) addEventListener('scroll', () => { if (scrollY > 60) go(true) }, { passive: true })
  return {
    dark: () => root.classList.contains('dim'),
    progress(p) { ring.style.setProperty('--p', p); if (p > 0.2 && !gone) load() },
    ready() { if (!gone) load(); ring.style.setProperty('--p', 1); push.classList.remove('wait'); push.classList.add('ready'); if (wanted) go(false) },
    skip: () => go(true),
  }
}
