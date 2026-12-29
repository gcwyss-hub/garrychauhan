// Ways out of the page: the phone's share sheet and Garry's own Google inbox (apps-script/Code.gs).
import { thumbOf, toBase64 } from './photos.js'

const MAX_PHOTOS = 10
const MIN_FILL_MS = 2100 // the inbox refuses anything filled in faster than 2 seconds
const WAITS = [800, 2500] // pauses before the 2nd and 3rd try

const TEXT = {
  offline: "There's no connection right now. Nothing was lost, please try again.",
  timeout: 'It took too long. Please try again.',
  server: "The inbox didn't answer properly. Please try again or use WhatsApp.",
  rejected: "The inbox didn't accept this. Please use WhatsApp or text instead.",
}
const REASON = {
  rate: 'The inbox is busy right now. Please use WhatsApp or text instead.',
  contact: 'Please add a phone number or email so Garry can answer you.',
  when: 'That time has passed or is not available. Please pick another one.',
  empty: 'Please write something first.',
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false
const fail = (code, reason) =>
  Object.assign(new Error((code === 'rejected' && REASON[reason]) || TEXT[code]), { code, ...(reason ? { reason } : {}) })

export function canShareFiles(files) {
  try {
    const list = Array.from(files || [])
    return !!(list.length && navigator.share && navigator.canShare && navigator.canShare({ files: list }))
  } catch {
    return false
  }
}

/**
 * Opens the phone's share sheet. Call it straight from a tap, with nothing slow before it.
 * 'shared' only means the visitor picked an app, not that Garry got the photos.
 */
export async function shareFiles(files, text) {
  try {
    const data = { files: Array.from(files) }
    if (text) data.text = text
    await navigator.share(data)
    return 'shared'
  } catch (e) {
    return e && e.name === 'AbortError' ? 'cancelled' : 'failed'
  }
}

// Plain ASCII JSON, so Hindi and emoji survive whatever the server thinks the charset is
const pack = (data) => JSON.stringify(data).replace(/[^\x00-\x7f]/g, (c) => '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4))

async function once(url, body, timeout) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeout)
  let res
  let raw
  try {
    // A plain string body and no headers of our own keep this a "simple" request.
    // Apps Script can't answer the extra permission check browsers send otherwise.
    res = await fetch(url, { method: 'POST', body, redirect: 'follow', credentials: 'omit', signal: ctl.signal })
    raw = await res.text()
  } catch {
    throw fail(ctl.signal.aborted ? 'timeout' : 'offline')
  } finally {
    clearTimeout(timer)
  }
  let data = null
  try {
    data = JSON.parse(raw)
  } catch {
    // Google shows its own error pages as HTML
  }
  if (!res.ok || !data || typeof data !== 'object') throw fail('server')
  if (data.ok !== true) throw data.code === 'busy' || data.code === 'server' || !data.code ? fail('server') : fail('rejected', data.code)
  return data
}

// An address that is switched off looks like "no connection" to fetch. Tell the two apart.
async function reachable(url) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 6000)
  try {
    await fetch(url, { mode: 'no-cors', credentials: 'omit', signal: ctl.signal })
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

async function post(url, data, timeout) {
  const body = pack(data)
  for (let i = 0; ; i++) {
    try {
      return await once(url, body, timeout)
    } catch (e) {
      const last = i >= WAITS.length || (e.code === 'timeout' && i >= 1)
      if (e.code === 'rejected' || last || !online()) {
        if (e.code === 'offline' && online() && (await reachable(url))) throw fail('server')
        throw e
      }
      await sleep(WAITS[i])
    }
  }
}

const newId = () => {
  const b = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

// What already arrived for a payload, so trying again never sends anything twice.
// Every photo keeps its own number for good: after a timeout it may have arrived anyway.
const progress = new WeakMap()
const loadedAt = Date.now()
const keyOf = (p) => p.blob || p.b64

async function thumbFor(p, b64) {
  if (p.thumb || typeof document === 'undefined') return p.thumb || ''
  try {
    return await thumbOf(p.blob || (await (await fetch('data:image/jpeg;base64,' + b64)).blob()))
  } catch {
    return ''
  }
}

/**
 * payload = { kind, name, contact, fields, photos: [{ slot, name, blob | b64, thumb? }], hp, startedAt }
 * -> { ok: true, ref, photosSent, photosFailed: [{ index, slot, name, reason }] }
 * or throws an Error with .code 'offline' | 'timeout' | 'server' | 'rejected', .reason for 'rejected',
 * and .photosSent. When it throws, Garry has NOT been told anything yet.
 * To try again, call it with the SAME payload object: only what is missing is sent.
 * Prefer `blob` over `b64`: then only one photo at a time is turned into text.
 */
export async function sendToInbox(url, payload, { timeout = 45000, onProgress } = {}) {
  if (!url) throw fail('server')
  const photos = payload.photos || []
  const startedAt = Number(payload.startedAt) || loadedAt
  const state = progress.get(payload) || { id: newId(), numbers: new Map(), sent: new Map() }
  progress.set(payload, state)

  const early = MIN_FILL_MS - (Date.now() - startedAt)
  if (early > 0) await sleep(Math.min(early, MIN_FILL_MS))

  const base = () => ({
    v: 1,
    id: state.id,
    kind: payload.kind,
    name: payload.name || '',
    contact: payload.contact || '',
    hp: payload.hp || '',
    startedAt,
    sentAt: Date.now(),
  })
  const tell = (done, slot) => {
    try {
      onProgress && onProgress({ done, total: photos.length + 1, fraction: done / (photos.length + 1), slot: slot || '' })
    } catch {
      // a broken progress bar must not stop the sending
    }
  }

  const failed = []
  let lost = 0 // photos in a row that did not get through
  let lastError
  const sentNow = () => photos.filter((p) => state.sent.has(keyOf(p))).length
  const stop = (e) => {
    throw Object.assign(e, { photosSent: sentNow() })
  }

  tell(0)
  for (let index = 0; index < photos.length; index++) {
    const p = photos[index]
    const key = keyOf(p)
    if (!state.sent.has(key)) {
      try {
        if (state.sent.size >= MAX_PHOTOS) throw fail('rejected', 'photo_count')
        const b64 = p.b64 || (await toBase64(p.blob))
        if (!state.numbers.has(key)) state.numbers.set(key, state.numbers.size)
        const i = state.numbers.get(key)
        await post(url, { ...base(), step: 'photo', i, photos: [{ slot: p.slot || '', name: p.name || '', b64 }] }, timeout)
        state.sent.set(key, { slot: p.slot || '', thumb: await thumbFor(p, b64) })
        lost = 0
      } catch (e) {
        lastError = e.code ? e : fail('rejected', 'photo_type')
        const onlyThisPhoto = e.code !== 'rejected' || /^photo_/.test(e.reason)
        if (!onlyThisPhoto || !online() || (e.code !== 'rejected' && ++lost > 1)) stop(lastError)
        failed.push({ index, slot: p.slot || '', name: p.name || '', reason: lastError.reason || lastError.code, key })
      }
    }
    tell(index + 1, p.slot)
  }
  if (photos.length && !sentNow()) stop(lastError)

  const here = photos.map((p) => state.sent.get(keyOf(p))).filter(Boolean)
  let answer
  try {
    answer = await post(
      url,
      {
        ...base(),
        step: 'done',
        fields: payload.fields || {},
        expected: photos.length,
        missing: failed.map((f) => ({ i: state.numbers.get(f.key) ?? -1, slot: f.slot || f.name })),
        thumbs: here.filter((t) => t.thumb).map(({ slot, thumb }) => ({ slot, b64: thumb })),
      },
      timeout,
    )
  } catch (e) {
    stop(e)
  }
  // a photo that seemed lost may have arrived after all: the inbox knows best
  const got = new Set(answer.got || [])
  const photosFailed = []
  for (const { key, ...f } of failed) {
    if (got.has(state.numbers.get(key))) state.sent.set(key, { slot: f.slot, thumb: '' })
    else photosFailed.push(f)
  }
  tell(photos.length + 1)
  if (!photosFailed.length) progress.delete(payload) // all there: using the object again is a new message
  return { ok: true, ref: answer.ref, photosSent: photos.length - photosFailed.length, photosFailed }
}
