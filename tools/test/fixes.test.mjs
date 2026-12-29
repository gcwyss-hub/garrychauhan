// Things that were broken once. Each one stays fixed.
import test from 'node:test'
import assert from 'node:assert/strict'
import { start, step, edge, blocked } from '../../src/lib/drive.js'
import { kindOf, lookOf, sentence, readFeed, outside } from '../../src/lib/weather.js'
import { readNotes, sameNote, countLine, MAX } from '../../src/lib/lights.js'
import { firstIdea, FIRST } from '../../src/lib/match.js'
import { appraisalText } from '../../src/lib/messages.js'

test('the end of the lot stops the Jeep without counting a bump', () => {
  const c = start(); c.h = -Math.PI / 2; let i = 0; while (!edge({ ...c, z: c.z - .1 }) && i++ < 4000) step(c, { gas: 1, steer: 0 }, 1 / 60)
  for (let k = 0; k < 120; k++) step(c, { gas: 1, steer: 0 }, 1 / 60)
  assert.equal(c.bumps, 0); assert.ok(!blocked(c)); assert.ok(Math.abs(c.v) < 1)
})
test('smoke and haze are dry, precipitation is rain', () => {
  assert.equal(kindOf('Light Precipitation'), 'rain'); for (const w of ['Smoke', 'Haze']) { const l = lookOf(kindOf(w), w); assert.equal(l.wet, 0); assert.ok(l.haze > 0) }
  assert.equal(lookOf('fog', 'Fog').haze, 1); assert.equal(lookOf('clear', 'Clear').haze, 0); assert.match(sentence(20, 'fog', false, 'Smoke'), /smoky/)
})
test("yesterday's sunset is never used for today", () => {
  const now = new Date('2026-12-29T23:00:00Z'), j = d => ({ properties: { currentConditions: { timestamp: { en: '2026-12-29T22:30:00Z' }, condition: { en: 'Clear' }, temperature: { value: { en: 4 } } }, riseSet: { sunrise: { en: `${d}T16:08:00Z` }, sunset: { en: `${d}T18:00:00Z` } } } })
  assert.equal(outside(readFeed(j('2026-12-28'), now), now).day < .3, true)
})
test('a note Garry corrected still counts as the same note, another one does not', () => {
  assert.ok(sameNote({ name: 'Sam', note: 'Good luck with the sight!' }, { name: 'sam', note: 'Good luck with the site' })); assert.ok(!sameNote({ name: 'Sam', note: 'Good luck' }, { name: 'Ana', note: 'See you Friday, thanks' }))
})
test('the count is the real count, even past the number of lights that fit', () => {
  const all = Array.from({ length: MAX + 12 }, (_, i) => ({ name: 'A', note: 'n' + i })); assert.equal(readNotes(all).length, MAX); assert.equal(readNotes(all, Infinity).length, MAX + 12); assert.match(countLine(MAX + 12), new RegExp(`^${MAX + 12} lights`))
})
test('the first idea fits the words that were picked', () => {
  const all = a => JSON.stringify(firstIdea({ ...FIRST, ...a }))
  for (const kind of ['suv', 'small', 'truck', 'van', 'any']) assert.doesNotMatch(all({ age: 'new', kind }), /tire wear|cold engine/i)
  assert.doesNotMatch(all({ kind: 'van', seats: '1' }), /car seats|stroller/i); assert.doesNotMatch(all({ age: 'used', kind: 'ev' }), /cold start/i)
})
test('kilometres keep their thousands', () => { for (const km of ['84,500', '84 500', '84500']) assert.match(appraisalText({ car: '2018 Compass', km }), /84,?\s?500/, km) })
test('January 1: open, but the hours are not promised', async () => {
  const { openLine } = await import('../../src/lib/hours.js'), { config } = await import('../../src/config.js'), at = s => openLine(config.dealer, new Date(s + '-08:00')), shut = s => openLine({ ...config.dealer, openHolidays: [] }, new Date(s + '-08:00'))
  assert.match(at('2026-12-31T21:00:00'), /^Open tomorrow, but/); assert.match(at('2027-01-01T08:00:00'), /^Open today, but/); assert.match(at('2027-01-01T12:00:00'), /^Open today, but/); assert.equal(at('2027-01-01T21:00:00'), 'Opens tomorrow at 9 am')
  assert.match(at('2026-12-31T12:00:00'), /^Open now until/); assert.match(at('2027-02-15T12:00:00'), /^Holiday today/); assert.match(shut('2027-01-01T12:00:00'), /^Holiday today/); assert.match(shut('2026-12-31T21:00:00'), /^Holiday tomorrow/)
})
