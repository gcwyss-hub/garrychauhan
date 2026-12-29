// The real-time 3D lot: Garry's Jeep on sunny concrete, day to night, and the photo angles for the appraisal.
// World: metres, y up. The Jeep points along +x, its left (driver's) side is -z, the dealership wall is behind it.
import * as THREE from 'three'
import antonUrl from '@fontsource/anton/files/anton-latin-400-normal.woff2?url'

const { PI, sin, cos, atan2, hypot, exp, min, max, abs } = Math
const clamp = (v, a = 0, b = 1) => min(b, max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const fl = v => v.toFixed(3) // number for a shader
const RAD = PI / 180, SPOT = 2.76, ROWX = -18.5 // width of one parking spot; where the parked row stands

// How much night there is at t of the 'drive' shot, so the page sky can match.
export function nightAt(t) { return smooth(0.33, 0.6, num(+t, 0)) }

// Headlights: off, a short warm-up flicker, on.
function lampAt(t, calm) {
  if (calm) return smooth(0.57, 0.6, t)
  const k = (t - 0.575) / 0.04
  if (k <= 0) return 0
  if (k >= 1) return 1
  return clamp(smooth(0, 0.12, k) * (0.45 - 0.4 * smooth(0.16, 0.24, k)) + smooth(0.36, 0.5, k) * (0.75 - 0.35 * smooth(0.54, 0.64, k) * (1 - smooth(0.66, 0.8, k))) + 0.6 * smooth(0.7, 1, k))
}

// ---------- shaders ----------
const GLSL_LOT = /* glsl */ `
uniform sampler2D uGroundAo; uniform vec3 uSun; uniform float uSunK;
// soft shadow a parked car throws, seen from above (box pushed away from the sun)
float carBox(vec2 p){ vec2 q = abs(p) - vec2(1.95, .72); return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
float carSun(vec2 p){ vec2 v = -uSun.xz / max(uSun.y, .12); float d = 9.; for(int i=0;i<5;i++){ float h = .28 + float(i) * .3; d = min(d, carBox(p - v * h) + max(0., h - 1.) * .55); } return smoothstep(-.03, .07, d); }
float carAo(vec2 p){ vec2 q = p / vec2(6.4, 4.) + .5; return mix(1., textureLod(uGroundAo, clamp(q, 0., 1.), 0.).r, step(max(abs(q.x - .5), abs(q.y - .5)), .5)); }
`
const GLSL_ENV = /* glsl */ `
uniform sampler2D uEnvN; uniform float uNight; uniform vec3 uEnvTint;
vec4 env2(sampler2D day, vec3 d, float r){ vec3 a = textureCubeUV(day, d, r).rgb * uEnvTint, b = textureCubeUV(uEnvN, d, r).rgb; return vec4(mix(a, b, uNight), 1.); }
`
const envPars = THREE.ShaderChunk.envmap_physical_pars_fragment.replaceAll('textureCubeUV( envMap,', 'env2( envMap,').replace('#ifdef USE_ENVMAP', '#ifdef USE_ENVMAP\n' + GLSL_ENV)

export async function createScene(canvas, opts = {}) {
  const { base = './', reducedMotion = false, onProgress = () => {} } = opts
  const weak = !/iP(hone|ad|od)/.test(navigator.userAgent) && ((navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4))
  let renderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.debug })
  } catch { throw new Error('no-webgl') }
  renderer.setClearColor(0, 0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const aniso = min(weak ? 4 : 8, renderer.capabilities.getMaxAnisotropy())

  // ---------- load everything side by side ----------
  const dir = base + '3d/', weights = {}, parts = {}
  const tell = (k, v) => { parts[k] = v; let a = 0, b = 0; for (const n in weights) { a += weights[n] * (parts[n] || 0); b += weights[n] } try { onProgress(min(0.97, a / b)) } catch {} }
  const get = async (name, w) => {
    weights[name] = w
    const r = await fetch(dir + name); if (!r.ok) throw new Error('missing ' + name)
    const total = +r.headers.get('content-length') || w * 1024
    if (!r.body) { const b = await r.arrayBuffer(); tell(name, 1); return b }
    const rd = r.body.getReader(), out = []; let n = 0
    for (;;) { const { done, value } = await rd.read(); if (done) break; out.push(value); n += value.length; tell(name, min(1, n / total)) }
    tell(name, 1); const all = new Uint8Array(n); let o = 0; for (const c of out) { all.set(c, o); o += c.length } return all.buffer
  }
  const unzip = async buf => {
    const u = new Uint8Array(buf); if (u[0] !== 0x1f || u[1] !== 0x8b) return buf // the server already unpacked it
    if (typeof DecompressionStream !== 'undefined') { try { return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() } catch {} }
    const { gunzipSync } = await import('three/examples/jsm/libs/fflate.module.js'); const r = gunzipSync(u); return r.buffer.slice(r.byteOffset, r.byteOffset + r.byteLength)
  }
  const pic = (url, w) => { weights[url] = w; return new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => { tell(url, 1); ok(i) }; i.onerror = () => no(new Error('missing ' + url)); i.src = url }) }
  const tex = (img, { srgb = true, wrap = false, flip = false, an = 1 } = {}) => { const t = new THREE.Texture(img); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = flip; t.anisotropy = an; t.needsUpdate = true; return t }
  const font = (async () => { try { const f = new FontFace('AntonLot', `url(${antonUrl})`); await f.load(); document.fonts.add(f) } catch {} })()
  let data
  try {
    data = await Promise.all([
      get('jeep.json', 3).then(b => JSON.parse(new TextDecoder().decode(b))), get('jeep.bin', 1790).then(unzip), get('jeep-ao.bin', 105).then(unzip), get('lot-car.bin', 47).then(unzip),
      ...['t0', 't1', 't2', 't3'].map((n, i) => pic(dir + n + '.webp', [151, 8, 9, 20][i])), pic(dir + 'concrete.webp', 100), pic(dir + 'ground-ao.webp', 2), pic(dir + 'lot-wall.webp', 29), pic(dir + 'lot-trees.webp', 22), pic(base + 'img/garry.webp', 92), font,
    ])
  } catch (e) { renderer.dispose(); throw e }
  const [J, bin, aoRaw, lotRaw, i0, i1, i2, i3, iConcrete, iAo, iWall, iTrees, iGarry] = data

  // ---------- shared switches ----------
  const U = {
    uNight: { value: 0 }, uEnvTint: { value: new THREE.Color(1, 1, 1) }, uEnvN: { value: null }, uGroundAo: { value: null }, uSun: { value: new THREE.Vector3(1, 1, 0) }, uSunK: { value: 1 },
    uLamp: { value: 0 }, uTail: { value: 0 }, uPaint: { value: 0 }, uCap: { value: 0 }, uOpen: { value: 0 }, uWords: { value: null }, uCracks: { value: null }, uWordLen: { value: 5.7 }, uConc: { value: null }, uPool: { value: 0 }, uWallTint: { value: new THREE.Color(1, 1, 1) },
  }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.08, 260), garbage = []
  const keep = o => (garbage.push(o), o)
  const sun = new THREE.DirectionalLight(0xffffff, 5.4)
  sun.castShadow = true; sun.shadow.mapSize.setScalar(weak ? 1024 : 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.012; sun.shadow.radius = 3.4
  scene.add(sun, sun.target)

  // ---------- the Jeep ----------
  const jeep = new THREE.Group(); scene.add(jeep)
  const patch = (m, { atlas = false, glass = 0, inst = false } = {}) => {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAo; varying float vAo; varying vec3 vW;' + (inst ? 'attribute vec4 aCol; varying vec4 vCol;' : ''))
        .replace('#include <project_vertex>', `#include <project_vertex>\nvAo = aAo; vec4 wp_ = vec4(transformed, 1.); ${inst ? `wp_ = instanceMatrix * wp_; vCol = vec4(aCol.rgb * aCol.rgb, fract(aCol.a * 255. / 128.)); if (aCol.a > .5) vCol.rgb = instanceColor.rgb;` : ''} vW = (modelMatrix * wp_).xyz;`)
      let f = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo; varying vec3 vW; uniform float uLamp, uTail;' + (inst ? 'varying vec4 vCol;' : '') + GLSL_LOT)
        .replace('#include <envmap_physical_pars_fragment>', envPars)
        // what the car sees of itself: vertex sky-visibility for soft light, and its own shadow on the concrete for mirror reflections
        .replace('#include <aomap_fragment>', `
          reflectedLight.indirectDiffuse *= vAo;
          vec3 rw_ = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, normal), viewMatrix); float so_ = smoothstep(.0, .42, vAo); vec3 pool_ = vec3(0.);
          ${inst ? '' : `if (rw_.y < -.01) { vec2 h_ = vW.xz + rw_.xz * (vW.y / -rw_.y); so_ *= mix(1., mix(.2, 1., mix(1., carSun(h_), uSunK)) * carAo(h_), smoothstep(-.01, -.09, rw_.y)); float q2_ = max(h_.x - 2., 0.); pool_ = vec3(1., .97, .92) * uLamp * smoothstep(.3, 1.3, q2_) / (1. + pow(q2_ / 3.3, 2.7)) * exp(-h_.y * h_.y * .09); }
          { vec3 wn_ = transformDirectionByInverseViewMatrix(normal, viewMatrix); float up_ = max(dot(wn_, vec3(.80, -.6, 0.)), 0.) + .25 * max(wn_.x, 0.); reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1., .97, .92) * uLamp * up_ * smoothstep(.6, 2.2, vW.x) * 1.0 * smoothstep(0., .3, vAo); }
          reflectedLight.indirectSpecular += pool_ * .62 * (.04 + .96 * pow(1. - saturate(dot(normal, geometryViewDir)), 5.)) * smoothstep(.75, .05, roughnessFactor) * smoothstep(.05, .4, vAo);`}
          reflectedLight.indirectSpecular *= so_;
          #ifdef USE_CLEARCOAT
            clearcoatSpecularIndirect *= so_;
          #endif`)
      if (inst) f = f.replace('#include <color_fragment>', 'diffuseColor.rgb = vCol.rgb;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(vCol.a, .06);')
      if (atlas) f = f.replace('#include <emissivemap_fragment>', `
          vec2 q_ = fract(vMapUv); vec3 k_ = diffuseColor.rgb; float l_ = dot(k_, vec3(.3, .6, .1));
          if (vW.x > 1.5 && q_.x < .578 && q_.y > .365 && q_.y < .55) {
            float a_ = exp(-pow(length((q_ - vec2(.105, .452)) / vec2(.062, .034)), 4.)) + exp(-pow(length((q_ - vec2(.435, .455)) / vec2(.085, .05)), 4.)), b_ = exp(-pow(length((q_ - vec2(.32, .452)) / vec2(.055, .045)), 4.));
            float d_ = smoothstep(.55, .9, l_) * step(q_.y, .47);
            totalEmissiveRadiance += vec3(1., .93, .82) * uLamp * (a_ * (1.2 + 9. * l_) + b_ * 2.6 * l_ + d_ * 1.6 + l_ * .5);
            roughnessFactor = .12; diffuseColor.rgb = mix(vec3(l_), diffuseColor.rgb, .3) * vec3(.86, .82, .74);
          }
          if (vW.x > .3 && vW.x < 1. && q_.x > .68 && q_.y < .12) { totalEmissiveRadiance += k_ * 1.5; roughnessFactor = .5; }
          if (vW.x < -1.4 && q_.x < .58 && q_.y > .565 && q_.y < .75) { float r_ = smoothstep(.02, .2, k_.r - k_.g * 1.6); totalEmissiveRadiance += vec3(1.5, .035, .02) * r_ * uTail * (.35 + k_.r * 3.); roughnessFactor = .1; }`)
      if (glass) f = f.replace('void main() {', 'uniform float uOpen;\nvoid main() { if (uOpen > .5 && vW.z < -.60 && vW.z > -.93 && vW.x > -.42 && vW.x < 1.05 && vW.y > 1.) discard;').replace('#include <opaque_fragment>', `
          vec3 sp_ = totalSpecular * (1. - .93 * uOpen); float fr_ = pow(1. - saturate(dot(normal, geometryViewDir)), 5.); gl_FragColor = vec4(sp_ + totalDiffuse * diffuseColor.a, clamp(diffuseColor.a + fr_ * .75, 0., 1.));`).replace('#include <premultiplied_alpha_fragment>', '')
      s.fragmentShader = f
    }
    m.customProgramCacheKey = () => 'lot' + +atlas + glass + +inst; return keep(m)
  }
  // atlas without the foreign-language screen and plate
  const fix = document.createElement('canvas'); fix.width = fix.height = 1024
  { const g = fix.getContext('2d'); g.drawImage(i0, 0, 0, 1024, 1024); const gr = g.createLinearGradient(690, 150, 1000, 330); gr.addColorStop(0, '#0b0e13'); gr.addColorStop(0.5, '#151a22'); gr.addColorStop(1, '#07090c'); g.fillStyle = gr; g.fillRect(692, 152, 316, 152); g.fillStyle = '#020203'; g.fillRect(786, 6, 102, 34); g.fillRect(826, 80, 40, 14); g.fillStyle = '#17181a'; g.fillRect(0, 818, 660, 206) }
  const maps = [tex(fix, { wrap: true, an: aniso }), tex(i1, { wrap: true }), tex(i2, { wrap: true, an: 4 }), tex(i3, { wrap: true })]; maps.forEach(keep)
  const look = { // material number: [colour, roughness, metalness]
    1: [0x101114, 0.5, 0], 2: [0x0c0c0d, 0.6, 0], 4: [0x85878a, 0.4, 1], 5: [0xc9ccd0, 0.16, 1], 6: [0xd8dde2, 0.02, 1], 7: [0x0b0b0c, 0.34, 0], 12: [0x2a2a2c, 0.62, 0], 14: [0x1c1c1e, 0.6, 0], 18: [0x040405, 0.12, 0], 19: [0x2e2e2f, 0.86, 0], 10: [0x232326, 0.62, 0],
  }
  let aoAt = 0, paintM = null, paintTo = null; const BLACK = new THREE.Color(0.0042, 0.0046, 0.0058)
  for (const p of J.parts) {
    const m = J.mats[p.m], g = keep(new THREE.BufferGeometry())
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int16Array(bin, p.p, p.n * 4), 4), 3, 0, true))
    const N = new Int8Array(bin, p.nn, p.n * 4), a = new Uint8Array(aoRaw, aoAt, p.n), ao = new Uint8Array(p.n); aoAt += p.n
    const I = p.w === 2 ? new Uint16Array(bin, p.i, p.t) : new Uint32Array(bin, p.i, p.t)
    const cabin = [9, 10, 13, 14].includes(p.m) ? 84 : 0
    // most of the model is inside out: turn those pieces round so shadows and culling behave
    for (let i = 0; i < p.n; i++) { ao[i] = max((a[i] & 127) * 2, cabin); if (a[i] >> 7) { N[i * 4] *= -1; N[i * 4 + 1] *= -1; N[i * 4 + 2] *= -1 } }
    for (let i = 0; i < p.t; i += 3) if (a[I[i]] >> 7) { const q = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = q }
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(N, 4), 3, 0, true))
    g.setAttribute('aAo', new THREE.BufferAttribute(ao, 1, true))
    if (p.u >= 0) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, p.u, p.n * 2), 2))
    g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.6)
    let mat
    if (p.m === 8) mat = paintM = patch(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.0042, 0.0046, 0.0058), roughness: 0.5, metalness: 0, specularIntensity: 0.22, clearcoat: 1, clearcoatRoughness: 0.03, side: 2 }))
    else if (m.b) mat = patch(new THREE.MeshStandardMaterial({ color: p.m === 15 ? 0x000000 : 0x06090a, roughness: 0.02, metalness: 0, transparent: true, premultipliedAlpha: true, depthWrite: false, opacity: p.m === 15 ? 0.02 : 0.3, envMapIntensity: p.m === 15 ? 0.45 : 1, side: 2 }), { glass: 1 })
    else { const l = look[p.m]; mat = patch(new THREE.MeshStandardMaterial({ color: m.t != null ? 0xffffff : l ? l[0] : new THREE.Color(m.c[0], m.c[1], m.c[2]), map: m.t != null ? maps[+m.t] : null, roughness: l ? l[1] : p.m === 0 ? 0.35 : 0.6, metalness: l ? l[2] : 0, side: 2 }), { atlas: p.m === 0 }) }
    if (p.m === 11) mat.color.setScalar(3.2); if (p.m === 9 || p.m === 13) mat.color.setScalar(1.7)
    const o = new THREE.Mesh(g, mat); o.scale.setScalar(J.R); o.name = 'm' + p.m; o.receiveShadow = !m.b; o.castShadow = !m.b && ![1, 6, 9, 10, 12, 14].includes(p.m); o.renderOrder = m.b ? 5 : 0; o.frustumCulled = false; jeep.add(o)
  }
  // plate inserts, like a dealer car: black with his name
  const plateC = document.createElement('canvas'); plateC.width = 512; plateC.height = 160
  const plateT = keep(new THREE.CanvasTexture(plateC)); plateT.colorSpace = THREE.SRGBColorSpace; plateT.anisotropy = aniso
  { const g = plateC.getContext('2d'); g.fillStyle = '#0c0d0f'; g.fillRect(0, 0, 512, 160); g.fillStyle = '#e9e9e6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '92px AntonLot, Impact, sans-serif'; g.setTransform(1, 0, -0.16, 1, 14, 0); g.fillText('GARRY CHAUHAN', 256, 84, 440) }
  const plateG = keep(new THREE.PlaneGeometry(0.42, 0.131)); plateG.setAttribute('aAo', new THREE.BufferAttribute(new Uint8Array([140, 140, 140, 140]), 1, true))
  const plateM = patch(new THREE.MeshStandardMaterial({ map: plateT, roughness: 0.75 }))
  const rearPlate = new THREE.Mesh(plateG, plateM); rearPlate.position.set(-2.112, 0.9935, 0); rearPlate.rotation.set(0, -PI / 2, 0); rearPlate.receiveShadow = true; jeep.add(rearPlate)
  const frontPlate = new THREE.Mesh(plateG, plateM); frontPlate.position.set(2.205, 0.56, 0); frontPlate.rotation.set(0, PI / 2, 0); frontPlate.receiveShadow = true; jeep.add(frontPlate)
  // dark tubs inside the wheel arches so no daylight shows through the rims
  { const g = keep(new THREE.CylinderGeometry(0.4, 0.4, 0.02, 20)); g.setAttribute('aAo', new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count).fill(12), 1, true)); const m = patch(new THREE.MeshStandardMaterial({ color: 0x030303, roughness: 0.9 })), im = new THREE.InstancedMesh(g, m, 4), M = new THREE.Matrix4().makeRotationX(PI / 2); [[1.31, 0.6], [1.31, -0.6], [-1.33, 0.6], [-1.33, -0.6]].forEach(([x, z], i) => { M.setPosition(x, 0.42, z); im.setMatrixAt(i, M) }); im.frustumCulled = false; m.customProgramCacheKey = () => 'tub'; const ob = m.onBeforeCompile; m.onBeforeCompile = s => { ob(s); s.vertexShader = s.vertexShader.replace('vec4 wp_ = vec4(transformed, 1.);', 'vec4 wp_ = instanceMatrix * vec4(transformed, 1.);') }; jeep.add(im) }

  // ---------- concrete ----------
  U.uConc.value = keep(tex(iConcrete, { srgb: false, wrap: true, an: aniso })); U.uGroundAo.value = keep(tex(iAo, { srgb: false })); U.uGroundAo.value.minFilter = THREE.LinearFilter; U.uGroundAo.value.generateMipmaps = false
  const wordsC = document.createElement('canvas'); wordsC.width = 1024; wordsC.height = 1536
  const WORD = { x0: 2.95, len: 5.7, w: 3.9 }
  { const g = wordsC.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1536); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'
    const line = (s, y, h) => { g.save(); g.font = '400px AntonLot, Impact, sans-serif'; const m = g.measureText(s), cap = m.actualBoundingBoxAscent || 340, k = 0.14, w = m.actualBoundingBoxRight + (m.actualBoundingBoxLeft || 0), sy = h / cap, sx = (964 - k * h) / w; g.setTransform(sx, 0, -k * sy, sy, 30, y); g.fillText(s, m.actualBoundingBoxLeft || 0, 0); g.restore() }
    line('WEBSITES', 415, 385); line('EDITS', 915, 430); line('3D', 1500, 515) }
  U.uWords.value = keep(new THREE.CanvasTexture(wordsC)); U.uWords.value.flipY = false; U.uWords.value.anisotropy = aniso; U.uWords.value.colorSpace = THREE.NoColorSpace
  // a few real-looking cracks, wandering and forking
  const crC = document.createElement('canvas'); crC.width = crC.height = 1024
  { const g = crC.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.lineCap = 'round'; let sd = 11; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647)
    const walk = (x, y, a, n, w) => { let da = 0; for (let i = 0; i < n; i++) { da = da * 0.6 + (rnd() - 0.5) * 0.75; const l = 3 + rnd() * 7, b = a + da, nx = x + cos(b) * l, ny = y + sin(b) * l; g.strokeStyle = `rgba(255,255,255,${0.45 + rnd() * 0.55})`; g.lineWidth = w * (0.7 + rnd() * 0.8); for (const ox of [-1024, 0, 1024]) for (const oy of [-1024, 0, 1024]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(nx + ox, ny + oy); g.stroke() } x = nx; y = ny; if (n > 24 && rnd() < 0.05) walk(x, y, a + (rnd() < 0.5 ? 1 : -1) * (0.6 + rnd() * 0.6), 8 + rnd() * 16, w * 0.75) } }
    walk(120, 300, 0.5, 95, 1.05); walk(700, 90, 1.9, 60, 0.95); walk(560, 800, -0.5, 46, 0.9) }
  U.uCracks.value = keep(new THREE.CanvasTexture(crC)); U.uCracks.value.wrapS = U.uCracks.value.wrapT = THREE.RepeatWrapping; U.uCracks.value.colorSpace = THREE.NoColorSpace; U.uCracks.value.anisotropy = aniso
  const groundM = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0 }))
  groundM.onBeforeCompile = s => {
    Object.assign(s.uniforms, U)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', envPars).replace('#include <common>', `#include <common>
      varying vec3 vW; uniform sampler2D uConc, uWords; uniform sampler2D uCracks; uniform float uLamp, uTail, uPaint, uCap, uPool, uWordLen;
#ifndef USE_ENVMAP
uniform float uNight;
#endif
${GLSL_LOT}
      float paintK, aoK, sunK2; vec3 bump_; float mottle_;
      // thin line that stays clean at any distance
      float ln(float d, float w, float fw){ return clamp((w - abs(d)) / max(fw, 1e-4) + .5, 0., 1.) * min(1., 2. * w / max(fw, 1e-4) + .0); }
      float rep(float v, float n){ return (fract(v / n + .5) - .5) * n; }
      vec3 beam(vec2 p, float z, vec3 n){ vec3 l = vec3(1.98, .82, z) - vec3(p.x, 0., p.y); float dx = -l.x, d = length(l.xz); if (dx < .05) return vec3(0.); float h = l.z / dx * -1. - z * .06;
        float g = .62 * exp(-pow(h / .30, 2.)) + .5 * exp(-pow(h / .78, 2.)); g *= 1. + .10 * sin(h * 23. + z * 5.) * exp(-h * h * 3.);
        float fall = smoothstep(.22, 1.15, d) / (1. + pow(d / 3.3, 2.7)); float nl = max(dot(n, normalize(l * vec3(1., 1.5, 1.))), 0.) / max(normalize(l * vec3(1., 1.5, 1.)).y, .02);
        return vec3(1., .985, .955) * g * fall * clamp(nl, 0., 2.6); }`)
      .replace('#include <map_fragment>', `
      vec2 p = vW.xz; float dist = length(vViewPosition);
      vec4 a = texture2D(uConc, p / 1.45), b = texture2D(uConc, mat2(.79, -.61, .61, .79) * p / 2.35 + .37), c = texture2D(uConc, mat2(.52, .85, -.85, .52) * p / 11.3), e = texture2D(uConc, p.yx / 41. + .2);
      float pick = smoothstep(.42, .58, c.g), det = mix(a.r, b.r, pick) - .5; float hgt = mix(a.b, b.b, pick);
      vec3 col = vec3(.462, .374, .256) * (1. + det * 2.3) * (.80 + .24 * c.g + .18 * e.g); col *= mix(vec3(1.03, 1., .95), vec3(.97, 1., 1.05), smoothstep(.3, .7, e.g));
      vec2 fw = fwidth(p);
      // saw-cut joints with dirt in them, and a few hairline cracks
      float wob = (b.g - .5) * .012, j = max(ln(rep(p.x - 1.05, 4.3) + wob, .0055, fw.x), ln(rep(p.y - .62, 3.55) + wob, .0055, fw.y)); float jd = min(abs(rep(p.x - 1.05, 4.3)), abs(rep(p.y - .62, 3.55)));
      col *= 1. - .72 * j; col *= 1. - .10 * exp(-jd * 26.) * (.5 + c.g);
      vec4 d4 = texture2D(uCracks, p / 9.7 + vec2(.13, .41)); col *= 1. - .62 * d4.r * smoothstep(26., 8., dist);
      // old oil and tyre marks in the spots
      float sx = rep(p.y, ${SPOT}); col *= 1. - .10 * exp(-pow(sx / .45, 2.)) * smoothstep(3.2, 1., abs(p.x)) * (c.g + .3);
      // worn white spot lines
      float along = smoothstep(-3.02, -2.98, p.x) * smoothstep(2.32, 2.28, p.x) + smoothstep(${fl(ROWX - 2.9)}, ${fl(ROWX - 2.8)}, p.x) * smoothstep(${fl(ROWX + 2.5)}, ${fl(ROWX + 2.4)}, p.x), li = ln(rep(p.y - ${SPOT / 2}, ${SPOT}), .05, fw.y) * along;
      float worn = smoothstep(.30, .52, hgt * .55 + c.g * .38 + a.g * .18 + .02); li *= mix(.38, .93, worn);
      vec2 q = vec2((${fl(WORD.w / 2)} - p.y) / ${fl(WORD.w)}, (p.x - ${fl(WORD.x0)}) / uWordLen); float wd = 0.;
      { vec2 qq = q + (vec2(a.r, b.r) - .5) * vec2(.0045, .003) + (vec2(b.b, a.b) - .5) * .002; float inQ = step(abs(q.x - .5), .5) * step(abs(q.y - .5), .5); wd = texture2D(uWords, clamp(qq, .002, .998)).r;
        float flake = hgt * .55 + c.g * .42 + b.g * .16 + d4.r * -.25; wd = smoothstep(.35, .65, wd) * mix(.24, .96, smoothstep(.40, .56, flake)) * uPaint * inQ; }
      paintK = max(li, wd); col = mix(col, vec3(.70, .69, .655) * (.93 + det * .8), paintK); mottle_ = a.b;
      col = mix(col, vec3(dot(col, vec3(.3, .55, .15))) * vec3(1.02, 1., .97), .45 * uNight); if (uCap > .5) col = mix(col, vec3(dot(col, vec3(.3, .55, .15))) * vec3(.90, 1., 1.16), .85); diffuseColor.rgb = col;
      // shade under and beside the cars
      aoK = uCap > .5 ? 1. : carAo(p); sunK2 = 1.;
      if (p.x < -11.) { float id = floor(p.y / ${SPOT} + .5); if (abs(id) < 5.5 && id != -2. && id != 3.) { vec2 lp = vec2(p.x - (${fl(ROWX)}), rep(p.y, ${SPOT})); aoK *= carAo(lp); } sunK2 = 1.; for (float k = -1.; k < 1.5; k += 1.) { float i2 = id + k; if (abs(i2) < 5.5 && i2 != -2. && i2 != 3.) sunK2 *= carSun(vec2(p.x - (${fl(ROWX)}), p.y - i2 * ${SPOT})); } }`)
      .replace('#include <normal_fragment_maps>', `
      { float o = 1. / 1024.; vec2 u1 = p / 1.45; float k = smoothstep(14., 3., dist) * (1. - .55 * paintK); vec2 gr = vec2(a.b - texture2D(uConc, u1 + vec2(o, 0.)).b, a.b - texture2D(uConc, u1 + vec2(0., o)).b) * 1.5 * k; bump_ = normalize(vec3(gr.x, 1., gr.y)); normal = normalize((viewMatrix * vec4(bump_, 0.)).xyz); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .72, paintK);')
      .replace('#include <aomap_fragment>', `
      reflectedLight.indirectDiffuse *= aoK * mix(vec3(1.), vec3(1.75, 1.35, 1.08), uSunK * uSunK); reflectedLight.indirectSpecular *= aoK * .5; reflectedLight.directDiffuse *= sunK2; reflectedLight.directSpecular *= sunK2 * .35;
      vec3 add = vec3(0.);
      if (uLamp > 0.) add += (beam(p, .66, bump_) + beam(p, -.66, bump_)) * uLamp * 1.75;
      if (uTail > 0.) { float dt = length(vec2(p.x + 2.1, max(abs(p.y) - .6, 0.))); add += vec3(1., .03, .015) * uTail * .20 * smoothstep(-1.9, -2.9, p.x) * smoothstep(0., .35, dt) / (1. + dt * dt * 2.2); }
      if (uPool > 0.) { vec2 P4[4]; P4[0] = vec2(-14.2, -16.4); P4[1] = vec2(-22., 9.); P4[2] = vec2(13., -17.); P4[3] = vec2(13., 17.); for (int i = 0; i < 4; i++) { float d2 = dot(p - P4[i], p - P4[i]); add += vec3(1., .80, .54) * uPool * 15. / pow(d2 + 22., 1.5); } }
      reflectedLight.directDiffuse += diffuseColor.rgb * add * mix(1., aoK, .7);`)
  }
  const ground = new THREE.Mesh(keep(new THREE.CircleGeometry(78, 48)), groundM); ground.rotation.x = -PI / 2; ground.receiveShadow = true; ground.frustumCulled = false; scene.add(ground)

  // ---------- the real wall behind (from Garry's own footage) and trees around the lot ----------
  const backM = (map, glsl, extra) => keep(new THREE.ShaderMaterial({ transparent: true, toneMapped: false, side: 2, uniforms: { ...U, map: { value: map }, ...extra }, vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform sampler2D map; uniform vec3 uWallTint; uniform float uPool, uNight; void main(){ ${glsl} gl_FragColor = c;\n#include <colorspace_fragment>\n}` }))
  const WALLX = -25.5, WK = 0.92, WM = 22.1134 * WK, HM = 6.732 * WK
  const wallT = keep(tex(iWall, { flip: true, an: aniso })), treeT = keep(tex(iTrees, { flip: true, an: 2 })); treeT.wrapS = THREE.MirroredRepeatWrapping
  const wallM = backM(wallT, `vec4 c = texture2D(map, vUv); if (vW.z < -${(1.35 * 22.1134 * 0.92 - 6.2 - 0).toFixed(1)} && vUv.y > .772) c.a = 0.; if (c.a < .01) discard; vec3 lamp = vec3(0.); for (int i = 0; i < 5; i++) { vec3 d = vW - vec3(${(WALLX + 0.5).toFixed(2)}, 3.0, -36. + float(i) * 11.); lamp += vec3(1., .74, .42) * exp(-length(d.zy * vec2(.55, .9))) * step(vW.y, 2.9); } c.rgb = c.rgb * (uWallTint + lamp * uPool * .55);`)
  const wall = new THREE.Group(), wg = keep(new THREE.PlaneGeometry(WM, HM))
  // picture runs left to right as you face it: its left end is the building's corner
  for (const [z, flip] of [[0, 1], [-WM, -1], [-2 * WM, 1]]) { const m = new THREE.Mesh(wg, wallM); m.position.set(WALLX, HM / 2, z); m.rotation.y = PI / 2; m.scale.x = flip; m.renderOrder = -2; wall.add(m) }
  wall.position.z = 6.2; scene.add(wall)
  const treeM = backM(treeT, `vec4 c = texture2D(map, vUv); if (c.a < .01) discard; c.rgb = mix(c.rgb, vec3(.30, .40, .52), .10 * (1. - uNight)) * uWallTint; c.rgb += vec3(1., .75, .45) * uPool * .012 * smoothstep(6., 0., vW.y);`)
  const TR = 76, treeH = 10.4, treeG = keep(new THREE.CylinderGeometry(TR, TR, treeH, 72, 1, true)); { const u = treeG.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * 6) }
  const trees = new THREE.Mesh(treeG, treeM); trees.position.y = treeH / 2 - 0.25; trees.rotation.y = 0.35; trees.renderOrder = -3; scene.add(trees)

  // ---------- parked cars at the wall ----------
  { const [nv, ni] = new Uint32Array(lotRaw, 0, 2); let o = 8; const g = keep(new THREE.BufferGeometry())
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int16Array(lotRaw, o, nv * 4), 4), 3, 0, true)); o += nv * 8
    const N = new Int8Array(lotRaw, o, nv * 4), ao = new Uint8Array(nv); for (let i = 0; i < nv; i++) ao[i] = N[i * 4 + 3] * 2; o += nv * 4
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(N, 4), 3, 0, true)); g.setAttribute('aAo', new THREE.BufferAttribute(ao, 1, true)); g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(lotRaw, o, nv * 4), 4, true)); o += nv * 4
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(lotRaw, o, ni), 1))
    const m = patch(new THREE.MeshStandardMaterial({ side: 2 }), { inst: true }), ids = [-5, -4, -3, -1, 0, 1, 2, 4, 5], im = new THREE.InstancedMesh(g, m, ids.length), M = new THREE.Matrix4(), C = new THREE.Color(), paints = [0x0a0b0d, 0x6f7479, 0x0a0b0d, 0x14181d, 0xa9acae, 0x090a0c, 0x31363c, 0x0a0b0d, 0x23272c]
    ids.forEach((id, i) => { M.makeScale(5, 5, 5); M.setPosition(ROWX + ((i * 37) % 7 - 3) * 0.05, 0, id * SPOT + ((i * 53) % 5 - 2) * 0.03); im.setMatrixAt(i, M); im.setColorAt(i, C.setHex(paints[i])) }); im.frustumCulled = false; im.name = 'lotcars'; scene.add(im) }

  // ---------- lot lights ----------
  const POLES = [[-14.2, -16.4], [13, -17], [13, 17], [36, 4], [30, -32]]
  { const g = keep(new THREE.CylinderGeometry(0.05, 0.075, 7.4, 10)); g.translate(0, 3.7, 0); const h = keep(new THREE.BoxGeometry(0.62, 0.1, 0.3)), m = keep(new THREE.MeshStandardMaterial({ color: 0x9a9c9e, roughness: 0.5, metalness: 0.3 })), hm = keep(new THREE.MeshBasicMaterial({ color: 0xffffff })), a = new THREE.InstancedMesh(g, m, POLES.length), b = new THREE.InstancedMesh(h, hm, POLES.length * 2), M = new THREE.Matrix4()
    m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', envPars) }
    POLES.forEach(([x, z], i) => { a.setMatrixAt(i, M.makeTranslation(x, 0, z)); for (const k of [0, 1]) b.setMatrixAt(i * 2 + k, M.makeTranslation(x + (k ? 0.42 : -0.42), 7.4, z)) }); a.frustumCulled = b.frustumCulled = false; scene.add(a, b); scene.userData.heads = hm; scene.userData.poles = [a, b] }

  // ---------- soft glow at the lamps ----------
  const GLOWS = [[1.95, 0.9, 0.67, 0], [1.95, 0.9, -0.67, 0], [-2.08, 0.99, 0.66, 1], [-2.08, 0.99, -0.66, 1], ...POLES.map(p => [p[0], 7.32, p[1], 2])]
  const glowM = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, uniforms: U,
    vertexShader: `attribute vec4 aG; varying vec2 vP; varying vec4 vC; uniform float uLamp, uTail, uPool; void main(){ vP = position.xy * 2.; vec4 m = viewMatrix * vec4(aG.xyz, 1.); vec3 to = normalize(cameraPosition - aG.xyz); float s = .5, k = 0.; vec3 c = vec3(1.);
      if (aG.w < .5) { float f = max(dot(to, vec3(.996, .0, sign(aG.z) * .08)), 0.); k = uLamp * (.10 + .55 * pow(f, 6.)); s = .62 + .5 * pow(f, 8.); c = vec3(1., .93, .82); } else if (aG.w < 1.5) { k = uTail * .30 * pow(max(-to.x, 0.), 1.5); s = .7; c = vec3(1., .06, .04); } else { k = uPool * .8; s = 1.9; c = vec3(1., .80, .52); }
      vC = vec4(c * k, 1.); m.xy += position.xy * s; m.z += .22; gl_Position = projectionMatrix * m; }`,
    fragmentShader: 'varying vec2 vP; varying vec4 vC; void main(){ float r = length(vP); float g = exp(-r * r * 7.) * .55 + exp(-r * r * 60.) * .6; g *= smoothstep(1., .7, r); vec3 c = vC.rgb * g; gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); }' }))
  const glowG = keep(new THREE.InstancedBufferGeometry()); { const q = new THREE.PlaneGeometry(1, 1); glowG.index = q.index; glowG.setAttribute('position', q.attributes.position); glowG.setAttribute('aG', new THREE.InstancedBufferAttribute(new Float32Array(GLOWS.flat()), 4)); glowG.instanceCount = GLOWS.length }
  const glow = new THREE.Mesh(glowG, glowM); glow.frustumCulled = false; glow.renderOrder = 9; scene.add(glow)

  // ---------- Garry's shadow (he himself is a photo on the page) ----------
  const gc = document.createElement('canvas'); gc.width = 256; gc.height = 805
  { const g = gc.getContext('2d'), h = Math.round(805 * 1.28 / 1.75); g.drawImage(iGarry, 0, 0, 256, h); g.drawImage(iGarry, 0, iGarry.height * 0.93, iGarry.width, iGarry.height * 0.06, 0, h - 2, 256, 807 - h) }
  const garryT = keep(new THREE.CanvasTexture(gc)), GW = 1.28 * iGarry.width / iGarry.height
  const garry = new THREE.Mesh(keep(new THREE.PlaneGeometry(GW, 1.75)), keep(new THREE.MeshBasicMaterial({ map: garryT, alphaTest: 0.5, colorWrite: false, depthWrite: false, side: 2 }))); garry.castShadow = true; garry.frustumCulled = false; garry.visible = false; scene.add(garry)

  // ---------- reflections: the lot itself, photographed from where the Jeep stands ----------
  const skyM = keep(new THREE.ShaderMaterial({ side: 1, depthWrite: false, toneMapped: false, uniforms: { ...U, uN: { value: 0 } }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 uSun; uniform float uN;
      float strip(vec3 n, vec3 c, vec3 ax, float l, float w){ float t = dot(n, c); if (t <= 0.) return 0.; vec3 p = n / t - c; vec3 b = cross(c, ax); return smoothstep(l, l * .6, abs(dot(p, ax))) * smoothstep(w, w * .35, abs(dot(p, b))); }
      void main(){ vec3 n = normalize(d); float y = max(n.y, 0.); vec3 c;
        if (uN < .5) { c = mix(vec3(.27, .44, .72), vec3(.085, .235, .52), smoothstep(0., .26, y)); c = mix(c, vec3(.018, .095, .29), smoothstep(.2, .95, y)); float s = max(dot(n, uSun), 0.); c += vec3(1., .93, .8) * (.35 * pow(s, 12.) + 2.2 * pow(s, 160.)); }
        else { c = mix(vec3(.014, .019, .036), vec3(.0016, .0024, .006), smoothstep(0., .5, y));
          float back = exp(-pow((atan(n.y, -n.x) - .78) / .30, 2.)) * smoothstep(.98, .3, abs(n.z)); c += vec3(.55, .68, 1.) * 1.15 * back;
          c += vec3(.62, .74, 1.) * 1.5 * strip(n, normalize(vec3(-.25, .42, .87)), vec3(1., 0., 0.), 1.6, .10);
          c += vec3(.62, .74, 1.) * 1.5 * strip(n, normalize(vec3(-.25, .42, -.87)), vec3(1., 0., 0.), 1.6, .10);
          c += vec3(.80, .86, 1.) * .5 * strip(n, normalize(vec3(.86, .5, 0.)), vec3(0., 0., 1.), 1.1, .05); }
        gl_FragColor = vec4(c, 1.); }` }))
  const skyBall = new THREE.Mesh(keep(new THREE.SphereGeometry(200, 48, 24)), skyM); skyBall.visible = false; skyBall.frustumCulled = false; skyBall.renderOrder = -9; scene.add(skyBall)

  const setSun = (az, el, k, col) => { const y = sin(el * RAD), h = cos(el * RAD); U.uSun.value.set(h * cos(az * RAD), y, -h * sin(az * RAD)); sun.position.copy(U.uSun.value).multiplyScalar(14); sun.intensity = k; if (col) sun.color.setRGB(...col); U.uSunK.value = clamp(k / 2.5) }
  const SUN = [15, 28, 5.4, [1, 0.945, 0.84]]
  let envs = []
  const bakeEnv = () => {
    const pm = new THREE.PMREMGenerator(renderer), size = weak || min(innerWidth, innerHeight) < 600 ? 256 : 512, tm = renderer.toneMapping; envs.forEach(e => e.dispose()); envs = []
    jeep.visible = glow.visible = garry.visible = false; skyBall.visible = true; U.uCap.value = 1; scene.environment = null; const cs = sun.shadow; void cs
    const flat = new THREE.AmbientLight(0xffffff, 0); scene.add(flat)
    for (const n of [0, 1]) { skyM.uniforms.uN.value = n; if (n) { apply(0.99); flat.color.setRGB(0.5, 0.65, 1); flat.intensity = 0.09; U.uLamp.value = 0; U.uPaint.value = 0; U.uTail.value = 0 } else { apply(0); flat.color.setRGB(0.45, 0.7, 1); flat.intensity = 1.0 } envs.push(pm.fromScene(scene, 0, 0.1, 260, { size, position: new THREE.Vector3(0, 0.95, 0) })) }
    scene.remove(flat); renderer.toneMapping = tm; pm.dispose(); jeep.visible = glow.visible = true; skyBall.visible = false; U.uCap.value = 0; scene.environment = envs[0].texture; U.uEnvN.value = envs[1].texture
  }

  // ---------- time of day ----------
  let shadowFor = ''
  function apply(t) { // t of the drive; 0 is the bright day used by the other shots
    const n = nightAt(t), low = smooth(0.2, 0.5, t), k = 5.4 * (1 - smooth(0.34, 0.52, t)), warm = smooth(0.24, 0.46, t)
    setSun(lerp(SUN[0], -34, low), lerp(SUN[1], 5, low), k, [1, lerp(0.945, 0.52, warm), lerp(0.84, 0.22, warm)])
    U.uNight.value = n; const d = 1 - smooth(0.36, 0.61, t), w = 1 - smooth(0.26, 0.56, t), pk = smooth(0.28, 0.42, t) * (1 - n)
    U.uEnvTint.value.setRGB(lerp(1, 1.42, pk) * lerp(0.4, 1, d), lerp(1, 1.2, pk) * lerp(0.4, 1, d), lerp(1, 1.3, pk) * lerp(0.5, 1, d))
    U.uWallTint.value.setRGB(lerp(0.030, 1, w) * lerp(1, 0.98, pk), lerp(0.040, 1, w) * lerp(1, 0.74, pk), lerp(0.085, 1, w) * lerp(1, 0.68, pk))
    U.uLamp.value = lampAt(t, reducedMotion); U.uTail.value = U.uLamp.value; U.uPaint.value = t < 0.57 ? 0 : smooth(0, 0.45, U.uLamp.value); U.uPool.value = smooth(0.44, 0.56, t)
    scene.userData.heads.color.setRGB(lerp(0.75, 4, U.uPool.value), lerp(0.75, 3.2, U.uPool.value), lerp(0.73, 2.1, U.uPool.value))
  }

  // ---------- cameras ----------
  const CAR = []; for (const x of [-2.2, 2.2]) for (const y of [0.0, 0.95]) for (const z of [-0.93, 0.93]) CAR.push([x * (y ? 0.97 : 1), y, z]); for (const x of [-1.75, 0.35]) for (const z of [-0.66, 0.66]) CAR.push([x, 1.66, z]); CAR.push([0.7, 1.2, -1.02], [0.7, 1.2, 1.02])
  const words = len => [[WORD.x0, 0, -WORD.w / 2], [WORD.x0, 0, WORD.w / 2], [WORD.x0 + len, 0, -WORD.w / 2], [WORD.x0 + len, 0, WORD.w / 2]]
  let W = 1, H = 1, dpr = 1
  const v3 = new THREE.Vector3(), M4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0)
  const S = { shot: 'hero', t: 0, frame: null, horizonY: null, personPx: null, personX: null, angle: 'front', pointer: { x: 0, y: 0 }, az: 38, el: 6, paint: null }
  const around = (az, r, h) => [r * cos(az * RAD), h, -r * sin(az * RAD)] // az from the nose towards the driver's side
  const frameOf = () => { const f = S.frame || {}; const w = clamp(num(f.w, W * 0.92), 40, 9999), h = clamp(num(f.h, H * 0.7), 40, 9999); return { x: num(f.x, (W - w) / 2), y: num(f.y, (H - h) / 2), w, h } }
  // focal length and picture centre that put the points neatly inside the frame
  function fit(pos, tgt, pts, fr = frameOf()) {
    M4.lookAt(v3.fromArray(pos), new THREE.Vector3().fromArray(tgt), UP).setPosition(v3).invert(); let a = 9e9, b = -9e9, c = 9e9, d = -9e9
    for (const p of pts) { v3.fromArray(p).applyMatrix4(M4); const z = max(-v3.z, 0.05), x = v3.x / z, y = -v3.y / z; a = min(a, x); b = max(b, x); c = min(c, y); d = max(d, y) }
    const f = min(fr.w / (b - a), fr.h / (d - c)); return { pos, tgt, f, cx: fr.x + fr.w / 2 - f * (a + b) / 2, cy: fr.y + fr.h / 2 - f * (c + d) / 2 }
  }
  function aim({ pos, tgt, f, cx, cy, near = 0.08 }) {
    camera.position.fromArray(pos); camera.up.set(0, 1, 0); camera.lookAt(tgt[0], tgt[1], tgt[2]); camera.updateMatrixWorld()
    const n = near, F = 260; camera.near = n; camera.far = F; camera.projectionMatrix.makePerspective(-n * cx / f, n * (W - cx) / f, n * cy / f, -n * (H - cy) / f, n, F); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  }
  function heroCam(t, ptr) {
    const wide = clamp((W / H - 0.8) / 0.6), px = clamp(num(S.personPx, W < 700 ? 400 : 500), 60, 4000), hy = num(S.horizonY, H * 0.42), gx = num(S.personX, W * lerp(0.5, 0.36, wide))
    const D = lerp(2.05, 2.9, wide), f = D * px, a = lerp(36, 47, wide) * RAD, F = [-cos(a), 0, sin(a)], R = [-sin(a), 0, -cos(a)], Zw = D / 0.46, Zc = Zw + 1.6
    // sideways: phone keeps the front wheel right of him, desktop fits the whole car between him and the edge
    const cx = W / 2; const phone = (gx - cx + px * 0.40) / f * Zw + 0.15
    let side = phone; if (wide > 0) { const right = (W * 0.985 - cx) / f; let need = 9; for (const p of CAR) { const lat = p[0] * R[0] + p[2] * R[2], dep = Zc + p[0] * F[0] + p[2] * F[2]; need = min(need, right * dep - lat) } side = lerp(phone, need, wide) }
    const e = t * t * (3 - 2 * t), dx = (ptr.x || 0) * 0.05 + e * 0.55, dy = -(ptr.y || 0) * 0.025 + e * 0.5, dz = e * 0.7
    const pos = [0, 1, 2].map(i => -(F[i] * Zc + R[i] * side) + R[i] * dx + F[i] * dz); pos[1] = 1.6 + dy
    const gp = [0, 1, 2].map(i => -(F[i] * Zc + R[i] * side) + F[i] * D + R[i] * (gx - cx) / f * D); garry.position.set(gp[0], 0.875, gp[2]); garry.rotation.y = atan2(-F[0], -F[2])
    return { pos, tgt: [pos[0] + F[0], pos[1], pos[2] + F[2]], f, cx, cy: hy, near: 0.2 }
  }
  // free: the visitor turns the car. Zooms a little less than a tight fit would, so it doesn't pump while it spins.
  const RING = []; for (let i = 0; i < 12; i++) for (const y of [0, 1.62]) RING.push([2.25 * cos(i * PI / 6), y, 2.25 * sin(i * PI / 6)])
  function freeCam(az, el) { const r = 6.7, c = cos(el * RAD), pos = around(az, r * c, 0.8 + r * sin(el * RAD)), tgt = [0, 0.8, 0], a = fit(pos, tgt, CAR), b = fit(pos, tgt, RING), f = min(a.f, b.f * 1.18), k = f / a.f, fr = frameOf(), mx = fr.x + fr.w / 2, my = fr.y + fr.h / 2; return { pos, tgt, f, cx: mx + (a.cx - mx) * k, cy: my + (a.cy - my) * k, near: 0.2 } }
  // drive: [t, azimuth, distance, height, look x, look y]
  const PATH = [[0, 78, 6.4, 0.95, 0, 0.8], [0.18, 52, 5.9, 0.66, 0.1, 0.78], [0.36, 27, 5.7, 0.55, 0.2, 0.75], [0.5, 9, 6.0, 0.62, 0.3, 0.75], [0.6, 0, 6.8, 0.95, 0.5, 0.7], [0.72, -5, 8.8, 2.9, 1.5, 0.4], [0.86, -1, 10.6, 5.2, 2.7, 0], [1, 1.5, 11.0, 5.9, 3.0, 0]]
  const spline = t => { let i = 0; while (i < PATH.length - 2 && t > PATH[i + 1][0]) i++; const a = PATH[max(0, i - 1)], b = PATH[i], c = PATH[i + 1], d = PATH[min(PATH.length - 1, i + 2)], h = c[0] - b[0], u = clamp((t - b[0]) / h); return b.map((_, k) => { const m0 = i ? (c[k] - a[k]) / (c[0] - a[0]) * h : 0, m1 = i < PATH.length - 2 ? (d[k] - b[k]) / (d[0] - b[0]) * h : 0, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * c[k] + (u3 - u2) * m1 }) }
  function driveCam(t) {
    const [, az, r, h0, lx, ly] = spline(t), fr = frameOf(), tall = clamp((fr.h / fr.w - 0.55) / 1.1), len = lerp(3.5, 5.7, tall), up = smooth(0.6, 0.86, t), h = lerp(h0, lerp(3.7, 8.4, tall), up * smooth(0.6, 1, t * 1.1)), pos = around(az, r - up * lerp(1.6, 0.6, tall), h), tgt = [lx, ly, 0]; U.uWordLen.value = len
    const A = fit(pos, tgt, CAR, fr); if (!up) return A
    const B = fit(pos, tgt, [...CAR.filter(p => p[1] > 0.5), ...words(len)], fr); return { pos, tgt, f: exp(lerp(Math.log(A.f), Math.log(B.f), up)), cx: lerp(A.cx, B.cx, up), cy: lerp(A.cy, B.cy, up) }
  }
  const box = (a, b) => { const o = []; for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) o.push([x, y, z]); return o }
  const SHOTS = {
    front: { az: 38, r: 6.2, h: 1.5, tgt: [0, 0.85, 0], pts: CAR }, driver: { az: 90, r: 6.6, h: 1.35, tgt: [0, 0.85, 0], pts: CAR }, rear: { az: 218, r: 6.2, h: 1.5, tgt: [0, 0.85, 0], pts: CAR }, passenger: { az: 270, r: 6.6, h: 1.35, tgt: [0, 0.85, 0], pts: CAR },
    inside: { pos: [-0.06, 1.40, -0.84], tgt: [0.55, 1.06, 0.10], pts: box([0.42, 0.78, -0.5], [0.6, 1.32, 0.42]), near: 0.03 },
    odometer: { pos: [0.02, 1.27, -0.36], tgt: [0.6, 1.17, -0.36], pts: box([0.57, 1.08, -0.53], [0.59, 1.26, -0.19]), near: 0.03 },
    damage: { pos: [3.35, 0.62, -1.75], tgt: [1.7, 0.5, -0.72], pts: box([1.0, 0.03, -0.92], [2.05, 0.92, -0.6]) },
  }
  const solve = name => { const s = SHOTS[name] || SHOTS.front, pos = s.pos || around(s.az, s.r, s.h), c = fit(pos, s.tgt, s.pts); c.near = s.near || 0.08; c.az = s.az ?? ((atan2(-pos[2], pos[0]) / RAD) + 360) % 360; c.r = hypot(pos[0], pos[2]); c.in = !!s.near; return c }
  // slide around the car, never through it
  function between(a, b, k) {
    if (a.in || b.in) { // step up to the driver's window first, then lean in
      const door = { ...solve('inside'), pos: [-0.2, 1.42, -1.75], in: false }; door.az = (atan2(1.75, -0.2) / RAD + 360) % 360; door.r = hypot(0.2, 1.75); door.f *= 1.2
      if (a.in && b.in) return straight(a, b, k)
      return a.in ? (k < 0.42 ? straight(a, door, k / 0.42) : between(door, b, (k - 0.42) / 0.58)) : k < 0.58 ? between(a, door, k / 0.58) : straight(door, b, (k - 0.58) / 0.42)
    }
    let d = b.az - a.az; d -= 360 * Math.round(d / 360); if (abs(abs(d) - 180) < 1) d = 180; const az = a.az + d * k, c = abs(cos(az * RAD)), s = abs(sin(az * RAD)), clear = 1 / hypot(c / 3.1, s / 1.72), r = max(lerp(a.r, b.r, k), min(clear, max(a.r, b.r))), o = straight(a, b, k)
    o.pos = around(az, r, lerp(a.pos[1], b.pos[1], k)); return o
  }
  const straight = (a, b, k) => ({ pos: a.pos.map((v, i) => lerp(v, b.pos[i], k)), tgt: a.tgt.map((v, i) => lerp(v, b.tgt[i], k)), f: exp(lerp(Math.log(a.f), Math.log(b.f), k)), cx: lerp(a.cx, b.cx, k), cy: lerp(a.cy, b.cy, k), near: min(a.near || 0.08, b.near || 0.08) })

  // ---------- running ----------
  let on = false, raf = 0, dirty = true, last = 0, tShow = 0, azShow = 38, elShow = 6, glide = null, cut = true, dead = false; const pShow = { x: 0, y: 0 }
  const api = { lost: false, frames: 0, ms: 0, renderer, camera }
  function poseShadow(day) {
    // the shadow picture only covers what matters, and is only redrawn when the sun or he moves
    const hero = S.shot === 'hero', key = [hero && garry.position.x.toFixed(3) + garry.position.z.toFixed(3), sun.position.x.toFixed(2), sun.position.y.toFixed(2), sun.position.z.toFixed(2)].join()
    garry.visible = hero; if (key === shadowFor || day <= 0) return; shadowFor = key
    const c = sun.shadow.camera, r = hero ? 5.2 : 4.4; sun.target.position.set(hero ? 1.0 : -0.6, 0, hero ? garry.position.z * 0.35 : 0.3); sun.position.add(sun.target.position); sun.target.updateMatrixWorld(); c.left = -r; c.right = r; c.top = hero ? 4.6 : 3.4; c.bottom = hero ? -4.6 : -3.4; c.near = 1; c.far = 30; c.updateProjectionMatrix(); renderer.shadowMap.needsUpdate = true
  }
  function draw(now) {
    const dt = clamp((now - last) / 1000, 0, 0.1); last = now; let more = false
    const ease = (a, b, k) => { if (reducedMotion || cut) return b; const v = a + (b - a) * (1 - exp(-dt * k)); if (abs(v - b) < 0.0004) return b; more = true; return v }
    tShow = ease(tShow, S.t, 14); pShow.x = ease(pShow.x, reducedMotion ? 0 : S.pointer.x, 5); pShow.y = ease(pShow.y, reducedMotion ? 0 : S.pointer.y, 5)
    let cam
    if (paintTo) { const c = paintM.color, k = reducedMotion ? 1 : 1 - exp(-dt * 7); c.lerp(paintTo, k); if (abs(c.r - paintTo.r) + abs(c.g - paintTo.g) + abs(c.b - paintTo.b) < 0.002) { c.copy(paintTo); paintTo = null } else more = true }
    if (S.shot === 'drive') { apply(tShow); cam = driveCam(tShow) }
    else if (S.shot === 'free') { azShow = ease(azShow, S.az, 9); elShow = ease(elShow, S.el, 9); apply(tShow); U.uWordLen.value = 4.4; cam = freeCam(azShow, elShow) }
    else {
      apply(0)
      if (S.shot === 'angle') {
        setSun(38, 44, 5.0)
        const goal = solve(S.angle); if (cut || reducedMotion || !glide) glide = { to: S.angle, from: goal, k: 1 }
        else if (glide.to !== S.angle) glide = { to: S.angle, from: { ...glide.now }, k: 0 }
        if (glide.k < 1) { glide.k = min(1, glide.k + dt / 0.95); more = true }
        const k = glide.k, e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2; cam = k >= 1 ? goal : between(glide.from, goal, e)
        cam.az = (atan2(-cam.pos[2], cam.pos[0]) / RAD + 360) % 360; cam.r = hypot(cam.pos[0], cam.pos[2]); cam.in = k >= 1 ? goal.in : cam.r < 1.3 && abs(cam.pos[2]) < 1.2; glide.now = cam
      } else cam = heroCam(tShow, pShow)
    }
    if (S.shot !== 'angle') glide = null
    wall.position.z = S.shot === 'hero' && W >= 700 ? -8 : 6.2 // on wide screens the building would cover the end of his name
    { const low = S.shot === 'hero' ? lerp(1, 0.6, clamp((W / H - 0.8) / 0.6)) : 1; if (trees.scale.y !== low) { trees.scale.y = low; trees.position.y = treeH * low / 2 - 0.25 } } // the name stands above the trees on wide screens
    cut = false; U.uOpen.value = S.shot === 'angle' && hypot(cam.pos[0], cam.pos[2]) < 2 ? 1 : 0; aim(cam); poseShadow(sun.intensity); renderer.render(scene, camera); api.frames++; return more
  }
  // A phone that can't keep up gets a slightly softer picture instead of a stuttering one.
  let eased = 1, pace = 16, paced = 0, chained = false
  function watch(gap) {
    if (gap > 200) { paced = 0; return }
    pace += (gap - pace) * 0.1
    if (++paced > 30 && pace > 38 && eased > 0.7) { eased *= 0.8; paced = 0; pace = 16; resize() }
  }
  function loop(now) { raf = 0; if (!on || dead || api.lost) return; if (chained) watch(now - last); const t = performance.now(); if (now - last > 200) last = now - 16; dirty = false; const more = chained = draw(now); api.ms = performance.now() - t; if (more || dirty) kick() }
  const kick = () => { dirty = true; if (on && !raf && !dead && !api.lost) raf = requestAnimationFrame(loop) }
  function resize() { if (dead) return; W = max(1, canvas.clientWidth || innerWidth); H = max(1, canvas.clientHeight || innerHeight); dpr = max(0.8, min(devicePixelRatio || 1, weak ? 1.5 : 2) * eased); renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); shadowFor = ''; if (on) { last = performance.now() - 16; dirty = false; if (draw(performance.now())) kick() } else dirty = true }
  function set(o) {
    if (!o || typeof o !== 'object' || dead) return
    if (['hero', 'drive', 'angle', 'free'].includes(o.shot) && o.shot !== S.shot) { S.shot = o.shot; cut = true }
    if ('t' in o) S.t = clamp(num(+o.t, S.t)); if ('az' in o) S.az = num(+o.az, S.az); if ('el' in o) S.el = clamp(num(+o.el, S.el), 0, 38); if (o.paint) paintTo = o.paint === 'black' ? BLACK.clone() : new THREE.Color(o.paint); if (o.frame && typeof o.frame === 'object') S.frame = o.frame; else if (o.frame === null) S.frame = null
    for (const k of ['horizonY', 'personPx', 'personX']) if (k in o) S[k] = num(o[k], S[k]); if (Object.hasOwn(SHOTS, o.angle)) S.angle = o.angle
    if (o.pointer && typeof o.pointer === 'object') S.pointer = { x: clamp(num(o.pointer.x, 0), -1, 1), y: clamp(num(o.pointer.y, 0), -1, 1) }
    kick()
  }
  const onLost = e => { e.preventDefault(); api.lost = true; cancelAnimationFrame(raf); raf = 0; try { opts.onLost && opts.onLost() } catch {} }
  const onBack = () => { api.lost = false; shadowFor = ''; try { bakeEnv(); cut = true; kick(); opts.onRestored && opts.onRestored() } catch { api.lost = true } }
  canvas.addEventListener('webglcontextlost', onLost); canvas.addEventListener('webglcontextrestored', onBack)
  Object.assign(api, {
    set, resize, start() { if (on || dead) return; on = true; last = performance.now() - 16; kick() }, stop() { on = false; cancelAnimationFrame(raf); raf = 0 },
    // the picture with every change finished, sky left see-through
    snap(paintInto) { if (dead || api.lost) return false; if (paintTo) { paintM.color.copy(paintTo); paintTo = null } cut = true; draw(performance.now()); paintInto(canvas); return true },
    dispose() { if (dead) return; api.stop(); dead = true; canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onBack); garbage.forEach(g => g.dispose && g.dispose()); envs.forEach(e => e.dispose()); sun.shadow.map && sun.shadow.map.dispose(); renderer.dispose() },
    look: { U, sun, scene, SHOTS, PATH, redraw: () => { shadowFor = ''; cut = true; kick() } },
  })
  try { resize(); apply(0); aim(heroCam(0, pShow)); poseShadow(1); jeep.visible = false; renderer.render(scene, camera); shadowFor = ''; bakeEnv(); apply(0); await renderer.compileAsync(scene, camera); last = performance.now(); draw(last) } catch (e) { api.dispose(); throw e }
  try { onProgress(1) } catch {}
  return api
}
