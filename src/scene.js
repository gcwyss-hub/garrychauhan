// The real-time 3D lot: Garry's Jeep on sunny concrete, day to night, and the photo angles for the appraisal.
// World: metres, y up. The Jeep points along +x, its left (driver's) side is -z, the dealership wall is behind it.
import { SPOT, ROWX } from './lib/lot.js'
import * as THREE from 'three'
import antonUrl from '@fontsource/anton/files/anton-latin-400-normal.woff2?url'

const { PI, sin, cos, atan2, hypot, exp, min, max, abs } = Math
const clamp = (v, a = 0, b = 1) => min(b, max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const fl = v => v.toFixed(3) // number for a shader
const NBULB = 28
const RAD = PI / 180 // width of one parking spot; where the parked row stands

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
uniform sampler2D uGroundAo; uniform vec3 uSun; uniform float uSunK, uApart; uniform vec4 uCar;
// world to car: where a spot on the ground is, seen from the Jeep (uCar = x, z, cos, sin of its heading)
vec2 carDir(vec2 d){ return vec2(d.x * uCar.z + d.y * uCar.w, d.y * uCar.z - d.x * uCar.w); }
vec2 inCar(vec2 p){ return carDir(p - uCar.xy); }
// soft shadow a parked car throws, seen from above (box pushed away from the sun)
float carBox(vec2 p){ vec2 q = abs(p) - vec2(1.95, .72); return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
float carSunV(vec2 p, vec2 v){ float d = 9.; for(int i=0;i<5;i++){ float h = .28 + float(i) * .3; d = min(d, carBox(p - v * h) + max(0., h - 1.) * .55); } return smoothstep(-.03, .07, d); }
float carSun(vec2 p){ return carSunV(p, -uSun.xz / max(uSun.y, .12)); }
// fog: far things let the sky behind the canvas through
uniform float uHaze; float haze_(float d){ return uHaze * (1. - exp(-pow(d / 38., 1.4))); }
float carAo(vec2 p){ vec2 q = p / vec2(6.4, 4.) + .5; return mix(1., textureLod(uGroundAo, clamp(q, 0., 1.), 0.).r, step(max(abs(q.x - .5), abs(q.y - .5)), .5)); }
`
// Every part of the Jeep can move and turn on its own: a turn (quaternion) and a shift, in the model's own units.
export const NPART = 20
const GLSL_PART = /* glsl */ `
uniform vec4 uPartQ[${NPART}], uPartT[${NPART}]; attribute float aPart;
vec3 partTurn(vec3 v, int i){ vec4 q = uPartQ[i]; return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`
const GLSL_ENV = /* glsl */ `
uniform sampler2D uEnvN; uniform float uNight, uGrey; uniform vec3 uEnvTint;
vec4 env2(sampler2D day, vec3 d, float r){ vec3 a = textureCubeUV(day, d, r).rgb * uEnvTint; a = mix(a, vec3(dot(a, vec3(.25, .5, .25))) * vec3(.93, 1., 1.08) * 1.25 + vec3(.05, .055, .062) * max(d.y, 0.), uGrey); vec3 b = textureCubeUV(uEnvN, d, r).rgb; return vec4(mix(a, b, uNight), 1.); }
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
  // one lost file gets a second try before the page gives up on the 3D
  const twice = f => f().catch(() => new Promise(r => setTimeout(r, 900)).then(f))
  const get = (name, w) => twice(() => fetched(name, w)), pic = (url, w) => twice(() => picture(url, w))
  const fetched = async (name, w) => {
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
  const picture = (url, w) => { weights[url] = w; return new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => { tell(url, 1); ok(i) }; i.onerror = () => no(new Error('missing ' + url)); i.src = url }) }
  const tex = (img, { srgb = true, wrap = false, flip = false, an = 1 } = {}) => { const t = new THREE.Texture(img); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = flip; t.anisotropy = an; t.needsUpdate = true; return t }
  const font = (async () => { try { const f = new FontFace('AntonLot', `url(${antonUrl})`); await f.load(); document.fonts.add(f) } catch {} })()
  let data
  try {
    data = await Promise.all([
      get('jeep.json', 3).then(b => JSON.parse(new TextDecoder().decode(b))), get('jeep.bin', 2153).then(unzip), get('jeep-ao.bin', 121).then(unzip), get('lot-car.bin', 86).then(unzip),
      ...['t0', 't1', 't2', 't3'].map((n, i) => pic(dir + n + '.webp', [151, 8, 9, 20][i])), pic(dir + 'concrete.webp', 100), pic(dir + 'ground-ao.webp', 2), pic(dir + 'lot-wall.webp', 29), pic(dir + 'lot-trees.webp', 22), pic(base + 'img/garry.webp', 92).catch(() => Object.assign(document.createElement('canvas'), { width: 652, height: 1500 })), font, // only his shadow needs it
    ])
  } catch (e) { renderer.dispose(); throw e }
  const [J, bin, aoRaw, lotRaw, i0, i1, i2, i3, iConcrete, iAo, iWall, iTrees, iGarry] = data

  // ---------- shared switches ----------
  const U = {
    uNight: { value: 0 }, uEnvTint: { value: new THREE.Color(1, 1, 1) }, uEnvN: { value: null }, uGroundAo: { value: null }, uSun: { value: new THREE.Vector3(1, 1, 0) }, uSunK: { value: 1 },
    uLamp: { value: 0 }, uTail: { value: 0 }, uPaint: { value: 0 }, uCap: { value: 0 }, uOpen: { value: 0 }, uWords: { value: null }, uCracks: { value: null }, uWordLen: { value: 5.7 }, uConc: { value: null }, uPool: { value: 0 }, uWallTint: { value: new THREE.Color(1, 1, 1) },
    uCar: { value: new THREE.Vector4(0, 0, 1, 0) }, uApart: { value: 0 }, uGrey: { value: 0 }, uHaze: { value: 0 }, uPartQ: { value: Array.from({ length: NPART }, () => new THREE.Vector4(0, 0, 0, 1)) }, uPartT: { value: Array.from({ length: NPART }, () => new THREE.Vector4()) },
    uWet: { value: 0 }, uFrost: { value: 0 }, uRain: { value: 0 }, uTime: { value: 0 }, uMirror: { value: null }, uMirrorM: { value: new THREE.Matrix4() }, uMirrorOn: { value: 0 }, uSpot: { value: new THREE.Vector4(0, 0, 0, 0) },
    uBulb: { value: Array.from({ length: NBULB }, () => new THREE.Vector4()) }, uBulbN: { value: 0 }, uBulbK: { value: 0 },
  }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.08, 260), garbage = []
  const keep = o => (garbage.push(o), o)
  const sun = new THREE.DirectionalLight(0xffffff, 5.4)
  sun.castShadow = true; sun.shadow.mapSize.setScalar(weak ? 1024 : 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.012; sun.shadow.radius = 3.4
  scene.add(sun, sun.target)

  // ---------- the Jeep ----------
  const jeep = new THREE.Group(); scene.add(jeep)
  const patch = (m, { atlas = false, glass = 0, inst = false, car = false, pipe = false } = {}) => {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAo; varying float vAo; varying vec3 vW, vR; uniform float uApart;' + (car ? GLSL_PART : '') + (inst ? 'attribute vec4 aCol; varying vec4 vCol;' : ''))
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>' + (car ? '\nint part_ = int(aPart + .5); objectNormal = partTurn(objectNormal, part_);' : ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = position * 5.;' + (car ? '\ntransformed = partTurn(transformed, part_) + uPartT[part_].xyz;' : ''))
        .replace('#include <project_vertex>', `#include <project_vertex>\nvAo = ${car ? 'mix(aAo, max(aAo, .62), uApart)' : 'aAo'}; vec4 wp_ = vec4(transformed, 1.); ${inst ? `wp_ = instanceMatrix * wp_; vCol = vec4(aCol.rgb * aCol.rgb, fract(aCol.a * 255. / 128.)); if (aCol.a > .5) vCol.rgb = instanceColor.rgb; else if (aCol.a < .035 && aCol.b > aCol.r + .02) vCol = vec4(.010, .013, .018, .10);` : ''} vW = (modelMatrix * wp_).xyz;`)
      let f = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo; varying vec3 vW, vR; uniform float uLamp, uTail, uWet, uRain, uTime;' + (inst ? 'varying vec4 vCol;\n#ifndef USE_ENVMAP\nuniform float uNight;\n#endif\n' : '') + GLSL_LOT)
        .replace('#include <envmap_physical_pars_fragment>', envPars)
        // what the car sees of itself: vertex sky-visibility for soft light, and its own shadow on the concrete for mirror reflections
        .replace('#include <aomap_fragment>', `
          reflectedLight.indirectDiffuse *= vAo;
          vec3 rw_ = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, normal), viewMatrix); float so_ = smoothstep(.0, .42, vAo); vec3 pool_ = vec3(0.);
          ${inst ? `reflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(mix(4., .022, uNight))); { vec2 lc_ = inCar(vW.xz) - vec2(2., 0.); float ld_ = length(lc_), la_ = lc_.y / max(lc_.x, .1); vec3 ln_ = transformDirectionByInverseViewMatrix(normal, viewMatrix); vec2 lb_ = normalize(uCar.xy - vW.xz); reflectedLight.directDiffuse += (diffuseColor.rgb * .8 + .035) * vec3(1., .97, .9) * uLamp * step(.2, lc_.x) * exp(-la_ * la_ * 2.2) * 26. / (3. + ld_ * ld_) * max(dot(ln_.xz, lb_), 0.) * smoothstep(2.1, .7, vW.y); }` : `if (rw_.y < -.01) { vec2 h_ = inCar(vW.xz + rw_.xz * (vW.y / -rw_.y)); so_ *= mix(1., mix(mix(.2, 1., mix(1., carSunV(h_, -carDir(uSun.xz) / max(uSun.y, .12)), uSunK)) * carAo(h_), 1., uApart), smoothstep(-.01, -.09, rw_.y)); float q2_ = max(h_.x - 2., 0.); pool_ = vec3(1., .97, .92) * uLamp * smoothstep(.3, 1.3, q2_) / (1. + pow(q2_ / 3.3, 2.7)) * exp(-h_.y * h_.y * .09); }
          { vec3 wn_ = transformDirectionByInverseViewMatrix(normal, viewMatrix); wn_.xz = carDir(wn_.xz); float up_ = max(dot(wn_, vec3(.80, -.6, 0.)), 0.) + .25 * max(wn_.x, 0.); reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1., .97, .92) * uLamp * up_ * ${car ? 'smoothstep(.6, 2.2, vR.x)' : '.7'} * smoothstep(0., .3, vAo); }
          reflectedLight.indirectSpecular += pool_ * .62 * (.04 + .96 * pow(1. - saturate(dot(normal, geometryViewDir)), 5.)) * smoothstep(.75, .05, roughnessFactor) * smoothstep(.05, .4, vAo);`}
          reflectedLight.indirectSpecular *= so_;
          #ifdef USE_CLEARCOAT
            clearcoatSpecularIndirect *= so_;
          #endif`)
      if (inst) f = f.replace('#include <color_fragment>', 'diffuseColor.rgb = vCol.rgb;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(vCol.a, .06);')
      if (inst) f = f.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor *= 1. - haze_(length(vViewPosition));')
      // the end of the exhaust is a dull pipe, not chrome
      if (pipe) f = f.replace('#include <map_fragment>', '#include <map_fragment>\nif (vR.x < -1.6 && vR.x > -1.96 && vR.y < .46 && abs(vR.z) < .5) diffuseColor.rgb = vec3(.06);')
      if (atlas) f = f.replace('#include <emissivemap_fragment>', `
          vec2 q_ = fract(vMapUv); vec3 k_ = diffuseColor.rgb; float l_ = dot(k_, vec3(.3, .6, .1));
          if (vR.x > 1.5 && q_.x < .578 && q_.y > .365 && q_.y < .55) {
            float a_ = exp(-pow(length((q_ - vec2(.105, .452)) / vec2(.062, .034)), 4.)) + exp(-pow(length((q_ - vec2(.435, .455)) / vec2(.085, .05)), 4.)), b_ = exp(-pow(length((q_ - vec2(.32, .452)) / vec2(.055, .045)), 4.));
            float d_ = smoothstep(.55, .9, l_) * step(q_.y, .47);
            totalEmissiveRadiance += vec3(1., .93, .82) * uLamp * (a_ * (1.2 + 9. * l_) + b_ * 2.6 * l_ + d_ * 1.6 + l_ * .5);
            roughnessFactor = .12; diffuseColor.rgb = mix(vec3(l_), diffuseColor.rgb, .3) * vec3(.86, .82, .74);
          }
          if (vR.x > .3 && vR.x < 1. && q_.x > .68 && q_.y < .12) { totalEmissiveRadiance += k_ * 1.5; roughnessFactor = .5; }
          if (vR.x < -1.4 && q_.x < .58 && q_.y > .565 && q_.y < .75) { float r_ = smoothstep(.02, .2, k_.r - k_.g * 1.6); totalEmissiveRadiance += vec3(1.5, .035, .02) * r_ * uTail * (.35 + k_.r * 3.); roughnessFactor = .1; }`)
      if (glass) f = f.replace('void main() {', 'uniform float uOpen;\nvoid main() { if (uOpen > .5 && vW.z < -.60 && vW.z > -.93 && vW.x > -.42 && vW.x < 1.05 && vW.y > 1.) discard;').replace('#include <opaque_fragment>', `
          vec3 sp_ = totalSpecular * (1. - .93 * uOpen); float fr_ = pow(1. - saturate(dot(normal, geometryViewDir)), 5.); float da_ = diffuseColor.a * (1. - .8 * uOpen); gl_FragColor = vec4(sp_ + totalDiffuse * da_, clamp(da_ + fr_ * .75 * (1. - .6 * uOpen), 0., 1.));`).replace('#include <premultiplied_alpha_fragment>', '')
      s.fragmentShader = f
    }
    m.customProgramCacheKey = () => 'lot' + +atlas + glass + +inst + +car + +pipe; return keep(m)
  }
  // atlas without the foreign-language screen and plate
  const fix = document.createElement('canvas'); fix.width = fix.height = 1024
  { const g = fix.getContext('2d'); g.drawImage(i0, 0, 0, 1024, 1024); const gr = g.createLinearGradient(690, 150, 1000, 330); gr.addColorStop(0, '#0b0e13'); gr.addColorStop(0.5, '#151a22'); gr.addColorStop(1, '#07090c'); g.fillStyle = gr; g.fillRect(692, 152, 316, 152); g.fillStyle = '#020203'; g.fillRect(786, 6, 102, 34); g.fillRect(826, 80, 40, 14); g.fillStyle = '#17181a'; g.fillRect(0, 818, 660, 206) }
  const maps = [tex(fix, { wrap: true, an: aniso }), tex(i1, { wrap: true }), tex(i2, { wrap: true, an: 4 }), tex(i3, { wrap: true })]; maps.forEach(keep)
  const look = { // material number: [colour, roughness, metalness]
    1: [0x101114, 0.5, 0], 2: [0x0c0c0d, 0.6, 0], 4: [0x85878a, 0.4, 1], 5: [0xc9ccd0, 0.16, 1], 6: [0xd8dde2, 0.02, 1], 7: [0x0b0b0c, 0.34, 0], 12: [0x2a2a2c, 0.62, 0], 14: [0x1c1c1e, 0.6, 0], 18: [0x040405, 0.12, 0], 19: [0x2e2e2f, 0.86, 0], 10: [0x232326, 0.62, 0],
  }
  const depthM = keep(new THREE.MeshDepthMaterial({ side: 2 })); depthM.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + GLSL_PART).replace('#include <begin_vertex>', '#include <begin_vertex>\nint part_ = int(aPart + .5); transformed = partTurn(transformed, part_) + uPartT[part_].xyz;') }
  let aoAt = 0, paintM = null, paintTo = null; const BLACK = new THREE.Color(0.0042, 0.0046, 0.0058)
  for (const p of J.parts) {
    const m = J.mats[p.m], g = keep(new THREE.BufferGeometry())
    const pb = new THREE.InterleavedBuffer(new Int16Array(bin, p.p, p.n * 4), 4); g.setAttribute('position', new THREE.InterleavedBufferAttribute(pb, 3, 0, true)); g.setAttribute('aPart', new THREE.InterleavedBufferAttribute(pb, 1, 3, false))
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
    if (p.m === 8) mat = paintM = patch(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.0042, 0.0046, 0.0058), roughness: 0.5, metalness: 0, specularIntensity: 0.22, clearcoat: 1, clearcoatRoughness: 0.03, side: 2 }), { car: true })
    else if (m.b) mat = patch(new THREE.MeshStandardMaterial({ color: p.m === 15 ? 0x000000 : 0x06090a, roughness: 0.02, metalness: 0, transparent: true, premultipliedAlpha: true, depthWrite: false, opacity: p.m === 15 ? 0.02 : 0.3, envMapIntensity: p.m === 15 ? 0.45 : 1, side: 2 }), { glass: 1, car: true })
    else { const l = look[p.m]; mat = patch(new THREE.MeshStandardMaterial({ color: m.t != null ? 0xffffff : l ? l[0] : new THREE.Color(m.c[0], m.c[1], m.c[2]), map: m.t != null ? maps[+m.t] : null, roughness: l ? l[1] : p.m === 0 ? 0.35 : 0.6, metalness: l ? l[2] : 0, side: 2 }), { atlas: p.m === 0, car: true, pipe: p.m === 11 }) }
    if (p.m === 11) mat.color.setScalar(3.2); if (p.m === 9 || p.m === 13) mat.color.setScalar(1.7)
    const o = new THREE.Mesh(g, mat); o.scale.setScalar(J.R); o.name = 'm' + p.m; o.receiveShadow = !m.b; o.castShadow = !m.b && ![1, 6, 9, 10, 12, 14].includes(p.m); o.renderOrder = m.b ? 5 : 0; o.frustumCulled = false; o.customDepthMaterial = depthM; jeep.add(o)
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
  { const g = keep(new THREE.CylinderGeometry(0.4, 0.4, 0.02, 20)); g.setAttribute('aAo', new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count).fill(12), 1, true)); const m = patch(new THREE.MeshStandardMaterial({ color: 0x030303, roughness: 0.9 })), im = new THREE.InstancedMesh(g, m, 4), M = new THREE.Matrix4().makeRotationX(PI / 2); [[1.31, 0.6], [1.31, -0.6], [-1.33, 0.6], [-1.33, -0.6]].forEach(([x, z], i) => { M.setPosition(x, 0.42, z); im.setMatrixAt(i, M) }); im.frustumCulled = false; m.customProgramCacheKey = () => 'tub'; const ob = m.onBeforeCompile; m.onBeforeCompile = s => { ob(s); s.vertexShader = s.vertexShader.replace('vec4 wp_ = vec4(transformed, 1.);', 'vec4 wp_ = instanceMatrix * vec4(transformed, 1.);').replace('vR = position * 5.;', 'vR = position * 5.; transformed.xz *= 1. - uApart;') }; jeep.add(im) }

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
      varying vec3 vW; uniform sampler2D uConc, uWords; uniform sampler2D uCracks; uniform float uFrost, uLamp, uTail, uPaint, uCap, uPool, uWordLen, uWet, uRain, uTime, uMirrorOn, uBulbN, uBulbK; uniform sampler2D uMirror; uniform mat4 uMirrorM; uniform vec4 uSpot, uBulb[${NBULB}];
#ifndef USE_ENVMAP
uniform float uNight;
#endif
${GLSL_LOT}
      float paintK, aoK, sunK2, pud_; vec3 bump_; float mottle_; vec2 pc_;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + 1.), f.x), f.y); }
      // rings where drops land
      vec2 rings(vec2 p, float s, float t){ vec2 q = p * s, id = floor(q), f = fract(q) - .5; float r = h21(id), k = t + r, n = floor(k), u = k - n; vec2 c = (vec2(h21(id + n * .37), h21(id.yx + n * .71)) - .5) * .5, d = f - c; float l = length(d) + 1e-4, w = l - u * .42; return d / l * sin(w * 70.) * exp(-w * w * 900.) * (1. - u) * step(.25, h21(id + n)); }
      // thin line that stays clean at any distance
      float ln(float d, float w, float fw){ return clamp((w - abs(d)) / max(fw, 1e-4) + .5, 0., 1.) * min(1., 2. * w / max(fw, 1e-4) + .0); }
      float rep(float v, float n){ return (fract(v / n + .5) - .5) * n; }
      vec3 beam(vec2 p, float z, vec3 n){ vec3 l = vec3(1.98, .82, z) - vec3(p.x, 0., p.y); float dx = -l.x, d = length(l.xz); if (dx < .05) return vec3(0.); float h = l.z / dx * -1. - z * .06;
        float g = .62 * exp(-pow(h / .30, 2.)) + .5 * exp(-pow(h / .78, 2.)); g *= 1. + .10 * sin(h * 23. + z * 5.) * exp(-h * h * 3.);
        float fall = smoothstep(.22, 1.15, d) / (1. + pow(d / 3.3, 2.7)); float nl = max(dot(n, normalize(l * vec3(1., 1.5, 1.))), 0.) / max(normalize(l * vec3(1., 1.5, 1.)).y, .02);
        return vec3(1., .985, .955) * g * fall * clamp(nl, 0., 2.6); }`)
      .replace('#include <map_fragment>', `
      vec2 p = vW.xz; float dist = length(vViewPosition); pc_ = inCar(p);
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
      if (uFrost > 0.) { float sn_ = smoothstep(.20, .50, vn(p * .5 + 1.3) * .5 + vn(p * 1.7) * .28 + c.g * .3) * uFrost * mix(.35, 1., smoothstep(.50, .96, carAo(pc_) + (vn(p * 2.6) - .5) * .22)); col = mix(col, vec3(.80, .84, .90), sn_ * .9); }
      if (uSpot.w > 0.) { vec2 sq = abs(p - uSpot.xy); float ed = max(sq.x - 2.72, sq.y - 1.32), yl = smoothstep(fw.y + .055, .055, abs(ed)) , fi = smoothstep(.02, -.02, ed) * (.5 + .5 * smoothstep(-.9, 0., ed)); vec3 yc = mix(vec3(1., .86, 0.), vec3(.15, 1., .35), uSpot.z); col = mix(col, yc * .8, max(yl * .95, fi * .20) * uSpot.w); totalEmissiveRadiance += yc * (yl * .55 + fi * .05) * uSpot.w * (.75 + .25 * sin(uTime * 3.)); }
      pud_ = 0.; if (uWet > 0.) { float low_ = vn(p * .23 + 3.7) * .62 + vn(p * .61 + 9.1) * .28 + vn(p * 1.9) * .10; pud_ = smoothstep(.42, .70, low_ - (hgt - .5) * .16 - .04 * paintK) * uWet * mix(1., .35, smoothstep(10., 34., dist)); col *= mix(1., mix(.62, .44, pud_), uWet); }
      col = mix(col, vec3(dot(col, vec3(.3, .55, .15))) * vec3(1.02, 1., .97), .45 * uNight); if (uCap > .5) col = mix(col, vec3(dot(col, vec3(.3, .55, .15))) * vec3(.90, 1., 1.16), .85); diffuseColor.rgb = col;
      // shade under and beside the cars
      aoK = uCap > .5 ? 1. : mix(carAo(pc_), 1., uApart * .85); sunK2 = 1.;
      if (p.x < -11.) { float id = floor(p.y / ${SPOT} + .5); if (abs(id) < 5.5 && id != -2. && id != 3.) { vec2 lp = vec2(p.x - (${fl(ROWX)}), rep(p.y, ${SPOT})); aoK *= carAo(lp); } sunK2 = 1.; for (float k = -1.; k < 1.5; k += 1.) { float i2 = id + k; if (abs(i2) < 5.5 && i2 != -2. && i2 != 3.) sunK2 *= carSun(vec2(p.x - (${fl(ROWX)}), p.y - i2 * ${SPOT})); } }`)
      .replace('#include <normal_fragment_maps>', `
      { float o = 1. / 1024.; vec2 u1 = p / 1.45; float k = smoothstep(14., 3., dist) * (1. - .55 * paintK); vec2 gr = vec2(a.b - texture2D(uConc, u1 + vec2(o, 0.)).b, a.b - texture2D(uConc, u1 + vec2(0., o)).b) * 1.5 * k; gr *= 1. - .93 * pud_; if (uRain > 0. && dist < 16.) gr += (rings(p, 2.6, uTime * 1.5) + rings(p + 7.3, 4.1, uTime * 1.9) + rings(p.yx + 3.1, 6.3, uTime * 2.3) * .7) * uRain * mix(.05, .2, pud_) * smoothstep(12., 4., dist) * smoothstep(.022, .007, max(length(dFdx(p)), length(dFdy(p)))); bump_ = normalize(vec3(gr.x, 1., gr.y)); normal = normalize((viewMatrix * vec4(bump_, 0.)).xyz); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(roughness, .72, paintK), mix(.27, .05, pud_), uWet);')
      .replace('#include <aomap_fragment>', `
      reflectedLight.indirectDiffuse *= aoK * mix(vec3(1.), vec3(1.75, 1.35, 1.08), uSunK * uSunK); reflectedLight.indirectSpecular *= mix(aoK * .5, mix(aoK, 1., .5) * mix(.62, .9, pud_), uWet); reflectedLight.directDiffuse *= sunK2; reflectedLight.directSpecular *= sunK2 * .35;
      vec3 add = vec3(0.);
      vec3 bn_ = vec3(carDir(bump_.xz), bump_.y).xzy; if (uLamp > 0. && uApart < .5) add += (beam(pc_, .66, bn_) + beam(pc_, -.66, bn_)) * uLamp * 1.75;
      if (uTail > 0.) { float dt = length(vec2(pc_.x + 2.1, max(abs(pc_.y) - .6, 0.))); add += vec3(1., .03, .015) * uTail * .20 * smoothstep(-1.9, -2.9, pc_.x) * smoothstep(0., .35, dt) / (1. + dt * dt * 2.2); }
      if (uPool > 0.) { vec2 P4[4]; P4[0] = vec2(-14.2, -16.4); P4[1] = vec2(-22., 9.); P4[2] = vec2(13., -17.); P4[3] = vec2(13., 17.); for (int i = 0; i < 4; i++) { float d2 = dot(p - P4[i], p - P4[i]); add += vec3(1., .80, .54) * uPool * 15. / pow(d2 + 22., 1.5); } }
      if (uBulbN > 0.) { vec3 bl = vec3(0.); for (int i = 0; i < ${NBULB}; i++) { if (float(i) >= uBulbN) break; vec2 o = p - uBulb[i].xy; bl += vec3(1., .62, .26) * uBulb[i].z / (dot(o, o) * 5. + .10); } add += bl * uBulbK * .34; }
      reflectedLight.directDiffuse += diffuseColor.rgb * add * mix(1., aoK, .7);
      // the car and the lights seen again in the wet ground
      if (uMirrorOn > 0.) { vec4 mp = uMirrorM * vec4(vW, 1.); vec2 mu = mp.xy / mp.w + bump_.xz * vec2(.10, .16) * (.4 + pud_); float in_ = step(0., min(mu.x, mu.y)) * step(max(mu.x, mu.y), 1.); vec4 m_ = textureLod(uMirror, clamp(mu, 0., 1.), mix(3.2, .5, pud_) + 2.4 * smoothstep(9., 30., dist)) * in_; float F_ = .035 + .965 * pow(1. - saturate(dot(normal, geometryViewDir)), 5.), k_ = uWet * mix(.55, 1., pud_) * mix(1., .3, smoothstep(9., 30., dist));
        reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * (1. - m_.a * k_) + m_.rgb * F_ * k_ * 1.25; }`)
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor *= 1. - haze_(length(vViewPosition));')
  }
  const ground = new THREE.Mesh(keep(new THREE.CircleGeometry(78, 48)), groundM); ground.rotation.x = -PI / 2; ground.receiveShadow = true; ground.frustumCulled = false; scene.add(ground)

  // ---------- the real wall behind (from Garry's own footage) and trees around the lot ----------
  const backM = (map, glsl, extra) => keep(new THREE.ShaderMaterial({ transparent: true, toneMapped: false, side: 2, uniforms: { ...U, map: { value: map }, ...extra }, vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform sampler2D map; uniform vec3 uWallTint; uniform float uPool, uNight, uGrey, uHaze; float th_(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); } float tn_(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(th_(i), th_(i + vec2(1., 0.)), f.x), mix(th_(i + vec2(0., 1.)), th_(i + 1.), f.x), f.y); } void main(){ ${glsl} c.rgb = mix(c.rgb, vec3(dot(c.rgb, vec3(.3, .55, .15))) * .72 + vec3(.20, .225, .25) * (1. - uNight), uGrey * .62); c.a *= 1. - uHaze * (1. - exp(-pow(distance(cameraPosition, vW) / 38., 1.4))); gl_FragColor = c;\n#include <colorspace_fragment>\n}` }))
  const WALLX = -25.5, WK = 0.92, WM = 22.1134 * WK, HM = 6.732 * WK
  const wallT = keep(tex(iWall, { flip: true, an: aniso })), treeT = keep(tex(iTrees, { flip: true, an: 2 })); treeT.wrapS = THREE.MirroredRepeatWrapping
  const wallM = backM(wallT, `vec4 c = texture2D(map, vUv); if (vW.z < -${(1.35 * 22.1134 * 0.92 - 6.2 - 0).toFixed(1)} && vUv.y > .772) c.a = 0.; if (c.a < .01) discard; vec3 lamp = vec3(0.); for (int i = 0; i < 5; i++) { vec3 d = vW - vec3(${(WALLX + 0.5).toFixed(2)}, 3.0, -36. + float(i) * 11.); lamp += vec3(1., .74, .42) * exp(-length(d.zy * vec2(.55, .9))) * step(vW.y, 2.9); } c.rgb = c.rgb * (uWallTint + lamp * uPool * .55);`)
  const wall = new THREE.Group(), wg = keep(new THREE.PlaneGeometry(WM, HM))
  // picture runs left to right as you face it: its left end is the building's corner
  for (const [z, flip] of [[0, 1], [-WM, -1], [-2 * WM, 1]]) { const m = new THREE.Mesh(wg, wallM); m.position.set(WALLX, HM / 2, z); m.rotation.y = PI / 2; m.scale.x = flip; m.renderOrder = -2; wall.add(m) }
  wall.position.z = 6.2; scene.add(wall)
  // the same strip goes around six times: every stretch gets its own tree heights, and leaves catch light so it does not look painted
  const treeM = backM(treeT, `float an_ = atan(vW.z, vW.x) * 12., wt_ = .265; float hi_ = .80 + .13 * sin(an_ * 1.31 + .7) + .07 * sin(an_ * 3.17 + 2.1); vec2 tu_ = vec2(vUv.x + .035 * sin(an_ * .83 + 1.9), vUv.y > wt_ ? min(wt_ + (vUv.y - wt_) / hi_, .995) : vUv.y); vec4 c = texture2D(map, tu_); if (c.a < .01) discard;
    if (vUv.y > wt_) { vec2 lp_ = vec2(atan(vW.z, vW.x) * 76., vW.y); float px_ = max(fwidth(lp_.y), .001), lf_ = (tn_(lp_ * 2.3) - .5) * smoothstep(.45, .12, px_) + (tn_(lp_ * 5.9 + 7.) - .5) * smoothstep(.17, .05, px_) * .9 + (tn_(lp_ * 13. + 3.) - .5) * smoothstep(.08, .02, px_) * .7; c.rgb *= clamp(1. + lf_ * .75, .45, 1.6); c.rgb *= mix(.82, 1.06, smoothstep(.27, .75, vUv.y)); } c.rgb = mix(c.rgb, vec3(.30, .40, .52), .10 * (1. - uNight)) * uWallTint; c.rgb += vec3(1., .75, .45) * uPool * .012 * smoothstep(6., 0., vW.y);`)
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
    vertexShader: `attribute vec4 aG; varying vec2 vP; varying vec4 vC; uniform float uLamp, uTail, uPool; uniform vec4 uCar, uPartT[${NPART}]; void main(){ vP = position.xy * 2.; vec3 g_ = aG.xyz; vec3 to = cameraPosition - g_; if (aG.w < 1.5) { g_ += uPartT[aG.w < .5 ? 2 : 7].xyz * 5.; g_ = vec3(uCar.x + g_.x * uCar.z - g_.z * uCar.w, g_.y, uCar.y + g_.x * uCar.w + g_.z * uCar.z); to = cameraPosition - g_; to.xz = vec2(to.x * uCar.z + to.z * uCar.w, to.z * uCar.z - to.x * uCar.w); } to = normalize(to); vec4 m = viewMatrix * vec4(g_, 1.); float s = .5, k = 0.; vec3 c = vec3(1.);
      if (aG.w < .5) { float f = max(dot(to, vec3(.996, .0, sign(aG.z) * .08)), 0.); k = uLamp * (.10 + .55 * pow(f, 6.)); s = .62 + .5 * pow(f, 8.); c = vec3(1., .93, .82); } else if (aG.w < 1.5) { k = uTail * .30 * pow(max(-to.x, 0.), 1.5); s = .7; c = vec3(1., .06, .04); } else { k = uPool * .8; s = 1.9; c = vec3(1., .80, .52); }
      vC = vec4(c * k, 1.); m.xy += position.xy * s; m.z += .22; gl_Position = projectionMatrix * m; }`,
    fragmentShader: 'varying vec2 vP; varying vec4 vC; void main(){ float r = length(vP); float g = exp(-r * r * 7.) * .55 + exp(-r * r * 60.) * .6; g *= smoothstep(1., .7, r); vec3 c = vC.rgb * g; gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); }' }))
  const glowG = keep(new THREE.InstancedBufferGeometry()); { const q = new THREE.PlaneGeometry(1, 1); glowG.index = q.index; glowG.setAttribute('position', q.attributes.position); glowG.setAttribute('aG', new THREE.InstancedBufferAttribute(new Float32Array(GLOWS.flat()), 4)); glowG.instanceCount = GLOWS.length }
  const glow = new THREE.Mesh(glowG, glowM); glow.frustumCulled = false; glow.renderOrder = 9; scene.add(glow)

  // ---------- moving the parts ----------
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z), qT = new THREE.Quaternion(), eT = new THREE.Euler(), vT = V3(0, 0, 0)
  const PIVOT = { hood: [1.05, 1.1, 0], nose: [1.9, 0.7, 0], doorFL: [0.78, 0.8, -0.8], doorFR: [0.78, 0.8, 0.8], doorRL: [-0.26, 0.8, -0.8], doorRR: [-0.26, 0.8, 0.8], gate: [-1.6, 1.5, 0], tail: [-1.9, 0.7, 0], roof: [-0.6, 1.55, 0], screen: [0.7, 1.3, 0], wheelFL: [1.27, 0.36, -0.75], wheelFR: [1.27, 0.36, 0.75], wheelRL: [-1.35, 0.36, -0.75], wheelRR: [-1.35, 0.36, 0.75], seats: [-0.2, 0.9, 0], steer: [0.37, 1.02, -0.335], fenderL: [1.3, 0.8, -0.8], fenderR: [1.3, 0.8, 0.8], shell: [0, 0.7, 0], engine: [1.5, 0.72, 0] }
  const NAMES = [...(J.names || []), 'engine'], IDX = Object.fromEntries(NAMES.map((n, i) => [n, i]))
  // shift in metres, turn in degrees about the part's own middle
  function pose(name, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const i = IDX[name]; if (i == null || i >= NPART) return
    const c = PIVOT[name]; qT.setFromEuler(eT.set(rx * RAD, ry * RAD, rz * RAD, 'YXZ')); vT.fromArray(c).applyQuaternion(qT)
    U.uPartQ.value[i].set(qT.x, qT.y, qT.z, qT.w); U.uPartT.value[i].set((c[0] - vT.x + x) / J.R, (c[1] - vT.y + y) / J.R, (c[2] - vT.z + z) / J.R, 0)
  }
  const partPoint = (name, out = V3(0, 0, 0)) => { const i = IDX[name], q = U.uPartQ.value[i], t = U.uPartT.value[i]; return out.fromArray(PIVOT[name]).applyQuaternion(qT.set(q.x, q.y, q.z, q.w)).add(vT.set(t.x, t.y, t.z).multiplyScalar(J.R)) }
  const plates = [[frontPlate, 'nose', frontPlate.position.clone()], [rearPlate, 'gate', rearPlate.position.clone()]], plateTurn = plates.map(([o]) => o.quaternion.clone())
  const settle = () => plates.forEach(([o, n, p], k) => { const i = IDX[n]; if (i == null) return; const q = U.uPartQ.value[i], t = U.uPartT.value[i]; qT.set(q.x, q.y, q.z, q.w); o.quaternion.copy(qT).multiply(plateTurn[k]); o.position.copy(p).applyQuaternion(qT).add(vT.set(t.x, t.y, t.z).multiplyScalar(J.R)) })
  let engine = null, engineP = null
  // the engine is only fetched where someone gets to see it
  const addEngine = () => engineP ||= (async () => {
    const buf = await unzip(await get('engine.bin', 331)), h = new DataView(buf), nv = h.getUint32(0, true), ni = h.getUint32(4, true), sc = h.getFloat32(8, true); if (dead) return
    const P = new Int16Array(buf, 16, nv * 4), N = new Int8Array(buf, 16 + nv * 8, nv * 4), I = new Uint16Array(buf.slice(16 + nv * 12, 16 + nv * 12 + ni * 2)), ao = new Uint8Array(nv).fill(205), col = new Uint8Array(nv * 4), part = new Float32Array(nv).fill(19), L = [[92, 0.66], [20, 0.62], [120, 0.48], [10, 0.6]]
    for (let i = 0; i < nv; i++) { const [c, ro] = L[P[i * 4 + 3]] || L[0]; col.set([c, c, c * 1.01, ro * 255], i * 4); ao[i] = 90 + 140 * clamp(0.5 + N[i * 4 + 1] / 254) }
    const g = keep(new THREE.BufferGeometry()), k = 0.80 * sc, Q = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) { Q[i * 3] = (P[i * 4] / 32767 * k + PIVOT.engine[0]) / J.R; Q[i * 3 + 1] = (P[i * 4 + 1] / 32767 * k + PIVOT.engine[1]) / J.R; Q[i * 3 + 2] = P[i * 4 + 2] / 32767 * k / J.R }
    g.setAttribute('position', new THREE.BufferAttribute(Q, 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(N, 4), 3, 0, true)); g.setAttribute('aAo', new THREE.BufferAttribute(ao, 1, true)); g.setAttribute('aPart', new THREE.BufferAttribute(part, 1)); g.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = new THREE.Sphere(V3(0, 0, 0), 0.6)
    const m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.34, side: 2 }), { car: true })
    engine = new THREE.Mesh(g, m); engine.scale.setScalar(J.R); engine.frustumCulled = false; engine.castShadow = engine.receiveShadow = true; engine.customDepthMaterial = depthM; engine.layers.enable(1); engine.visible = false; jeep.add(engine)
    await renderer.compileAsync(scene, camera); shadowFor = ''; kick()
  })().catch(() => { setTimeout(() => { engineP = null }, 4000) }) // asked for again on a later scroll

  // ---------- rain and snow around the camera ----------
  const DROPS = weak ? 700 : 1400, rainG = keep(new THREE.InstancedBufferGeometry()); { const q = new THREE.PlaneGeometry(1, 1), a = new Float32Array(DROPS * 4); let sd = 7; for (let i = 0; i < a.length; i++) a[i] = (sd = (sd * 16807) % 2147483647) / 2147483647; rainG.index = q.index; rainG.setAttribute('position', q.attributes.position); rainG.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); rainG.instanceCount = DROPS }
  const rainM = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, uSnow: { value: 0 }, uAt: { value: V3(0, 0, 0) } },
    vertexShader: `attribute vec4 aR; uniform vec3 uAt; uniform float uTime, uSnow, uRain, uLamp, uNight, uPool; uniform vec4 uCar; varying vec2 vP; varying vec4 vC;
      void main(){ vec3 B = vec3(15., 8., 15.); float sp = mix(8.5 + aR.w * 3., .75 + aR.w * .5, uSnow); vec3 wind = mix(vec3(-1.5, 0., .7), vec3(-.7, 0., .3), uSnow);
        vec3 s = aR.xyz * B + wind * uTime - vec3(0., sp * uTime, 0.); s.xz += uSnow * .35 * vec2(sin(uTime * .9 + aR.w * 40.), cos(uTime * .7 + aR.x * 50.)); vec3 w = mod(s - uAt, B) - B * .5 + uAt; w.y = mod(s.y, B.y);
        vec3 dir = normalize(wind - vec3(0., sp, 0.)), to = cameraPosition - w; float d = length(to); vec3 side = normalize(cross(dir, to)); float th = mix(.0032 + .0011 * d, .016 + .016 * aR.w + .0022 * d, uSnow), len = mix(.34 + .2 * aR.w, th, uSnow); if (uSnow > .5) dir = normalize(cross(to, side));
        vec3 p = w + side * position.x * th + dir * position.y * len; vP = position.xy * 2.;
        vec2 l = vec2(dot(w.xz - uCar.xy, uCar.zw), dot(w.xz - uCar.xy, vec2(-uCar.w, uCar.z))) - vec2(2., 0.); float cone = step(0., l.x) * exp(-pow(l.y / (l.x * .55 + .5), 2.)) * 5. / (1. + l.x * l.x * .12) * smoothstep(3., .6, w.y) * uLamp * uNight;
        float a = mix(mix(.26, .085, uNight), mix(.85, .4, uNight), uSnow) + cone * .10; a *= smoothstep(.5, 1.6, d) * smoothstep(12., 6., d) * smoothstep(0., .25, w.y); a *= max(uRain, uSnow);
        vC = vec4(mix(vec3(.86, .91, .97), vec3(.82, .86, .95), uNight) * a, a * .8); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: 'varying vec2 vP; varying vec4 vC; uniform float uSnow; void main(){ float e = mix((1. - vP.x * vP.x) * smoothstep(1., .2, abs(vP.y)), smoothstep(1., .1, length(vP)), uSnow); gl_FragColor = vC * e; }' }))
  const rain = new THREE.Mesh(rainG, rainM); rain.frustumCulled = false; rain.renderOrder = 12; rain.visible = false; scene.add(rain)

  // ---------- one light per note ----------
  const bulbG = keep(new THREE.InstancedBufferGeometry()), bulbA = new Float32Array(NBULB * 4); { const q = new THREE.PlaneGeometry(1, 1); bulbG.index = q.index; bulbG.setAttribute('position', q.attributes.position); bulbG.setAttribute('aB', new THREE.InstancedBufferAttribute(bulbA, 4)); bulbG.instanceCount = 0 }
  const bulbM = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, uniforms: U,
    vertexShader: 'attribute vec4 aB; uniform float uBulbK; varying vec2 vP; varying float vK; void main(){ vP = position.xy * 2.; vK = aB.w * uBulbK; vec4 m = viewMatrix * vec4(aB.x, aB.y, aB.z, 1.); m.xy += position.xy * .62; gl_Position = projectionMatrix * m; }',
    fragmentShader: 'varying vec2 vP; varying float vK; void main(){ float r = length(vP); float core = smoothstep(.085, .045, r), halo = exp(-r * r * 26.) * .55 + exp(-r * 5.) * .22; halo *= smoothstep(1., .55, r); vec3 c = (vec3(1., .93, .78) * core * 1.2 + vec3(1., .58, .2) * halo) * vK; gl_FragColor = vec4(c, clamp(core * min(vK, 1.) + max(c.r, c.g) * .35, 0., 1.)); }' }))
  const bulbs = new THREE.Mesh(bulbG, bulbM); bulbs.frustumCulled = false; bulbs.renderOrder = 10; bulbs.visible = false; bulbs.layers.enable(1); scene.add(bulbs)
  // the spots: a loose spiral around the front of the Jeep, never on top of it
  const BULBS = Array.from({ length: NBULB }, (_, i) => { const a = -62 + (i * 137.5) % 236, r = 2.75 + 0.62 * Math.sqrt(i) + (i % 3) * 0.35; return [0.5 + r * cos(a * RAD), 0.085, -r * sin(a * RAD) * 0.95] })
  const lit = new Float32Array(NBULB)

  // ---------- the wet ground's mirror ----------
  const mirrorCam = new THREE.PerspectiveCamera(), UPDOWN = V3(0, 1, 0); mirrorCam.layers.set(1); let mirrorT = null
  for (const o of jeep.children) o.layers.enable(1); glow.layers.enable(1); sun.layers.enable(1)
  function mirror() {
    const mw = Math.round(clamp(W * dpr * 0.5, 200, weak ? 512 : 1024)), mh = Math.round(clamp(mw * H / W, 160, 1100))
    if (!mirrorT) { mirrorT = keep(new THREE.WebGLRenderTarget(mw, mh, { type: THREE.HalfFloatType, samples: weak ? 0 : 2, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })) ; U.uMirror.value = mirrorT.texture } else if (mirrorT.width !== mw || mirrorT.height !== mh) mirrorT.setSize(mw, mh)
    const p = camera.position; mirrorCam.position.set(p.x, -p.y, p.z); camera.getWorldDirection(vT); mirrorCam.up.copy(UPDOWN).applyQuaternion(camera.quaternion); mirrorCam.up.y *= -1; mirrorCam.lookAt(p.x + vT.x, -p.y - vT.y, p.z + vT.z); mirrorCam.updateMatrixWorld(); mirrorCam.projectionMatrix.copy(camera.projectionMatrix); mirrorCam.projectionMatrix.elements[8] *= -1; mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert()
    U.uMirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse)
    const nu = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false; U.uMirrorOn.value = 0
    renderer.setRenderTarget(mirrorT); renderer.clear(); renderer.render(scene, mirrorCam); renderer.setRenderTarget(null); renderer.shadowMap.needsUpdate = nu
  }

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
    for (const k of ['uGrey', 'uWet', 'uRain', 'uFrost', 'uMirrorOn', 'uHaze']) U[k].value = 0 // the reflections are always of the dry lot; the next picture sets these again
    rain.visible = bulbs.visible = false; jeep.visible = glow.visible = garry.visible = false; skyBall.visible = true; U.uCap.value = 1; scene.environment = null; const cs = sun.shadow; void cs
    const flat = new THREE.AmbientLight(0xffffff, 0); scene.add(flat)
    for (const n of [0, 1]) { skyM.uniforms.uN.value = n; if (n) { apply(0.99); flat.color.setRGB(0.5, 0.65, 1); flat.intensity = 0.09; U.uLamp.value = 0; U.uPaint.value = 0; U.uTail.value = 0 } else { apply(0); flat.color.setRGB(0.45, 0.7, 1); flat.intensity = 1.0 } envs.push(pm.fromScene(scene, 0, 0.1, 260, { size, position: new THREE.Vector3(0, 0.95, 0) })) }
    scene.remove(flat); renderer.toneMapping = tm; pm.dispose(); jeep.visible = glow.visible = true; skyBall.visible = false; U.uCap.value = 0; scene.environment = envs[0].texture; U.uEnvN.value = envs[1].texture
  }

  // ---------- time of day ----------
  let shadowFor = ''
  function apply(t) { // t of the drive; 0 is the bright day used by the other shots
    const n = nightAt(t), low = smooth(0.2, 0.5, t), k = 5.4 * (1 - smooth(0.34, 0.52, t)), warm = smooth(0.24, 0.46, t)
    const gy = U.uGrey.value; setSun(lerp(SUN[0], -34, low), lerp(SUN[1], 5, low), k * (1 - 0.93 * gy), [1, lerp(lerp(0.945, 0.52, warm), 1, gy), lerp(lerp(0.84, 0.22, warm), 1, gy)])
    U.uNight.value = n; const d = 1 - smooth(0.36, 0.61, t), w = 1 - smooth(0.26, 0.56, t), pk = smooth(0.28, 0.42, t) * (1 - n)
    U.uEnvTint.value.setRGB(lerp(1, 1.42, pk) * lerp(0.4, 1, d), lerp(1, 1.2, pk) * lerp(0.4, 1, d), lerp(1, 1.3, pk) * lerp(0.5, 1, d))
    U.uWallTint.value.setRGB(lerp(0.030, 1, w) * lerp(1, 0.98, pk), lerp(0.040, 1, w) * lerp(1, 0.74, pk), lerp(0.085, 1, w) * lerp(1, 0.68, pk))
    U.uLamp.value = S.lamp ?? lampAt(t, reducedMotion); U.uTail.value = U.uLamp.value; U.uPaint.value = t < 0.57 ? 0 : smooth(0, 0.45, U.uLamp.value); U.uPool.value = smooth(0.44, 0.56, t)
    scene.userData.heads.color.setRGB(lerp(0.75, 4, U.uPool.value), lerp(0.75, 3.2, U.uPool.value), lerp(0.73, 2.1, U.uPool.value))
  }

  // ---------- cameras ----------
  const CAR = []; for (const x of [-2.2, 2.2]) for (const y of [0.0, 0.95]) for (const z of [-0.93, 0.93]) CAR.push([x * (y ? 0.97 : 1), y, z]); for (const x of [-1.75, 0.35]) for (const z of [-0.66, 0.66]) CAR.push([x, 1.66, z]); CAR.push([0.7, 1.2, -1.02], [0.7, 1.2, 1.02])
  const words = len => [[WORD.x0, 0, -WORD.w / 2], [WORD.x0, 0, WORD.w / 2], [WORD.x0 + len, 0, -WORD.w / 2], [WORD.x0 + len, 0, WORD.w / 2]]
  let W = 1, H = 1, dpr = 1
  const v3 = new THREE.Vector3(), M4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0)
  const S = { shot: 'hero', t: 0, frame: null, horizonY: null, personPx: null, personX: null, angle: 'front', pointer: { x: 0, y: 0 }, az: 38, el: 6, paint: null, day: 0, lamp: null, shake: 0, wet: 0, rain: 0, snow: 0, grey: 0, haze: 0, car: null, spot: null, tall: 0, view: 0 }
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

  // ---------- the Jeep in pieces ----------
  // where each part floats when everything is apart: shift in metres, turn in degrees
  const APART = { hood: [0.25, 1.05, 0, 0, 0, 14], nose: [1.15, 0.02, 0, 0, 0, -4], doorFL: [0.30, 0.12, -1.25, 0, -16, 0], doorFR: [0.30, 0.12, 1.25, 0, 16, 0], doorRL: [-0.45, 0.12, -1.15, 0, 10, 0], doorRR: [-0.45, 0.12, 1.15, 0, -10, 0], gate: [-1.15, 0.42, 0, 0, 0, 12], tail: [-1.0, -0.06, 0, 0, 0, 5], roof: [-0.25, 1.5, 0, 0, 0, -3], screen: [0.62, 1.46, 0, 0, 0, 8], wheelFL: [0.40, -0.02, -1.05, 0, 14, 0], wheelFR: [0.40, -0.02, 1.05, 0, -14, 0], wheelRL: [-0.35, -0.02, -1.05, 0, -10, 0], wheelRR: [-0.35, -0.02, 1.05, 0, 10, 0], seats: [-0.05, 0.98, 0, 0, 0, 0], steer: [0.30, 0.98, -0.10, 0, 0, 0], fenderL: [0.40, 0.30, -0.72, 0, -8, 0], fenderR: [0.40, 0.30, 0.72, 0, 8, 0], engine: [0.10, 0.62, 0, 0, 0, 0], shell: [0, 0.16, 0, 0, 0, 0] }
  // the stops: which parts step forward, from where we look, and the points that must fit in the picture
  const STOPS = [
    { parts: ['doorFL', 'doorRL'], az: 70, h: 0.95, r: 7.6, out: [0, 0.16, -0.55], spin: [0, -8, 0], box: [[-1.6, 0.15, -2.6], [1.5, 1.9, -1.8]] },
    { parts: ['engine'], az: 44, h: 1.25, r: 6.6, out: [0.55, 0.62, -0.75], spin: [0, 60, 0], box: [[1.5, 1.05, -1.25], [2.8, 2.5, -0.35]] },
    { parts: ['seats'], az: 58, h: 1.55, r: 6.8, out: [0.15, 0.62, -0.35], spin: [0, 34, 0], box: [[-0.95, 1.7, -1.05], [0.75, 3.2, 0.45]] },
    { parts: ['wheelFL', 'wheelRL'], az: 58, h: 0.55, r: 6.6, out: [0.25, 0.42, -0.95], spin: [0, -14, 220], box: [[1.25, 0.1, -3.1], [2.65, 1.5, -2.5]] },
    { parts: ['nose'], az: 24, h: 0.72, r: 7.2, out: [0.65, 0.16, 0], spin: [0, -10, 0], box: [[2.7, 0.2, -1.05], [4.1, 1.35, 1.05]] },
    { parts: ['steer'], az: 62, h: 1.7, r: 6.6, out: [0.25, 0.42, -0.72], spin: [0, 30, 70], box: [[0.35, 1.9, -1.55], [1.35, 2.85, -0.75]] },
  ]
  const A0 = 0.11, A1 = 0.90, WIDTH = (A1 - A0) / STOPS.length
  const stopAt = (t, i) => { const c = A0 + WIDTH * i, e = 0.036; return smooth(c - e, c + e, t) * (1 - smooth(c + WIDTH - e, c + WIDTH + e, t)) }
  function apartPose(t, now) {
    const e = smooth(0.015, A0 - 0.01, t) * (1 - smooth(A1 + 0.005, 0.965, t)), tall = S.tall, bob = reducedMotion ? 0 : now / 1000
    U.uApart.value = smooth(0.05, 0.6, e); if (engine) engine.visible = e > 0.02
    for (const n in APART) {
      const [x, y, z, a, b, c] = APART[n], i = IDX[n], k = clamp(e * 1.25 - (i % 5) * 0.05), s = k * k * (3 - 2 * k); let f = 0, st = null
      STOPS.forEach((q, j) => { if (q.parts.includes(n)) { f = stopAt(t, j); st = q } })
      const s2 = n === 'steer' ? stopAt(t, 2) * s : 0, float = 1 + 0.28 * tall * (1 - stopAt(t, 0)) // the wheel goes with the seats; the roof stays under the words at the doors
      const fl = sin(bob * 0.9 + i * 1.7) * 0.022 * s, w = f * s, m = i % 2 ? 1 : -1, wheel = n.startsWith('wheel')
      pose(n, x * s * (1 - 0.22 * tall) + (st ? st.out[0] * w * (st.parts[1] === n ? -1 : 1) : 0) + s2 * 0.55, y * s * float + fl + (st ? st.out[1] * w : 0) + s2 * 0.62, z * s * (1 - 0.18 * tall) + (st ? st.out[2] * w : 0), a * s + fl * 40 * m, b * s + (st ? st.spin[1] * w : 0), c * s + (st ? st.spin[2] * w * (wheel ? 1 : 0.35) : 0) - (wheel ? s * 60 : 0))
    }
    settle(); return e
  }
  const ALLBOX = [[-3.3, 0, -2.3], [3.4, 3.0, 2.3]], corners = ([a, b]) => { const o = []; for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) o.push([x, y, z]); return o }
  function apartCam(t) {
    const e = smooth(0, A0, t) * (1 - smooth(A1, 1, t)); let az = 0, h = 0, r = 0, tw = [0, 0, 0], W0 = 0; const turn = i => (i < 0 ? 0 : 9 * clamp((A0 + WIDTH * (i + 0.5) - t) / WIDTH, -0.7, 0.7)) // a slow turn during each stop
    const list = [[{ az: t < 0.5 ? 56 : 42, h: 0.9, r: 7.6, box: ALLBOX }, 1e-3 + (1 - smooth(A0 - 0.02, A0 + 0.035, t)) + smooth(A1 - 0.03, A1 + 0.03, t)], ...STOPS.map((q, i) => [q, stopAt(t, i)])], F = []
    for (const [q, w] of list) { if (w < 1e-4) continue; const b = q.box, c = [0, 1, 2].map(i => (b[0][i] + b[1][i]) / 2 * (q.box === ALLBOX && i !== 1 ? 0 : 0.55) + (i === 1 ? 0.45 : 0)); az += (q.az + turn(STOPS.indexOf(q))) * w; h += q.h * w; r += q.r * w; c.forEach((v, i) => { tw[i] += v * w }); W0 += w; F.push([q, w]) }
    az /= W0; h /= W0; r /= W0; tw = tw.map(v => v / W0); const pos = around(az, r, h), fr = frameOf(), o = { pos, tgt: tw, f: 0, cx: 0, cy: 0, near: 0.1 }; let lf = 0
    for (const [q, w] of F) { const wide = q.box === ALLBOX, a = fit(pos, tw, wide ? (e < 1 ? corners(ALLBOX).map((p, i) => p.map((v, k) => lerp(corners([[-2.3, 0, -1], [2.3, 1.7, 1]])[i][k], v, e))) : corners(ALLBOX)) : corners(q.box), fr); if (!wide) { const k = 0.86, mx = fr.x + fr.w / 2, my = fr.y + fr.h / 2; a.f *= k; a.cx = mx + (a.cx - mx) * k; a.cy = my + (a.cy - my) * k } lf += Math.log(a.f) * w; o.cx += a.cx * w; o.cy += a.cy * w }
    o.f = exp(lf / W0); o.cx /= W0; o.cy /= W0; return o
  }

  // ---------- driving ----------
  const chase = { x: 0, z: 0, h: 0, on: false }
  function parkCam(dt) {
    const c = S.car || { x: 0, z: 0, h: 0 }, k = chase.on && !cut ? 1 - exp(-dt * 3.2) : 1; chase.on = true; let d = c.h - chase.h; d -= 2 * PI * Math.round(d / (2 * PI)); chase.h += d * k; chase.x = lerp(chase.x, c.x, chase.on ? min(1, k * 2.2) : 1); chase.z = lerp(chase.z, c.z, min(1, k * 2.2))
    const tall = W < H, v = S.view, fx = cos(chase.h), fz = sin(chase.h), back = lerp(tall ? 7.6 : 7.0, 1.2, v), up = lerp(tall ? 6.2 : 4.3, 15, v), a = tall ? 3.0 : 3.4, px = clamp(chase.x - fx * back, -24.2, 40)
    const f = (tall ? 0.82 : 0.86) * min(W * (tall ? 1.12 : 0.8), H); return { pos: [px, up, chase.z - fz * back], tgt: [chase.x + fx * lerp(a, 0.4, v), 0.3, chase.z + fz * lerp(a, 0.4, v)], f, cx: W / 2, cy: H * (tall ? 0.46 : 0.5), near: 0.2 }
  }
  const nightCam = () => { const fr = frameOf(), tall = W < H; return { ...fit(around(tall ? 30 : 34, tall ? 11.5 : 10.5, tall ? 5.0 : 3.7), [0.8, 0.45, 0], [...CAR, ...BULBS.slice(0, clamp(S.notes || 0, 2, NBULB))], fr), near: 0.2 } }
  const toScreen = v => { vT.copy(v).project(camera); return { x: (vT.x + 1) / 2 * W, y: (1 - vT.y) / 2 * H, on: vT.z < 1 } }

  // ---------- running ----------
  let shaking = false, parted = false, away = false, dayShow = 0, on = false, raf = 0, dirty = true, last = 0, tShow = 0, azShow = 38, elShow = 6, glide = null, cut = true, dead = false; const pShow = { x: 0, y: 0 }
  const api = { lost: renderer.getContext().isContextLost(), frames: 0, ms: 0, renderer, camera }
  function poseShadow(day) {
    // the shadow picture only covers what matters, and is only redrawn when the sun or he moves
    const hero = S.shot === 'hero', ap = S.shot === 'apart', cx = S.shot === 'park' && S.car ? S.car.x : 0, cz = S.shot === 'park' && S.car ? S.car.z : 0, key = [hero && garry.position.x.toFixed(3) + garry.position.z.toFixed(3), sun.position.x.toFixed(2), sun.position.y.toFixed(2), sun.position.z.toFixed(2)].join()
    garry.visible = hero; if (key === shadowFor || day <= 0) return; shadowFor = key
    const c = sun.shadow.camera, r = hero ? 5.2 : ap ? 6.2 : 4.4; sun.target.position.set(cx + (hero ? 1.0 : -0.6), 0, cz + (hero ? garry.position.z * 0.35 : 0.3)); sun.position.add(sun.target.position); sun.target.updateMatrixWorld(); c.left = -r; c.right = r; c.top = hero ? 4.6 : ap ? 5.4 : 3.4; c.bottom = hero ? -4.6 : ap ? -5.4 : -3.4; c.near = 1; c.far = 30; c.updateProjectionMatrix(); renderer.shadowMap.needsUpdate = true
  }
  function draw(now) {
    const dt = clamp((now - last) / 1000, 0, 0.1); last = now; let more = false
    const ease = (a, b, k) => { if (reducedMotion || cut) return b; const v = a + (b - a) * (1 - exp(-dt * k)); if (abs(v - b) < 0.0004) return b; more = true; return v }
    tShow = ease(tShow, S.t, 14); pShow.x = ease(pShow.x, reducedMotion ? 0 : S.pointer.x, 5); pShow.y = ease(pShow.y, reducedMotion ? 0 : S.pointer.y, 5)
    let cam
    if (paintTo) { const c = paintM.color, k = reducedMotion ? 1 : 1 - exp(-dt * 7); c.lerp(paintTo, k); if (abs(c.r - paintTo.r) + abs(c.g - paintTo.g) + abs(c.b - paintTo.b) < 0.002) { c.copy(paintTo); paintTo = null } else more = true }
    if (S.shot !== 'apart' && parted) { parted = false; U.uApart.value = 0; for (const n of NAMES) pose(n); if (engine) engine.visible = false; settle(); shadowFor = '' }
    const moved = S.shot === 'park' && S.car; if (moved) { const c = S.car; jeep.position.set(c.x, 0, c.z); jeep.rotation.y = -c.h; U.uCar.value.set(c.x, c.z, cos(c.h), sin(c.h)); for (const w of ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR']) pose(w, 0, 0, 0, 0, w[5] === 'F' ? -(c.steer || 0) / RAD : 0, -(c.roll || 0) / RAD); away = true } else if (away) { away = false; jeep.position.set(0, 0, 0); jeep.rotation.y = 0; U.uCar.value.set(0, 0, 1, 0); for (const n of NAMES) pose(n) }
    if (S.shake > 0 && S.shot === 'hero') { const k = S.shake * 0.0022; jeep.rotation.x = k * sin(now * 0.071); jeep.position.y = k * 0.9 * sin(now * 0.093 + 1); shaking = true; more = true } else if (shaking) { shaking = false; jeep.rotation.x = 0; jeep.position.y = 0 }
    const out = ['hero', 'drive', 'park'].includes(S.shot), wx = out ? S.rain : 0, sn = out ? S.snow : 0
    U.uGrey.value = out ? S.grey : 0; U.uHaze.value = out ? S.haze : 0; U.uRain.value = wx; rainM.uniforms.uSnow.value = sn > 0 ? 1 : 0; U.uFrost.value = sn; U.uWet.value = S.shot === 'lights' ? 1 : out ? S.wet : 0; rain.visible = wx > 0 || sn > 0
    U.uSpot.value.set(...(S.shot === 'park' && S.spot ? [S.spot.x, S.spot.z, S.spot.done ? 1 : 0, 1] : [0, 0, 0, 0])); bulbs.visible = S.shot === 'lights'; U.uBulbN.value = 0
    if (!reducedMotion && (rain.visible || S.shot === 'park' || S.shot === 'apart' || (bulbs.visible && S.notes > 0))) { U.uTime.value = (now / 1000) % 600; more = true }
    if (S.shot === 'drive') { apply(tShow); cam = driveCam(tShow) }
    else if (S.shot === 'apart') { apply(0); setSun(24, 40, 4.6); parted = true; apartPose(tShow, now); cam = apartCam(tShow); shadowFor = '' }
    else if (S.shot === 'park') { apply(S.day); U.uPaint.value = 0; cam = parkCam(dt); shadowFor = '' }
    else if (S.shot === 'lights') {
      apply(0.8); U.uPaint.value = 0; U.uLamp.value = U.uTail.value = 0.32; U.uPool.value = 0.22; cam = nightCam(); const n = min(NBULB, S.notes || 0); bulbG.instanceCount = n; U.uBulbN.value = n; U.uBulbK.value = 1
      for (let i = 0; i < n; i++) { const go = S.pick === i ? 1.75 : S.pick >= 0 ? 0.55 : 1; lit[i] = ease(lit[i], go, 3.2); const fl = reducedMotion ? 1 : 0.94 + 0.06 * sin(now / 1000 * (2.1 + i % 4 * 0.5) + i * 2.4), [x, y, z] = BULBS[i]; bulbA.set([x, y, z, lit[i] * fl], i * 4); U.uBulb.value[i].set(x, z, lit[i] * fl, 0) } bulbG.attributes.aB.needsUpdate = true
    }
    else if (S.shot === 'free') { azShow = ease(azShow, S.az, 9); elShow = ease(elShow, S.el, 9); apply(tShow); U.uWordLen.value = 4.4; cam = freeCam(azShow, elShow) }
    else {
      if (S.shot === 'angle') {
        apply(0)
        setSun(38, 44, 5.0)
        const goal = solve(S.angle); if (cut || reducedMotion || !glide) glide = { to: S.angle, from: goal, k: 1 }
        else if (glide.to !== S.angle) glide = { to: S.angle, from: { ...glide.now }, k: 0 }
        if (glide.k < 1) { glide.k = min(1, glide.k + dt / 0.95); more = true }
        const k = glide.k, e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2; cam = k >= 1 ? goal : between(glide.from, goal, e)
        cam.az = (atan2(-cam.pos[2], cam.pos[0]) / RAD + 360) % 360; cam.r = hypot(cam.pos[0], cam.pos[2]); cam.in = k >= 1 ? goal.in : cam.r < 1.3 && abs(cam.pos[2]) < 1.2; glide.now = cam
      } else { dayShow = ease(dayShow, S.day, S.slow || 2.2); apply(dayShow); U.uPaint.value = 0; cam = heroCam(tShow, pShow) }
    }
    if (S.shot !== 'angle') glide = null
    wall.position.z = S.shot === 'hero' && W >= 700 ? -8 : 6.2 // on wide screens the building would cover the end of his name
    { const low = S.shot === 'hero' ? lerp(1, 0.6, clamp((W / H - 0.8) / 0.6)) : 1; if (trees.scale.y !== low) { trees.scale.y = low; trees.position.y = treeH * low / 2 - 0.25 } } // the name stands above the trees on wide screens
    cut = false; U.uOpen.value = S.shot === 'angle' && hypot(cam.pos[0], cam.pos[2]) < 2 ? 1 : 0; aim(cam); poseShadow(sun.intensity); rainM.uniforms.uAt.value.copy(camera.position); const wet = U.uWet.value > 0.01; if (wet) mirror(); U.uMirrorOn.value = wet ? 1 : 0; renderer.render(scene, camera); api.frames++; try { opts.onFrame && opts.onFrame(api, now) } catch {} return more
  }
  // A phone that can't keep up gets a slightly softer picture instead of a stuttering one.
  let eased = 1, pace = 16, paced = 0, chained = false, smoothly = 0, raised = 0
  function watch(gap) {
    if (gap > 200) { paced = smoothly = 0; return }
    pace += (gap - pace) * 0.1; smoothly = pace < 20 ? smoothly + 1 : 0
    if (++paced > 30 && pace > 38 && eased > 0.7) { eased *= 0.8; paced = smoothly = 0; pace = 16; resize() }
    else if (smoothly > 180 && eased < 1 && raised < 2) { raised++; eased = min(1, eased / 0.8); paced = smoothly = 0; resize() } // it was only a busy moment
  }
  function loop(now) { raf = 0; if (!on || dead || api.lost) return; if (chained) watch(now - last); const t = performance.now(); if (now - last > 200) last = now - 16; dirty = false; const more = chained = draw(now); api.ms = performance.now() - t; if (more || dirty) kick() }
  const kick = () => { dirty = true; if (on && !raf && !dead && !api.lost) raf = requestAnimationFrame(loop) }
  function resize(force) { if (dead) return; W = max(1, canvas.clientWidth || innerWidth); H = max(1, canvas.clientHeight || innerHeight); dpr = typeof force === 'number' ? force : max(0.8, min(devicePixelRatio || 1, weak ? 1.5 : 2) * eased); renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); shadowFor = ''; if (on) { last = performance.now() - 16; dirty = false; if (draw(performance.now())) kick() } else dirty = true }
  function set(o) {
    if (!o || typeof o !== 'object' || dead) return
    if (['hero', 'drive', 'angle', 'free', 'apart', 'park', 'lights'].includes(o.shot) && o.shot !== S.shot) { S.shot = o.shot; cut = true }
    for (const k of ['shake', 'day', 'wet', 'rain', 'snow', 'grey', 'haze', 'tall', 'view', 'notes', 'slow']) if (k in o) S[k] = num(+o[k], S[k] || 0)
    if ('lamp' in o) S.lamp = o.lamp === null ? null : clamp(num(+o.lamp, 0)); if ('pick' in o) S.pick = num(+o.pick, -1); if ('car' in o) S.car = o.car; if ('spot' in o) S.spot = o.spot
    if ('t' in o) S.t = clamp(num(+o.t, S.t)); if ('az' in o) S.az = num(+o.az, S.az); if ('el' in o) S.el = clamp(num(+o.el, S.el), 0, 38); if (o.paint) paintTo = o.paint === 'black' ? BLACK.clone() : new THREE.Color(o.paint); if (o.frame && typeof o.frame === 'object') S.frame = o.frame; else if (o.frame === null) S.frame = null
    for (const k of ['horizonY', 'personPx', 'personX']) if (k in o) S[k] = num(o[k], S[k]); if (Object.keys(SHOTS).includes(o.angle)) S.angle = o.angle
    if (o.pointer && typeof o.pointer === 'object') S.pointer = { x: clamp(num(o.pointer.x, 0), -1, 1), y: clamp(num(o.pointer.y, 0), -1, 1) }
    kick()
  }
  const onLost = e => { e.preventDefault(); api.lost = true; cancelAnimationFrame(raf); raf = 0; try { opts.onLost && opts.onLost() } catch {} }
  const onBack = () => { api.lost = false; shadowFor = ''; try { bakeEnv(); cut = true; kick(); opts.onRestored && opts.onRestored() } catch { api.lost = true } }
  canvas.addEventListener('webglcontextlost', onLost); canvas.addEventListener('webglcontextrestored', onBack)
  Object.assign(api, {
    set, resize, start() { if (on || dead) return; on = true; last = performance.now() - 16; kick() }, stop() { on = false; cancelAnimationFrame(raf); raf = 0 },
    addEngine, bulb: i => toScreen(vT.fromArray(BULBS[i]).clone()), point: n => toScreen(partPoint(n, V3(0, 0, 0))), stops: { from: A0, to: A1, n: STOPS.length }, today: () => dayShow, jump() { cut = true; kick() },
    // the picture with every change finished, sky left see-through
    snap(paintInto) { if (dead || api.lost) return false; if (paintTo) { paintM.color.copy(paintTo); paintTo = null } cut = true; draw(performance.now()); paintInto(canvas); return true },
    dispose() { if (dead) return; api.stop(); dead = true; canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onBack); garbage.forEach(g => g.dispose && g.dispose()); envs.forEach(e => e.dispose()); sun.shadow.map && sun.shadow.map.dispose(); renderer.dispose() },
    look: { U, sun, scene, camera, renderer, jeep, SHOTS, PATH, redraw: () => { shadowFor = ''; cut = true; kick() } },
  })
  try { resize(); apply(0); aim(heroCam(0, pShow)); poseShadow(1); jeep.visible = false; renderer.render(scene, camera); shadowFor = ''; bakeEnv(); apply(0); await renderer.compileAsync(scene, camera); last = performance.now(); draw(last) } catch (e) { api.dispose(); throw e }
  try { onProgress(1) } catch {}
  return api
}
