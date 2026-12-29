// Bakes how much sky every point of the Jeep sees (contact shadows, wheel wells, grille, cabin),
// the soft shadow on the ground under it, and a light copy of the Jeep for the parked cars at the back.
// node tools/scene-bake.mjs   -> public/3d/jeep-ao.bin, ground-ao.webp, lot-car.bin
import { readFileSync, writeFileSync } from 'node:fs'; import { gunzipSync, gzipSync } from 'node:zlib'; import sharp from 'sharp'
import { MeshoptSimplifier as S, MeshoptEncoder as E } from 'meshoptimizer'
await S.ready; await E.ready
const J = JSON.parse(readFileSync('public/3d/jeep.json')), b = gunzipSync(readFileSync('public/3d/jeep.bin')), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length)
const GLASS = new Set([15, 16, 17])
const parts = J.parts.map(p => ({ ...p, P: new Int16Array(ab, p.p, p.n * 4), N: new Int8Array(ab, p.nn, p.n * 4), U: p.u < 0 ? null : new Float32Array(ab, p.u, p.n * 2), I: p.w === 2 ? new Uint16Array(ab, p.i, p.t) : new Uint32Array(ab, p.i, p.t) }))
// --- triangles + BVH
const T = []; for (const p of parts) if (!GLASS.has(p.m)) for (let i = 0; i < p.t; i += 3) { const v = []; for (let q = 0; q < 3; q++) for (let c = 0; c < 3; c++) v.push(p.P[p.I[i + q] * 4 + c] / 32767 * 5); T.push(v) }
const nT = T.length, tri = new Float32Array(nT * 9), order = new Uint32Array(nT), cen = new Float32Array(nT * 3)
T.forEach((v, i) => { tri.set(v, i * 9); order[i] = i; for (let c = 0; c < 3; c++) cen[i * 3 + c] = (v[c] + v[3 + c] + v[6 + c]) / 3 })
const box = [], kids = []
const build = (lo, hi) => { const id = box.length / 6, B = [9, 9, 9, -9, -9, -9]; for (let k = lo; k < hi; k++) for (let q = 0; q < 9; q++) { const v = tri[order[k] * 9 + q], c = q % 3; if (v < B[c]) B[c] = v; if (v > B[3 + c]) B[3 + c] = v } box.push(...B); kids.push(0, 0)
  if (hi - lo <= 4) { kids[id * 2] = -lo - 1; kids[id * 2 + 1] = hi; return id }
  const e = [B[3] - B[0], B[4] - B[1], B[5] - B[2]], ax = e.indexOf(Math.max(...e)), s = order.slice(lo, hi).sort((x, y) => cen[x * 3 + ax] - cen[y * 3 + ax]); order.set(s, lo); const mid = (lo + hi) >> 1; kids[id * 2] = build(lo, mid); kids[id * 2 + 1] = build(mid, hi); return id }
build(0, nT); const BX = new Float32Array(box), KD = new Int32Array(kids), TR = new Float32Array(nT * 9); for (let k = 0; k < nT; k++) TR.set(tri.subarray(order[k] * 9, order[k] * 9 + 9), k * 9)
const stack = new Int32Array(64)
const hit = (ox, oy, oz, dx, dy, dz, far) => { const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let sp = 0; stack[sp++] = 0
  while (sp) { const n = stack[--sp], o = n * 6; let a = (BX[o] - ox) * ix, c = (BX[o + 3] - ox) * ix, t0 = Math.min(a, c), t1 = Math.max(a, c); a = (BX[o + 1] - oy) * iy; c = (BX[o + 4] - oy) * iy; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); a = (BX[o + 2] - oz) * iz; c = (BX[o + 5] - oz) * iz; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); if (t1 < Math.max(t0, 0) || t0 > far) continue
    const k = KD[n * 2]; if (k >= 0) { stack[sp++] = k; stack[sp++] = KD[n * 2 + 1]; continue }
    for (let i = -k - 1; i < KD[n * 2 + 1]; i++) { const t = i * 9, ax = TR[t], ay = TR[t + 1], az = TR[t + 2], e1x = TR[t + 3] - ax, e1y = TR[t + 4] - ay, e1z = TR[t + 5] - az, e2x = TR[t + 6] - ax, e2y = TR[t + 7] - ay, e2z = TR[t + 8] - az, px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue; const f = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = f * (sx * px + sy * py + sz * pz); if (u < 0 || u > 1) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) continue; const d = f * (e2x * qx + e2y * qy + e2z * qz); if (d > 1e-4 && d < far) return d } }
  return 0 }
// cosine-weighted directions, turned per point
const RN = 40, dirs = []; for (let i = 0; i < RN; i++) { const r = Math.sqrt((i + .5) / RN), a = i * 2.399963; dirs.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]) }
const open = (x, y, z, nx, ny, nz, rot, set = dirs) => { const s = Math.abs(nx) < .9 ? [1, 0, 0] : [0, 1, 0]; let ux = ny * s[2] - nz * s[1], uy = nz * s[0] - nx * s[2], uz = nx * s[1] - ny * s[0]; const l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l; const wx = ny * uz - nz * uy, wy = nz * ux - nx * uz, wz = nx * uy - ny * ux, cr = Math.cos(rot), sr = Math.sin(rot); let sum = 0; const ox = x + nx * .004, oy = y + ny * .004, oz = z + nz * .004
  for (const [a, c, h] of set) { const p = a * cr - c * sr, q = a * sr + c * cr, dx = ux * p + wx * q + nx * h || 1e-9, dy = uy * p + wy * q + ny * h || 1e-9, dz = uz * p + wz * q + nz * h || 1e-9
    const g = dy < 0 ? (oy - .002) / -dy : 9, d = hit(ox, oy, oz, dx, dy, dz, Math.min(g, 3.2))
    if (d) sum += .06 * Math.min(1, d / .6); else if (dy < 0 && g < 9) { const gx = ox + dx * g, gz = oz + dz * g, out = Math.max(Math.abs(gx) - 1.9, Math.abs(gz) - .75); sum += Math.min(1, Math.max(.07, .45 + out * .9)) } else sum += 1 }
  return sum / set.length }
let t0 = Date.now(); const all = []
for (const p of parts) { const ao = new Uint8Array(p.n), A = new Float32Array(p.n), B = new Float32Array(p.n); let flip = 0
  // one side per connected piece: the side that sees more sky is the outside
  const up = new Uint32Array(p.n).map((_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i }; for (let i = 0; i < p.t; i += 3) { up[root(p.I[i])] = root(p.I[i + 1]); up[root(p.I[i + 1])] = root(p.I[i + 2]) }
  const at = new Map(); for (let i = 0; i < p.n; i++) { const k = p.P[i * 4] + ',' + p.P[i * 4 + 1] + ',' + p.P[i * 4 + 2] + ',' + (p.N[i * 4] >> 5) + ',' + (p.N[i * 4 + 1] >> 5) + ',' + (p.N[i * 4 + 2] >> 5); if (at.has(k)) up[root(i)] = root(at.get(k)); else at.set(k, i) }
  for (let i = 0; i < p.n; i++) { const x = p.P[i * 4] / 32767 * 5, y = p.P[i * 4 + 1] / 32767 * 5, z = p.P[i * 4 + 2] / 32767 * 5; let n = [p.N[i * 4], p.N[i * 4 + 1], p.N[i * 4 + 2]]; const l = Math.hypot(...n) || 1; n = n.map(v => v / l); const rot = (i * 7.13) % 6.28
    A[i] = open(x, y, z, ...n, rot); B[i] = open(x, y, z, -n[0], -n[1], -n[2], rot) }
  const sa = new Float32Array(p.n), sb = new Float32Array(p.n); for (let i = 0; i < p.n; i++) { sa[root(i)] += A[i]; sb[root(i)] += B[i] }
  for (let i = 0; i < p.n; i++) { const r = root(i), f = sb[r] > sa[r] ? 1 : 0; flip += f; ao[i] = Math.round((f ? B[i] : A[i]) * 127) | (f << 7) }
  p.ao = ao; all.push(ao); console.log('mat', p.m, 'verts', p.n, 'flipped', (flip / p.n).toFixed(2), 'mean ao', (ao.reduce((s, v) => s + (v & 127), 0) / p.n / 127).toFixed(2)) }
const raw = Buffer.concat(all); writeFileSync('public/3d/jeep-ao.bin', gzipSync(raw, { level: 9 })); console.log('ao kB', gzipSync(raw, { level: 9 }).length >> 10, 's', (Date.now() - t0) / 1e3)
// --- ground: x -3.2..3.2, z -2..2
{ const W = 256, H = 160, set = []; for (let i = 0; i < 200; i++) { const r = Math.sqrt((i + .5) / 200), a = i * 2.399963; set.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]) }
  const o = Buffer.alloc(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = (i + .5) / W * 6.4 - 3.2, z = (j + .5) / H * 4 - 2, e = Math.min(3.2 - Math.abs(x), 2 - Math.abs(z)); let v = open(x, .001, z, 0, 1, 0, (i * 3.7 + j * 9.1) % 6.28, set); v += (1 - v) * Math.max(0, 1 - e / .5) ** 2; o[j * W + i] = Math.round(v * 255) }
  const i = await sharp(o, { raw: { width: W, height: H, channels: 1 } }).blur(.8).webp({ quality: 88 }).toFile('public/3d/ground-ao.webp'); console.log('ground kB', i.size / 1024) }
// --- light copy
{ const col = { 0: null, 3: [.02, .02, .02, .5, 0], 4: [.35, .35, .35, .3, 0], 5: [.6, .6, .6, .25, 0], 7: [.012, .012, .012, .4, 1], 8: [1, 1, 1, .12, 1], 11: [.012, .012, .012, .6, 0], 16: [.006, .008, .011, .05, 0], 17: [.006, .008, .011, .05, 0], 18: [.01, .01, .01, .15, 0], 19: [.018, .018, .018, .85, 0] }
  const keep = { 0: .08, 3: 1, 4: .05, 5: .04, 7: .02, 8: .24, 11: .09, 16: .15, 17: .15, 18: .2, 19: .012 }
  const at = await sharp('public/3d/t0.webp').removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const P = [], N = [], C = [], I = []; let base = 0
  for (const p of parts) { if (!(p.m in keep)) continue; const pos = new Float32Array(p.n * 3), nor = new Float32Array(p.n * 3); for (let i = 0; i < p.n; i++) for (let c = 0; c < 3; c++) { pos[i * 3 + c] = p.P[i * 4 + c] / 32767 * 5; nor[i * 3 + c] = p.N[i * 4 + c] / 127 * (p.ao[i] >> 7 ? -1 : 1) }
    let idx = new Uint32Array(p.I); if (p.m === 0) idx = idx.filter((_, k) => { const i = p.I[k - k % 3]; return Math.abs(pos[i * 3]) > 1.6 && pos[i * 3 + 1] < 1.3 })
    // weld by position so the simplifier can work across hard edges
    const seen = new Map(), to = new Uint32Array(p.n); for (let i = 0; i < p.n; i++) { const k = [0, 1, 2].map(c => Math.round(pos[i * 3 + c] * 300) + ',' + Math.round(nor[i * 3 + c] * 3)).join(); if (!seen.has(k)) seen.set(k, i); to[i] = seen.get(k) } idx = idx.map(i => to[i])
    const target = Math.floor(idx.length * keep[p.m] / 3) * 3; let r = S.simplifyWithAttributes(idx, pos, 3, nor, 3, [.4, .4, .4], null, target, .02, ['Prune'])[0]; if (r.length > target * 1.4) r = S.simplifySloppy(idx, pos, 3, null, target, .05)[0]
    const map = new Map(); for (const i of r) { if (!map.has(i)) { map.set(i, base++); for (let c = 0; c < 3; c++) { P.push(Math.round(pos[i * 3 + c] / 5 * 2047) * 16); N.push(Math.round(nor[i * 3 + c] * 63) * 2) } P.push(0); N.push(p.ao[i] & 127)
      let q = col[p.m]; if (!q) { const u = Math.floor((((p.U[i * 2] % 1) + 1) % 1) * at.info.width), v = Math.floor((((p.U[i * 2 + 1] % 1) + 1) % 1) * at.info.height), o = (v * at.info.width + u) * 3; q = [0, 1, 2].map(c => (at.data[o + c] / 255) ** 2.2).concat(.15, 0) }
      C.push(...q.slice(0, 3).map(v => Math.round(v ** .5 * 255)), Math.round(q[3] * 127) + (q[4] ? 128 : 0)) } I.push(map.get(i)) } for (let k = I.length - r.length; k < I.length; k += 3) if (p.ao[r[k - I.length + r.length]] >> 7) { const q = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = q } console.log('lod mat', p.m, r.length / 3) }
  const h = new Uint32Array([base, I.length]), raw = Buffer.concat([h, new Int16Array(P), new Int8Array(N), new Uint8Array(C), new Uint16Array(I)].map(a => Buffer.from(a.buffer))), gz = gzipSync(raw, { level: 9 }); writeFileSync('public/3d/lot-car.bin', gz); console.log('lot car tris', I.length / 3, 'verts', base, 'kB', gz.length >> 10) }
