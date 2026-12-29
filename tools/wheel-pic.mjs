// The thumb steering wheel in the parking game, photographed from the 3D Jeep. node tools/wheel-pic.mjs <dev server url>
import { chromium } from 'playwright-core'
import sharp from 'sharp'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] }), p = await b.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1 })
p.on('pageerror', e => console.log(e.message))
await p.goto(process.argv[2] + 'scene-lab2.html?calm&set=' + encodeURIComponent('{"shot":"free","az":180,"el":24,"t":0,"frame":[-3.2,-3.6,7.4,8]}')); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 40000 })
const data = await p.evaluate(() => { s.stop(); const { U, scene, camera, renderer, jeep } = s.look
  for (const o of scene.children) if (o !== jeep && !o.isLight) o.visible = false
  U.uPartT.value.forEach((v, i) => { if (i !== 16) v.set(0, 60, 0, 0) }); jeep.children.forEach(o => { if (!o.geometry?.attributes.aPart) o.visible = false })
  const c = camera.clone(), a = 25 * Math.PI / 180, r = 3; c.position.set(.37 - Math.cos(a) * r, 1.02 + Math.sin(a) * r, -.335); c.up.set(0, 1, 0); c.lookAt(.37, 1.02, -.335); c.updateMatrixWorld(); const f = r / .24; c.projectionMatrix.set(f, 0, 0, 0, 0, f, 0, 0, 0, 0, -1.02, -.2, 0, 0, -1, 0); c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
  renderer.shadowMap.enabled = false; renderer.render(scene, c); return renderer.domElement.toDataURL('image/png') })
const shot = Buffer.from(data.split(',')[1], 'base64'); await b.close()
const t = await sharp(shot).trim({ threshold: 2 }).toBuffer({ resolveWithObject: true }); console.log(t.info.width, t.info.height)
const n = Math.max(t.info.width, t.info.height)
await sharp(t.data).resize(296, 296, { fit: 'fill' }).modulate({ brightness: 1.5 }).webp({ quality: 84, alphaQuality: 90 }).toFile('public/img/wheel.webp'); await sharp(t.data).resize(500, 500, { fit: 'contain', background: '#334' }).flatten({ background: '#334' }).toFile(process.argv[3])
