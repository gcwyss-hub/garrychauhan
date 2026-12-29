import { defineConfig } from 'vite'
// Relative paths, so the site works in a GitHub Pages subfolder.
export default defineConfig({ base: './', build: { target: 'es2020', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 } })
