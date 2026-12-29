// "Leave a light": every note Garry has read and added is a small light on the lot at night.
import { $, el, say, openChat, after, root } from './common.js'
import { readNotes, countLine, lightText, MAX } from './lib/lights.js'

export function setupLights(changed) {
  const box = $('#hits'), quote = $('#lightnote'), sheet = $('#sheet'), hits = []
  let notes = [], pick = -1, asked = false
  const mine = () => { try { return readNotes([JSON.parse(localStorage.mylight || 'null')])[0] || null } catch { return null } }
  const all = () => { const m = mine(), list = m && !notes.some(n => n.note === m.note) ? [...notes, { ...m, mine: true }] : notes; return list.slice(-MAX) }
  // two lights can be close together: a tap goes to the nearest one, a key press to the one in focus
  const near = (e, i) => { if (!e.clientX && !e.clientY) return i; let best = i, d = 1e9; hits.forEach((h, k) => { if (h.hidden) return; const r = h.getBoundingClientRect(), q = Math.hypot(r.x + r.width / 2 - e.clientX, r.y + r.height / 2 - e.clientY); if (q < d) { d = q; best = k } }); return best }
  function show(i) {
    const list = all(), n = list[i]; pick = n ? i : -1
    quote.replaceChildren(...(n ? [el('p', { textContent: n.note }), el('cite', { textContent: n.mine ? 'You. Only you can see this one for now.' : n.name || 'Someone' })] : []))
    hits.forEach((h, k) => h.setAttribute('aria-pressed', String(k === pick))); changed()
  }
  function draw() {
    const list = all(); hits.length = 0
    box.replaceChildren(...list.map((n, i) => { const b = el('button', { type: 'button', onclick: e => { const k = near(e, i); show(k === pick ? -1 : k) } }); b.setAttribute('aria-label', n.mine ? 'Your light' : `Light from ${n.name || 'someone'}`); hits.push(b); return b }))
    $('#notes').replaceChildren(...list.map(n => el('li', {}, el('p', { textContent: n.note }), el('cite', { textContent: n.mine ? 'You' : n.name }))))
    $('#lightline').textContent = !notes.length && list.length ? "One light so far, and it's yours." : countLine(list.length, !root.classList.contains('no3d'))
    show(-1)
  }
  draw()
  $('#leave').addEventListener('click', () => { say('#lightstatus', ''); sheet.showModal ? sheet.showModal() : sheet.setAttribute('open', ''); root.classList.add('menuopen') })
  const close = () => (sheet.close ? sheet.close() : sheet.removeAttribute('open'))
  $('#sheetclose').addEventListener('click', close); sheet.addEventListener('close', () => root.classList.remove('menuopen'))
  $('#lightform').addEventListener('submit', e => {
    e.preventDefault()
    const via = e.submitter?.dataset.via || 'whatsapp', [n] = readNotes([{ note: $('#lnote').value, name: $('#lname').value }])
    if (!n) { say('#lightstatus', 'Write a few words first.', true); $('#lnote').focus(); return }
    try { localStorage.mylight = JSON.stringify(n) } catch {}
    openChat(via, lightText(n)); draw(); show(all().length - 1); say('#lightstatus', `${after(via)} Your light is on, but only you can see it. I read it first. If I add it, everyone can.`)
  })
  return {
    draw, count: () => all().length, pick: () => pick,
    // the list is only fetched when the lot is near
    load() { if (asked) return; asked = true; fetch(`${import.meta.env.BASE_URL}notes.json`, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : [])).then(j => { notes = readNotes(j); draw() }).catch(() => {}) },
    // runs with every picture the 3D draws, so the tap spots stay on the lights while the camera moves
    place(scene, dy) { hits.forEach((h, i) => { const p = scene.bulb(i), at = `translate(${p.x.toFixed(0)}px,${(p.y - dy).toFixed(0)}px)`; if (h.at !== at) h.style.transform = h.at = at; if (h.hidden === p.on) h.hidden = !p.on }) },
  }
}
