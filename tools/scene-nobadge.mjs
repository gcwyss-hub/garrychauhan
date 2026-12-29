// The model's small door badge is too low-detail to read, so its triangles are collapsed. Run once from the project folder.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
const J = JSON.parse(readFileSync('public/3d/jeep.json')), raw = Buffer.from(gunzipSync(readFileSync('public/3d/jeep.bin')))
const p = J.parts.find(p => p.m === 11), P = i => [0, 2, 4].map(o => raw.readInt16LE(p.p + i * 8 + o) / 32767 * J.R)
let n = 0
for (let t = 0; t < p.t; t += 3) {
  const at = k => p.i + (t + k) * p.w, id = [0, 1, 2].map(k => p.w === 2 ? raw.readUInt16LE(at(k)) : raw.readUInt32LE(at(k)))
  if (id.every(i => { const [x, y, z] = P(i); return x > .33 && x < .71 && y > .66 && y < .705 && Math.abs(z) > .87 })) { for (const k of [1, 2]) p.w === 2 ? raw.writeUInt16LE(id[0], at(k)) : raw.writeUInt32LE(id[0], at(k)); n++ }
}
writeFileSync('public/3d/jeep.bin', gzipSync(raw, { level: 9 })); console.log('collapsed', n)
