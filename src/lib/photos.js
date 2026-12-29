// Turns whatever the visitor picks into a small, upright JPEG with no location data.
// Drawing on a canvas and saving again drops EXIF, so GPS never leaves the phone.

const MAX_FILE = 60 * 1024 * 1024 // the original, before shrinking
const MAX_RESULT = 2.8 * 1024 * 1024 // the inbox refuses more than 3 MB
const DECODE_MS = 30000
const THUMB = 260 // px, small copy for the email

const TEXT = {
  type: "That file isn't a photo. Please pick a picture.",
  size: 'That file is too big. Please pick a smaller photo.',
  heic: "This browser can't open iPhone HEIC photos. Take a screenshot of the photo and add that, or send the photo by text.",
  decode: "That photo couldn't be opened. Please try another one or take it again.",
}
const fail = (code) => Object.assign(new Error(TEXT[code]), { code })

function readBytes(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(new Uint8Array(r.result))
    r.onerror = () => reject(r.error)
    r.readAsArrayBuffer(blob)
  })
}

const ascii = (b, from, to) => String.fromCharCode(...b.subarray(from, to))

function kindOf(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (ascii(b, 1, 4) === 'PNG') return 'png'
  if (ascii(b, 0, 4) === 'GIF8') return 'gif'
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'webp'
  if (ascii(b, 0, 2) === 'BM') return 'bmp'
  if (ascii(b, 4, 8) === 'ftyp') {
    const brands = ascii(b, 8, 40)
    if (/avi[fs]/.test(brands)) return 'avif'
    if (/hei[cxms]|hev[cxms]|mif1|msf1/.test(brands)) return 'heic'
    return 'video'
  }
  if (ascii(b, 0, 4) === '%PDF') return 'pdf'
  return ''
}

// EXIF orientation of a JPEG, 1 when there is none
function orientationOf(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  try {
    let p = 2
    while (p + 4 < v.byteLength && v.getUint8(p) === 0xff) {
      const marker = v.getUint8(p + 1)
      if (marker === 0xda) break
      const next = p + 2 + v.getUint16(p + 2)
      if (marker === 0xe1 && ascii(b, p + 4, p + 8) === 'Exif') {
        const tiff = p + 10
        const le = v.getUint16(tiff) === 0x4949
        const ifd = tiff + v.getUint32(tiff + 4, le)
        for (let i = 0, n = v.getUint16(ifd, le); i < n; i++) {
          const e = ifd + 2 + i * 12
          if (v.getUint16(e, le) === 0x0112) {
            const o = v.getUint16(e + 8, le)
            return o >= 1 && o <= 8 ? o : 1
          }
        }
        return 1
      }
      p = next
    }
  } catch {
    // cut-off or broken header: treat as upright
  }
  return 1
}

function viaImg(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    const free = () => {
      clearTimeout(timer)
      URL.revokeObjectURL(url)
    }
    const bad = () => {
      img.onload = img.onerror = null
      free()
      reject(fail('decode'))
    }
    const timer = setTimeout(bad, DECODE_MS)
    img.onerror = bad
    img.onload = () => {
      clearTimeout(timer)
      if (!img.naturalWidth) return bad()
      // keep the address until the picture is drawn: Safari decodes late
      resolve({ source: img, w: img.naturalWidth, h: img.naturalHeight, free })
    }
    img.src = url
  })
}

async function viaBitmap(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  return { source: bmp, w: bmp.width, h: bmp.height, free: () => bmp.close && bmp.close() }
}

// A 2x1 JPEG marked "turn me". A browser that respects the mark sees it as 1x2.
const PROBE =
  '/9j/4QAiRXhpZgAASUkqAAgAAAABABIBAwABAAAABgAAAAAAAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJgA/9k='
const probes = new Map()
function turnsByItself(decode) {
  if (!probes.has(decode)) {
    probes.set(
      decode,
      (async () => {
        const raw = atob(PROBE)
        const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0))
        const p = await decode(new Blob([bytes], { type: 'image/jpeg' }))
        const ok = p.w === 1 && p.h === 2
        p.free()
        return ok
      })().catch(() => false),
    )
  }
  return probes.get(decode)
}

// -> { source, w, h, free, turn } where turn is the rotation still to be done by hand
async function open(blob, orientation) {
  if (typeof createImageBitmap === 'function' && (orientation === 1 || (await turnsByItself(viaBitmap)))) {
    try {
      return { ...(await viaBitmap(blob)), turn: 1 }
    } catch {
      // fall through: some browsers refuse the options or the format here but not in <img>
    }
  }
  const pic = await viaImg(blob)
  const turn = orientation > 1 && !(await turnsByItself(viaImg)) ? orientation : 1
  return { ...pic, turn }
}

function draw(pic, max) {
  const side = pic.turn >= 5 // lying on its side
  const w0 = side ? pic.h : pic.w
  const h0 = side ? pic.w : pic.h
  const k = Math.min(1, max / Math.max(w0, h0))
  const canvas = document.createElement('canvas')
  const w = (canvas.width = Math.max(1, Math.round(w0 * k)))
  const h = (canvas.height = Math.max(1, Math.round(h0 * k)))
  const c = canvas.getContext('2d')
  if (!c) throw fail('decode')
  c.fillStyle = '#fff' // see-through pictures would turn black in a JPEG
  c.fillRect(0, 0, w, h)
  c.imageSmoothingEnabled = true
  c.imageSmoothingQuality = 'high'
  const t = {
    2: [-1, 0, 0, 1, w, 0],
    3: [-1, 0, 0, -1, w, h],
    4: [1, 0, 0, -1, 0, h],
    5: [0, 1, 1, 0, 0, 0],
    6: [0, 1, -1, 0, w, 0],
    7: [0, -1, -1, 0, w, h],
    8: [0, -1, 1, 0, 0, h],
  }[pic.turn]
  if (t) c.setTransform(...t)
  if (side) c.drawImage(pic.source, 0, 0, h, w)
  else c.drawImage(pic.source, 0, 0, w, h)
  return canvas
}

const drop = (canvas) => {
  canvas.width = canvas.height = 0 // gives the memory back right away on iPhones
}

const save = (canvas, quality) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b && b.type === 'image/jpeg' && b.size ? resolve(b) : reject(fail('decode'))), 'image/jpeg', quality),
  )

// Safari writes a small EXIF block of its own into canvas pictures. Leave out every
// metadata block (APP1, APP13, comments), so the file holds the picture and nothing else.
async function bare(blob) {
  const b = await readBytes(blob.slice(0, 128 * 1024))
  const keep = [blob.slice(0, 2)]
  let p = 2
  while (p + 4 <= b.length && b[p] === 0xff && b[p + 1] !== 0xda) {
    const next = p + 2 + b[p + 2] * 256 + b[p + 3]
    if (![0xe1, 0xed, 0xfe].includes(b[p + 1])) keep.push(blob.slice(p, next))
    p = next
  }
  keep.push(blob.slice(p))
  return new Blob(keep, { type: 'image/jpeg' })
}

const jpgName = (name) => {
  const base = String(name || '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[^\p{L}\p{N}\p{M} _-]+/gu, '')
    .trim()
    .slice(0, 60)
  return (base || 'photo') + '.jpg'
}

async function prep(file, { max = 1600, quality = 0.82 } = {}) {
  if (!file || typeof file.slice !== 'function') throw fail('type')
  if (file.size > MAX_FILE) throw fail('size')
  let head
  try {
    head = await readBytes(file.slice(0, 256 * 1024))
  } catch {
    throw fail('decode') // for example a cloud photo that could not be downloaded
  }
  const kind = kindOf(head)
  const type = file.type || ''
  const looksLikePhoto = /^image\//.test(type) || (!type && /\.(jpe?g|png|gif|webp|bmp|avif|hei[cf])$/i.test(file.name || ''))
  if (kind === 'video' || kind === 'pdf' || /svg/.test(type) || (!kind && !looksLikePhoto)) throw fail('type')

  let pic
  try {
    pic = await open(file, kind === 'jpeg' ? orientationOf(head) : 1)
  } catch {
    throw fail(kind === 'heic' || (!kind && /hei[cf]/i.test(type + (file.name || ''))) ? 'heic' : 'decode')
  }

  let canvas
  let small
  try {
    canvas = draw(pic, max)
    const { width, height } = canvas
    let q = quality
    let blob = await save(canvas, q)
    while (blob.size > MAX_RESULT && q > 0.4) blob = await save(canvas, (q -= 0.14))
    if (blob.size > MAX_RESULT) throw fail('size')
    blob = await bare(blob)
    small = draw({ source: canvas, w: width, h: height, turn: 1 }, THUMB)
    const thumb = small.toDataURL('image/jpeg', 0.7).split(',')[1] || ''
    return { blob, url: URL.createObjectURL(blob), width, height, name: jpgName(file.name), thumb }
  } catch (e) {
    throw e && e.code in TEXT ? e : fail('decode')
  } finally {
    pic.free()
    if (canvas) drop(canvas)
    if (small) drop(small)
  }
}

let queue = Promise.resolve()

/**
 * File from an <input type="file"> -> { blob, url, width, height, name, thumb }.
 * `url` is for showing the photo: call URL.revokeObjectURL(photo.url) when it is removed.
 * `thumb` is a tiny base64 JPEG for the email. Photos are done one after the other,
 * so ten 48-megapixel pictures don't run a phone out of memory.
 * Throws an Error with .code 'type' | 'decode' | 'size' | 'heic' and a message fit to show.
 */
export function prepPhoto(file, options) {
  const job = queue.then(() => prep(file, options))
  queue = job.catch(() => {})
  return job
}

/** Small base64 JPEG of a finished photo, '' when it can't be made. */
export async function thumbOf(blob) {
  try {
    const pic = await viaImg(blob)
    const canvas = draw({ ...pic, turn: 1 }, THUMB)
    pic.free()
    const s = canvas.toDataURL('image/jpeg', 0.7).split(',')[1] || ''
    drop(canvas)
    return s
  } catch {
    return ''
  }
}

/** A photo from prepPhoto (or a plain Blob) -> File, for the share sheet. */
export function toFile(photo, name) {
  const blob = photo && photo.blob ? photo.blob : photo
  return new File([blob], jpgName(name || (photo && photo.name)), { type: 'image/jpeg', lastModified: Date.now() })
}

/** Blob -> base64 without the data: prefix. */
export function toBase64(blob) {
  if (typeof FileReader === 'undefined') {
    return blob.arrayBuffer().then((a) => {
      const b = new Uint8Array(a)
      let s = ''
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
      return btoa(s)
    })
  }
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] || '')
    r.onerror = () => reject(fail('decode'))
    r.readAsDataURL(blob)
  })
}
