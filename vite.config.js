import { defineConfig } from 'vite'
import { existsSync } from 'node:fs'
import { siteParts } from './site-parts.js'
import { PAGES } from './src/lib/pages.js'
const input = { index: 'index.html', ...Object.fromEntries(PAGES.filter(p => existsSync(`${p.id}/index.html`)).map(p => [p.id, `${p.id}/index.html`])) }
// Relative paths, so the site works in a GitHub Pages subfolder.
export default defineConfig({ base: './', plugins: [siteParts()], build: { target: 'es2020', assetsInlineLimit: 0, chunkSizeWarningLimit: 900, rollupOptions: { input } } })
