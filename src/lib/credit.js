// The credit app: what is asked, what is checked, and how it reads on paper. No page code in here.
import { writable } from './pdf.js'
export const LONG_ENOUGH = 36 // months. Under this, the place before it is asked too.
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const PROVINCES = ['BC', 'AB', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT']
export const HOME = { rent: 'Rent', own: 'Own', family: 'Live with family' }

const t = v => String(v ?? '').trim(), line = v => t(v).replace(/\s+/g, ' '), digits = v => t(v).replace(/\D/g, '')
/** "1,500", "$1500.50" or "2k" as a number, null when it isn't one */
export function money(v) {
  const m = t(v).replace(/[$,\s]/g, '').match(/^(\d{1,8}(?:\.\d{1,2})?)(k)?$/i)
  return m ? Math.round(+m[1] * (m[2] ? 1000 : 1) * 100) / 100 : null
}
export const dollars = n => '$' + n.toLocaleString('en-CA', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })
/** years and months as months, null when both are empty or one isn't a number */
export function months(y, m) {
  if (!t(y) && !t(m)) return null
  const Y = +(t(y) || 0), Mo = +(t(m) || 0)
  return Y >= 0 && Mo >= 0 && Y < 100 && Mo < 1200 ? Math.round(Y * 12 + Mo) : null
}
export const longText = n => [Math.floor(n / 12) && `${Math.floor(n / 12)} year${n >= 24 ? 's' : ''}`, n % 12 && `${n % 12} month${n % 12 > 1 ? 's' : ''}`].filter(Boolean).join(', ') || 'Less than a month'
/** the check digit every SIN has */
export const goodSin = v => { const d = digits(v); return d.length === 9 && [...d].reduce((s, c, i) => { const n = +c * (i % 2 ? 2 : 1); return s + (n > 9 ? n - 9 : n) }, 0) % 10 === 0 }
export const sinText = v => digits(v).slice(0, 9).replace(/(\d{3})(?=\d)/g, '$1 ')
const phone = v => { const d = digits(v); return d.length === 11 && d[0] === '1' ? d.slice(1) : d }
export const phoneText = v => phone(v).replace(/^(\d{3})(\d{3})(\d{4})$/, '$1-$2-$3')
export const postalText = v => t(v).toUpperCase().replace(/[^A-Z\d]/g, '').replace(/^(.{3})(.+)$/, '$1 $2')
/** { y, m, d } when it is a real day for someone between 19 (an adult in BC) and 110, otherwise null */
export function birthday(d, m, y, now = new Date()) {
  const [D, Mo, Y] = [d, m, y].map(v => (/^\d+$/.test(t(v)) ? +t(v) : NaN)), day = new Date(Y, Mo - 1, D)
  if (!(Y > 1900) || day.getFullYear() !== Y || day.getMonth() !== Mo - 1 || day.getDate() !== D) return null
  const age = now.getFullYear() - Y - (now < new Date(now.getFullYear(), Mo - 1, D) ? 1 : 0)
  return age >= 19 && age <= 110 ? { y: Y, m: Mo, d: D } : null
}

/** What still has to be fixed, in page order: [[id of the box, what to say]] */
export function problems(a, now) {
  const out = [], need = (id, good, why) => { if (!good) out.push([id, why]) }
  const letters = v => /\p{L}/u.test(t(v))
  const words = (id, why) => { if (id === 'fullname' ? !letters(a[id]) : !t(a[id])) out.push([id, why]); else if (!writable(a[id])) out.push([id, 'Please use English letters here, like on your licence.']) }
  const home = months(a.homeyears, a.homemonths), job = months(a.jobyears, a.jobmonths)
  words('fullname', 'Type your full name.')
  need('bday', birthday(a.bday, a.bmonth, a.byear, now), "Check your date of birth. If you're under 19, message me first.")
  need('cell', phone(a.cell).length === 10, 'Add your cell number with the area code.')
  need('email', /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t(a.email)), 'Check your email address.')
  need('sin', !t(a.sin) || goodSin(a.sin), "That SIN doesn't look right. Check it, or leave it empty.")
  words('street', 'Type your street address.'); words('city', 'Type your city.')
  need('postal', /^[A-Z]\d[A-Z] \d[A-Z]\d$/.test(postalText(a.postal)), 'Check your postal code.')
  need('home', HOME[a.home], 'Pick one.')
  need('homepay', money(a.homepay) !== null, 'Type what you pay a month. Type 0 if you pay nothing.')
  need('homeyears', home !== null, 'Tell me how long.')
  if (home !== null && home < LONG_ENOUGH) words('homebefore', 'Tell me where you lived before.')
  words('employer', 'Type where you work.'); words('jobtitle', 'Type your job title.')
  need('jobyears', job !== null, 'Tell me how long.')
  if (job !== null && job < LONG_ENOUGH) words('jobbefore', 'Tell me where you worked before. Type "none" if this is your first job.')
  need('income', money(a.income) > 0, 'Type what you make a month, before tax.')
  need('otheramount', !t(a.otheramount) || money(a.otheramount) !== null, 'Type this as a number, or leave it empty.')
  need('down', !t(a.down) || money(a.down) !== null, 'Type this as a number, or leave it empty.')
  for (const id of ['otherincome', 'vehicle']) need(id, writable(a[id]), 'Please use English letters here.')
  if (!a.sign) need('sign', false, 'Sign in the box, or type your initials.')
  else if (a.signday !== a.today) need('sign', false, 'You signed this on another day. Please sign again.')
  else if (a.sign.initials) need('sign', letters(a.sign.initials) && writable(a.sign.initials), 'Please type your initials in English letters.')
  return out
}

/** The answers the way they are printed: [{ title, rows }] */
export function sections(a) {
  const b = birthday(a.bday, a.bmonth, a.byear), home = months(a.homeyears, a.homemonths), job = months(a.jobyears, a.jobmonths), other = money(a.otheramount)
  return [
    { title: 'The buyer', rows: [
      ['Full legal name', line(a.fullname)], ['Date of birth', b ? `${MONTHS[b.m - 1]} ${b.d}, ${b.y}` : ''], ['Cell number', phoneText(a.cell)], ['Email', t(a.email)],
      ['SIN', t(a.sin) ? sinText(a.sin) : 'Left empty by the customer'],
    ] },
    { title: 'Address history', rows: [
      ['Current address', `${line(a.street)}\n${line(a.city)}, ${a.province} ${postalText(a.postal)}`], ['Rent or own', HOME[a.home] || ''], ['Pays a month', dollars(money(a.homepay) || 0)], ['How long there', longText(home || 0)],
      ...(home < LONG_ENOUGH ? [['Before that', t(a.homebefore)]] : []),
    ] },
    { title: 'Income', rows: [
      ['Employer', line(a.employer)], ['Job title', line(a.jobtitle)], ['How long on the job', longText(job || 0)], ['Gross monthly income', `${dollars(money(a.income) || 0)} before tax`],
      ...(job < LONG_ENOUGH ? [['Previous employer', t(a.jobbefore)]] : []),
      ['Other income', [line(a.otherincome), other ? `${dollars(other)} a month` : ''].filter(Boolean).join(', ') || 'None'],
    ] },
    { title: 'The deal', rows: [['Vehicle', line(a.vehicle) || 'Just looking'], ['Down payment', t(a.down) ? dollars(money(a.down) || 0) : 'Not decided']] },
  ]
}

/** What still has to come: licence = number of files, stubs = [{ pdf }] (one PDF can hold all three). Someone who works for themself has no pay stubs. */
export function missing(licence, stubs, employer = '') {
  if (/\bself[\s-]*emp|^\s*(my\s*)?self\s*$/i.test(employer)) return [!licence && "your driver's licence", !stubs.length && 'your last tax papers and bank statements'].filter(Boolean)
  const left = 3 - stubs.length
  return [!licence && "your driver's licence", !stubs.length ? 'your last 3 pay stubs' : left > 0 && !stubs.some(s => s.pdf) && `${left} more pay stub${left > 1 ? 's' : ''}`].filter(Boolean)
}
export const fileName = (what, name) => `${what} - ${line(name).normalize('NFC').replace(/[^\p{L}\p{N}\p{M} '-]+/gu, '').trim().slice(0, 60) || 'customer'}.pdf`
