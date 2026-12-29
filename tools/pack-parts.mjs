// Packs the Jeep like pack-car.mjs, but cuts it along its own seams first: hood, doors, wheels, seats and so on.
// Each point carries the number of its part (in the 4th number of its position), so the scene can move the parts.
// node tools/pack-parts.mjs   (then scene-nobadge.mjs and scene-bake.mjs)
import { readFileSync, writeFileSync } from 'node:fs'; import { gzipSync } from 'node:zlib'
import { MeshoptSimplifier as S, MeshoptEncoder as E } from 'meshoptimizer'
await S.ready; await E.ready
export const PARTS = ['shell', 'hood', 'nose', 'doorFL', 'doorFR', 'doorRL', 'doorRR', 'gate', 'tail', 'roof', 'screen', 'wheelFL', 'wheelFR', 'wheelRL', 'wheelRR', 'seats', 'steer', 'fenderL', 'fenderR']
const src = process.env.HOME + '/Reels/assets/real3d/packed/', j = JSON.parse(readFileSync(src + 'compass2022.json')), b = readFileSync(src + 'compass2022.bin'), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length)
const keep = { 0: .8, 2: .5, 4: .5, 5: .45, 7: .8, 8: .75, 9: .3, 10: .3, 11: .35, 13: .9, 14: .4, 19: .25, 18: .5 }
const R = 5, SEE = process.argv.includes('--list')
// Which part a loose piece belongs to, from where it sits. x forward, y up, z<0 is the driver's side.
function partOf(m, a, b, c) {
  const L = c[2] < 0, side = Math.abs(c[2]), zin = Math.min(Math.abs(a[2]), Math.abs(b[2])), dx = b[0] - a[0]
  for (const [x, n] of [[1.28, 'F'], [-1.35, 'R']]) if (b[1] < .75 && side > .6 && zin > .5 && Math.abs(c[0] - x) < .42 && dx < .78 && a[0] > x - .42 && b[0] < x + .42 && [4, 5, 10, 11, 13, 19, 2, 7, 0].includes(m) && !(m === 7 && dx > .74)) return 'wheel' + n + (L ? 'L' : 'R')
  if (m === 16 && a[0] > .2 && side < .3) return 'screen'
  if (a[1] > 1.44 && b[0] < .5 && a[0] > -1.96 && side < .45 && (m === 18 || m === 16)) return 'roof'
  if (m === 8 && a[0] > .95 && a[1] > .9) return 'hood'
  if (m === 5 && a[0] > 2 && a[1] > .96) return 'hood' // the letters on its front edge
  if (a[0] > 1.45 && b[1] < 1.06) return 'nose'
  if (m === 8 && a[0] > .7 && b[0] < 1.85 && side > .55) return L ? 'fenderL' : 'fenderR'
  if (side > .56 && zin > .42 && a[0] > -.42 && b[0] < .9 && a[1] > .33) return L ? 'doorFL' : 'doorFR'
  if (side > .56 && zin > .42 && a[0] > -1.27 && b[0] < -.18 && a[1] > .33) return L ? 'doorRL' : 'doorRR'
  if (b[0] < -1.45 && b[1] < 1.03 && a[1] < .76 && !(a[1] > .72)) return 'tail'
  if (b[0] < -1.45 && side < .66 && a[1] > .7) return 'gate'
  if (a[0] > .2 && c[0] < .46 && b[0] < .5 && c[2] > -.62 && c[2] < -.1 && a[1] > .88 && b[1] < 1.27 && b[2] - a[2] < .46) return 'steer'
  if (a[0] > -.68 && b[0] < .42 && side > .08 && side < .56 && a[1] > .38 && b[1] < 1.47 && [9, 14, 13, 11, 10, 2, 7, 5].includes(m) && b[2] - a[2] < .62) return 'seats'
  if (m === 11 && side > .8 && a[0] < -1 && b[0] > .5 && b[1] < .9 && a[1] > .3) return 'sill'
  return 'shell'
}
const parts = [], chunks = [], sum = {}; let off = 0, T = 0, V = 0
const add = a => { const u = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - u.length % 4) % 4; chunks.push(u, Buffer.alloc(pad)); const o = off; off += u.length + pad; return o }
for (const p of j.parts) {
  const pos = new Float32Array(ab, p.pos[0], p.pos[1]), nor = new Int16Array(ab, p.nor[0], p.nor[1]), uv = new Float32Array(ab, p.uv[0], p.uv[1]); let idx = new Uint32Array(ab, p.idx[0], p.idx[1])
  const mat = j.mats[p.m], n = pos.length / 3, k = keep[p.m] ?? 1
  // loose pieces
  const par = Int32Array.from({ length: n }, (_, i) => i), f = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i }, spot = new Map()
  for (let i = 0; i < n; i++) { const q = [0, 1, 2].map(c => Math.round(pos[i * 3 + c] * 4000)).join(); if (spot.has(q)) par[f(i)] = f(spot.get(q)); else spot.set(q, i) }
  for (let i = 0; i < idx.length; i += 3) { par[f(idx[i])] = f(idx[i + 1]); par[f(idx[i + 1])] = f(idx[i + 2]) }
  const box = new Map(); for (const i of idx) { const r = f(i); let o = box.get(r); if (!o) box.set(r, o = { a: [9, 9, 9], b: [-9, -9, -9], n: 0 }); o.n++; for (let c = 0; c < 3; c++) { const v = pos[i * 3 + c]; o.a[c] = Math.min(o.a[c], v); o.b[c] = Math.max(o.b[c], v) } }
  for (const o of box.values()) { const w = partOf(p.m, o.a, o.b, o.a.map((v, c) => (v + o.b[c]) / 2)); o.p = w === 'sill' ? -1 : PARTS.indexOf(w); if (SEE && o.n > 150) console.log('m' + p.m, w.padEnd(8), o.n / 3, o.a.map(v => v.toFixed(2)).join(' '), '|', o.b.map(v => v.toFixed(2)).join(' ')) }
  // same point, same normal, same picture spot: one point
  { const seen = new Map(), to = new Uint32Array(n); for (let i = 0; i < n; i++) { const key = [0, 1, 2].map(c => Math.round(pos[i * 3 + c] * 4000)).join() + '|' + [0, 1, 2].map(c => Math.round(nor[i * 3 + c] / 1100)).join() + (mat.map ? '|' + Math.round(uv[i * 2] * 2048) + ',' + Math.round(uv[i * 2 + 1] * 2048) : ''); const e = seen.get(key); if (e === undefined) { seen.set(key, i); to[i] = i } else to[i] = e } idx = Uint32Array.from(idx, i => to[i]) }
  const nf = new Float32Array(nor.length); for (let i = 0; i < nor.length; i++) nf[i] = nor[i] / 32767
  const by = new Map(); for (let i = 0; i < idx.length; i += 3) { let q = box.get(f(idx[i])).p; if (q < 0) { const at = k => (pos[idx[i] * 3 + k] + pos[idx[i + 1] * 3 + k] + pos[idx[i + 2] * 3 + k]) / 3; q = PARTS.indexOf('door' + (at(0) > -.28 ? 'F' : 'R') + (at(2) < 0 ? 'L' : 'R')) } (by.get(q) || by.set(q, []).get(q)).push(idx[i], idx[i + 1], idx[i + 2]) }
  let all = []; const own = new Uint8Array(n)
  for (const [q, l] of by) { let I = Uint32Array.from(l); const all_ = PARTS[q] === 'steer' || (['nose', 'hood'].includes(PARTS[q]) && [5, 11].includes(p.m)) /* the badge, the grille and the wheel in front of you keep every triangle */; if (k < 1 && !all_) I = S.simplifyWithAttributes(I, pos, 3, nf, 3, [.35, .35, .35], null, Math.floor(I.length * k / 3) * 3, .012, [])[0]; for (const i of I) own[i] = q; all = all.concat([...I]); /* shared points: last part wins, only on the strip's cut edge */ sum[PARTS[q]] = (sum[PARTS[q]] || 0) + I.length / 3 }
  idx = Uint32Array.from(all)
  const [remap, uniq] = E.reorderMesh(new Uint32Array(idx), true, true), id2 = Uint32Array.from(idx, i => remap[i])
  const P = new Int16Array(uniq * 4), N = new Int8Array(uniq * 4), U = mat.map ? new Float32Array(uniq * 2) : null
  for (let i = 0; i < n; i++) { const r = remap[i]; if (r === 0xffffffff) continue; for (let c = 0; c < 3; c++) { P[r * 4 + c] = Math.round(pos[i * 3 + c] / R * 32767); N[r * 4 + c] = Math.round(nor[i * 3 + c] / 32767 * 127) } P[r * 4 + 3] = own[i]; if (U) { U[r * 2] = uv[i * 2]; U[r * 2 + 1] = uv[i * 2 + 1] } }
  const I = uniq < 65536 ? new Uint16Array(id2) : id2; parts.push({ m: p.m, n: uniq, t: idx.length, p: add(P), nn: add(N), u: U ? add(U) : -1, i: add(I), w: I.BYTES_PER_ELEMENT }); T += idx.length / 3; V += uniq
}
if (!SEE) {
  const raw = Buffer.concat(chunks), gz = gzipSync(raw, { level: 9 }), old = JSON.parse(readFileSync('public/3d/jeep.json'))
  writeFileSync('public/3d/jeep.bin', gz); writeFileSync('public/3d/jeep.json', JSON.stringify({ ...old, R, parts, names: PARTS, raw: raw.length }))
  console.log({ tris: T, verts: V, rawKB: raw.length >> 10, gzKB: gz.length >> 10 })
}
console.log(sum)
