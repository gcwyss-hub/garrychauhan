import { config } from './config.js'
import { vancouverNow, nextDays, isOpenNow, hoursTable } from './lib/hours.js'
import { bookingText, questionText, appraisalText, techText, whatsappLink, smsLink } from './lib/messages.js'
import { prepPhoto, toFile } from './lib/photos.js'
import { canShareFiles, shareFiles, sendToInbox } from './lib/send.js'

const $ = s => document.querySelector(s)
const $$ = s => [...document.querySelectorAll(s)]
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n }
const say = (id, text, bad = false) => { const n = $(id); n.textContent = text; n.classList.toggle('bad', bad) }

// Leaves the page for WhatsApp or the texting app with the message typed in. Nothing is sent until the visitor presses send there.
function open(via, text) {
  const url = via === 'sms' ? smsLink(config.phoneE164, text) : whatsappLink(config.whatsapp, text)
  if (via === 'sms') { location.href = url; return true }
  const w = window.open(url, '_blank')
  if (w) w.opener = null; else location.href = url
  return true
}
const after = via => via === 'sms'
  ? `Your texting app should be open with the message typed in. Press send there. If nothing opened, text me at ${config.phone}.`
  : `WhatsApp should be open with the message typed in. Press send there. If nothing opened, text me at ${config.phone}.`

const QUESTIONS = [
  ['Bad credit', 'My credit is not great. Can I still get a car?'],
  ['Still paying off my car', 'I still owe money on my car. Can I trade it in?'],
  ['Work permit', 'I am on a work permit. Can I finance a car?'],
  ['New or used?', 'I am not sure if I should go new or used. Can you help me decide?'],
  ['Damaged trade-in', 'My car has some damage. Can I still trade it in?'],
]
const FAQ = [
  ['Can I get a car with bad credit?', "Sometimes, yes. It depends on your income, your credit and the car. Nobody can promise it before a lender looks at your file. Tell me your situation and I'll tell you what to bring."],
  ['Can I finance on a work permit?', 'Some lenders do work with open work permits. The car still has to fit your budget. Message me before you come in, so we know what you need.'],
  ['I owe more than my car is worth. What now?', "That gap is called negative equity. It doesn't disappear when you trade the car in. You pay it, or it gets added to your new loan. A rebate on a new car can sometimes help with that."],
  ['What should I check on a used car?', 'Start with the tires. Uneven wear can mean an alignment problem. Look at the brake rotors for rust and grooves, and feel for shaking when you brake. Start the engine cold and listen for ticking. Then get an inspection and read the Carfax.'],
  ['Should I co-sign for someone?', 'Only if you could carry that loan yourself. One missed payment can hurt both of your credit scores.'],
  ['What is GAP?', "If your car is written off, insurance pays what the car was worth, not what you owe. The rest of the loan is still yours. GAP is there for that difference. Some plans cover the full loan and some only go up to the purchase price, so ask which one you're getting."],
  ['What do I bring when I visit?', "Your driver's licence if you want a test drive. If you're trading in, bring the car, both keys and your service records."],
]

export function setupForms({ onAngle }) {
  // One name for every form, kept only while the page is open.
  const names = $$('[data-name]')
  names.forEach(i => i.addEventListener('input', () => names.forEach(o => { if (o !== i) o.value = i.value })))
  const name = () => names[0].value.trim()

  $('#techlink').href = whatsappLink(config.whatsapp, techText({}))

  /* ask */
  $('#faq').append(...FAQ.map(([q, a]) => el('details', {}, el('summary', { textContent: q }), el('p', { textContent: a }))))
  const box = $('#question')
  $('#askchips').append(...QUESTIONS.map(([label, text]) => el('button', { type: 'button', textContent: label, onclick() { const t = box.value.trim(); box.value = !t || QUESTIONS.some(q => q[1] === t) ? text : `${t}\n${text}`; box.focus(); say('#askstatus', '') } })))
  $('#askform').addEventListener('submit', e => {
    e.preventDefault()
    const via = e.submitter?.dataset.via || 'whatsapp', question = box.value.trim()
    if (!question) { say('#askstatus', 'Type your question first.', true); box.focus(); return }
    open(via, questionText({ name: name(), question }))
    say('#askstatus', after(via))
  })

  booking(name)
  photos(name, onAngle)
}

/* ---------- booking ---------- */
function booking(name) {
  const REASONS = ['See a car', 'Test drive', 'Trade-in appraisal', 'Just talk it over', 'Website or video edit']
  const pick = { reason: REASONS[0], day: null, slot: null }
  let days = []
  const { hours } = config.dealer

  $('#hours').append(...hoursTable(hours).flatMap(r => [el('dt', { textContent: r.days }), el('dd', { textContent: r.text })]))
  const pressed = (box, on) => [...box.children].forEach(b => b.setAttribute('aria-pressed', String(b === on)))

  const reasons = $('#reasons')
  reasons.append(...REASONS.map(r => el('button', { type: 'button', textContent: r, onclick(e) { pick.reason = r; pressed(reasons, e.currentTarget); summary() } })))
  pressed(reasons, reasons.firstChild)

  const dayText = d => d.today ? 'today' : d.tomorrow ? 'tomorrow' : `${d.label} ${d.month} ${d.num}`
  function summary() {
    const { day, slot } = pick
    $('#picked').textContent = day && slot ? `${pick.reason}, ${dayText(day)} at ${slot.label}.` : ''
    say('#bookstatus', ''); say('#timestatus', '')
  }
  function drawTimes() {
    const box = $('#times')
    $('#timelegend').textContent = `Time ${pick.day.today ? 'today' : pick.day.tomorrow ? 'tomorrow' : `on ${pick.day.label}`}`
    box.replaceChildren(...pick.day.slots.map(s => el('button', { type: 'button', textContent: s.label, onclick(e) { pick.slot = s; pressed(box, e.currentTarget); summary() } })))
    pressed(box, [...box.children][pick.day.slots.findIndex(s => s.key === pick.slot?.key)])
  }
  // The normal hours may be wrong on a holiday, so don't promise "open now".
  const dayKey = ms => { const n = vancouverNow(new Date(ms)); return [n.y, n.m, n.d].map(x => String(x).padStart(2, '0')).join('-') }
  function openText() {
    const off = config.dealer.holidays || [], at = Date.now(), open = isOpenNow(hours)
    if (off.includes(dayKey(at))) return 'Holiday today. Message me before you come.'
    if (open.text.startsWith('Opens tomorrow') && off.includes(dayKey(at + 864e5))) return 'Holiday tomorrow. Message me before you come.'
    return open.text
  }
  function drawDays() {
    const box = $('#days')
    days = nextDays(14, hours)
    const keep = days.find(d => d.key === pick.day?.key)
    if (!keep) pick.slot = null
    pick.day = keep || days[0]
    if (pick.slot && !pick.day.slots.some(s => s.key === pick.slot.key)) pick.slot = null
    box.replaceChildren(...days.map(d => el('button', {
      type: 'button',
      onclick(e) { pick.day = d; if (!d.slots.some(s => s.key === pick.slot?.key)) pick.slot = null; pressed(box, e.currentTarget); drawTimes(); summary() },
    }, el('span', { textContent: d.today ? 'Today' : d.label }), el('b', { textContent: d.num }), el('span', { textContent: d.month }))))
    pressed(box, box.children[days.indexOf(pick.day)])
    drawTimes(); summary()
    $('#opennow').textContent = openText()
  }
  drawDays()
  // A page left open overnight must not offer yesterday.
  const stamp = () => { const n = vancouverNow(); return [n.y, n.m, n.d, n.h].join() }
  let drawn = stamp()
  const refresh = () => { const s = stamp(); if (s !== drawn) { drawn = s; drawDays() } }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() })
  setInterval(refresh, 60000)

  $('#bookform').addEventListener('submit', e => {
    e.preventDefault()
    const via = e.submitter?.dataset.via || 'whatsapp'
    const had = pick.slot; refresh()
    if (!pick.slot) { say('#timestatus', had ? 'That time has passed. Pick another one.' : 'Pick a time first.', true); $('#times button')?.focus({ preventScroll: true }); $('#timestatus').scrollIntoView({ block: 'center' }); return }
    const { day, slot } = pick
    open(via, bookingText({ name: name(), reason: pick.reason, dayLabel: `${day.label} ${day.month} ${day.num}`, timeLabel: slot.label, note: $('#booknote').value }))
    say('#bookstatus', `${after(via)} I'll reply to confirm.`)
  })
}

/* ---------- guided photos ---------- */
const SLOTS = [
  { id: 'front', short: 'Front', name: 'Front corner', hint: 'Stand by the driver side headlight and get the whole car in.', max: 1 },
  { id: 'driver', short: 'Driver', name: 'Driver side', hint: 'Step back until the whole side fits.', max: 1 },
  { id: 'rear', short: 'Rear', name: 'Rear corner', hint: 'Opposite corner. Back and passenger side in one photo.', max: 1 },
  { id: 'passenger', short: 'Other side', name: 'Passenger side', hint: 'Same distance as before.', max: 1 },
  { id: 'inside', short: 'Inside', name: 'Inside', hint: 'Front seats and dash, from the open driver door.', max: 1 },
  { id: 'odometer', short: 'Km', name: 'Odometer', hint: 'Turn it on so I can read the kilometres.', max: 1 },
  { id: 'damage', short: 'Dents', name: 'Any damage', hint: 'Scratches, dents, chips. Go close. You can add up to four.', max: 4 },
]

function photos(name, onAngle) {
  const taken = new Map(SLOTS.map(s => [s.id, []]))
  const startedAt = Date.now()
  let now = 0, busy = false, payload = null, lastPrint = ''
  const all = () => SLOTS.flatMap(s => taken.get(s.id).map((p, i) => ({ slot: s.id, p, file: `${s.id}${i ? i + 1 : ''}.jpg` })))
  const count = () => all().length

  const strip = $('#slots')
  const buttons = SLOTS.map((s, i) => el('button', { type: 'button', onclick: () => go(i) }))
  strip.append(...buttons)

  function draw() {
    const s = SLOTS[now], list = taken.get(s.id)
    $('#slotname').textContent = s.name
    $('#slothint').textContent = s.hint
    $('#addtext').textContent = !list.length ? 'Add this photo' : list.length < s.max ? 'Add another' : 'Change photo'
    $('#removephoto').hidden = !list.length
    $('#skip').textContent = list.length ? 'Next' : 'Skip'
    $('#skip').hidden = now === SLOTS.length - 1
    buttons.forEach((b, i) => {
      const S = SLOTS[i], have = taken.get(S.id)
      b.setAttribute('aria-current', String(i === now))
      b.setAttribute('aria-label', `${S.name}${have.length ? `, ${have.length} added` : ''}`)
      b.replaceChildren(...(have.length ? [el('img', { src: have.at(-1).url, alt: '' }), ...(have.length > 1 ? [el('b', { textContent: have.length })] : [])] : [S.short]))
    })
    $('#photosend').textContent = !config.inboxUrl ? 'Next: open WhatsApp or text' : count() ? `Send ${count()} photo${count() > 1 ? 's' : ''} to Garry` : 'Send to Garry'
    $('#twostep').hidden = true
  }
  function go(i) { now = i; onAngle(SLOTS[i].id); draw() }
  const nextEmpty = () => { for (let k = 1; k < SLOTS.length; k++) { const i = (now + k) % SLOTS.length; if (!taken.get(SLOTS[i].id).length) return i } return now }

  const WHY = {
    type: "That file isn't a photo.",
    heic: "This browser can't open that photo type. Take the photo here instead, or send it in my chat.",
    size: 'That photo is too big for this browser. Try another one.',
    decode: "I couldn't open that photo. Try another one.",
  }
  async function add(file, slot) {
    const photo = await prepPhoto(file), list = taken.get(slot.id)
    if (list.length >= slot.max) URL.revokeObjectURL(list.pop().url)
    list.push(photo)
  }

  // One pick at a time. A second one waits its turn.
  const waiting = []
  const turn = () => busy ? new Promise(r => waiting.push(r)) : (busy = true, null)
  const free = () => { const next = waiting.shift(); if (next) next(); else { busy = false; if ($('#sendstatus').textContent.startsWith('Still')) say('#sendstatus', '') } }

  $('#file').addEventListener('change', async e => {
    const [file] = e.target.files; e.target.value = ''
    if (!file) return
    await turn(); const slot = SLOTS[now]; say('#photostatus', 'Adding it.')
    try {
      await add(file, slot)
      say('#photostatus', count() === SLOTS.length ? "That's all of them." : 'Got it.')
      if (slot.max === 1 && slot === SLOTS[now]) go(nextEmpty()); else draw()
    } catch (err) { say('#photostatus', WHY[err.code] || WHY.decode, true) }
    free()
  })
  $('#files').addEventListener('change', async e => {
    const list = [...e.target.files]; e.target.value = ''
    if (!list.length) return
    await turn()
    let good = 0, bad = 0, left = 0
    for (const [i, f] of list.entries()) {
      const slot = SLOTS.find(s => s.max === 1 && !taken.get(s.id).length) || SLOTS.find(s => taken.get(s.id).length < s.max)
      if (!slot) { left = list.length - i; break }
      say('#photostatus', `Adding ${i + 1} of ${list.length}.`)
      try { await add(f, slot); good++ } catch { bad++ }
    }
    say('#photostatus', [`${good} added.`, bad && `${bad} couldn't be opened.`, left && `There was no room for ${left} more.`].filter(Boolean).join(' '), bad + left > 0)
    free(); go(nextEmpty())
  })
  $('#skip').addEventListener('click', () => { go(Math.min(now + 1, SLOTS.length - 1)); if ($('#skip').hidden) buttons[now].focus({ preventScroll: true }) })
  $('#removephoto').addEventListener('click', () => { const p = taken.get(SLOTS[now].id).pop(); if (p) URL.revokeObjectURL(p.url); say('#photostatus', 'Removed.'); draw(); $('#file').focus({ preventScroll: true }) })

  const inbox = Boolean(config.inboxUrl)
  $('#noshare').hidden = inbox || canShareFiles([new File(['x'], 'a.jpg', { type: 'image/jpeg' })])
  $('#photocontact').closest('.field').hidden = !inbox
  if (inbox) $('#photofine').textContent = 'Your photos and details go to my own Google account, so I can look at your car and answer you.'

  const notes = () => { const n = $('#carnotes').value.trim(); return n.charAt(0).toUpperCase() + n.slice(1) }
  const text = attached => appraisalText({ name: name(), car: $('#car').value, km: $('#km').value, notes: notes(), photoCount: count(), photosAttached: attached })
  const filesNow = () => all().map(x => toFile(x.p, x.file))

  const links = () => { $('#stepchat').href = whatsappLink(config.whatsapp, text(false)); $('#steptext').href = smsLink(config.phoneE164, text(false)) }
  $('#photoform').addEventListener('input', () => { if (!$('#twostep').hidden) links() })
  function byChat() {
    const files = filesNow(), can = files.length > 0 && canShareFiles(files)
    links()
    $('#stepshare').hidden = !can
    $('#stepattach').hidden = can || !files.length
    $('#sharebtn').textContent = files.length > 1 ? `Share my ${files.length} photos` : 'Share my photo'
    $('#twostep').hidden = false
    $('#twostep').focus({ preventScroll: true })
    $('#twostep').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    say('#sendstatus', '')
  }
  $('#sharebtn').addEventListener('click', async () => {
    const r = await shareFiles(filesNow(), text(true))
    if (r === 'shared') say('#sendstatus', `Now check my chat. If your photos are there, you're done. If not, text me at ${config.phone}.`)
    if (r === 'failed') { $('#stepshare').hidden = true; $('#stepattach').hidden = false; say('#sendstatus', "Sharing didn't work here. Add the photos in the chat instead.", true) }
  })

  $('#photoform').addEventListener('submit', async e => {
    e.preventDefault()
    if (busy) { say('#sendstatus', 'Still adding your photos. Press send again in a moment.'); return }
    const car = $('#car').value.trim(), contact = $('#photocontact').value.trim()
    if (!count() && !car) { say('#sendstatus', 'Add a photo first, or at least tell me which car it is.', true); return }
    if (!inbox) { byChat(); return }
    if (contact.replace(/\D/g, '').length < 7) { say('#sendstatus', 'Add your phone number so I can reply.', true); $('#photocontact').focus(); return }
    busy = true
    const btn = $('#photosend'); btn.disabled = true
    say('#sendstatus', 'Sending. Keep this page open.')
    try {
      // The same object again means "try again": only what is missing gets sent.
      const fields = { car, km: $('#km').value.trim(), notes: notes() }, list = all()
      const print = JSON.stringify([name(), contact, fields, list.map(x => [x.file, x.p.url])])
      if (print !== lastPrint) {
        lastPrint = print
        payload = { kind: 'appraisal', name: name(), contact, fields, photos: list.map(x => ({ slot: x.slot, name: x.file, blob: x.p.blob, thumb: x.p.thumb })), hp: $('#website').value, startedAt }
      }
      const res = await sendToInbox(config.inboxUrl, payload, { onProgress: p => say('#sendstatus', `Sending. ${Math.round(p.fraction * 100)}%`) })
      const lost = res.photosFailed.length
      say('#sendstatus', lost ? `I got your details and ${res.photosSent} of ${list.length} photos. Press send again to retry the rest.` : "Got it. I'll look at your car and message you back.", lost > 0)
    } catch (err) {
      say('#sendstatus', err.code === 'offline' ? "You're offline. Your photos are still here, so try again when you're back." : "That didn't go through. Your photos are still here. Try again, or send them on WhatsApp below.", true)
      const keep = $('#sendstatus').textContent; byChat(); say('#sendstatus', keep, true)
    }
    btn.disabled = false; busy = false
  })
  draw()
}
