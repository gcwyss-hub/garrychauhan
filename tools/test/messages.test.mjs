import test from 'node:test'
import assert from 'node:assert/strict'
import { bookingText, questionText, appraisalText, techText, whatsappLink, smsLink } from '../../src/lib/messages.js'

test('booking', () => {
  assert.equal(
    bookingText({ name: ' Priya ', reason: 'Test drive', dayLabel: 'Wednesday, Dec 30', timeLabel: '2:30 pm', note: 'my brother is coming too' }),
    "Hi Garry, this is Priya. Could I come see you on Wednesday, Dec 30 at 2:30 pm? I'd like to do a test drive. My brother is coming too.",
  )
  assert.equal(bookingText({ dayLabel: 'Tomorrow', timeLabel: '9 am' }), 'Hi Garry! Could I come see you tomorrow at 9 am?')
  assert.equal(bookingText({ name: 'Sam', reason: 'Trade-in' }), "Hi Garry, this is Sam. Could I come see you? I'd like to get my car appraised.")
  assert.match(bookingText({ reason: 'Credit' }), /It's about credit\.$/)
  assert.match(bookingText({ reason: 'GAP insurance' }), /It's about GAP insurance\.$/)
  assert.match(bookingText({ reason: 'See a car' }), /I'd like to see a car\.$/)
  assert.match(bookingText({ reason: 'Just looking' }), /I'm just looking for now\.$/)
  assert.equal(bookingText(), 'Hi Garry! Could I come see you?')
})

test('question', () => {
  assert.equal(questionText({ name: 'Amit', question: 'can I get a car on a work permit?' }), 'Hi Garry, this is Amit. Can I get a car on a work permit?')
  assert.equal(questionText({ question: '  ' }), 'Hi Garry! I have a question about buying a car.')
  assert.equal(questionText({ name: 'A', question: 'one\r\n\r\n\r\n\r\ntwo' }), 'Hi Garry, this is A.\n\nOne\n\ntwo')
})

test('appraisal says the truth about photos', () => {
  assert.equal(
    appraisalText({ name: 'Lee', car: 'my 2018 Honda Civic.', km: '85000', notes: 'small dent on the door', photoCount: 6, photosAttached: true }),
    "Hi Garry, this is Lee. Could you tell me what my 2018 Honda Civic is worth? It has 85,000 km on it. Small dent on the door. I've attached 6 photos.",
  )
  assert.match(appraisalText({ photoCount: 1, photosAttached: true }), /I've attached a photo\.$/)
  assert.match(appraisalText({ photoCount: 3 }), /I took 3 photos, I'll send them here next\.$/)
  assert.equal(appraisalText({}), 'Hi Garry! Could you tell me what my car is worth? I can send photos too.')
  for (const [km, want] of [[85000, '85,000 km'], ['85,000 km', '85,000 km'], ['85k', '85,000 km'], ['120 000', '120,000 km'], ['62.5k', '62,500 km'], ['about 90000', 'about 90000 km'], ['50000 miles', '50000 miles'], ['not sure', 'not sure'], ['950', '950 km']]) {
    assert.ok(appraisalText({ km }).includes(`It has ${want} on it.`), `${km} -> ${appraisalText({ km })}`)
  }
  assert.ok(!appraisalText({ km: '' }).includes('It has'))
})

test('tech', () => {
  assert.equal(techText({ name: 'Nav', note: 'I need a site for my salon' }), "Hi Garry, this is Nav. It's about the websites and video edits you do. I need a site for my salon.")
  assert.equal(techText({}), "Hi Garry! I'd like to talk about a website or a video edit.")
})

test('no undefined, no markdown, no leftovers whatever is missing', () => {
  for (const f of [bookingText, questionText, appraisalText, techText]) {
    for (const v of [undefined, {}, { name: null, note: null, question: null, car: null, km: null, notes: null, reason: null, dayLabel: null, timeLabel: null }]) {
      const s = f(v)
      assert.equal(s, s.trim())
      assert.doesNotMatch(s, /undefined|null|NaN|\*|_|#| {2}|\.\./)
    }
  }
})

const samples = [
  'Tom & Jerry #1 + 50% = "ok"? <b>\'x\'</b>\nsecond line',
  'नमस्ते गैरी, क्या मैं कल आ सकता हूँ? ज़रूर।',
  'See you 👍🏽👨‍👩‍👧 soon',
  'a'.repeat(1000) + ' é ' + 'क'.repeat(600),
]

test('WhatsApp link carries every character', () => {
  for (const s of samples) {
    const link = whatsappLink('12368634207', s)
    const u = new URL(link)
    assert.equal(u.origin + u.pathname, 'https://wa.me/12368634207')
    assert.equal(u.searchParams.get('text'), s)
    assert.equal(u.hash, '')
    assert.match(link, /^[\x21-\x7e]+$/)
    assert.doesNotMatch(link, /['"<>\s]/)
  }
  assert.equal(whatsappLink('+1 (236) 863-4207', ''), 'https://wa.me/12368634207')
})

test('SMS link: & on Apple, ? on Android', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 390.0'
  const ipad = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15'
  const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36'
  for (const s of samples) {
    for (const [ua, sep] of [[iphone, '&'], [ipad, '&'], [android, '?'], ['', '?']]) {
      const link = smsLink('+12368634207', s, ua)
      const head = `sms:+12368634207${sep}body=`
      assert.ok(link.startsWith(head), link.slice(0, 40))
      assert.equal(decodeURIComponent(link.slice(head.length)), s)
      assert.doesNotMatch(link.slice(head.length), /[&?#+\s]/)
    }
  }
  assert.equal(smsLink('+12368634207', '', iphone), 'sms:+12368634207')
  assert.ok(smsLink('+12368634207', 'hi').startsWith('sms:+12368634207')) // no ua given, no crash
})

test('text cut in the middle of an emoji does not break the link', () => {
  const cut = 'ok 👍'.slice(0, 4)
  assert.equal(new URL(whatsappLink('1', cut)).searchParams.get('text'), 'ok ')
  assert.equal(questionText({ question: cut }), 'Hi Garry! Ok')
})
