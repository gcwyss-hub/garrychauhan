import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { config } from '../../src/config.js'
import { vancouverNow, nextDays, slotsFor, isOpenNow, hoursTable } from '../../src/lib/hours.js'

const H = config.dealer.hours
const at = (s) => new Date(s + '-07:00')

test('Vancouver clock uses a fixed -7 in summer and winter', () => {
  assert.deepEqual(vancouverNow(new Date('2026-12-30T07:59:00Z')), { y: 2026, m: 12, d: 30, h: 0, min: 59, dow: 3 })
  assert.deepEqual(vancouverNow(new Date('2026-07-01T06:30:00Z')), { y: 2026, m: 6, d: 30, h: 23, min: 30, dow: 2 })
  assert.deepEqual(vancouverNow(new Date('2027-01-01T06:59:59Z')), { y: 2026, m: 12, d: 31, h: 23, min: 59, dow: 4 })
})

test('slots: every 30 minutes, opening to one hour before closing', () => {
  const wed = slotsFor(3, H)
  assert.equal(wed.length, 21)
  assert.deepEqual(wed[0], { key: '09:00', h: 9, min: 0, label: '9 am' })
  assert.deepEqual(wed[11], { key: '14:30', h: 14, min: 30, label: '2:30 pm' })
  assert.equal(wed.at(-1).key, '19:00')
  assert.equal(slotsFor(5, H).at(-1).key, '17:00')
  assert.deepEqual([slotsFor(0, H)[0].key, slotsFor(0, H).at(-1).key], ['11:00', '16:00'])
  assert.equal(slotsFor(3, H).find((s) => s.h === 12).label, '12 pm')
  assert.deepEqual(slotsFor(3, {}), [])
  assert.deepEqual(slotsFor(3, { 3: null }), [])
  assert.equal(slotsFor(3, { 3: [9.5, 11] })[0].key, '09:30')
})

test('today: only slots at least 60 minutes away', () => {
  assert.equal(nextDays(1, H, at('2026-12-29T13:00:00'))[0].slots[0].key, '14:00')
  assert.equal(nextDays(1, H, at('2026-12-29T13:01:00'))[0].slots[0].key, '14:30')
  assert.equal(nextDays(1, H, at('2026-12-29T03:00:00'))[0].slots[0].key, '09:00')
})

test('just before the last slot, and too late for today', () => {
  const ok = nextDays(2, H, at('2026-12-29T18:00:00'))
  assert.deepEqual([ok[0].today, ok[0].slots.map((s) => s.key).join()], [true, '19:00'])
  const late = nextDays(2, H, at('2026-12-29T18:01:00'))
  assert.deepEqual([late[0].key, late[0].today, late[0].tomorrow, late[0].slots.length], ['2026-12-30', false, true, 21])
  assert.equal(nextDays(1, H, at('2026-12-29T23:59:00'))[0].key, '2026-12-30')
})

test('Sunday hours', () => {
  const [sun, mon] = nextDays(2, H, at('2027-01-03T08:00:00'))
  assert.deepEqual([sun.label, sun.slots[0].label, sun.slots.at(-1).label], ['Sun', '11 am', '4 pm'])
  assert.equal(mon.label, 'Mon')
  assert.equal(nextDays(1, H, at('2027-01-03T15:01:00'))[0].label, 'Mon')
})

test('month and year change', () => {
  const days = nextDays(7, H, at('2026-12-29T10:00:00'))
  assert.deepEqual(days.map((d) => d.key), ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'])
  assert.deepEqual({ ...days[1], slots: 0 }, {
    key: '2026-12-30', y: 2026, m: 12, d: 30, dow: 3, label: 'Wed', num: 30, month: 'Dec', long: 'Wednesday, Dec 30', today: false, tomorrow: true, slots: 0,
  })
  assert.deepEqual([days[3].month, days[3].num, days[3].label], ['Jan', 1, 'Fri'])
  assert.equal(nextDays(2, H, at('2028-02-28T21:00:00'))[0].key, '2028-02-29')
})

test('closed weekdays are skipped and never loop forever', () => {
  assert.deepEqual(nextDays(3, { 2: [9, 17] }, at('2026-12-30T10:00:00')).map((d) => d.key), ['2027-01-05', '2027-01-12', '2027-01-19'])
  assert.deepEqual(nextDays(5, {}, at('2026-12-30T10:00:00')), [])
})

test('open now', () => {
  const t = (s) => isOpenNow(H, at(s))
  assert.deepEqual(t('2026-12-29T09:00:00'), { open: true, text: 'Open now until 8 pm' })
  assert.deepEqual(t('2026-12-29T19:59:00'), { open: true, text: 'Open now until 8 pm' })
  assert.deepEqual(t('2026-12-29T20:00:00'), { open: false, text: 'Opens tomorrow at 9 am' })
  assert.deepEqual(t('2026-12-29T08:59:00'), { open: false, text: 'Opens today at 9 am' })
  assert.deepEqual(t('2027-01-02T18:00:00'), { open: false, text: 'Opens tomorrow at 11 am' })
  assert.deepEqual(t('2027-01-03T12:00:00'), { open: true, text: 'Open now until 5 pm' })
  assert.deepEqual(isOpenNow({ 2: [9, 17] }, at('2026-12-30T10:00:00')), { open: false, text: 'Opens Tuesday at 9 am' })
  assert.deepEqual(isOpenNow({}, at('2026-12-30T10:00:00')), { open: false, text: 'Closed' })
  assert.deepEqual(isOpenNow(H, vancouverNow(at('2026-12-29T09:00:00'))).open, true)
})

test('hours table', () => {
  assert.deepEqual(hoursTable(H), [
    { days: 'Mon to Thu', text: '9 am to 8 pm' },
    { days: 'Fri and Sat', text: '9 am to 6 pm' },
    { days: 'Sun', text: '11 am to 5 pm' },
  ])
  assert.deepEqual(hoursTable({ ...H, 0: null }).at(-1), { days: 'Sun', text: 'Closed' })
})

test('a visitor anywhere in the world sees the same Vancouver times', async () => {
  const lib = new URL('../../src/lib/hours.js', import.meta.url).href
  const cfg = new URL('../../src/config.js', import.meta.url).href
  const code = `import {nextDays,isOpenNow,vancouverNow} from ${JSON.stringify(lib)};import {config} from ${JSON.stringify(cfg)};
    const H=config.dealer.hours;const out=[];
    for(const s of ['2026-12-29T18:01:00-07:00','2026-12-31T23:30:00-07:00','2027-03-14T02:30:00-07:00','2026-11-01T01:30:00-07:00','2026-12-29T06:00:00-07:00'])
      out.push(vancouverNow(new Date(s)),isOpenNow(H,new Date(s)),nextDays(9,H,new Date(s)));
    console.log(JSON.stringify({out,local:new Date(2026,11,29).getTimezoneOffset()}))`
  const run = async (TZ) => {
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TZ }, cwd: fileURLToPath(new URL('.', import.meta.url)) })
    return JSON.parse(stdout)
  }
  const zones = await Promise.all(['UTC', 'Asia/Kolkata', 'America/Toronto', 'America/Vancouver', 'Pacific/Kiritimati'].map(run))
  assert.equal(zones[1].local, -330) // proves the zone was really set
  for (const z of zones) assert.deepEqual(z.out, zones[0].out)
})
