// A small PDF writer, so the credit app is made on the visitor's own phone and never goes through a server.
// Letter pages, real text (it can be copied), and one page for each photo.
const W = 612, H = 792, M = 54
const WIDE = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584]
const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584]
const EXTRA = { '€': 128, '‚': 130, '„': 132, '…': 133, 'Š': 138, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, 'š': 154, 'œ': 156, 'ž': 158, 'Ÿ': 159 }
const PLAIN = { 'đ': 'd', 'Đ': 'D', 'ł': 'l', 'Ł': 'L', 'ı': 'i', 'ħ': 'h', '\u00a0': ' ', '\u2011': '-', '\u2212': '-', 'ʼ': "'" }

const code = c => { const n = c.codePointAt(0); return (n >= 32 && n < 127) || (n > 160 && n < 256) ? n : EXTRA[c] || 0 }
// the letter as the PDF can write it: itself, the same letter without its mark, or '' when it can't
const fit = c => {
  if (c === '\n' || code(c)) return c
  if (PLAIN[c]) return PLAIN[c]
  return [...c.normalize('NFD')].filter(x => code(x) && !/\p{M}/u.test(x)).join('')
}
/** The text with only letters the PDF can write. */
export const clean = s => [...String(s ?? '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, ' ')].map(fit).join('')
/** True when no letter or number would get lost, so not for a name typed in Hindi or Punjabi letters. */
export const writable = s => !(String(s ?? '').trim() && !clean(s).trim()) && [...String(s ?? '').normalize('NFC')].every(c => !/[\p{L}\p{N}]/u.test(c) || fit(c))

const width = (s, size, bold) => [...s].reduce((n, c) => n + ((bold ? BOLD : WIDE)[code(c) - 32] || (bold ? 611 : 556)), 0) * size / 1000
export function wrap(s, size, max, bold) {
  const out = []
  for (const para of clean(s).split('\n')) {
    let line = ''
    for (let word of para.split(/ +/)) {
      while (width(word, size, bold) > max) { // one very long word, like an email
        let cut = word.length - 1; while (cut > 1 && width(word.slice(0, cut), size, bold) > max) cut--
        if (line) { out.push(line); line = '' }
        out.push(word.slice(0, cut)); word = word.slice(cut)
      }
      const next = line ? `${line} ${word}` : word
      if (width(next, size, bold) > max) { out.push(line); line = word } else line = next
    }
    out.push(line)
  }
  return out
}
const lit = s => `(${[...clean(s)].map(c => { const n = code(c); return '()\\'.includes(c) ? `\\${c}` : n > 126 ? `\\${n.toString(8).padStart(3, '0')}` : c }).join('')})`
const bytes = s => Uint8Array.from(s, c => c.charCodeAt(0))

/**
 * title, note: the top of the first page. sections: [{ title, rows: [[label, value]] }].
 * sign: { title, text: [{ t, bold }], name, day, time, strokes, w, h } or with initials in place of the strokes. It always stays on one page.
 * photos: [{ label, jpeg: Uint8Array, w, h }]. foot: small text on every page. Returns the bytes of the file.
 */
export function makePdf({ title, note = '', sections = [], sign, photos = [], foot = '' }) {
  const pages = []; let page, y
  const text = (s, x, at, size, bold) => page.ops.push(`BT /${bold ? 'B' : 'R'} ${size} Tf ${x} ${at.toFixed(1)} Td ${lit(s)} Tj ET`)
  const fresh = photo => { page = { ops: [], photo }; pages.push(page); y = H - M }
  const room = n => { if (y - n < M + 16) fresh() }
  fresh(); y -= 20; text(title, M, y, 24, true); y -= 20
  for (const l of note ? wrap(note, 10, W - 2 * M) : []) { text(l, M, y, 10); y -= 14 }
  for (const s of sections) {
    room(64); y -= 20; text(s.title, M, y, 14, true); y -= 8
    page.ops.push(`0.75 G 0.7 w ${M} ${y} m ${W - M} ${y} l S 0 G`); y -= 16
    for (const [label, value] of s.rows) {
      const left = wrap(label, 10.5, 156), right = wrap(value, 11.5, W - 2 * M - 172, true); let i = 0
      room(Math.min(left.length, 40) * 15)
      while (i < Math.max(left.length, right.length)) { room(15); if (left[i]) text(left[i], M, y, 10.5); if (right[i]) text(right[i], M + 172, y, 11.5, true); y -= 15; i++ }
      y -= 3
    }
  }
  if (sign) {
    const paras = sign.text.map(p => ({ ...p, l: wrap(p.t, 10.5, W - 2 * M, p.bold) })), box = { w: 230, h: 76 }
    room(42 + paras.reduce((n, p) => n + p.l.length * 14 + 6, 0) + box.h + 44)
    y -= 20; text(sign.title, M, y, 14, true); y -= 8
    page.ops.push(`0.75 G 0.7 w ${M} ${y} m ${W - M} ${y} l S 0 G`); y -= 16
    for (const p of paras) { for (const t of p.l) { text(t, M, y, 10.5, p.bold); y -= 14 } y -= 6 }
    const foot = y - box.h
    if (sign.initials) text(sign.initials, M + 4, foot + 12, Math.min(26, Math.floor(26 * (box.w - 8) / width(clean(sign.initials), 26, true))), true)
    else if (sign.strokes) {
      const all = sign.strokes.flat(), x0 = Math.min(...all.map(p => p[0])), y0 = Math.min(...all.map(p => p[1])), sw = Math.max(...all.map(p => p[0])) - x0, sh = Math.max(...all.map(p => p[1])) - y0
      const k = Math.min((box.w - 8) / Math.max(sw, 1), (box.h - 10) / Math.max(sh, 1), .75), at = p => `${(M + 4 + (p[0] - x0) * k).toFixed(2)} ${(foot + 5 + (sh - (p[1] - y0)) * k).toFixed(2)}`
      // the same round curves as on the page
      const mix = (a, b, n) => [a[0] + (b[0] - a[0]) * n, a[1] + (b[1] - a[1]) * n]
      const curve = s => { let c = s[0], o = `${at(c)} m`; s.slice(1).forEach((p, i) => { const q = s[i], e = mix(p, q, .5); o += ` ${at(mix(c, q, 2 / 3))} ${at(mix(e, q, 2 / 3))} ${at(e)} c`; c = e }); return `${o} ${at(s.at(-1))} l S` }
      page.ops.push(`q ${Math.max(.9, 2.6 * k).toFixed(2)} w 1 J 1 j ${sign.strokes.map(curve).join(' ')} Q`)
    }
    page.ops.push(`0.4 G 0.7 w ${M} ${foot} m ${M + box.w} ${foot} l S ${M + box.w + 30} ${foot} m ${W - M} ${foot} l S 0 G`)
    text(sign.day, M + box.w + 34, foot + 8, 12, true); text(sign.initials ? 'Initials, typed by the customer' : 'Signature', M, foot - 13, 9); text(sign.time ? `Date signed, at ${sign.time}` : 'Date signed', M + box.w + 30, foot - 13, 9)
    y = foot - 30; for (const t of wrap(sign.name, 11.5, W - 2 * M, true)) { text(t, M, y, 11.5, true); y -= 15 }
  }
  for (const p of photos) {
    fresh(p); y -= 14; text(p.label, M, y, 14, true)
    const boxW = W - 2 * M, boxH = y - 14 - M - 16, k = Math.min(boxW / p.w, boxH / p.h), w = p.w * k, h = p.h * k
    page.ops.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((W - w) / 2).toFixed(2)} ${(y - 14 - h).toFixed(2)} cm /P Do Q`)
  }
  pages.forEach((p, i) => { page = p; text(`${foot}${foot ? '   ' : ''}Page ${i + 1} of ${pages.length}`, M, M - 22, 8.5) })

  const parts = [], at = []; let size = 0
  const put = b => { const d = typeof b === 'string' ? bytes(b) : b; parts.push(d); size += d.length }
  const obj = (n, head, stream) => { at[n] = size; put(`${n} 0 obj\n${head}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n') } put('endobj\n') }
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
  const first = 6, ids = pages.map((p, i) => ({ page: first + i * 3, ops: first + i * 3 + 1, photo: first + i * 3 + 2 }))
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${ids.map(i => `${i.page} 0 R`).join(' ')}] >>`)
  for (const [n, f] of [[3, 'Helvetica'], [4, 'Helvetica-Bold']]) obj(n, `<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`)
  obj(5, `<< /Title ${lit(title)} >>`)
  pages.forEach((p, i) => {
    const id = ids[i], ops = bytes(p.ops.join('\n'))
    obj(id.page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /R 3 0 R /B 4 0 R >>${p.photo ? ` /XObject << /P ${id.photo} 0 R >>` : ''} >> /Contents ${id.ops} 0 R >>`)
    obj(id.ops, `<< /Length ${ops.length} >>`, ops)
    if (p.photo) obj(id.photo, `<< /Type /XObject /Subtype /Image /Width ${p.photo.w} /Height ${p.photo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.photo.jpeg.length} >>`, p.photo.jpeg)
    else obj(id.photo, 'null')
  })
  const xref = size, n = first + pages.length * 3
  put(`xref\n0 ${n}\n0000000000 65535 f \n${Array.from({ length: n - 1 }, (_, i) => `${String(at[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${n} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const out = new Uint8Array(size); let o = 0; for (const p of parts) { out.set(p, o); o += p.length }
  return out
}
