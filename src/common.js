// What every page does: Garry's details from config, the menu, the clips, the contact bar.
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource-variable/instrument-sans/wght.css'
import './style.css'
import './pages.css'
import './extra.css'
import { config } from './config.js'
import { whatsappLink, smsLink } from './lib/messages.js'

export const $ = s => document.querySelector(s)
export const $$ = s => [...document.querySelectorAll(s)]
export const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n }
export const say = (id, text, bad = false) => { const n = $(id); n.textContent = text; n.classList.toggle('bad', bad) }
export const root = document.documentElement
export const still = matchMedia('(prefers-reduced-motion: reduce)')
// the number for use inside a sentence: the invisible marks keep it on one line
export const phoneText = config.phone.replaceAll('-', '-\u2060')
// says what is wrong with a field. Only a computer puts the cursor back in it: on a phone the keyboard would cover the reason.
export const wrong = (id, text, field) => { say(id, text, true); field.setAttribute('aria-invalid', 'true'); if (matchMedia('(pointer:fine)').matches) field.focus({ preventScroll: true }); $(id).scrollIntoView({ block: 'nearest' }) }

// Leaves the page for WhatsApp or the texting app with the message typed in. Nothing is sent until the visitor presses send there.
let sent = { url: '', at: 0 }
export function openChat(via, text) {
  const url = via === 'sms' ? smsLink(config.phoneE164, text) : whatsappLink(config.whatsapp, text)
  if (url === sent.url && Date.now() - sent.at < 1000) return // a double tap opens one chat, not two
  sent = { url, at: Date.now() }
  if (via === 'sms') { location.href = url; return }
  const w = window.open(url, '_blank')
  if (w) w.opener = null; else location.href = url
}
export const after = via => via === 'sms'
  ? `Your texting app should be open with the message typed in. Press send there. If nothing opened, text me at ${phoneText}.`
  : `WhatsApp should be open with the message typed in. Press send there. If nothing opened, text me at ${phoneText}.`

export function common() {
  if (document.body.classList.contains('sub')) try { sessionStorage.started = 1 } catch {} // the start button is only for people who open the front page first
  $$('[data-dealer]').forEach(e => { e.textContent = config.dealer.name })
  $$('[data-dealerlegal]').forEach(e => { e.textContent = `${config.dealer.legal}, Dealer #${config.dealer.number}` })
  $$('[data-tel]').forEach(e => { e.textContent = config.phone; e.href = `tel:${config.phoneE164}` })
  $$('[data-tel-href]').forEach(e => { e.href = `tel:${config.phoneE164}` })

  const menu = $('#menu')
  if (menu) {
    const close = () => { menu.close ? menu.close() : menu.removeAttribute('open'); root.classList.remove('menuopen') }
    $$('[data-menu]').forEach(b => b.addEventListener('click', () => { menu.showModal ? menu.showModal() : menu.setAttribute('open', ''); root.classList.add('menuopen') }))
    $('#menuclose').addEventListener('click', close)
    menu.addEventListener('close', () => root.classList.remove('menuopen'))
    // Another page: the menu stays until it is there, so the old page doesn't flash back. This page: just close.
    menu.addEventListener('click', e => {
      const a = e.target.closest('a'); if (!a || a.pathname !== location.pathname) return
      if (!a.hash) { e.preventDefault(); scrollTo({ top: 0 }) }
      close()
    })
    addEventListener('pageshow', e => { if (e.persisted && menu.open) close() })
  }

  // clips load and play only while they are on screen
  const play = new IntersectionObserver(list => {
    for (const { target: v, isIntersecting } of list) {
      if (isIntersecting) {
        if (!v.src) v.src = v.dataset.src
        if (!still.matches && !v.held) v.play().catch(e => { if (e.name === 'NotAllowedError') buttons(v) }) // battery saver
      } else v.pause()
    }
  }, { threshold: .35 })
  const posters = new IntersectionObserver(l => { for (const { target: v, isIntersecting } of l) if (isIntersecting) { if (v.dataset.poster) v.poster = v.dataset.poster; posters.unobserve(v) } }, { rootMargin: '1500px' })
  // the browser's own buttons when a clip must not start by itself, otherwise a tap or Enter stops and starts it
  const buttons = v => { v.controls = true; v.removeAttribute('role'); v.removeAttribute('tabindex'); if (v.said) v.setAttribute('aria-label', v.said) }
  const flip = v => { if (v.controls) return; v.held = !v.paused; if (v.held) v.pause(); else v.play().catch(() => buttons(v)) }
  $$('video[data-src]').forEach(v => {
    if (v.closest('.rub')) return // it has its own buttons
    posters.observe(v); play.observe(v); v.said = v.getAttribute('aria-label')
    if (still.matches) { buttons(v); return }
    v.tabIndex = 0; v.setAttribute('role', 'button'); v.setAttribute('aria-label', `Stop or play this clip: ${v.said}`)
    v.addEventListener('click', () => flip(v)); v.addEventListener('keydown', e => { if (['Enter', ' '].includes(e.key) && !v.controls) { e.preventDefault(); flip(v) } })
  })

  // The contact bar steps aside while someone types, and comes back when the box is off the screen or the keyboard is put away.
  const TYPED = 'textarea,input:not([type=range]):not([type=file]):not([type=checkbox])', typing = on => root.classList.toggle('typing', on), vv = window.visualViewport
  let box = null, tall = 0, wide = 0, keys = false
  const seen = new IntersectionObserver(l => { const e = l.at(-1); if (e.target === box) typing(e.isIntersecting) })
  document.addEventListener('focusin', e => { if (!e.target.matches?.(TYPED)) return; box = e.target; typing(true); seen.observe(box); const n = following(box); box.enterKeyHint ||= box.tagName === 'TEXTAREA' ? '' : n ? 'next' : 'send' })
  document.addEventListener('focusout', () => { if (box) seen.unobserve(box); box = null; typing(false) })
  vv?.addEventListener('resize', () => {
    const h = vv.height * vv.scale; if (innerWidth !== wide) { wide = innerWidth; tall = 0 } tall = Math.max(tall, h, box ? 0 : h)
    const up = h < tall * .8; if (box && up !== keys) typing(up); keys = up
  })
  // Enter goes to the next box of the form. In the last one it sends.
  const following = i => { const l = i.form ? [...i.form.querySelectorAll(TYPED)].filter(x => x.tabIndex >= 0 && x.offsetParent) : []; return l[l.indexOf(i) + 1] }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || !e.target.matches?.('input') || !e.target.matches(TYPED)) return
    const n = following(e.target); if (n) { e.preventDefault(); n.focus() }
  })
  document.addEventListener('input', e => { if (e.target.getAttribute('aria-invalid')) e.target.removeAttribute('aria-invalid') })

  // on wide and sideways screens the bar waits for the first scroll on the other pages: the links are at the top there anyway
  const moved = () => root.classList.toggle('scrolled', scrollY > 120)
  addEventListener('scroll', moved, { passive: true }); moved()
  // gliding is for taps on this page. A link like ../#book has to land at once.
  const glide = () => setTimeout(() => root.classList.add('glide'), 1000)
  if (document.readyState === 'complete') glide(); else addEventListener('load', glide, { once: true })
  // Some apps make all text bigger. The few words that are sized to the screen already are taken out of that, or they would be cut off.
  const probe = el('i', { textContent: 'x' }); probe.style.cssText = 'position:absolute;visibility:hidden;font-size:100px'; document.body.append(probe)
  const zoom = parseFloat(getComputedStyle(probe).fontSize) / 100; probe.remove(); if (Math.abs(zoom - 1) > .02) root.style.setProperty('--tz', zoom.toFixed(3))
}

const money = n => '$' + n.toLocaleString('en-CA')
/* the two sliders: what the car is worth, what is still owed */
export function oweSliders() {
  const worth = $('#worth'), owed = $('#owed')
  function balance() {
    const w = +worth.value, o = +owed.value, gap = w - o
    $('#worthout').textContent = money(w); $('#owedout').textContent = money(o)
    for (const i of [worth, owed]) { i.style.setProperty('--v', `${i.value / i.max * 100}%`); i.setAttribute('aria-valuetext', money(+i.value)) }
    $('#oweresult').textContent = !o && !w ? 'Move the sliders to try it.' : !o ? `Nothing owing. The full ${money(w)} goes toward your next car.`
      : gap > 0 ? `The loan gets paid off and ${money(gap)} is left to put toward your next car.`
      : gap < 0 ? `You'd still owe ${money(-gap)}. It doesn't disappear. You pay it, or it gets added to the next loan.`
      : 'It comes out even. The loan is paid off and you start fresh.'
  }
  worth.addEventListener('input', balance); owed.addEventListener('input', balance); balance()
  addEventListener('pageshow', balance) // the browser may put old positions back after Back
}
