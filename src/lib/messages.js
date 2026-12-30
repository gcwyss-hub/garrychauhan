// The texts a visitor sends to Garry, written the way a person would type them,
// and the WhatsApp / SMS links that carry them. No page code in here.

// half an emoji (text cut by a length limit) would make encodeURIComponent throw
const whole = (s) => s.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (c) => (c.length === 2 ? c : ''))

const text = (v) =>
  whole(String(v ?? ''))
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ')
    .replace(/[ \u00A0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
const line = (v) => text(v).replace(/\s+/g, ' ')

// add a full stop when the visitor left it out
const sentence = (s) => (/[\p{L}\p{N}\p{M}]$/u.test(s) ? s + '.' : s)
const upperFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const lowerFirst = (s) =>
  /^(Jeep|Ram|Dodge|Chrysler|English|Hindi)\b/.test(s) || !/^[A-Z][a-z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1)

const hello = (name) => {
  const n = line(name).replace(/[.,!]+$/, '')
  return n ? `Hi Garry, this is ${n}.` : 'Hi Garry!'
}

// short parts on one line, long or multi-line ones under it
const join = (parts) =>
  parts
    .filter(Boolean)
    .reduce((all, p) => all + (!all ? '' : p.length > 180 || p.includes('\n') ? '\n\n' : ' ') + p, '')
    .trim()

const why = (reason) => {
  const r = line(reason).replace(/[.!]+$/, '')
  if (!r) return ''
  if (/^(a )?test drive$/i.test(r)) return "I'd like to do a test drive."
  if (/^(trade[- ]?in|appraisal|trade[- ]?in appraisal|appraise my car)$/i.test(r)) return "I'd like to get my car appraised."
  if (/^just talk it over$/i.test(r)) return "I'd just like to talk it over."
  if (/^website or video edit$/i.test(r)) return "It's about a website or a video edit."
  if (/^(just )?(looking|browsing)( around)?$/i.test(r)) return "I'm just looking for now."
  if (/^(see|look|talk|trade|sell|buy|get|ask|find|drive|check|discuss|meet|compare|go|pick|try|learn|test drive)\b/i.test(r)) {
    return sentence(`I'd like to ${lowerFirst(r)}`)
  }
  return sentence(`It's about ${lowerFirst(r)}`)
}

const when = (dayLabel, timeLabel) => {
  const d = line(dayLabel)
  const t = line(timeLabel)
  const day = !d ? '' : /^(today|tomorrow)\b/i.test(d) ? ' ' + lowerFirst(d) : ` on ${d}`
  return day + (t ? ` at ${t}` : '')
}

const kmText = (km) => {
  const s = line(km).replace(/\.\d{1,2}(?=\s*(km|kms|kilomet\w*)?$)/i, '') // 85000.4 is not 850004
  if (!s) return ''
  const m = s.match(/^([\d,. ]+)(k)?\s*(?:kms?|kilomet(?:er|re)s?)?$/i)
  const n = m && Number(m[1].replace(m[2] ? /[, ]/g : /[,. ]/g, '')) * (m[2] ? 1000 : 1)
  if (n > 0) return `${String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',')} km`
  return /km|kilomet|mile|\bmi\b/i.test(s) || !/\d/.test(s) ? s : `${s} km`
}

export function bookingText({ name, reason, dayLabel, timeLabel, note } = {}) {
  return join([hello(name), `Could I come see you${when(dayLabel, timeLabel)}?`, why(reason), sentence(upperFirst(text(note)))])
}

export function questionText({ name, question } = {}) {
  const q = text(question)
  return join([hello(name), q ? upperFirst(q) : 'I have a question about buying a car.'])
}

export function appraisalText({ name, car, km, notes, photoCount = 0, photosAttached = false } = {}) {
  const c = line(car).replace(/^(my|an?|the)\s+/i, '').replace(/[.?!]+$/, '')
  const k = kmText(km)
  const n = Math.max(0, Math.floor(Number(photoCount) || 0))
  let photos = 'I can send photos too.'
  if (n && photosAttached) photos = n === 1 ? "I've attached a photo." : `I've attached ${n} photos.`
  else if (n) photos = n === 1 ? "I took a photo, I'll send it here next." : `I took ${n} photos, I'll send them here next.`
  return join([
    hello(name),
    `Could you tell me what my ${c || 'car'} is worth?`,
    k && sentence(`It has ${k} on it`),
    sentence(upperFirst(text(notes))),
    photos,
  ])
}

export function findText({ name, need, note } = {}) {
  return join([hello(name), text(need) || "I'm looking for a car.", sentence(upperFirst(text(note))), 'Can you help me find one?'])
}

export function situationText({ name, situation, note } = {}) {
  return join([hello(name), "I'm thinking about buying a car.", text(situation), sentence(upperFirst(text(note))), 'What should I do first?'])
}

export function techText({ name, note } = {}) {
  const n = text(note)
  return join([
    hello(name),
    n ? "It's about the websites and video edits you do." : "I'd like to talk about a website or a video edit.",
    sentence(upperFirst(n)),
  ])
}

// Only the name goes in this one. The answers are in the file, never in a link.
export function creditText({ name } = {}) {
  return join([hello(name), "I filled in your credit app. I'll send the file here next."])
}

// encodeURIComponent leaves ' ( ) * ! alone; encode them too so the link is safe anywhere
const enc = (s) =>
  encodeURIComponent(whole(String(s ?? ''))).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())

export function whatsappLink(number, message) {
  const n = String(number ?? '').replace(/\D/g, '')
  return `https://wa.me/${n}${message ? '?text=' + enc(message) : ''}`
}

export function smsLink(e164, message, ua = typeof navigator === 'undefined' ? '' : navigator.userAgent) {
  const n = '+' + String(e164 ?? '').replace(/\D/g, '')
  if (!message) return `sms:${n}`
  // Apple wants &body=, everything else ?body=. An iPad can call itself a Macintosh.
  const apple = /iPhone|iPad|iPod|Macintosh/.test(ua) && !/Android/.test(ua)
  return `sms:${n}${apple ? '&' : '?'}body=${enc(message)}`
}
