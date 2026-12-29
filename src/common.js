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

// Leaves the page for WhatsApp or the texting app with the message typed in. Nothing is sent until the visitor presses send there.
export function openChat(via, text) {
  const url = via === 'sms' ? smsLink(config.phoneE164, text) : whatsappLink(config.whatsapp, text)
  if (via === 'sms') { location.href = url; return }
  const w = window.open(url, '_blank')
  if (w) w.opener = null; else location.href = url
}
export const after = via => via === 'sms'
  ? `Your texting app should be open with the message typed in. Press send there. If nothing opened, text me at ${config.phone}.`
  : `WhatsApp should be open with the message typed in. Press send there. If nothing opened, text me at ${config.phone}.`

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
    menu.addEventListener('click', e => { if (e.target.closest('a')) close() })
    addEventListener('pageshow', e => { if (e.persisted && menu.open) close() })
  }

  // clips load and play only while they are on screen
  const play = new IntersectionObserver(list => {
    for (const { target: v, isIntersecting } of list) {
      if (isIntersecting) {
        if (!v.src) v.src = v.dataset.src
        if (!still.matches) v.play().catch(() => {})
      } else v.pause()
    }
  }, { threshold: .35 })
  const posters = new IntersectionObserver(l => { for (const { target: v, isIntersecting } of l) if (isIntersecting) { if (v.dataset.poster) v.poster = v.dataset.poster; posters.unobserve(v) } }, { rootMargin: '1500px' })
  $$('video[data-src]').forEach(v => { posters.observe(v); play.observe(v); if (still.matches) v.controls = true })

  // The contact bar steps aside while someone types.
  const field = e => e.target.matches?.('textarea,input:not([type=range]):not([type=file]):not([type=checkbox])')
  document.addEventListener('focusin', e => { if (field(e)) root.classList.add('typing') })
  document.addEventListener('focusout', () => root.classList.remove('typing'))
}

const money = n => '$' + n.toLocaleString('en-CA')
/* the two sliders: what the car is worth, what is still owed */
export function oweSliders() {
  const worth = $('#worth'), owed = $('#owed')
  function balance() {
    const w = +worth.value, o = +owed.value, gap = w - o
    $('#worthout').textContent = money(w); $('#owedout').textContent = money(o)
    for (const i of [worth, owed]) i.style.setProperty('--v', `${i.value / i.max * 100}%`)
    $('#oweresult').textContent = !o && !w ? 'Move the sliders to try it.' : !o ? `Nothing owing. The full ${money(w)} goes toward your next car.`
      : gap > 0 ? `The loan gets paid off and ${money(gap)} is left to put toward your next car.`
      : gap < 0 ? `You'd still owe ${money(-gap)}. It doesn't disappear. You pay it, or it gets added to the next loan.`
      : 'It comes out even. The loan is paid off and you start fresh.'
  }
  worth.addEventListener('input', balance); owed.addEventListener('input', balance); balance()
}
