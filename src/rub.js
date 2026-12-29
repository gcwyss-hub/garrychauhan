// "Rub to see the edit": the raw phone video plays, and wherever a finger goes the finished edit shows through.
// Both are in one video file, side by side, so they can never drift apart.
import { $, el, still, root } from './common.js'

export function rub() {
  const box = $('#rub'), v = box.querySelector('video'), btn = $('#rubshow'), stop = $('#rubpause'), c = el('canvas'); let whole = 0, want = 0, seen = false, raf = 0, last = 0, touched = false, down = false, t0 = 0, playing = false, asked = false, held = still.matches, finger = null, slid = false
  const gl = c.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' })
  let plain = !gl
  const label = () => { btn.textContent = want ? 'Show the raw video' : 'Show the whole edit'; stop.textContent = held ? 'Play' : 'Pause' }
  // held means the visitor, the phone's calm setting or its battery saver wants the video to stand still. Then only its first picture is fetched.
  const run = () => { load(); return v.play().then(() => { if (held) setTimeout(() => { if (held) v.pause() }, 80) }).catch(e => { if (e.name === 'NotAllowedError') { held = true; label() } }) }
  const ask = () => { if (!v.paused && !held) return; held = false; label(); run(); if (!plain) wake() }
  btn.addEventListener('click', () => { want = want ? 0 : 1; label(); box.scrollIntoView({ block: 'nearest', behavior: still.matches ? 'instant' : 'smooth' }); if (v.paused) run(); if (plain) flat(); else wake() })
  stop.addEventListener('click', () => { if (held || v.paused) ask(); else { held = true; v.pause(); label() } })
  v.addEventListener('error', () => { btn.hidden = stop.hidden = true })
  // no WebGL: the video itself, showing one half or the other
  const flat = () => { v.style.cssText = `opacity:1;width:200%;max-width:none;left:${want ? '-100%' : 0}` }
  const load = () => { if (asked) return; asked = true; if (!v.src) v.src = v.dataset.src; v.preload = 'auto'; v.load() }
  const near = new IntersectionObserver(l => { if (l.some(e => e.isIntersecting)) { load(); near.disconnect() } }, { rootMargin: '900px' }); near.observe(box)
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) { if (!held || !playing) run(); if (!plain) wake() } else v.pause() }, { threshold: .2 }).observe(box)
  label(); if (plain) { flat(); return }

  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o }
  const prog = (vs, fs, uniforms) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 u;' + fs)); gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); const o = { p }; for (const n of uniforms) o[n] = gl.getUniformLocation(p, n); return o }
  const VS = 'attribute vec2 a;varying vec2 u;void main(){u=a*.5+.5;gl_Position=vec4(a,0.,1.);}'
  // the wet trail: fades by itself, and grows where the finger is
  const brush = prog(VS, 'uniform sampler2D m;uniform vec4 l;uniform float r,f,k,as;void main(){float o=texture2D(m,u).r;vec2 q=vec2(u.x,u.y*as),a=vec2(l.x,l.y*as),b=vec2(l.z,l.w*as),d=b-a;float h=clamp(dot(q-a,d)/max(dot(d,d),1e-6),0.,1.);float n=smoothstep(r,r*.35,length(q-a-d*h))*k;gl_FragColor=vec4(max(o*f-.0025,n),0.,0.,1.);}', ['m', 'l', 'r', 'f', 'k', 'as'])
  const view = prog(VS, `uniform sampler2D v,m;uniform float w,t,as;uniform vec2 c,px;
    float s(vec2 q){return texture2D(m,q).r;}
    void main(){vec2 q=u;float n=sin(q.x*17.+t*1.3+sin(q.y*11.-t))*.5+sin(q.y*as*23.-t*1.1+sin(q.x*13.+t*.7))*.5;
      float k=s(q),e=smoothstep(.30+.07*n,.52+.07*n,k);vec2 g=vec2(s(q+vec2(px.x,0.))-s(q-vec2(px.x,0.)),s(q+vec2(0.,px.y))-s(q-vec2(0.,px.y)));float rim=e*(1.-e)*4.;
      float sweep=smoothstep(0.,.12,w*1.3-(1.-q.y)-.04*n);e=max(e,sweep);
      vec2 z=(q-.5)*c+.5;z.y=1.-z.y;vec2 b=clamp(z-g*vec2(.05,-.05)*rim,0.001,.999);
      vec3 raw=texture2D(v,vec2(b.x*.5,b.y)).rgb,fin=texture2D(v,vec2(.5+z.x*.5,z.y)).rgb;
      vec3 o=mix(raw,fin,e);o+=rim*.10*(1.-sweep);gl_FragColor=vec4(o,1.);}`, ['v', 'm', 'w', 't', 'as', 'c', 'px'])
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x); return t }
  const film = tex(), MW = 144, MH = 256, masks = [0, 1].map(() => { const t = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MW, MH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f } })
  let flip = 0, pos = null, prev = null, rows = 1
  function size() { const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(box.clientWidth * d), h = Math.round(box.clientHeight * d); if (c.width !== w || c.height !== h) { c.width = w; c.height = h } rows = h / w }
  const cover = () => { const a = 576 / 1024, b = c.width / c.height; return b > a ? [1, a / b] : [b / a, 1] }

  function frame(now) {
    raf = 0; if (plain) return; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; if (!t0) t0 = now
    if (v.readyState >= 2) { gl.bindTexture(gl.TEXTURE_2D, film); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v); if (!playing) { playing = true; box.classList.add('live') } } catch { drop(); return } }
    // until someone touches it, a slow stroke shows what to do
    let to = pos, k = down ? 1 : 0
    if (!touched && playing && !still.matches) { const s = (now - t0) / 1000 % 5.2; if (s > .8 && s < 3.6) { const q = (s - .8) / 2.8; to = [.16 + .68 * q, .80 - .10 * Math.sin(q * 9) - .10 * q]; k = 1 } else { to = null; prev = null } }
    const l = to ? [...(prev || to), ...to] : [0, 0, 0, 0]; prev = to
    const src = masks[flip], dst = masks[flip = 1 - flip]
    gl.useProgram(brush.p); gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.viewport(0, 0, MW, MH); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform1i(brush.m, 0); gl.uniform4f(brush.l, ...l); gl.uniform1f(brush.r, .21); gl.uniform1f(brush.f, Math.exp(-dt * .42)); gl.uniform1f(brush.k, to ? k : 0); gl.uniform1f(brush.as, rows); gl.drawArrays(gl.TRIANGLES, 0, 3)
    whole += (want - whole) * (still.matches ? 1 : 1 - Math.exp(-dt * 5)); if (Math.abs(want - whole) < .002) whole = want
    size(); gl.useProgram(view.p); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, c.width, c.height); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, film); gl.uniform1i(view.v, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, dst.t); gl.uniform1i(view.m, 1); gl.uniform1f(view.w, whole); gl.uniform1f(view.t, (now - t0) / 1000); gl.uniform1f(view.as, rows); gl.uniform2f(view.c, ...cover()); gl.uniform2f(view.px, 1.5 / MW, 1.5 / MH); gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (seen && !document.hidden && (!v.paused || down || whole !== want || !playing)) wake()
  }
  function wake() { if (!raf && !plain) raf = requestAnimationFrame(frame) }
  // the picture for the rub is gone: go on with the plain video
  function drop() { plain = true; cancelAnimationFrame(raf); raf = 0; c.remove(); flat() }
  const put = e => { const r = box.getBoundingClientRect(); pos = [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height] }
  const lift = () => { down = false; finger = null; pos = null; prev = null }
  // a finger: touch events go on while the page scrolls, so the edit shows in every direction. Only the first finger rubs.
  const mine = e => [...e.changedTouches].find(t => t.identifier === finger)
  box.addEventListener('touchstart', e => { if (finger !== null) return; finger = e.changedTouches[0].identifier; slid = false; touched = down = true; prev = null; put(e.changedTouches[0]); wake() }, { passive: true })
  box.addEventListener('touchmove', e => { const t = mine(e); if (t) { put(t); wake() } }, { passive: true })
  for (const n of ['touchend', 'touchcancel']) box.addEventListener(n, e => { if (!mine(e)) return; lift(); if (slid) touched = false; else if (n === 'touchend' && v.paused) ask() }, { passive: true })
  // the browser took this one to scroll the page: the hint stroke comes back afterwards
  box.addEventListener('pointercancel', e => { if (e.pointerType === 'touch') slid = true })
  // a mouse or a pen
  const pen = f => e => { if (e.pointerType !== 'touch') f(e) }
  box.addEventListener('pointerdown', pen(e => { if (e.button) return; touched = down = true; prev = null; put(e); wake() }))
  box.addEventListener('pointermove', pen(e => { touched = down = true; put(e); wake() }))
  for (const n of ['pointercancel', 'pointerleave']) box.addEventListener(n, pen(lift))
  box.addEventListener('click', () => { if (v.paused) ask() })
  c.addEventListener('webglcontextlost', e => { e.preventDefault(); drop() })
  document.addEventListener('visibilitychange', () => { if (!document.hidden && seen) wake() })
  box.append(c); c.setAttribute('aria-hidden', 'true'); if (import.meta.env.DEV || location.search.includes('dev')) window.__rub = { v, state: () => ({ whole, playing, touched, held, plain, pos }) }; void root
}
