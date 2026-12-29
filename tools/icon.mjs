// Site icon: slanted Anton "G" on Garry's sky blue.
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
const font = readFileSync('node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2').toString('base64')
const b = await chromium.launch({ channel: 'chrome', headless: true })
const p = await b.newPage({ viewport: { width: 512, height: 512 } })
await p.setContent(`<style>@font-face{font-family:A;src:url(data:font/woff2;base64,${font})}body{margin:0;height:512px;display:grid;place-items:center;background:linear-gradient(#004b8f,#2f7bc8)}b{font:400 400px/1 A;color:#fff;transform:skewX(-8deg)}</style><b>G</b>`)
await p.evaluate(() => document.fonts.ready)
const png = await p.screenshot(); await b.close()
await Promise.all([sharp(png).resize(180).png({ palette: true }).toFile('public/apple-touch-icon.png'), sharp(png).resize(96).png({ palette: true }).toFile('public/favicon.png')])
