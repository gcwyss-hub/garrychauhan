// Opening hours and bookable times, always in Vancouver time.
// BC stays on UTC-7 all year since March 2026. Old phones still have the old
// time-zone rules, so the offset is fixed here instead of asking the phone.
const OFFSET_MS = -7 * 3600 * 1000
const STEP = 30 // minutes between slots
const LAST_BEFORE_CLOSE = 60 // last slot this many minutes before closing
const NOTICE = 60 // a slot today must be at least this many minutes away

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const two = (n) => String(n).padStart(2, '0')

/** Date (or ms) -> Vancouver clock. m is 1 to 12, dow 0 = Sunday. */
export function vancouverNow(date = new Date()) {
  const t = new Date(+date + OFFSET_MS)
  return {
    y: t.getUTCFullYear(),
    m: t.getUTCMonth() + 1,
    d: t.getUTCDate(),
    h: t.getUTCHours(),
    min: t.getUTCMinutes(),
    dow: t.getUTCDay(),
  }
}

// "now" may be a Date, a timestamp, or something vancouverNow() returned
const clock = (now) => (now && typeof now === 'object' && 'dow' in now ? now : vancouverNow(now ?? new Date()))

const range = (dow, hours) => {
  const r = hours && hours[dow]
  if (!Array.isArray(r) || !(r[1] > r[0])) return null
  return [Math.round(r[0] * 60), Math.round(r[1] * 60)]
}

// 870 -> '2:30 pm', 540 -> '9 am'
const say = (mins) => {
  const h = Math.floor(mins / 60) % 24
  const m = mins % 60
  return `${h % 12 || 12}${m ? ':' + two(m) : ''} ${h < 12 ? 'am' : 'pm'}`
}

/**
 * Bookable times for a weekday. Pass `now` only when the day is today:
 * then only times at least an hour away are returned.
 */
export function slotsFor(dow, hours, now = null) {
  const r = range(dow, hours)
  if (!r) return []
  let from = 0
  if (now) {
    const n = clock(now)
    from = n.h * 60 + n.min + NOTICE
  }
  const out = []
  for (let t = r[0]; t <= r[1] - LAST_BEFORE_CLOSE; t += STEP) {
    if (t < from) continue
    const h = Math.floor(t / 60)
    const min = t % 60
    out.push({ key: `${two(h)}:${two(min)}`, h, min, label: say(t) })
  }
  return out
}

/** The next `count` days that still have at least one bookable time. */
export function nextDays(count, hours, now) {
  const n = clock(now)
  const out = []
  for (let i = 0; out.length < count && i < count * 7 + 14; i++) {
    const t = new Date(Date.UTC(n.y, n.m - 1, n.d + i))
    const dow = t.getUTCDay()
    const slots = slotsFor(dow, hours, i === 0 ? n : null)
    if (!slots.length) continue
    const y = t.getUTCFullYear()
    const m = t.getUTCMonth() + 1
    const d = t.getUTCDate()
    out.push({
      key: `${y}-${two(m)}-${two(d)}`,
      y,
      m,
      d,
      dow,
      label: DAY[dow],
      num: d,
      month: MONTH[m - 1],
      long: `${DAY_LONG[dow]}, ${MONTH[m - 1]} ${d}`, // for the message: 'Wednesday, Dec 30'
      today: i === 0,
      tomorrow: i === 1,
      slots,
    })
  }
  return out
}

export function isOpenNow(hours, now) {
  const n = clock(now)
  const mins = n.h * 60 + n.min
  const today = range(n.dow, hours)
  if (today && mins >= today[0] && mins < today[1]) return { open: true, text: `Open now until ${say(today[1])}` }
  if (today && mins < today[0]) return { open: false, text: `Opens today at ${say(today[0])}` }
  for (let i = 1; i <= 7; i++) {
    const dow = (n.dow + i) % 7
    const r = range(dow, hours)
    if (r) return { open: false, text: `Opens ${i === 1 ? 'tomorrow' : DAY_LONG[dow]} at ${say(r[0])}` }
  }
  return { open: false, text: 'Closed' }
}

/** Monday first, neighbours with the same hours joined: 'Mon to Thu', 'Fri and Sat', 'Sun'. */
export function hoursTable(hours) {
  const rows = []
  for (const dow of [1, 2, 3, 4, 5, 6, 0]) {
    const r = range(dow, hours)
    const text = r ? `${say(r[0])} to ${say(r[1])}` : 'Closed'
    const last = rows[rows.length - 1]
    if (last && last.text === text) last.list.push(dow)
    else rows.push({ list: [dow], text })
  }
  return rows.map(({ list, text }) => {
    const a = DAY[list[0]]
    const b = DAY[list[list.length - 1]]
    return { days: list.length === 1 ? a : list.length === 2 ? `${a} and ${b}` : `${a} to ${b}`, text }
  })
}

const keyOf = (now, plus = 0) => { const n = vancouverNow(new Date(+now + plus)); return [n.y, n.m, n.d].map(x => String(x).padStart(2, '0')).join('-') }
// The line above the hours. The normal hours may be wrong on a holiday, so it never promises "open now" then.
export function openLine({ hours, holidays = [], openHolidays = [] }, now = new Date()) {
  const open = isOpenNow(hours, now), today = keyOf(now), next = keyOf(now, 864e5), after = /^Opens (?!today)/.test(open.text)
  if (holidays.includes(today) && !after) return openHolidays.includes(today) ? 'Open today, but the hours can be shorter. Message me before you come.' : 'Holiday today. Message me before you come.'
  if (open.text.startsWith('Opens tomorrow') && holidays.includes(next)) return openHolidays.includes(next) ? 'Open tomorrow, but the hours can be shorter. Message me before you come.' : 'Holiday tomorrow. Message me before you come.'
  return open.text
}
