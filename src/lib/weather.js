// What it is like outside in Vancouver right now, from Environment and Climate Change Canada (no key, open to websites),
// and where the sun is. If the weather can't be read, the sun is still worked out here.
const RAD = Math.PI / 180, DAY = 864e5
export const FEED = 'https://api.weather.gc.ca/collections/citypageweather-realtime/items/bc-74?f=json&lang=en'
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))

// sunrise and sunset for a date, good to a few minutes
export function sunTimes(date = new Date(), lat = 49.25, lon = -123.1) {
  const n = Math.round(date.getTime() / DAY - 10957.5 - 0.0009 + lon / 360) // days since 2000, the noon nearest to now
  const noon = n + 0.0009 - lon / 360, M = (357.5291 + 0.98560028 * noon) % 360
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD), L = (M + C + 180 + 102.9372) % 360
  const mid = noon + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * L * RAD), dec = Math.asin(Math.sin(L * RAD) * Math.sin(23.4397 * RAD))
  const w = Math.acos((Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(dec)) / (Math.cos(lat * RAD) * Math.cos(dec))) / RAD / 360
  const at = d => new Date((d + 10957.5) * DAY)
  return { rise: at(mid - w), set: at(mid + w) }
}

// 0 in full daylight, about .42 when the sun touches the ground, .8 at night: the same scale the 3D scene uses
export function dayAt(now, rise, set) {
  const m = Math.min(now - rise, set - now) / 6e4
  if (m >= 80) return 0
  if (m >= 0) return 0.42 * (1 - m / 80)
  return m <= -60 ? 0.8 : 0.42 + 0.38 * (-m / 60)
}

const LOOK = { // rain, wet ground, snow, how grey the sky is
  clear: [0, 0, 0, 0], some: [0, 0, 0, 0.3], cloud: [0, 0, 0, 0.88], fog: [0, 0.35, 0, 1],
  drizzle: [0.4, 0.8, 0, 0.92], rain: [0.8, 1, 0, 1], storm: [1, 1, 0, 1], snow: [0, 0.4, 0.9, 0.95],
}
const SAY = { cloud: 'cloudy', some: 'a bit cloudy', fog: 'foggy', drizzle: 'drizzling', rain: 'raining', storm: 'stormy', snow: 'snowing' }
export function kindOf(words = '') {
  const w = words.toLowerCase()
  if (/snow|flurr|ice pellet|blizzard/.test(w)) return 'snow'
  if (/thunder|squall/.test(w)) return 'storm'
  if (/drizzle/.test(w)) return 'drizzle'
  if (/rain|shower|hail|precip/.test(w)) return 'rain'
  if (/fog|mist|haze|smoke/.test(w)) return 'fog'
  if (/mostly cloudy|overcast/.test(w)) return 'cloud'
  if (/partly|mainly|mix|few|clearing|cloudy periods/.test(w)) return 'some'
  if (/cloud/.test(w)) return 'cloud'
  if (/sun|clear|fair/.test(w)) return 'clear'
  return ''
}
const has = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k) // never an inherited key like "toString"
export function lookOf(kind, words = '') {
  let [rain, wet, snow, grey] = has(LOOK, kind) ? LOOK[kind] : LOOK.clear
  if (/light/i.test(words)) { rain *= 0.65; snow *= 0.7 }
  if (/heavy/i.test(words)) { rain = Math.min(1, rain * 1.4); snow = Math.min(1, snow * 1.3) }
  // fog hides the far end of the lot, smoke and haze a little less, and those leave the ground dry
  const dry = /smoke|haze/i.test(words); if (dry) wet = 0
  return { rain, wet, snow, grey, haze: kind === 'fog' ? (dry || /mist/i.test(words) ? 0.6 : 1) : 0 }
}
export function sentence(temp, kind, night = false, words = '') {
  const t = Number.isFinite(temp) ? `${Math.round(temp) || 0}°` : '', k = kind === 'clear' ? (night ? 'clear' : 'sunny') : /smoke/i.test(words) ? 'smoky' : /haze/i.test(words) ? 'hazy' : /mainly (sunny|clear)/i.test(words) ? (night ? 'mostly clear' : 'mostly sunny') : SAY[kind] || ''
  return t && k ? `It's ${t} and ${k} in Vancouver.` : t ? `It's ${t} in Vancouver.` : k ? `It's ${k} in Vancouver.` : ''
}

// the feed's own fields, read carefully: any of them can be missing
export function readFeed(json, now = new Date()) {
  const p = json?.properties || {}, c = p.currentConditions || {}, en = v => (v && typeof v === 'object' ? v.en : v), num = v => (v === '' || v == null || !Number.isFinite(+v) ? NaN : +v)
  const at = Date.parse(en(c.timestamp) || ''), fresh = !(now - at > 4 * 36e5), words = fresh ? String(en(c.condition) || '') : ''
  const temp = fresh ? num(en(c.temperature?.value)) : NaN, rise = new Date(en(p.riseSet?.sunrise) || NaN), set = new Date(en(p.riseSet?.sunset) || NaN)
  const ok = !isNaN(rise) && !isNaN(set) && set > rise && Math.abs(now - (+rise + +set) / 2) < DAY / 2 // only today's
  return { temp, words, kind: kindOf(words), ...(ok ? { rise, set } : {}) }
}

// everything the page needs. ?weather=rain|snow|clear|cloud|fog|storm and ?time=21.5 let you see any of it on any day.
export function outside(feed, now = new Date(), search = '') {
  const q = new URLSearchParams(search), sun = feed?.rise ? feed : sunTimes(now); let kind = feed?.kind || '', words = feed?.words || '', temp = feed ? feed.temp : NaN, day = dayAt(now, sun.rise, sun.set), forced = false
  if (has(LOOK, q.get('weather'))) { kind = q.get('weather'); words = ''; forced = true }
  if (q.get('time') && Number.isFinite(+q.get('time'))) { const s = sunTimes(now), h = clamp(+q.get('time'), 0, 24), local = d => { const [a, b] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d).split(':'); return +a + b / 60 }; day = dayAt(h * 36e5, local(s.rise) * 36e5, local(s.set) * 36e5); forced = true }
  return { ...lookOf(kind, words), day, kind, line: forced ? '' : sentence(temp, kind, day > 0.45, words) }
}

export async function getFeed(wait = 4500) {
  try { const c = JSON.parse(sessionStorage.weather || 'null'); if (c && Date.now() - c.at < 9e5) return readFeed(c.json) } catch {}
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), wait)
  try {
    const r = await fetch(FEED, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) return null
    const j = await r.json(), p = j.properties || {}, json = { properties: { currentConditions: p.currentConditions, riseSet: p.riseSet } }
    try { sessionStorage.weather = JSON.stringify({ at: Date.now(), json }) } catch {}
    return readFeed(json)
  } catch { return null } finally { clearTimeout(timer) }
}
