import { $, $$, root, common, oweSliders, el, say, wrong, openChat, after } from './common.js'
import { config } from './config.js'
import { BLANKS, FIRST, words, needSentence, firstIdea } from './lib/match.js'
import { SITUATIONS, bringList, knowList, situationSentence } from './lib/bring.js'
import { findText, situationText, techText, questionText } from './lib/messages.js'

common()
const name = () => $('#yourname')?.value.trim() || ''
const send = (form, build) => { $(form).addEventListener('input', () => say('#sendstatus', '')); $(form).addEventListener('submit', e => {
  e.preventDefault()
  const via = e.submitter?.dataset.via || 'whatsapp', text = build()
  if (!text) return
  openChat(via, text); say('#sendstatus', after(via))
}) }
// a row of buttons where each one is on or off
const toggles = (box, list, onChange, many = true) => {
  const on = new Set()
  box.append(...list.map(({ id, label }) => el('button', { type: 'button', textContent: label, onclick(e) {
    const b = e.currentTarget
    if (on.has(id)) on.delete(id); else { if (!many) { on.clear(); [...box.children].forEach(x => x.setAttribute('aria-pressed', 'false')) } on.add(id) }
    b.setAttribute('aria-pressed', String(on.has(id))); onChange([...on])
  } })))
  ;[...box.children].forEach(b => b.setAttribute('aria-pressed', 'false'))
  return on
}

const pages = {
  find() {
    const a = { ...FIRST }
    const draw = () => $('#idea').replaceChildren(...firstIdea(a).map(t => el('p', { textContent: t })))
    // The yellow words can wrap onto two lines, so each line gets its own invisible menu on top of it.
    const line = $('#madlib'), picks = $$('[data-blank]').map(slot => {
      const key = slot.dataset.blank, shown = el('span', { className: 'blank', textContent: words(key, a[key]) }), menus = []
      shown.setAttribute('aria-hidden', 'true'); slot.className = 'pick'; slot.replaceChildren(shown)
      const add = () => {
        const pick = el('select', { autocomplete: 'off' }, ...BLANKS[key].map(([id, label]) => el('option', { value: id, textContent: label.replace(/,$/, ''), selected: id === a[key] })))
        if (menus.length) { pick.tabIndex = -1; pick.setAttribute('aria-hidden', 'true') } else pick.setAttribute('aria-label', slot.dataset.name)
        pick.addEventListener('change', () => { a[key] = pick.value; menus.forEach(m => { m.value = pick.value }); shown.textContent = words(key, pick.value); draw(); place(); say('#sendstatus', '') })
        menus.push(pick); slot.append(pick)
      }
      add(); return { shown, menus, add }
    })
    function place() {
      const o = line.getBoundingClientRect()
      picks.forEach(({ shown, menus, add }) => {
        const rows = [...shown.getClientRects()].filter(r => r.width > 1)
        while (menus.length < rows.length) add()
        menus.forEach((m, i) => { const r = rows[i]; m.style.cssText = r ? `left:${r.left - o.left}px;top:${r.top - o.top}px;width:${r.width}px;height:${r.height}px` : 'left:0;top:0;width:0;height:0;pointer-events:none' })
      })
    }
    new ResizeObserver(place).observe(line); document.fonts?.ready.then(place)
    draw()
    send('#findform', () => findText({ name: name(), need: needSentence(a), note: $('#findnote').value }))
  },

  buying() {
    const LIST = ['Tires: even wear, same brand on both sides', 'Brake rotors: no deep grooves, no shaking when I brake', 'Cold start: no ticking, no smoke', 'Every warning light goes off after it starts', 'Heat, AC, windows, screen and all the lights work', 'No wet carpet, no strong smell', 'Paint and gaps look the same on both sides', 'Carfax read, claims explained', 'Inspection done by a mechanic', 'Two keys', 'One full price on paper, with tax and fees', 'Every promise in writing']
    const KEY = 'car-list', box = $('#ticks')
    let done = []
    try { done = JSON.parse(localStorage.getItem(KEY)) || [] } catch {}
    const keep = () => { say('#liststatus', ''); try { localStorage.setItem(KEY, JSON.stringify([...box.querySelectorAll('input')].map(i => +i.checked))) } catch {} }
    box.append(...LIST.map((t, i) => el('label', {}, el('input', { type: 'checkbox', checked: !!done[i], onchange: keep }), el('span', { textContent: t }))))
    $('#clearlist').addEventListener('click', () => { box.querySelectorAll('input').forEach(i => { i.checked = false }); keep(); say('#liststatus', 'Cleared.') })
    $('#sharelist').addEventListener('click', async () => {
      const text = `Check this before you buy a car:\n${LIST.map(t => `- ${t}`).join('\n')}\n\nFrom Garry: ${config.siteUrl}buying/`
      try {
        if (navigator.share) { await navigator.share({ text }); return }
        await navigator.clipboard.writeText(text); say('#liststatus', 'Copied. Paste it in any chat.')
      } catch (e) { if (e.name !== 'AbortError') say('#liststatus', "Sharing didn't work here. Take a screenshot instead.", true) }
    })
  },

  'first-car'() {
    const draw = ids => {
      const li = t => el('li', { textContent: t }), know = knowList(ids)
      $('#bringlist').replaceChildren(...bringList(ids).map(li)); $('#knowlist').replaceChildren(...know.map(li)); $('#knowbox').hidden = !know.length
      $('#listsay').textContent = ids.length ? `${bringList(ids).length} things to bring${know.length ? `, ${know.length} good to know` : ''}.` : ''
      say('#sendstatus', '')
    }
    const on = toggles($('#situations'), SITUATIONS, draw)
    draw([])
    send('#bringform', () => situationText({ name: name(), situation: situationSentence([...on]) }))
  },

  'trade-in'() {
    oweSliders()
    const Q = [
      ['Wash it and vacuum it', 1, 'It costs almost nothing, and people pay more for a car that looks cared for.'],
      ['Fix the big engine problem', 0, "Get the appraisal first. You may not get that repair money back. Just tell me about it."],
      ['Find the second key', 1, 'A new key costs money, so a missing one can bring the number down.'],
      ['Buy new tires for it', 0, 'Show me the ones you have first. New tires rarely pay for themselves on a trade-in.'],
      ['Empty the trunk and the glovebox', 1, 'It looks better, and you keep your garage remote.'],
      ['Clear the warning light so nobody sees it', 0, "It comes back, and we check the car anyway. Tell me and we'll look at it together."],
      ['Print your service records', 1, 'They show the car was looked after. A photo of them works too.'],
      ['Stop paying the old loan', 0, 'Keep paying until the lender says it is paid off. One missed payment can hurt your credit.'],
    ]
    let i = 0, right = 0
    const show = () => {
      const end = i >= Q.length
      $('#qcount').textContent = end ? '' : `${i + 1} of ${Q.length}`
      $('#qask').textContent = end ? `${right} of ${Q.length}. ${right === Q.length ? "You're ready. Bring it in." : right > 5 ? 'Pretty good. Now you know the rest.' : 'Good thing you did this first.'}` : Q[i][0]
      $('#qbuttons').hidden = end; $('#qanswer').replaceChildren(); $('#qnext').hidden = !end; $('#qnext').textContent = 'Start again'
      if (!end) $('#qnext').hidden = true
    }
    $('#qbuttons').addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return
      const ok = +b.dataset.a === Q[i][1]; right += ok
      $('#qanswer').replaceChildren(el('b', { textContent: ok ? 'Yes. ' : Q[i][1] ? 'Do this one. ' : 'Skip this one. ' }), Q[i][2])
      $('#qbuttons').hidden = true; $('#qnext').hidden = false; $('#qnext').textContent = i === Q.length - 1 ? 'See my score' : 'Next'; $('#qnext').focus({ preventScroll: true })
    })
    $('#qnext').addEventListener('click', () => { if (i >= Q.length) { i = 0; right = 0 } else i++; show(); $('#qask').focus({ preventScroll: true }) })
    show()
  },

  work() {
    import('./rub.js').then(m => m.rub()).catch(e => { console.warn(e); $('#rubshow').hidden = $('#rubpause').hidden = true })
    const KINDS = [{ id: 'I need a website.', label: 'A website' }, { id: 'I need a video edit.', label: 'A video edit' }, { id: 'I want something in 3D.', label: 'Something in 3D' }, { id: "I have a random idea.", label: 'A random idea' }]
    const on = toggles($('#kinds'), KINDS, () => say('#sendstatus', ''), false)
    send('#workform', () => {
      const own = $('#idea2').value.trim(), note = [...on, own.charAt(0).toUpperCase() + own.slice(1)].filter(Boolean).join(' ')
      if (!note) { wrong('#sendstatus', 'Pick one, or type a few words first.', $('#idea2')); return '' }
      return techText({ name: name(), note })
    })
  },

  questions() {
    const box = $('#search'), all = $$('.qlist details'), groups = $$('.qgroup')
    // the same clean-up for the question and the answers, so trade-in, tradein and Trade-ins are one word. Letters of every script stay.
    const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\blicens/g, 'licenc').replace(/\btyre/g, 'tire').replace(/\bco[- ]?sign(ers?|ing)?\b/g, 'cosign').replace(/\btrade[- ]?ins?\b/g, 'trade').replace(/-/g, ' ').replace(/[^\p{L}\p{N}\p{M} ]+/gu, '')
    const texts = all.map(d => ` ${[...d.children].map(x => plain(x.textContent)).join(' ')}`)
    const SMALL = new Set('a am an and are be can car do does for from have how i if im in is it its me my of on or should the to we what when will with you your'.split(' '))
    box.addEventListener('input', () => {
      const words = plain(box.value).split(' ').filter(w => w.length > 1 && !SMALL.has(w)).map(w => w.replace(/(ing|es|s)$/, m => w.length - m.length > 2 ? '' : m))
      // every word, from the start of a word. If no answer has them all, the ones with the most, when that is at least half.
      const got = texts.map(t => words.filter(w => t.includes(' ' + w)).length), best = Math.max(...got), need = best >= words.length / 2 ? best : words.length || 0
      let n = 0
      all.forEach((d, i) => { const hit = got[i] >= need; d.hidden = !hit; n += hit; if (!words.length || d.dataset.auto) { d.open = false; delete d.dataset.auto } })
      groups.forEach(g => { g.hidden = !g.querySelector('details:not([hidden])') })
      if (words.length && n && n < 3) all.filter(d => !d.hidden && !d.open).forEach(d => { d.open = true; d.dataset.auto = 1 })
      say('#found', !words.length ? '' : !n ? "I haven't answered that one yet. Send it to me below." : need < words.length ? (n === 1 ? 'This one comes closest.' : `These ${n} come closest.`) : `${n} ${n === 1 ? 'answer' : 'answers'}`)
      const own = $('#own'); if (words.length && !n && (!own.value || own.dataset.auto)) { own.value = box.value; own.dataset.auto = 1 } else if (own.dataset.auto) { own.value = ''; delete own.dataset.auto }
    })
    $('#own').addEventListener('input', e => { delete e.target.dataset.auto })
    box.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); box.blur() } })
    send('#qform', () => {
      const question = $('#own').value.trim()
      if (!question) { wrong('#sendstatus', 'Type your question first.', $('#own')); return '' }
      return questionText({ name: name(), question })
    })
  },

  park() { import('./park.js').then(m => m.park()).catch(e => { console.warn(e); root.classList.add('no3d'); $('#phow').textContent = "The lot didn't load. Check your connection and load the page again."; $('#pgo').hidden = true; $('#dock').classList.remove('up') }) },
  play() { import('./play.js').then(m => m.play()).catch(e => { console.warn(e); root.classList.add('no3d'); $('#toyhint').textContent = "The Jeep didn't load. Check your connection and load the page again."; $('#controls').hidden = true }) },
}
pages[document.body.dataset.page]?.()
