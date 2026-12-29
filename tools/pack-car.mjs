// Turns the 11 MB Jeep into a small file phones can load: simplify, quantize, gzip.
import { readFileSync, writeFileSync } from 'node:fs'; import { gzipSync } from 'node:zlib'; import sharp from 'sharp';
import { MeshoptSimplifier as S, MeshoptEncoder as E } from 'meshoptimizer';
await S.ready; await E.ready;
const src = process.env.HOME + '/Reels/assets/real3d/packed/', j = JSON.parse(readFileSync(src + 'compass2022.json')), b = readFileSync(src + 'compass2022.bin'), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const keep = { 0: .8, 2: .5, 4: .5, 5: .45, 7: .8, 8: .75, 9: .3, 10: .3, 11: .35, 13: .9, 14: .4, 19: .25, 18: .5 };
const parts = [], chunks = []; let off = 0, T = 0, V = 0; const add = a => { const u = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - u.length % 4) % 4; chunks.push(u, Buffer.alloc(pad)); const o = off; off += u.length + pad; return o; };
const R = 5; // metres covered by int16
for (const p of j.parts) {
  const pos = new Float32Array(ab, p.pos[0], p.pos[1]), nor = new Int16Array(ab, p.nor[0], p.nor[1]), uv = new Float32Array(ab, p.uv[0], p.uv[1]); let idx = new Uint32Array(ab, p.idx[0], p.idx[1]);
  const mat = j.mats[p.m], n = pos.length / 3, k = keep[p.m] ?? 1;
  { const seen = new Map(), to = new Uint32Array(n); for (let i = 0; i < n; i++) { const key = [0, 1, 2].map(c => Math.round(pos[i * 3 + c] * 4000)).join() + '|' + [0, 1, 2].map(c => Math.round(nor[i * 3 + c] / 1100)).join() + (mat.map ? '|' + Math.round(uv[i * 2] * 2048) + ',' + Math.round(uv[i * 2 + 1] * 2048) : ''); const e = seen.get(key); if (e === undefined) { seen.set(key, i); to[i] = i; } else to[i] = e; } idx = Uint32Array.from(idx, i => to[i]); }
  if (k < 1) { const nf = new Float32Array(nor.length); for (let i = 0; i < nor.length; i++) nf[i] = nor[i] / 32767; idx = S.simplifyWithAttributes(idx, pos, 3, nf, 3, [.35, .35, .35], null, Math.floor(idx.length * k / 3) * 3, .012, ['LockBorder'].slice(1))[0]; }
  const [remap, uniq] = E.reorderMesh(new Uint32Array(idx), true, true); const id2 = new Uint32Array(idx.length); for (let i = 0; i < idx.length; i++) id2[i] = remap[idx[i]];
  const P = new Int16Array(uniq * 4), N = new Int8Array(uniq * 4), U = mat.map ? new Float32Array(uniq * 2) : null;
  for (let i = 0; i < n; i++) { const r = remap[i]; if (r === 0xffffffff) continue; for (let c = 0; c < 3; c++) { P[r * 4 + c] = Math.round(pos[i * 3 + c] / R * 32767); N[r * 4 + c] = Math.round(nor[i * 3 + c] / 32767 * 127); } if (U) { U[r * 2] = uv[i * 2]; U[r * 2 + 1] = uv[i * 2 + 1]; } }
  const I = uniq < 65536 ? new Uint16Array(id2) : id2; parts.push({ m: p.m, n: uniq, t: idx.length, p: add(P), nn: add(N), u: U ? add(U) : -1, i: add(I), w: I.BYTES_PER_ELEMENT }); T += idx.length / 3; V += uniq;
}
const raw = Buffer.concat(chunks), gz = gzipSync(raw, { level: 9 }); writeFileSync('public/3d/jeep.bin', gz);
const size = j.size, mats = j.mats.map(m => ({ c: m.color.map(x => +x.toFixed(4)), me: +m.metal.toFixed(3), r: +m.rough.toFixed(3), b: m.blend === 'BLEND' ? 1 : 0, t: m.map ? m.map.match(/_(\d)c/)[1] : null }));
writeFileSync('public/3d/jeep.json', JSON.stringify({ R, size, parts, mats, raw: raw.length }));
for (const [i, s] of [[0, 1024], [1, 512], [2, 512], [3, 512]]) { const m = await sharp(src + `compass2022_${i}c.jpg`).metadata(); await sharp(src + `compass2022_${i}c.jpg`).resize(Math.min(s, m.width)).webp({ quality: 82 }).toFile(`public/3d/t${i}.webp`); }
console.log({ tris: T, verts: V, rawKB: raw.length >> 10, gzKB: gz.length >> 10 });
