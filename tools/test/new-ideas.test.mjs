import test from 'node:test'
import assert from 'node:assert/strict'
import { sunTimes, dayAt, kindOf, lookOf, sentence, readFeed, outside } from '../../src/lib/weather.js'
import { start, step, inSpot, almost, blocked, score, corners, TARGET, CAR, PENALTY } from '../../src/lib/drive.js'
import { readNotes, countLine, lightText, MAX, LONGEST } from '../../src/lib/lights.js'
import { PAGES, PARTS } from '../../src/lib/pages.js'

const near = (a, iso, min) => assert.ok(Math.abs(a - new Date(iso)) < min * 6e4, `${a.toISOString()} is not near ${iso}`)
test('sunrise and sunset in Vancouver, winter and summer', () => {
  const w = sunTimes(new Date('2026-12-29T20:00:00Z')); near(w.rise, '2026-12-29T16:08:00Z', 4); near(w.set, '2026-12-30T00:22:00Z', 4)
  const s = sunTimes(new Date('2027-06-21T20:00:00Z')); near(s.rise, '2027-06-21T12:07:00Z', 5); near(s.set, '2027-06-22T04:22:00Z', 5)
})
test('late evening belongs to the day that just ended', () => { const n = new Date('2026-12-30T06:00:00Z'), s = sunTimes(n); assert.equal(dayAt(n, s.rise, s.set), 0.8) })
test('the sun goes down smoothly', () => {
  const r = new Date('2026-12-29T16:08:00Z'), s = new Date('2026-12-30T00:22:00Z'), at = m => dayAt(new Date(+s + m * 6e4), r, s)
  assert.equal(at(-120), 0); assert.ok(Math.abs(at(0) - 0.42) < 1e-9); assert.equal(at(90), 0.8); let last = 0; for (let m = -100; m <= 100; m += 5) { assert.ok(at(m) >= last - 1e-9); last = at(m) }
})
test('weather words', () => {
  for (const [w, k] of [['Light Rainshower', 'rain'], ['Rain', 'rain'], ['Light Drizzle', 'drizzle'], ['Snow', 'snow'], ['Rain and Snow', 'snow'], ['Fog', 'fog'], ['Mist', 'fog'], ['Mostly Cloudy', 'cloud'], ['Partly Cloudy', 'some'], ['Mainly Sunny', 'some'], ['Cloudy', 'cloud'], ['Sunny', 'clear'], ['Clear', 'clear'], ['Thunderstorm with Rain', 'storm'], ['', '']]) assert.equal(kindOf(w), k, w)
  assert.ok(lookOf('rain', 'Light Rain').rain < lookOf('rain', 'Rain').rain); assert.ok(lookOf('rain', 'Heavy Rain').rain <= 1)
  assert.equal(sentence(6.3, 'cloud'), "It's 6° and cloudy in Vancouver."); assert.equal(sentence(-0.2, 'snow'), "It's 0° and snowing in Vancouver."); assert.equal(sentence(3, 'clear', true), "It's 3° and clear in Vancouver."); assert.equal(sentence(NaN, ''), '')
})
test('a broken or old weather feed never breaks the page', () => {
  const now = new Date('2026-12-29T20:00:00Z')
  for (const j of [null, {}, { properties: null }, { properties: { currentConditions: { temperature: { value: { en: '' } } }, riseSet: { sunrise: { en: 'x' } } } }]) { const o = outside(readFeed(j, now), now); assert.equal(o.line, ''); assert.equal(o.day, 0); assert.equal(o.rain, 0) }
  const old = readFeed({ properties: { currentConditions: { timestamp: { en: '2026-12-28T01:00:00Z' }, condition: { en: 'Rain' }, temperature: { value: { en: 9 } } } } }, now); assert.equal(old.kind, ''); assert.ok(Number.isNaN(old.temp))
  assert.equal(outside(null, now, '?weather=nonsense&time=abc').rain, 0); assert.equal(outside(null, now, '?weather=rain').wet, 1)
})

// a careful driver: down the lane, a left turn, straight in
function robot(c, max = 40) {
  for (let i = 0; i < max * 120 && !c.done; i++) {
    const turning = c.z < TARGET.z + 3.4, near = turning && c.h < -Math.PI + 0.6, gap = c.x - TARGET.x; let steer = 0
    if (turning) steer = Math.max(-1, Math.min(1, near ? (-Math.PI - c.h) * 2.5 + (c.z - TARGET.z) * 0.6 : -1))
    const want = !turning ? 4.4 : near ? Math.max(0, Math.min(2.4, gap * 1.1)) : 2.4
    step(c, { gas: near && gap < 0.15 ? (c.v > 0.1 ? -1 : 0) : c.v < want ? 1 : c.v > want + 1 ? -1 : 0, steer }, 1 / 120)
  }
  return c
}
test('the spot can be parked in, without a bump, in good time', () => { const c = robot(start()); assert.ok(c.done, JSON.stringify(c)); assert.equal(c.bumps, 0); assert.ok(inSpot(c)); assert.ok(score(c) > 4 && score(c) < 20, String(score(c))) })
test('driving into a parked car stops you and costs time', () => {
  const c = start(); Object.assign(c, { x: -12, z: 0, h: Math.PI }); for (let i = 0; i < 360; i++) step(c, { gas: 1, steer: 0 }, 1 / 120)
  assert.ok(c.bumps >= 1); assert.ok(!blocked(c)); assert.ok(score(c) >= c.time + PENALTY); assert.ok(corners(c).every(([x]) => x > -16.4))
})
test('you cannot leave the lot, the clock waits for you, and it steers the right way', () => {
  const c = start(); for (let i = 0; i < 240; i++) step(c, { gas: 0, steer: 1 }, 1 / 120); assert.equal(c.time, 0)
  const d = start(); for (let i = 0; i < 2400; i++) step(d, { gas: 1, steer: 0 }, 1 / 120); assert.ok(!blocked(d))
  const l = start(); for (let i = 0; i < 90; i++) step(l, { gas: 1, steer: -1 }, 1 / 120); assert.ok(l.x < start().x && l.h < start().h); assert.ok(Math.abs(l.v) <= CAR.top)
})
test('a corner on the line counts, a corner well over it gets a hint instead', () => {
  const at = o => Object.assign(start(), { v: 0, h: -Math.PI, x: TARGET.x, z: TARGET.z }, o)
  assert.ok(inSpot(at({ z: TARGET.z - 0.16, h: -3.03, x: -18.35 }))); assert.ok(!almost(at({})))
  const off = at({ z: TARGET.z + 0.7 }); assert.ok(!inSpot(off)); assert.ok(almost(off)); assert.ok(!almost(start())); assert.ok(!almost({ ...off, v: 1 }))
})
test('rolling through the spot does not count', () => { const c = start(); Object.assign(c, { x: TARGET.x, z: TARGET.z, h: Math.PI, v: 0 }); step(c, { gas: 1, steer: 0 }, 1 / 120); assert.ok(!c.done); for (let i = 0; i < 60; i++) step(c, { gas: 0 }, 1 / 120); assert.ok(c.done) })

test('notes are cleaned, capped and never invented', () => {
  assert.deepEqual(readNotes('x'), []); assert.deepEqual(readNotes([{ name: 'A' }, null, { note: '  ' }]), [])
  const [n] = readNotes([{ name: ' <b>Sim</b>ran\n', note: `<script>hi</script>${'a'.repeat(400)}` }]); assert.ok(!/[<>\n]/.test(n.name + n.note)); assert.ok(n.note.length <= LONGEST)
  assert.equal(readNotes(Array.from({ length: 50 }, (_, i) => ({ note: `n${i}` }))).length, MAX); assert.equal(readNotes(Array.from({ length: 50 }, (_, i) => ({ note: `n${i}` }))).at(-1).note, 'n49')
  assert.equal(countLine(0), 'No lights yet. Be the first.'); assert.equal(lightText({ name: 'Sam', note: 'Great car' }), 'Hi Garry, this is Sam. I left a light on your site: "Great car"')
})
test('every part of the Jeep leads to a real page', () => { for (const p of PARTS) assert.ok(PAGES.some(x => x.id === p.id), p.id) })
