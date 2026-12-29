// "Leave a light": every note Garry has read and added is a small light on the lot at night.
import { $, el, say, wrong, openChat, after, root } from './common.js'
import { readNotes, sameNote, countLine, lightText, MAX } from './lib/lights.js'

export function setupLights(changed) {
  const box = $('#hits'), quote = $('#lightnote'), sheet = $('#sheet'), hits = []
  let notes = [], pick = -1, asked = false, own = [], sent = false
  // the visitor's own lights that Garry hasn't added yet. A browser that keeps nothing still shows them until the page is closed.
  const kept = () => { try { const v = JSON.parse(localStorage.mylight || '[]'), l = readNotes(Array.isArray(v) ? v : [v]); return l.length ? l : own } catch { return own } }
  const mine = () => kept().filter(m => !notes.some(n => sameNote(n, m))).map(m => ({ ...m, mine: true }))
  const all = () => [...notes, ...mine()].slice(-MAX)
  // two lights can be close together: a tap goes to the nearest one, a key press to the one in focus
  const near = (e, i) => { if (!e.clientX && !e.clientY) return i; let best = i, d = 1e9; hits.forEach((h, k) => { if (h.hidden) return; const r = h.getBoundingClientRect(), q = Math.hypot(r.x + r.width / 2 - e.clientX, r.y + r.height / 2 - e.clientY); if (q < d) { d = q; best = k } }); return best }
  function show(i) {
    const list = all(), n = list[i]; pick = n ? i : -1
    quote.replaceChildren(...(n ? [el('p', { textContent: n.note }), el('cite', { textContent: n.mine ? 'You. Only you can see this one for now.' : n.name || 'Someone' })] : []))
    hits.forEach((h, k) => h.setAttribute('aria-pressed', String(k === pick))); changed()
  }
  function draw() {
    const list = all(), total = notes.length + mine().length; hits.length = 0
    box.replaceChildren(...list.map((n, i) => { const b = el('button', { type: 'button', onclick: e => { const k = near(e, i); show(k === pick ? -1 : k) } }); b.setAttribute('aria-label', n.mine ? 'Your light' : `Light from ${n.name || 'someone'}`); hits.push(b); return b }))
    $('#notes').replaceChildren(...list.map(n => el('li', {}, el('p', { textContent: n.note }), el('cite', { textContent: n.mine ? 'You' : n.name }))))
    $('#lightline').textContent = !notes.length && total === 1 ? "One light so far, and it's yours." : countLine(total, !root.classList.contains('no3d'))
    show(-1)
  }
  draw()
  $('#leave').addEventListener('click', () => { say('#lightstatus', ''); if (sent) { sent = false; $('#lnote').value = '' } sheet.showModal ? sheet.showModal() : sheet.setAttribute('open', ''); root.classList.add('menuopen') })
  const close = () => (sheet.close ? sheet.close() : sheet.removeAttribute('open'))
  $('#sheetclose').addEventListener('click', close); sheet.addEventListener('close', () => root.classList.remove('menuopen'))
  $('#lightform').addEventListener('input', () => say('#lightstatus', ''))
  $('#lightform').addEventListener('submit', e => {
    e.preventDefault()
    const via = e.submitter?.dataset.via || 'whatsapp', [n] = readNotes([{ note: $('#lnote').value, name: $('#lname').value }])
    if (!n) { wrong('#lightstatus', 'Write a few words first.', $('#lnote')); return }
    own = [...kept().filter(o => !sameNote(o, n)), n].slice(-6); sent = true; try { localStorage.mylight = JSON.stringify(own) } catch {}
    openChat(via, lightText(n)); draw(); show(all().length - 1); say('#lightstatus', `${after(via)} Your light is on, but only you can see it. I read it first. If I add it, everyone can.`)
  })
  return {
    draw, count: () => all().length, pick: () => pick,
    // the list is only fetched when the lot is near
    load() { if (asked) return; asked = true; fetch(`${import.meta.env.BASE_URL}notes.json`, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : [])).then(j => { notes = readNotes(j, Infinity); draw() }).catch(() => {}) },
    // runs with every picture the 3D draws, so the tap spots stay on the lights while the camera moves
    place(scene, dy) { hits.forEach((h, i) => { const p = scene.bulb(i), at = `translate(${p.x.toFixed(0)}px,${(p.y - dy).toFixed(0)}px)`; if (h.at !== at) h.style.transform = h.at = at; if (h.hidden === p.on) h.hidden = !p.on }) },
  }
}
