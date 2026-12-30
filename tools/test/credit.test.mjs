import test from 'node:test'
import assert from 'node:assert/strict'
import { problems, sections, missing, money, months, longText, goodSin, sinText, birthday, postalText, phoneText, fileName } from '../../src/lib/credit.js'
import { makePdf, clean, writable, wrap } from '../../src/lib/pdf.js'
import { SIGN_TEXT } from '../../src/lib/consent.js'
import { creditText } from '../../src/lib/messages.js'
// made-up person. 046 454 286 is the well-known test SIN, it belongs to nobody.
export const GOOD = { fullname: 'Test Person', bday: '9', bmonth: '4', byear: '1995', cell: '(604) 555-0100', email: 'test@example.com', sin: '046 454 286', street: '1 Test St', city: 'Surrey', province: 'BC', postal: 'v3t1a1', home: 'rent', homepay: '1,500', homeyears: '4', homemonths: '', employer: 'Test Co', jobtitle: 'Driver', jobyears: '3', jobmonths: '2', income: '5200', vehicle: '', down: '', sign: { initials: 'TP' }, signday: 'x', today: 'x' }
const ids = a => problems({ ...GOOD, ...a }).map(p => p[0])
test('a full app has nothing to fix, an empty one points at every needed box', () => {
  assert.deepEqual(problems(GOOD), [])
  assert.deepEqual(problems({}).map(p => p[0]), ['fullname', 'bday', 'cell', 'email', 'street', 'city', 'postal', 'home', 'homepay', 'homeyears', 'employer', 'jobtitle', 'jobyears', 'income', 'sign'])
})
test('the SIN can be left out, but a wrong one is caught', () => {
  assert.deepEqual(ids({ sin: '' }), []); assert.deepEqual(ids({ sin: '046454287' }), ['sin']); assert.deepEqual(ids({ sin: '04645428' }), ['sin'])
  assert.ok(goodSin('046-454-286')); assert.equal(sinText('0464542861'), '046 454 286'); assert.equal(sinText('0464'), '046 4')
  assert.match(sections({ ...GOOD, sin: '' })[0].rows.at(-1)[1], /Left empty/)
})
test('under three years asks for the place before', () => {
  assert.deepEqual(ids({ homeyears: '2', homemonths: '11' }), ['homebefore']); assert.deepEqual(ids({ homeyears: '2', homemonths: '12' }), []); assert.deepEqual(ids({ jobyears: '0', jobmonths: '6' }), ['jobbefore'])
  assert.deepEqual(ids({ jobyears: '1', jobmonths: '', jobbefore: 'none' }), [])
  const has = (a, label) => sections({ ...GOOD, ...a }).flatMap(s => s.rows).some(r => r[0] === label)
  assert.ok(has({ homeyears: '1', homebefore: 'x' }, 'Before that') && !has({}, 'Before that') && !has({ homebefore: 'typed, then changed the years' }, 'Before that'))
})
test('numbers and dates', () => {
  assert.equal(money('$1,500.50'), 1500.5); assert.equal(money('2k'), 2000); assert.equal(money('0'), 0); assert.equal(money('lots'), null); assert.equal(money(''), null); assert.equal(money('-5'), null)
  assert.equal(months('1.5', ''), 18); assert.equal(months('', ''), null); assert.equal(months('x', ''), null); assert.equal(longText(38), '3 years, 2 months'); assert.equal(longText(12), '1 year'); assert.equal(longText(0), 'Less than a month')
  const now = new Date(2026, 11, 29)
  assert.ok(birthday('29', '2', '2000', now)); assert.equal(birthday('30', '2', '2000', now), null); assert.equal(birthday('1', '1', '2026', now), null); assert.equal(birthday('9', '4', '95', now), null); assert.equal(birthday('30', '12', '2007', now), null); assert.ok(birthday('29', '12', '2007', now))
  assert.equal(postalText('v5x4v2'), 'V5X 4V2'); assert.equal(phoneText('+1 604 555 0100'), '604-555-0100')
})
test('what is still missing', () => {
  assert.deepEqual(missing(0, []), ["your driver's licence", 'your last 3 pay stubs']); assert.deepEqual(missing(1, [{}, {}]), ['1 more pay stub']); assert.deepEqual(missing(2, [{ pdf: true }]), []); assert.deepEqual(missing(1, [{}, {}, {}]), [])
  for (const own of ['Self-employed', 'self employed', 'Selfemployed', 'myself']) assert.deepEqual(missing(1, [], own), ['your last tax papers and bank statements'], own)
  for (const job of ['Selfridges', 'Public Self Storage']) assert.deepEqual(missing(1, [], job), ['your last 3 pay stubs'], job)
})
test('names: accents stay, other letters are asked for in English', () => {
  assert.ok(writable('José Núñez') && writable('Nguyễn Đức') && writable('Zoë 🚗')); assert.ok(!writable('गैरी') && !writable('ਗੈਰੀ')); assert.deepEqual(ids({ fullname: 'गैरी' }), ['fullname'])
  assert.equal(clean('Nguyễn Đức'), 'Nguyên Ðuc'.replace('Ð', 'D').replace('ê', 'e')); assert.equal(fileName('Credit app', 'A/B: "C" O\'Neil'), "Credit app - AB C O'Neil.pdf")
})
test('the signature: real letters, from today, one thing to fix at a time', () => {
  for (const initials of ['👍', '.', '7', 'ਗਚ']) assert.deepEqual(ids({ sign: { initials } }), ['sign'], initials)
  for (const initials of ['J. P. T.', 'É', 'gc']) assert.deepEqual(ids({ sign: { initials } }), [], initials)
  assert.deepEqual(ids({ sign: { initials: '👍' }, signday: 'yesterday' }), ['sign']); assert.match(problems({ ...GOOD, signday: 'yesterday' })[0][1], /another day/)
  for (const fullname of ['👍', '.', '12']) assert.deepEqual(ids({ fullname }), ['fullname'], fullname)
  assert.deepEqual(ids({ street: '🏠' }), ['street']); assert.deepEqual(ids({ jobyears: '1', jobbefore: '-' }), [])
})
test('the PDF is put together right, also when it is long', () => {
  const jpeg = Uint8Array.from([255, 216, 255, 217]), b = makePdf({ title: 'Credit app (test) \\', note: 'x', sections: sections({ ...GOOD, homeyears: '1', homebefore: 'long '.repeat(900) }), sign: { title: 'Permission', text: SIGN_TEXT, name: 'Test Person', day: 'December 29, 2026', strokes: [[[10, 10], [60, 40], [90, 12]], [[5, 5]]], w: 300, h: 190 }, photos: [{ label: "Driver's licence", jpeg, w: 100, h: 60 }], foot: 'foot' })
  const s = Buffer.from(b).toString('latin1'), xref = +s.match(/startxref\n(\d+)/)[1]; assert.ok(s.startsWith('%PDF-1.4') && s.endsWith('%%EOF\n')); assert.equal(s.slice(xref, xref + 4), 'xref')
  const rows = s.slice(xref).match(/^\d{10} 00000 n $/gm); rows.forEach((r, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, +r.slice(0, 10)), `object ${i + 1}`))
  for (const m of s.matchAll(/\/Length (\d+) >>\nstream\n/g)) assert.equal(s.slice(m.index + m[0].length + +m[1], m.index + m[0].length + +m[1] + 10), '\nendstream')
  assert.ok(+s.match(/\/Count (\d+)/)[1] >= 3); assert.ok(s.includes('046 454 286')); assert.ok(s.includes('Credit app \\(test\\) \\\\'))
  assert.ok(wrap('a'.repeat(300) + '@example.com', 11, 200).every(l => l.length < 60))
})
test('the chat link never carries the answers', () => { assert.equal(creditText({ name: 'Test Person' }), "Hi Garry, this is Test Person. I filled in your credit app. I'll send the file here next.") })
