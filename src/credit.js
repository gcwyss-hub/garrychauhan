// The credit app page. Nothing here is stored or sent: the answers become a PDF on the visitor's own phone, and they send it themselves.
import { $, $$, common, el, say, still, phoneText } from './common.js'
import { config } from './config.js'
import { MONTHS, PROVINCES, HOME, LONG_ENOUGH, months, money, dollars, sinText, postalText, phoneText as cellText, problems, sections, missing, fileName } from './lib/credit.js'
import { makePdf } from './lib/pdf.js'
import { creditText, whatsappLink } from './lib/messages.js'
import { prepPhoto } from './lib/photos.js'
import { canShareFiles, shareFiles } from './lib/send.js'
import { SIGN_TITLE, SIGN_TEXT } from './lib/consent.js'
import { signBox } from './sign.js'

common()
const form = $('#creditform'), ready = $('#ready'), glide = () => (still.matches ? 'auto' : 'smooth')
let home = '', files = null, urls = [], typed = false, old = false, open = new Set()

$('#bmonth').append(...MONTHS.map((m, i) => el('option', { value: i + 1, textContent: m })))
$('#province').append(...PROVINCES.map(p => el('option', { value: p, textContent: p })))
const pickHome = id => { home = id; [...$('#home').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id))) }
$('#home').append(...Object.entries(HOME).map(([id, textContent]) => { const b = el('button', { type: 'button', textContent, onclick: () => { if (home !== id) unsign('home'); pickHome(id); fixed('home'); changed() } }); b.dataset.id = id; b.setAttribute('aria-pressed', 'false'); return b }))

const BOXES = ['fullname', 'bday', 'bmonth', 'byear', 'cell', 'email', 'sin', 'street', 'city', 'province', 'postal', 'homepay', 'homeyears', 'homemonths', 'homebefore', 'employer', 'jobtitle', 'jobyears', 'jobmonths', 'jobbefore', 'income', 'otherincome', 'otheramount', 'vehicle', 'down']
const answers = () => ({ ...Object.fromEntries(BOXES.map(id => [id, $('#' + id).value])), home, sign: signature.value(), signday: signature.day(), today: today() })

// BC stays on UTC-7 all year, and old phones don't know that yet (see lib/hours.js)
const clock = style => new Date().toLocaleString('en-CA', { timeZone: 'Etc/GMT+7', ...style }), today = () => clock({ dateStyle: 'long' })
const signature = signBox(() => { if (signature.value()) { fixed('sign'); say('#signstatus', '') } changed() }, today, () => clock({ timeStyle: 'short' }))
// A signature belongs to the answers above it and to the person who made it. Fixing a box that Next marked keeps it, any other change needs a new one.
function unsign(id) { if (!signature.value() || open.has(id)) return; signature.clear(); say('#signstatus', 'You changed an answer, so please sign again.') }
// the contact bar would cover the box while they sign
new IntersectionObserver(l => document.documentElement.classList.toggle('signing', l.at(-1).isIntersecting), { threshold: .5 }).observe($('#signbox'))

/* ---------- while they type ---------- */
const before = () => { for (const k of ['home', 'job']) { const n = months($(`#${k}years`).value, $(`#${k}months`).value); $(`#${k}beforebox`).hidden = n === null || n >= LONG_ENOUGH } }
// a file that was made from older answers must not be sent
function changed() { typed = true; if (files) { files = null; ready.hidden = old = true } say('#sendstatus', old ? 'You changed something. Press the button again to make a new file.' : '') }
form.addEventListener('input', e => {
  const i = e.target; if (i.id === 'initials' || i.type === 'file') return // these tell about themselves. Papers can be added after signing.
  if (i.id === 'sin' && i.selectionStart === i.value.length) i.value = sinText(i.value)
  const id = GROUP[i.id] || i.id; unsign(id); before(); fixed(id); changed()
})
// the last box before the papers: the keyboard closes, it doesn't jump over them
$('#down').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); e.target.blur() } })
const tidy = { cell: cellText, postal: postalText, ...Object.fromEntries(['homepay', 'income', 'otheramount', 'down'].map(id => [id, v => { const n = money(v); return n === null ? v : dollars(n) }])) }
for (const [id, f] of Object.entries(tidy)) $('#' + id).addEventListener('change', e => { e.target.value = f(e.target.value) })

/* ---------- what is wrong, right under the box ---------- */
const GROUP = { bmonth: 'bday', byear: 'bday', homemonths: 'homeyears', jobmonths: 'jobyears' }, PLACE = { bday: '#bdaybox', home: '#homebox', homeyears: '#homelong', jobyears: '#joblong', sign: '#signbox' }
const place = id => (PLACE[id] ? $(PLACE[id]) : $('#' + id).closest('.field')), control = id => (id === 'home' ? $('#home button') : id === 'sign' ? ($('#initialsbox').hidden ? $('#signswap') : $('#initials')) : $('#' + id))
const told = id => (id === 'sign' ? [$('#signswap'), $('#initials')] : [control(id)])
function fixed(id) { if (id === 'sign') $('#pad').classList.remove('bad'); const w = $(`#why-${id}`); if (!w) return; w.remove(); place(id).querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid')); for (const c of told(id)) { const d = (c.getAttribute('aria-describedby') || '').split(' ').filter(x => x && x !== w.id).join(' '); if (d) c.setAttribute('aria-describedby', d); else c.removeAttribute('aria-describedby') } }
function mark(id, text) {
  const c = control(id); if (id === 'sign') $('#pad').classList.add('bad'); if (id !== 'home') (PLACE[id] ? place(id).querySelectorAll('input,select') : [c]).forEach(x => x.setAttribute('aria-invalid', 'true'))
  for (const x of told(id)) x.setAttribute('aria-describedby', [`why-${id}`, x.getAttribute('aria-describedby')].filter(Boolean).join(' '))
  const note = el('p', { className: 'why', id: `why-${id}`, textContent: text }); if (id === 'sign') $('#pad').after(note); else place(id).append(note)
}

/* ---------- licence and pay stubs ---------- */
const PAPERS = { licence: { max: 2, list: [], one: "Driver's licence" }, stubs: { max: 6, list: [], one: 'Pay stub' } }
const WHY = { heic: "This browser can't open that photo type. Take a screenshot of it and add that.", size: 'That file is too big.', type: 'Only photos and PDFs work here.', decode: "I couldn't open that file. Try another one." }
const read = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(new Uint8Array(r.result)); r.onerror = no; r.readAsArrayBuffer(blob) })
let busy = 0
async function paper(file) {
  const head = await read(file.slice(0, 1024)).catch(() => { throw { code: 'decode' } })
  if (String.fromCharCode(...head).includes('%PDF-')) { if (file.size > 20 * 1024 * 1024) throw { code: 'size' }; return { pdf: file } }
  return prepPhoto(file, { max: 2200, quality: .8 })
}
function show(kind) {
  const P = PAPERS[kind]
  $(`#${kind}list`).replaceChildren(...P.list.map((p, i) => {
    const name = `${P.one} ${i + 1}`
    const off = el('button', { type: 'button', className: 'link', textContent: 'Remove', onclick: () => { if (p.url) URL.revokeObjectURL(p.url); P.list.splice(P.list.indexOf(p), 1); show(kind); changed(); say('#paperstatus', 'Removed.'); $('#' + kind).focus({ preventScroll: true }) } }); off.setAttribute('aria-label', `Remove ${name}`)
    return el('li', {}, p.pdf ? el('i', { textContent: 'PDF' }) : el('img', { src: p.url, alt: '' }), el('span', { textContent: name }), off)
  }))
}
for (const [kind, P] of Object.entries(PAPERS)) $('#' + kind).addEventListener('change', async e => {
  const list = [...e.target.files]; e.target.value = ''; if (!list.length) return
  busy++; say('#paperstatus', 'Adding it.'); let bad = '', full = 0
  for (const f of list) { if (P.list.length >= P.max) { full++; continue } try { const p = await paper(f); if (P.list.length < P.max) P.list.push(p); else full++ } catch (x) { bad = WHY[x.code] || WHY.decode } show(kind) }
  busy--; changed(); say('#paperstatus', bad || (full ? `There's room for ${P.max} here.` : 'Got it.'), !!(bad || full))
})

/* ---------- the file ---------- */
form.addEventListener('submit', async e => {
  e.preventDefault()
  if (busy) { say('#sendstatus', 'Still adding your papers. Press it again in a moment.'); return }
  old = false
  const a = answers(), wrong = problems(a); $$('.why').forEach(w => fixed(w.id.slice(4)))
  if (wrong.length) {
    if (a.sign && a.signday !== a.today) signature.clear()
    open = new Set(a.sign ? wrong.map(w => w[0]).flatMap(id => (id === 'homeyears' ? [id, 'homebefore'] : id === 'jobyears' ? [id, 'jobbefore'] : ['fullname', 'bday'].includes(id) ? [] : [id])) : [])
    ready.hidden = true; files = null; wrong.forEach(([id, why]) => mark(id, why))
    say('#sendstatus', wrong.length === 1 ? 'One thing still needs a fix. I marked it in yellow.' : `${wrong.length} things still need a fix. I marked them in yellow.`, true)
    const first = wrong[0][0]; if (matchMedia('(pointer:fine)').matches || first === 'home' || first === 'sign') control(first).focus({ preventScroll: true })
    place(first).scrollIntoView({ block: 'center', behavior: glide() }); return
  }
  open = new Set(); busy++; $('#make').disabled = true; say('#sendstatus', 'Making your file.')
  try {
    const { licence, stubs } = PAPERS, photos = [], extra = []
    for (const [P, what] of [[licence, 'Licence'], [stubs, 'Pay stub']]) for (const [i, p] of P.list.entries()) {
      if (p.pdf) extra.push(new File([p.pdf], fileName(`${what} ${i + 1}`, a.fullname), { type: 'application/pdf' }))
      else photos.push({ label: `${P.one} ${i + 1}`, jpeg: await read(p.blob), w: p.width, h: p.height })
    }
    const at = clock({ dateStyle: 'long', timeStyle: 'short' }), left = missing(licence.list.length, stubs.list, a.employer)
    const bytes = makePdf({
      title: 'Credit application', note: `For ${config.name}, ${config.dealer.fullName}. Filled in by the customer on ${at}, Vancouver time.${left.length ? ` Still to come: ${left.join(' and ').replace(/\byour /g, 'the ')}.` : ''}${extra.length ? ` Sent as separate files: ${extra.map(f => f.name.split(' - ')[0]).join(', ')}.` : ''}`,
      sections: sections(a), photos, foot: 'Private. Only for the people working on this loan.',
      sign: { title: SIGN_TITLE, text: SIGN_TEXT, name: a.fullname, day: a.signday, time: `${signature.time()}, Vancouver time`, ...a.sign },
    })
    files = [new File([bytes], fileName('Credit app', a.fullname), { type: 'application/pdf' }), ...extra]
    const can = canShareFiles(files), many = files.length > 1
    $('#openchat').href = whatsappLink(config.whatsapp, creditText({ name: a.fullname }))
    $('#shareit').hidden = !can; $('#saveit').hidden = can
    $('#sharefile').textContent = many ? `Send the ${files.length} files` : 'Send the file'
    $('#saveit .btn').textContent = many ? `Save the ${files.length} files` : 'Save the file'
    $('#missing').hidden = !left.length; $('#missing').textContent = left.length ? `Not in it yet: ${left.join(' and ')}. You can send that in the chat later.` : ''
    say('#sendstatus', ''); say('#sharestatus', ''); ready.hidden = false; ready.focus({ preventScroll: true }); ready.scrollIntoView({ block: 'start', behavior: glide() })
  } catch { files = null; say('#sendstatus', `That didn't work. Try again, or call me at ${phoneText}.`, true) }
  busy--; $('#make').disabled = false
})

$('#sharefile').addEventListener('click', async () => {
  if (!files) return
  const r = await shareFiles(files)
  if (r === 'shared') { typed = false; say('#sharestatus', files.length > 1 ? `Now check my chat. If all ${files.length} files are there, you're done.` : "Now check my chat. If the file is there, you're done.") }
  if (r === 'failed') { $('#shareit').hidden = true; $('#saveit').hidden = false; say('#sharestatus', "Sharing didn't work here. Save the file and add it in the chat.", true) }
})
$$('[data-save]').forEach(b => b.addEventListener('click', () => {
  if (!files) return
  urls.forEach(u => URL.revokeObjectURL(u)); urls = []
  files.forEach((f, i) => setTimeout(() => { const u = URL.createObjectURL(f); urls.push(u); const a = el('a', { href: u, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000) }, i * 350))
  typed = false; say('#sharestatus', files.length > 1 ? `Saved. Add all ${files.length} files in my chat, then delete them if this is not your own phone or computer.` : 'Saved. Add it in my chat, then delete it if this is not your own phone or computer.')
}))
function clear() {
  $$('#creditform input').forEach(i => { i.defaultValue = '' }); form.reset(); signature.clear(); pickHome(''); $('#province').value = 'BC'; $$('.why').forEach(w => fixed(w.id.slice(4)))
  for (const [kind, P] of Object.entries(PAPERS)) { P.list.forEach(p => p.url && URL.revokeObjectURL(p.url)); P.list = []; show(kind) }
  urls.forEach(u => URL.revokeObjectURL(u)); urls = []; files = null; typed = old = false; open = new Set(); ready.hidden = true; say('#signstatus', ''); $('#openchat').href = whatsappLink(config.whatsapp); before(); say('#paperstatus', ''); say('#sharestatus', '')
}
$('#clear').addEventListener('click', () => { clear(); say('#sendstatus', 'Everything is cleared.'); $('.cform').scrollIntoView({ behavior: glide() }) })
clear() // a browser can bring old answers back by itself, some only after this line. This page always starts empty.
addEventListener('pageshow', () => { if (!typed) clear() })
// Safari empties the private boxes when someone looks at another page and comes back. This way they come back as they were.
addEventListener('pagehide', () => $$('#creditform input:not([type=file])').forEach(i => { i.defaultValue = i.value }))
addEventListener('beforeunload', e => { if (typed) { e.preventDefault(); e.returnValue = '' } })

/* ---------- a shared phone or computer: clear the private answers if the page is left or sits open ---------- */
// On your own phone this almost never happens, and you can fill it in again. On a loaner tablet or a family computer it stops the next person from reading your answers.
const IDLE_MS = 5 * 60 * 1000, AWAY_MS = 2 * 60 * 1000
let idleTimer = 0, awayAt = 0
const hasData = () => typed || !!files
function autoClear() {
  if (!hasData()) return
  clear()
  say('#sendstatus', 'I cleared your answers because the page was left open for a while, so your details stay private on a shared phone or computer. You can fill it in again whenever you like.')
}
const keepAwake = () => { clearTimeout(idleTimer); if (hasData()) idleTimer = setTimeout(autoClear, IDLE_MS) }
document.addEventListener('pointerdown', keepAwake, true)
document.addEventListener('keydown', keepAwake, true)
form.addEventListener('input', keepAwake)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) awayAt = Date.now()
  else if (awayAt && Date.now() - awayAt > AWAY_MS) autoClear()
})

/* ---------- the small browsers inside other apps lose the page and can't save files ---------- */
const ua = navigator.userAgent
if (/Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Snapchat|Line\//.test(ua)) {
  $('#inapp').hidden = false
  $('#inappwhy').textContent = `You're inside another app now, and sending files may not work here. Tap the dots at the top and open it in ${/iPhone|iPad/.test(ua) ? 'Safari' : 'Chrome'}, or copy the link and paste it there.`
  $('#copylink').addEventListener('click', async () => { const link = `${config.siteUrl}credit/`; try { await navigator.clipboard.writeText(link); say('#copystatus', 'Copied.') } catch { say('#copystatus', link) } })
}
