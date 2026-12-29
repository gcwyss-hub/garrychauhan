// Adds a note Garry has read and approved. node tools/add-light.mjs "First name" "The note"     node tools/add-light.mjs --remove 3
import { readFileSync, writeFileSync } from 'node:fs'
import { readNotes, MAX, LONGEST } from '../src/lib/lights.js'
const f = new URL('../public/notes.json', import.meta.url), list = JSON.parse(readFileSync(f)), [a, b] = process.argv.slice(2)
if (a === '--remove') list.splice(b - 1, 1)
else if (a != null && b) { const [n] = readNotes([{ name: a, note: b }]); if (!n || b.trim().length > LONGEST) { console.log(`A note needs 1 to ${LONGEST} letters.`); process.exit(1) } list.push(n) }
if (a != null) writeFileSync(f, '[\n' + list.map(n => '  ' + JSON.stringify(n)).join(',\n') + '\n]\n')
list.forEach((n, i) => console.log(`${i + 1}. ${n.name}: ${n.note}`)); console.log(`${list.length} lights (the newest ${MAX} show). Publish the site to put them live.`)
