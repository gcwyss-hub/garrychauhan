// The parts every page shares, filled in when the site is built. In a page: <!--#head {...}-->, <!--#top-->, <!--#foot-->, <!--#tiles-->, <!--#next a,b-->, <!--#faq-->, <!--#idea-->, <!--#bring-->, <!--#consent-->
import { createHash } from 'node:crypto'
import { PAGES, PARTS } from './src/lib/pages.js'
import { FAQ, GROUPS } from './src/lib/faq.js'
import { BLANKS, FIRST, words, firstIdea } from './src/lib/match.js'
import { bringList } from './src/lib/bring.js'
import { SIGN_TEXT } from './src/lib/consent.js'
const SITE = 'https://gcwyss-hub.github.io/garrychauhan/'
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

// strict: for the page with private answers. The browser itself then refuses to send anything to another website.
const START = "document.documentElement.className = 'js'; addEventListener('error', function (e) { if (e.target && e.target.tagName === 'SCRIPT') document.documentElement.className = 'js no3d' }, true)"
const RULES = `default-src 'none'; script-src 'self' 'sha256-${createHash('sha256').update(START).digest('base64')}'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; media-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'`
const head = ({ title, desc, path, theme = '#005399', strict }) => `<meta charset="utf-8">${strict ? `\n<meta http-equiv="Content-Security-Policy" content="${RULES}">\n<meta name="referrer" content="no-referrer">` : ''}
<title>${esc(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="${esc(desc)}">
<meta name="theme-color" content="${theme}">
<link rel="icon" href="/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Garry Chauhan">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${SITE}og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Garry Chauhan pointing at the camera under a deep blue sky, with a black Jeep behind">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" as="font" type="font/woff2" crossorigin href="/node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2">
<link rel="preload" as="font" type="font/woff2" crossorigin href="/node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2">
<script>${START}</script>`

const links = (r, here, all) => PAGES.filter(p => all || !p.extra).map(p => `<a href="${r}${p.id}/"${p.id === here ? ' aria-current="page"' : ''}>${p.menu}</a>`).join('')

const menu = (r, here) => `<dialog class="menu" id="menu" aria-label="All pages">
  <button type="button" class="link close" id="menuclose">Close</button>
  <nav aria-label="All pages"><a href="${r || '#top'}"${here ? '' : ' aria-current="page"'}>Home</a>${links(r, here, true)}<a href="${r}#book">Book a visit</a></nav>
</dialog>`

const top = (r, here) => `<a class="skip" href="#main">Skip to the page</a>
<header class="bar">
  <a class="mark" href="${r}">Garry Chauhan</a>
  <nav aria-label="Pages">${links(r, here)}</nav>
  <button type="button" class="link" data-menu aria-haspopup="dialog">Menu</button>
</header>`

const dock = r => `<nav class="dock up" id="dock" aria-label="Contact Garry">
  <button type="button" data-menu aria-haspopup="dialog">Menu</button>
  <a href="tel:+12368634207" data-tel-href>Call</a>
  <a href="https://wa.me/12368634207" target="_blank" rel="noopener">WhatsApp</a>
  <a class="on" href="${r}#book">Book</a>
</nav>`

const tile = (r, p) => `<a class="tile" href="${r}${p.id}/"><img loading="lazy" src="/img/${p.img}.webp" width="720" height="960" alt="" style="object-position:50% ${p.at}%"><span><b>${p.tile}</b><i>${p.line}</i></span></a>`
const tiles = r => `<div class="tiles">${PAGES.filter(p => !p.extra).map(p => tile(r, p)).join('')}<a class="tile" href="#book"><img loading="lazy" src="/img/tile-book.webp" width="720" height="960" alt=""><span><b>Come see me</b><i>Pick a day and a time.</i></span></a></div>`
const parts = r => PARTS.map((p, i) => `<a class="part" href="${r}${p.id}/" data-part="${i}"><b>${p.name}</b><i>${p.line}</i><span class="btn">${p.go}</span></a>`).join('')
const next = (r, ids) => `<section class="nextup" aria-label="More pages"><div class="tiles pair">${ids.split(',').map(id => tile(r, PAGES.find(p => p.id === id.trim()))).join('')}</div></section>`

const foot = r => `<footer>
  <p class="big"><a href="tel:+12368634207" data-tel>236-863-4207</a></p>
  <p class="links"><a href="https://wa.me/12368634207" target="_blank" rel="noopener">WhatsApp</a><a href="https://www.instagram.com/garrychauhann/" target="_blank" rel="noopener">Instagram</a><a href="${r}#book">Book a visit</a><a href="${r}credit/">Credit app</a></p>
  <p class="legal">I sell cars for <span data-dealerlegal>Marine Chrysler Dodge Jeep Ltd., Dealer #9121</span>. This is my personal site, not the official dealership website.</p>
  <p class="fine">3D Jeep: <a href="https://sketchfab.com/3d-models/jeep-compass-2022-lowpoly-e4087350c4d84d8391de09b405c96488" target="_blank" rel="noopener">"Jeep Compass 2022 Lowpoly" by Davidson</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, changed by me. <a href="${r}licenses.txt">All credits and licences</a>.</p>
</footer>
${dock(r)}
<noscript><p class="nojs">Call or text me at 236-863-4207. The tools on this page need JavaScript.</p></noscript>`

const faq = () => GROUPS.map((g, i) => `<section class="qgroup"><h2>${g}</h2>${FAQ.filter(f => f.g === i).map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a).replace('Haan ji.', '<span lang="hi-Latn">Haan ji.</span>')}</p></details>`).join('')}</section>`).join('\n')

export function siteParts() {
  return {
    name: 'site-parts',
    transformIndexHtml: { order: 'pre', handler(html, ctx) {
      const here = (ctx.path || '').replace(/^\//, '').replace(/index\.html$/, '').replace(/\/$/, ''), r = here ? '../' : ''
      return html
        .replace(/<!--#head (\{[\s\S]*?\})-->/, (_, j) => head(JSON.parse(j)))
        .replace('<!--#top-->', () => top(r, here) + menu(r, here))
        .replace('<!--#menu-->', () => menu(r, here))
        .replace('<!--#tiles-->', () => tiles(r))
        .replace('<!--#parts-->', () => parts(r))
        .replace(/<!--#next ([\w,\- ]+)-->/, (_, ids) => next(r, ids))
        .replace('<!--#foot-->', () => foot(r))
        .replace('<!--#faq-->', faq)
        .replace('<!--#idea-->', () => firstIdea(FIRST).map(t => `<p>${esc(t)}</p>`).join(''))
        .replace('<!--#consent-->', () => SIGN_TEXT.map(p => { const t = esc(p.t).replace(/\d{3}-\d{3}-\d{4}/, '<span>$&</span>'); return p.bold ? `<p><b>${t}</b></p>` : `<p>${t}</p>` }).join(''))
        .replace('<!--#bring-->', () => bringList().map(t => `<li>${esc(t)}</li>`).join(''))
        .replace(/(<span data-blank="(\w+)"[^>]*>)<\/span>/g, (_, tag, k) => `${tag}<span class="blank">${esc(words(k, FIRST[k]))}</span></span>`)
        .replaceAll('{{r}}', r).replace('<html lang="en-CA">', '<html lang="en-CA" class="no3d">')
    } },
  }
}
