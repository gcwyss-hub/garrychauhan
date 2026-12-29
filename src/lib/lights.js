// The notes people leave. Only the ones Garry has read and added are in notes.json.
export const MAX = 28, LONGEST = 140
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)
export function readNotes(list, most = MAX) {
  return (Array.isArray(list) ? list : []).map(n => ({ name: clean(n?.name, 24), note: clean(n?.note, LONGEST) })).filter(n => n.note).slice(-most)
}
// Garry may fix a typo before a note goes in, and it is still the same note
const bare = s => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '')
function apart(a, b) { let row = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])); row = next } return row[b.length] }
export function sameNote(a, b) {
  const x = bare(a.note), y = bare(b.note); if (x === y) return true
  return bare(a.name) === bare(b.name) && apart(x, y) <= Math.max(2, Math.min(x.length, y.length) * 0.2) && Math.min(x.length, y.length) > 4
}
export function countLine(n, tap = true) { return n === 0 ? 'No lights yet. Be the first.' : n === 1 ? `One light so far.${tap ? ' Tap it.' : ''}` : `${n} lights so far.${tap ? ' Tap one.' : ''}` }
export function lightText({ name, note } = {}) {
  const n = clean(name, 24), t = clean(note, LONGEST)
  return `Hi Garry${n ? `, this is ${n}` : ''}. I left a light on your site: "${t}"`
}
