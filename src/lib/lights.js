// The notes people leave. Only the ones Garry has read and added are in notes.json.
export const MAX = 28, LONGEST = 140
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)
export function readNotes(list) {
  return (Array.isArray(list) ? list : []).map(n => ({ name: clean(n?.name, 24), note: clean(n?.note, LONGEST) })).filter(n => n.note).slice(-MAX)
}
export function countLine(n, tap = true) { return n === 0 ? 'No lights yet. Be the first.' : n === 1 ? `One light so far.${tap ? ' Tap it.' : ''}` : `${n} lights so far.${tap ? ' Tap one.' : ''}` }
export function lightText({ name, note } = {}) {
  const n = clean(name, 24), t = clean(note, LONGEST)
  return `Hi Garry${n ? `, this is ${n}` : ''}. I left a light on your site: "${t}"`
}
