// ============================================================================
// Film engine. Renderer, post chain, kit of helpers, director.
// CFG (title, scene count, parts, clock) is written above this file by the build, from the film's film.json.
// ============================================================================
const $ = (s) => document.querySelector(s);
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const ease = {
  in2: (x) => x * x, out2: (x) => 1 - (1 - x) * (1 - x), io2: (x) => (x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2),
  in3: (x) => x * x * x, out3: (x) => 1 - Math.pow(1 - x, 3), io3: (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  in5: (x) => x * x * x * x * x, out5: (x) => 1 - Math.pow(1 - x, 5), io5: (x) => (x < .5 ? 16 * x * x * x * x * x : 1 - Math.pow(-2 * x + 2, 5) / 2),
  outExpo: (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)), inExpo: (x) => (x <= 0 ? 0 : Math.pow(2, 10 * x - 10)),
  outBack: (x) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2),
};
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- quality ----------
const QS = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer: coarse)').matches;
const Q = {
  mobile: QS.get('q') === 'low' || coarse || Math.max(window.innerWidth, window.innerHeight) < 820,
  budget: 0, scale: 1,
  n(count, floor = 0.42) { return Math.max(1, Math.round(count * (this.mobile ? floor : 1))); },
};
Q.budget = Q.mobile ? 1.05e6 : 2.9e6;
const TESTING = !!navigator.webdriver || QS.has('test');
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- renderer ----------
const canvas = $('#gl');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }); }
catch (err) { $('#loadstep').textContent = 'This film needs WebGL, and this browser has it switched off.'; $('#loadnote').textContent = 'Try another browser or device.'; throw err; }
renderer.setClearColor(0x000000, 1);
renderer.autoClear = false; renderer.info.autoReset = false;
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const gl = renderer.getContext();
const HDR = (renderer.capabilities.isWebGL2 !== false) && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
const RT_TYPE = HDR ? THREE.HalfFloatType : THREE.UnsignedByteType;

const U = { time: { value: 0 }, px: { value: 800 }, res: { value: new THREE.Vector2(1, 1) }, aspect: { value: 1 } };
const V = { w: 1, h: 1, cssW: 1, cssH: 1, aspect: 1, portrait: false };

function makeRT(w, h, depth = false, samples = 0) {
  return new THREE.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), { type: RT_TYPE, format: THREE.RGBAFormat, depthBuffer: depth, samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, colorSpace: THREE.LinearSRGBColorSpace });
}
let rtA, rtB, rtMix; const bloomRT = []; const BLOOM_LEVELS = Q.mobile ? 4 : 5;

const fsGeo = new THREE.BufferGeometry();
fsGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const fsMesh = new THREE.Mesh(fsGeo, null); fsMesh.frustumCulled = false;
const fsScene = new THREE.Scene(); fsScene.add(fsMesh);
const FS_VS = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const fsMat = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: FS_VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra });
function pass(m, target) { fsMesh.material = m; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); }

const mixMat = fsMat(`
  varying vec2 vUv; uniform sampler2D tA, tB; uniform float uMix, uWarp, uSeed;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
  vec3 zoom(sampler2D t, vec2 uv, float amt){
    if (amt < .002) return clamp(texture2D(t, uv).rgb, 0., 48.);
    vec2 d = uv - .5; float j = h(uv * 917.); vec3 c = vec3(0.); float ws = 0.;
    for (int i = 0; i < 10; i++) { float f = (float(i) + j) / 10.; float w = 1. - f * .6; c += clamp(texture2D(t, .5 + d * (1. - amt * f)).rgb, 0., 48.) * w; ws += w; }
    return c / ws;
  }
  void main(){
    vec3 a = zoom(tA, vUv, uWarp);
    vec3 c = a;
    if (uMix > .001) { vec3 b = zoom(tB, vUv, uWarp); c = mix(min(a, vec3(48.)), min(b, vec3(48.)), uMix); }
    gl_FragColor = vec4(clamp(c, 0., 48.), 1.);
  }`, { tA: { value: null }, tB: { value: null }, uMix: { value: 0 }, uWarp: { value: 0 }, uSeed: { value: 0 } });

const preMat = fsMat(`
  varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThr;
  vec3 pre(vec3 c){ c = clamp(c, 0., 48.); float br = max(c.r, max(c.g, c.b)); float k = uThr * .5; float soft = clamp(br - uThr + k, 0., 2. * k); soft = soft * soft / (4. * k + 1e-4); float f = max(soft, br - uThr) / max(br, 1e-4); return min(c * f, vec3(24.)); }
  void main(){
    vec3 c = pre(texture2D(tSrc, vUv + uTexel * vec2(-1., -1.)).rgb) + pre(texture2D(tSrc, vUv + uTexel * vec2(1., -1.)).rgb) + pre(texture2D(tSrc, vUv + uTexel * vec2(-1., 1.)).rgb) + pre(texture2D(tSrc, vUv + uTexel * vec2(1., 1.)).rgb);
    gl_FragColor = vec4(c * .25, 1.);
  }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThr: { value: 1 } });

const downMat = fsMat(`
  varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel;
  void main(){
    vec3 c = texture2D(tSrc, vUv).rgb * 4.;
    c += texture2D(tSrc, vUv + uTexel * vec2(-1., -1.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1., -1.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1., 1.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1., 1.)).rgb;
    gl_FragColor = vec4(c / 8., 1.);
  }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });

const upMat = fsMat(`
  varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uGain;
  void main(){
    vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1., 0.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1., 0.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0., -1.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0., 1.)).rgb;
    c += (texture2D(tSrc, vUv + uTexel * vec2(-.7, -.7)).rgb + texture2D(tSrc, vUv + uTexel * vec2(.7, -.7)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-.7, .7)).rgb + texture2D(tSrc, vUv + uTexel * vec2(.7, .7)).rgb);
    gl_FragColor = vec4(c / 8. * uGain, 1.);
  }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

const finalMat = fsMat(`
  varying vec2 vUv; uniform sampler2D tHdr, tBloom; uniform vec2 uRes;
  uniform float uBloom, uExposure, uVignette, uGrain, uGrainT, uCA, uEdge, uFade, uSat; uniform vec3 uTint;
  float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
  void main(){
    vec2 d = vUv - .5; float asp = uRes.x / uRes.y; vec2 dd = d * vec2(min(asp, 1.6) / 1.6 + .0, 1.); float r2 = dot(d, d);
    vec2 off = d * r2 * uCA;
    vec3 c;
    if (uEdge > .001) {
      float e = smoothstep(.08, .5, r2) * uEdge; vec2 px = e * 2.2 / uRes;
      vec3 s = texture2D(tHdr, vUv).rgb * 2.;
      s += texture2D(tHdr, vUv + px * vec2(1., .6)).rgb + texture2D(tHdr, vUv + px * vec2(-1., -.6)).rgb + texture2D(tHdr, vUv + px * vec2(-.6, 1.)).rgb + texture2D(tHdr, vUv + px * vec2(.6, -1.)).rgb;
      c = s / 6.;
      c.r = mix(c.r, texture2D(tHdr, vUv + off).r, .7); c.b = mix(c.b, texture2D(tHdr, vUv - off).b, .7);
    } else { c = vec3(texture2D(tHdr, vUv + off).r, texture2D(tHdr, vUv).g, texture2D(tHdr, vUv - off).b); }
    vec3 b = vec3(texture2D(tBloom, vUv + off * 1.5).r, texture2D(tBloom, vUv).g, texture2D(tBloom, vUv - off * 1.5).b);
    c = clamp(c, 0., 48.); c += b * uBloom;
    c *= uExposure * uTint;
    float v = smoothstep(1.05, .25, length(d * vec2(mix(1., 1.25, step(1., asp)), 1.25)) * 1.25);
    c *= mix(1., v, uVignette);
    c = aces(c);
    float l = dot(c, vec3(.2126, .7152, .0722));
    c = mix(vec3(l), c, uSat);
    c = pow(c, vec3(1. / 2.2));
    float n = h(gl_FragCoord.xy + floor(uGrainT * 24.) * 37.) - .5;
    c += n * uGrain * (1.15 - l);
    c *= 1. - uFade;
    gl_FragColor = vec4(c, 1.);
  }`, {
  tHdr: { value: null }, tBloom: { value: null }, uRes: U.res, uBloom: { value: .5 }, uExposure: { value: 1 }, uVignette: { value: .6 }, uGrain: { value: .05 }, uGrainT: { value: 0 },
  uCA: { value: .01 }, uEdge: { value: 0 }, uFade: { value: 0 }, uSat: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) },
});

function resize() {
  const cw = Math.max(1, window.innerWidth), ch = Math.max(1, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, Q.mobile ? 2 : 2);
  let scale = Math.min(dpr, Math.sqrt(Q.budget / (cw * ch))) * Q.scale;
  scale = Math.max(scale, .5);
  const w = Math.round(cw * scale), h = Math.round(ch * scale);
  V.cssW = cw; V.cssH = ch; V.w = w; V.h = h; V.aspect = cw / ch; V.portrait = V.aspect < .85;
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  U.res.value.set(w, h); U.aspect.value = V.aspect;
  const msaa = Q.mobile ? 0 : 4;
  [rtA, rtB, rtMix, ...bloomRT].forEach((r) => r && r.dispose());
  rtA = makeRT(w, h, true, msaa); rtB = makeRT(w, h, true, msaa); rtMix = makeRT(w, h);
  bloomRT.length = 0; let bw = w >> 1, bh = h >> 1;
  for (let i = 0; i < BLOOM_LEVELS; i++) { bloomRT.push(makeRT(bw, bh)); bw >>= 1; bh >>= 1; }
  for (const r of recs) if (r && r.inst && r.inst.resize) r.inst.resize(V);
}

// ---------- kit: text ----------
const FONT = { serif: '"Fraunces", "Iowan Old Style", Georgia, serif', sans: '"Instrument Sans", "Helvetica Neue", system-ui, sans-serif', mono: '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace' };
const fontStr = (o) => `${o.italic ? 'italic ' : ''}${o.weight || 400} ${o.px || 64}px ${FONT[o.font || 'sans'] || o.font}`;
function textCanvas(str, o = {}) {
  const px = o.px || 64, lh = (o.lineHeight || 1.22) * px, pad = Math.ceil(px * (o.pad ?? .3));
  const c = o.canvas || document.createElement('canvas'), g = c.getContext('2d');
  const setup = () => { g.font = fontStr({ ...o, px }); if (o.letterSpacing && 'letterSpacing' in g) g.letterSpacing = o.letterSpacing; };
  setup();
  const lines = [];
  for (const para of String(str).split('\n')) {
    if (!o.maxWidth) { lines.push(para); continue; }
    let line = '';
    for (const w of para.split(' ')) { const test = line ? line + ' ' + w : w; if (g.measureText(test).width > o.maxWidth && line) { lines.push(line); line = w; } else line = test; }
    lines.push(line);
  }
  const tw = Math.max(1, ...lines.map((l) => g.measureText(l).width));
  const w = Math.ceil(o.maxWidth && o.fixedWidth ? o.maxWidth : tw) + pad * 2, h = Math.ceil(lines.length * lh) + pad * 2;
  c.width = w; c.height = h; setup();
  g.textBaseline = 'middle'; g.textAlign = o.align || 'left'; g.fillStyle = o.color || '#fff';
  const x = o.align === 'center' ? w / 2 : o.align === 'right' ? w - pad : pad;
  lines.forEach((l, i) => g.fillText(l, x, pad + lh * (i + .5)));
  return { canvas: c, w, h, lines: lines.length, lh, pad, px };
}
function canvasTexture(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t; }
// A flat text plane. o.height = world height of ONE line of text. Centered on its origin. mesh.setText(str) redraws.
function textMesh(str, o = {}) {
  const height = o.height || 1;
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending, color: new THREE.Color(o.tint ?? 0xffffff) });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.setText = (s) => {
    const tc = textCanvas(s, o); if (mat.map) mat.map.dispose();
    mat.map = canvasTexture(tc.canvas); mat.needsUpdate = true;
    const H = height * tc.h / tc.lh, W = H * tc.w / tc.h;
    mesh.geometry.dispose(); mesh.geometry = new THREE.PlaneGeometry(W, H);
    mesh.userData.w = W; mesh.userData.h = H; mesh.userData.textW = W - 2 * height * tc.pad / tc.lh; return mesh;
  };
  return mesh.setText(str);
}
// Many words as camera-facing instanced quads from one atlas. Sizes are in view space units (group scale does not apply).
function labels(words, o = {}) {
  let px = o.px || (Q.mobile ? 34 : 46); const maxW = 2048;
  const meas = document.createElement('canvas').getContext('2d');
  let rects, H;
  for (let tries = 0; tries < 5; tries++) {
    meas.font = fontStr({ ...o, px }); const pad = Math.ceil(px * .22), rowH = Math.ceil(px * 1.3) + pad * 2; let x = 0, y = 0; rects = [];
    for (const w of words) { const ww = Math.ceil(meas.measureText(w).width) + pad * 2; if (x + ww > maxW) { x = 0; y += rowH; } rects.push({ x, y, w: ww, h: rowH, pad }); x += ww; }
    H = y + rowH; if (H <= 4096) break; px = Math.floor(px * .78);
  }
  const c = document.createElement('canvas'); c.width = maxW; c.height = H; const g = c.getContext('2d');
  g.font = fontStr({ ...o, px }); g.textBaseline = 'middle'; g.fillStyle = '#fff';
  words.forEach((w, i) => g.fillText(w, rects[i].x + rects[i].pad, rects[i].y + rects[i].h / 2));
  const tex = canvasTexture(c);
  const n = words.length, geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  const iPos = new Float32Array(n * 3), iRect = new Float32Array(n * 4), iSize = new Float32Array(n * 2), iCol = new Float32Array(n * 4).fill(1), aspect = new Float32Array(n);
  rects.forEach((r, i) => { iRect.set([r.x / maxW, 1 - (r.y + r.h) / H, r.w / maxW, r.h / H], i * 4); aspect[i] = r.w / r.h; iSize[i * 2] = aspect[i] * (o.height || 1); iSize[i * 2 + 1] = o.height || 1; });
  const A = { iPos: new THREE.InstancedBufferAttribute(iPos, 3), iRect: new THREE.InstancedBufferAttribute(iRect, 4), iSize: new THREE.InstancedBufferAttribute(iSize, 2), iCol: new THREE.InstancedBufferAttribute(iCol, 4) };
  for (const k2 in A) geo.setAttribute(k2, A[k2]); geo.instanceCount = n;
  const uniforms = { map: { value: tex }, uOpacity: { value: 1 }, uGain: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: o.depthTest ?? true, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: 'attribute vec3 iPos; attribute vec4 iRect; attribute vec2 iSize; attribute vec4 iCol; varying vec2 vUv; varying vec4 vCol; void main(){ vUv = iRect.xy + uv * iRect.zw; vCol = iCol; vec4 mv = modelViewMatrix * vec4(iPos, 1.); mv.xy += position.xy * iSize; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; uniform float uOpacity, uGain; varying vec2 vUv; varying vec4 vCol; void main(){ float a = texture2D(map, vUv).a * vCol.a * uOpacity; if (a < .004) discard; gl_FragColor = vec4(vCol.rgb * uGain, a); }',
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  return {
    mesh, count: n, aspect, uniforms, words,
    setPos(i, x, y, z) { iPos[i * 3] = x; iPos[i * 3 + 1] = y; iPos[i * 3 + 2] = z; },
    setHeight(i, h) { iSize[i * 2] = aspect[i] * h; iSize[i * 2 + 1] = h; },
    setColor(i, r, g2, b, a) { iCol[i * 4] = r; iCol[i * 4 + 1] = g2; iCol[i * 4 + 2] = b; if (a !== undefined) iCol[i * 4 + 3] = a; },
    setAlpha(i, a) { iCol[i * 4 + 3] = a; },
    commit() { A.iPos.needsUpdate = A.iSize.needsUpdate = A.iCol.needsUpdate = true; },
  };
}
// A monospace glyph grid for shaders (number columns and so on). Returns { tex, cols, rows, chars }.
function glyphAtlas(chars = '0123456789.-', o = {}) {
  const px = o.px || 64, cols = o.cols || Math.ceil(Math.sqrt(chars.length)), rows = Math.ceil(chars.length / cols), cw = Math.ceil(px * .72), chh = Math.ceil(px * 1.2);
  const c = document.createElement('canvas'); c.width = cols * cw; c.height = rows * chh; const g = c.getContext('2d');
  g.font = fontStr({ font: 'mono', weight: 500, ...o, px }); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  [...chars].forEach((ch, i) => g.fillText(ch, (i % cols + .5) * cw, (Math.floor(i / cols) + .5) * chh));
  const tex = canvasTexture(c); tex.flipY = true; return { tex, cols, rows, chars, cellAspect: cw / chh };
}

// ---------- kit: light ----------
// Soft glowing points. Sizes are world units. Edit arrays then call commit().
function points(n, o = {}) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), size = new Float32Array(n).fill(o.size || .1), color = new Float32Array(n * 4).fill(1), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) seed[i] = Math.random();
  const A = { position: new THREE.BufferAttribute(pos, 3), aSize: new THREE.BufferAttribute(size, 1), aColor: new THREE.BufferAttribute(color, 4), aSeed: new THREE.BufferAttribute(seed, 1) };
  for (const k2 in A) geo.setAttribute(k2, A[k2]);
  const uniforms = { uPx: U.px, uTime: U.time, uSize: { value: 1 }, uOpacity: { value: 1 }, uTwinkle: { value: o.twinkle || 0 }, ...(o.uniforms || {}) };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: o.depthTest ?? true, blending: o.blending ?? THREE.AdditiveBlending,
    vertexShader: o.vertexShader || `attribute float aSize; attribute vec4 aColor; attribute float aSeed; uniform float uPx, uSize, uTime, uTwinkle; varying vec4 vC;
      void main(){ vC = aColor; vC.a *= 1. - uTwinkle * (.5 + .5 * sin(uTime * (1. + aSeed * 3.) + aSeed * 40.));
        vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv;
        float s = aSize * uSize * uPx / max(.001, -mv.z); vC.a *= clamp(s, 0., 1.); gl_PointSize = clamp(s, 1., 220.); }`,
    fragmentShader: o.fragmentShader || 'varying vec4 vC; uniform float uOpacity; void main(){ vec2 d = gl_PointCoord - .5; float r = dot(d, d) * 4.; float a = exp(-r * 4.5) * (1. - smoothstep(.75, 1., r)); gl_FragColor = vec4(vC.rgb, vC.a * a * uOpacity); }',
  });
  const mesh = new THREE.Points(geo, mat); mesh.frustumCulled = false;
  return { mesh, geo, pos, size, color, seed, uniforms, n, commit() { A.position.needsUpdate = A.aSize.needsUpdate = A.aColor.needsUpdate = true; } };
}
// A glowing thread along a curve with a pulse of light that can travel on it. uniforms.uHead 0..1 moves the pulse.
function thread(curveOrPoints, o = {}) {
  const curve = Array.isArray(curveOrPoints) ? new THREE.CatmullRomCurve3(curveOrPoints) : curveOrPoints;
  const geo = new THREE.TubeGeometry(curve, o.segments || 160, o.radius || .02, o.radial || 6, false);
  const uniforms = { uColor: { value: new THREE.Color(o.color ?? 0x7fd8ff) }, uHeadColor: { value: new THREE.Color(o.headColor ?? o.color ?? 0xffffff) }, uHead: { value: o.head ?? 2 }, uTail: { value: o.tail ?? .2 }, uBase: { value: o.base ?? .25 }, uGain: { value: o.gain ?? 4 }, uAlpha: { value: 1 }, uTime: U.time };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    vertexShader: 'varying vec2 vUv; varying float vF; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor, uHeadColor; uniform float uHead, uTail, uBase, uGain, uAlpha; varying vec2 vUv; varying float vF; void main(){ float d = uHead - vUv.x; float p = d >= 0. ? exp(-d / max(uTail, 1e-4) * 4.) : exp(d * 90.); vec3 c = uColor * uBase + uHeadColor * p * uGain; gl_FragColor = vec4(c * pow(max(vF, 0.), 1.4) * uAlpha, 1.); }',
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.uniforms = uniforms; mesh.curve = curve; return mesh;
}
const GLSL = {
  hash: 'float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); } float hash21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } vec3 hash33(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }',
  snoise: `vec4 _permute(vec4 x){ return mod(((x * 34.) + 1.) * x, 289.); } vec4 _tis(vec4 r){ return 1.79284291400159 - .85373472095314 * r; }
float snoise(vec3 v){ const vec2 C = vec2(1. / 6., 1. / 3.); const vec4 D = vec4(0., .5, 1., 2.);
  vec3 i = floor(v + dot(v, C.yyy)); vec3 x0 = v - i + dot(i, C.xxx); vec3 g = step(x0.yzx, x0.xyz); vec3 l = 1. - g; vec3 i1 = min(g.xyz, l.zxy); vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx; vec3 x2 = x0 - i2 + C.yyy; vec3 x3 = x0 - D.yyy; i = mod(i, 289.);
  vec4 p = _permute(_permute(_permute(i.z + vec4(0., i1.z, i2.z, 1.)) + i.y + vec4(0., i1.y, i2.y, 1.)) + i.x + vec4(0., i1.x, i2.x, 1.));
  float n_ = 1. / 7.; vec3 ns = n_ * D.wyz - D.xzx; vec4 j = p - 49. * floor(p * ns.z * ns.z); vec4 x_ = floor(j * ns.z); vec4 y_ = floor(j - 7. * x_);
  vec4 x = x_ * ns.x + ns.yyyy; vec4 y = y_ * ns.x + ns.yyyy; vec4 h = 1. - abs(x) - abs(y); vec4 b0 = vec4(x.xy, y.xy); vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2. + 1.; vec4 s1 = floor(b1) * 2. + 1.; vec4 sh = -step(h, vec4(0.)); vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy; vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x); vec3 p1 = vec3(a0.zw, h.y); vec3 p2 = vec3(a1.xy, h.z); vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = _tis(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3))); p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.); m = m * m;
  return 42. * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3))); }`,
};

// ---------- kit: ui ----------
const ui = {
  root: $('#ui'), layer: $('#layer'), clockOverride: null, labelOverride: null,
  // A full-screen div for one scene's own controls. It is shown only while that scene is on screen.
  panel(html = '') { const d = document.createElement('div'); d.innerHTML = html; d.style.opacity = '0'; d.hidden = true; this.layer.appendChild(d); return d; },
  // Tell the director the viewer has played with the scene. Lights up the next button.
  interacted() { D.interacted = true; },
  project(v, camera) { const p = v.clone().project(camera); return { x: (p.x * .5 + .5) * V.cssW, y: (-p.y * .5 + .5) * V.cssH, visible: p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1 }; },
};
const raycaster = new THREE.Raycaster();
const kit = {
  THREE, Q, U, V, FONT, clamp, lerp, seg, smooth, ease, rng,
  text: { canvas: textCanvas, texture: canvasTexture, mesh: textMesh, labels, glyphAtlas },
  points, thread, glsl: GLSL, ui,
  ray(e) { raycaster.setFromCamera(new THREE.Vector2(e.nx, e.ny), e.camera); return raycaster; },
  audio: null,
  PAL: { ink: 0x030409, paper: 0xf4ede2, warm: 0xffc98a, warmDeep: 0xff9a4d, cool: 0x7fd8ff, coolDeep: 0x2b6cff, violet: 0x9288ff, sea: 0x0a2a3a },
};

// ---------- scenes ----------
const defs = []; const recs = []; const N = CFG.scenes;
// Parts group scenes (a lesson's questions, a story's acts). CFG.parts = [{ from: <first scene>, tag?: 'Q1' }, ...].
const PARTS = CFG.parts || [];
function partOf(i) { let p = 0; for (const q of PARTS) if (i + 1 >= q.from) p++; return p; }
function defineScene(def) { if (def.part == null) def.part = partOf(def.id - 1); defs[def.id - 1] = def; }
const FX0 = { bloom: .55, threshold: 1, exposure: 1, vignette: .7, grain: .055, ca: .012, edge: .8, warp: 0, fade: 0, sat: 1, grainFreeze: 0 };

// ---------- director ----------
const D = { advances: 0, call: null, cur: 0, prev: -1, tr: 0, trDur: 1.6, t: 0, tPrev: 0, started: false, paused: false, auto: false, interacted: false, seeking: false, grainT: 0, clockShown: -1 };
const pointer = { x: 0, y: 0, sx: 0, sy: 0, down: false };
const cams = []; // one camera per scene
function mkState(i) { return { t: 0, dt: 0, enter: 1, exit: 0, w: 1, active: true, aspect: 1, portrait: false, pointer, fx: { ...FX0 }, ui: { label: null, clock: null, scrim: null, chip: null }, auto: false, n: i + 1, _last: -1, _seek: false, crossed(time) { return !this._seek && this._last < time && this.t >= time; } }; }

const _dir = new THREE.Vector3();
function drawScene(i, target, t, dt, enter, exit, w) {
  const rec = recs[i], def = defs[i], s = rec.state, cam = cams[i];
  s.t = t; s.dt = dt; s.enter = enter; s.exit = exit; s.w = w; s.active = i === D.cur; s.aspect = V.aspect; s.portrait = V.portrait; s.auto = D.auto; s._seek = D.seeking;
  Object.assign(s.fx, FX0, def.post || {}); s.ui.label = null; s.ui.clock = null; s.ui.scrim = null; s.ui.stopped = null; s.ui.chip = null;
  cam.fov = 45; cam.near = .05; cam.far = 4000; cam.aspect = V.aspect; cam.up.set(0, 1, 0);
  try { rec.inst.update(t, s); rec.inst.camera(t, cam, s); } catch (err) { if (!rec.err) { rec.err = true; console.error('scene ' + (i + 1) + ' failed', err); } }
  s._last = t;
  const scale = def.scale || 10;
  cam.updateMatrixWorld();
  const dir = cam.getWorldDirection(_dir);
  if (exit > 0 && !def.ownExit) { cam.position.addScaledVector(dir, ease.in3(exit) * scale * .8); cam.fov += exit * exit * 14; }
  if (enter < 1 && !def.ownEnter) { const e = 1 - ease.out3(enter); cam.position.addScaledVector(dir, -e * scale * .8); cam.fov += e * 14; }
  if (!def.interactive && !def.noParallax) { cam.rotateY(-pointer.sx * .012); cam.rotateX(pointer.sy * .009); }
  cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  U.px.value = V.h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
  renderer.setRenderTarget(target); renderer.clear(true, true, false);
  renderer.render(rec.inst.scene, cam);
}

const fxNow = { ...FX0 };
function render(dt) {
  const cur = D.cur, prev = D.prev;
  let m = 0; renderer.info.reset();
  if (prev >= 0) {
    m = smooth(seg(D.tr, .22, .78));
    if (m < .999) drawScene(prev, rtA, D.tPrev, dt, 1, D.tr, 1 - m);
    drawScene(cur, m < .999 ? rtB : rtA, D.t, dt, D.tr, 0, m);
    if (m >= .999) m = 0; // only A was drawn
    else mixMat.uniforms.tB.value = rtB.texture;
  } else drawScene(cur, rtA, D.t, dt, 1, 0, 1);
  D.calls = renderer.info.render.calls;
  const fa = recs[prev >= 0 && m > 0 ? prev : cur].state.fx, fb = recs[cur].state.fx;
  for (const k2 in FX0) fxNow[k2] = lerp(fa[k2], fb[k2], prev >= 0 && m > 0 ? m : 1);
  const trw = prev >= 0 ? Math.pow(Math.sin(Math.PI * D.tr), 1.5) * (defs[cur].enterWarp ?? 1) * (CALM ? .25 : 1) : 0;
  mixMat.uniforms.tA.value = rtA.texture; mixMat.uniforms.uMix.value = m; mixMat.uniforms.uWarp.value = clamp(fxNow.warp + trw * .42, 0, .9); mixMat.uniforms.uSeed.value = (U.time.value * 60) % 7;
  let hdrTex = rtA.texture;
  if (m > 0 || mixMat.uniforms.uWarp.value >= .002) { pass(mixMat, rtMix); hdrTex = rtMix.texture; }
  // bloom
  preMat.uniforms.tSrc.value = hdrTex; preMat.uniforms.uTexel.value.set(.5 / V.w, .5 / V.h); preMat.uniforms.uThr.value = fxNow.threshold; pass(preMat, bloomRT[0]);
  for (let i = 1; i < BLOOM_LEVELS; i++) { downMat.uniforms.tSrc.value = bloomRT[i - 1].texture; downMat.uniforms.uTexel.value.set(1 / bloomRT[i - 1].width, 1 / bloomRT[i - 1].height); pass(downMat, bloomRT[i]); }
  for (let i = BLOOM_LEVELS - 1; i > 0; i--) { upMat.uniforms.tSrc.value = bloomRT[i].texture; upMat.uniforms.uTexel.value.set(1 / bloomRT[i].width, 1 / bloomRT[i].height); upMat.uniforms.uGain.value = .95; pass(upMat, bloomRT[i - 1]); }
  // final
  const f = finalMat.uniforms;
  if (fxNow.grainFreeze < .5) D.grainT += dt;
  f.tHdr.value = hdrTex; f.tBloom.value = bloomRT[0].texture; f.uBloom.value = fxNow.bloom / BLOOM_LEVELS * 2.2; f.uExposure.value = fxNow.exposure * (1 + trw * .18);
  f.uVignette.value = fxNow.vignette; f.uGrain.value = fxNow.grain; f.uGrainT.value = D.grainT; f.uCA.value = fxNow.ca + trw * .05; f.uEdge.value = Q.mobile ? 0 : fxNow.edge; f.uFade.value = fxNow.fade; f.uSat.value = fxNow.sat;
  pass(finalMat, null);
}

// ---------- ui: clock, text, nav ----------
const el = { clock: $('#clock'), clockv: $('#clockv'), clockl: $('#clockl'), chip: $('#chip'), kick: $('#kick'), text: $('#text'), title: $('#title'), small: $('#small'), next: $('#bNext'), back: $('#bBack'), ticks: $('#ticks'), help: $('#help'), sound: $('#bSound'), auto: $('#bAuto') };
for (let i = 0; i < N; i++) el.ticks.appendChild(document.createElement('i'));
let beatKey = '', beatSpans = [];
function beatsOf(def) { if (def.text) return def.text; if (def.title) return [{ at: def.titleAt ?? 1.2, title: def.title, small: def.small, pos: def.textPos }]; return []; }
function setBeat(def, b, key) {
  beatKey = key; el.title.textContent = ''; beatSpans = []; el.small._o = el.title._o = el.kick._o = -1; el.kick.textContent = b && b.kicker ? b.kicker : ''; el.kick.hidden = !(b && b.kicker);
  if (!b) { el.small.textContent = ''; return; }
  el.text.dataset.pos = b.pos || def.textPos || 'bl';
  // *word* marks the warm italic word
  let emOn = false; for (const raw of (b.title || '').split(' ')) { if (!raw) continue; const opens = raw.startsWith('*'), closes = /\*[.,!?]*$/.test(raw) && raw.length > 1; const em = emOn || opens; emOn = em && !closes; const sp = document.createElement('span'); const inner = em ? document.createElement('em') : sp; inner.textContent = raw.replace(/\*/g, '') + ' '; if (em) sp.appendChild(inner); el.title.appendChild(sp); beatSpans.push(sp); }
  el.small.textContent = b.small || '';
}
function updateText() {
  let i = D.cur, t = D.t, vis = 1;
  if (D.prev >= 0 && D.tr < .3) { i = D.prev; t = D.tPrev; vis = 1 - D.tr / .3; }
  const def = defs[i], beats = beatsOf(def); let b = null, bi = -1;
  for (let k2 = 0; k2 < beats.length; k2++) if (t >= beats[k2].at) { b = beats[k2]; bi = k2; }
  if (b && b.until !== undefined && t > b.until + .8) b = null;
  const key = b ? i + ':' + bi : '';
  if (key !== beatKey) setBeat(def, b, key);
  if (!b) return;
  const lt = t - b.at, per = b.per ?? .11;
  for (let k2 = 0; k2 < beatSpans.length; k2++) { const sp = beatSpans[k2], p = Math.round(ease.out3(seg(lt, k2 * per, k2 * per + .7)) * 500) / 500; if (sp._p === p) continue; sp._p = p; const st = sp.style; st.opacity = p; st.transform = p < 1 ? `translateY(${((1 - p) * .28).toFixed(3)}em)` : 'none'; st.filter = p < 1 ? `blur(${((1 - p) * 6).toFixed(2)}px)` : 'none'; }
  const sAt = b.smallAt ?? (beatSpans.length * per + .9);
  let out = 1; if (b.until !== undefined) out = 1 - seg(t, b.until, b.until + .8);
  const so = Math.round(ease.out2(seg(lt, sAt, sAt + .9)) * vis * out * 200) / 200, to = Math.round(vis * out * 200) / 200;
  if (el.small._o !== so) { el.small._o = so; el.small.style.opacity = so; }
  if (el.title._o !== to) { el.title._o = to; el.title.style.opacity = to; }
  const ko = Math.round(ease.out2(seg(lt, 0, .9)) * vis * out * 200) / 200; if (el.kick._o !== ko) { el.kick._o = ko; el.kick.style.opacity = ko; }
  const sc = recs[i].state.ui.scrim ?? def.scrim ?? 1; if (el.text._sc !== sc) { el.text._sc = sc; el.text.style.setProperty('--scrim', sc); }
}
// The clock: one number the whole film counts (money spent, seconds, steps). A film can replace kit.clock.fmt and
// kit.clock.sub (the faint text after the number) from a file of its own, for example src/40-film.js.
const CK = CFG.clock || {};
kit.clock = { fmt: (v) => (CK.prefix || '') + v.toFixed(CK.decimals ?? 0) + (CK.suffix || ''), sub: () => '' };
if (CFG.clock === false) $('#clockv').hidden = true;
function updateClock() {
  const i = D.cur, def = defs[i], s = recs[i].state;
  let v = 0;
  if (s.ui.clock !== null) v = s.ui.clock; else if (def.clock) v = lerp(def.clock[0], def.clock[1], ease.io2(seg(D.t, def.clockAt ?? .4, def.duration ?? 8)));
  const shown = kit.clock.fmt(v);
  if (shown !== D.clockShown) { el.clockv.firstChild.nodeValue = shown; D.clockShown = shown; el.clockv.lastChild.textContent = kit.clock.sub(v); }
  const tag = def.part && PARTS[def.part - 1] ? PARTS[def.part - 1].tag : '';
  const label = (tag ? tag + ' \u00b7 ' : '') + (s.ui.label ?? def.label ?? '');
  const chip = s.ui.chip ?? def.chip ?? '';
  if (el.chip._t !== chip) { el.chip._t = chip; const cut = chip.indexOf(' \u00b7 '); el.chip.firstChild.textContent = cut < 0 ? chip : chip.slice(0, cut); el.chip.lastChild.textContent = cut < 0 ? '' : chip.slice(cut); el.chip.style.opacity = chip ? '1' : '0'; }
  if (el.clockl._t !== label) { el.clockl._t = label; el.clockl.textContent = label; }
  const stp = !!(s.ui.stopped ?? (!!def.clockStopped && !(s.ui.clock !== null && def.clockStopped === 'auto')));
  if (el.clock._s !== stp) { el.clock._s = stp; el.clock.classList.toggle('stopped', stp); }
  const co = def.hideClock ? (s.ui.clock !== null ? 1 : 0) : 1; if (el.clock._o !== co) { el.clock._o = co; el.clock.style.opacity = co; }
}
function updateNav() {
  const kids = el.ticks.children; for (let i = 0; i < N; i++) { kids[i].className = (i === D.cur ? 'now' : i < D.cur ? 'done' : '') + (i > 0 && defs[i] && defs[i - 1] && defs[i].part !== defs[i - 1].part ? ' gap' : ''); }
  el.back.disabled = D.cur === 0; el.next.disabled = D.cur === N - 1;
  D.call = null;
  el.next.setAttribute('aria-label', defs[D.cur].interactive ? 'Next scene' : 'Next');
  for (let i = 0; i < N; i++) { const r = recs[i]; if (r && r.inst && r.inst.dom) { const on = i === D.cur; r.inst.dom.classList.toggle('live', on); } }
}
function updatePanels() {
  for (let i = 0; i < N; i++) {
    const r = recs[i]; if (!r || !r.inst || !r.inst.dom) continue; const d = r.inst.dom;
    let w = 0; if (i === D.cur) w = D.prev >= 0 ? seg(D.tr, .6, 1) : 1; else if (i === D.prev) w = 1 - seg(D.tr, 0, .3);
    if (w <= 0) { if (!d.hidden) { d.hidden = true; d.style.opacity = '0'; } } else { if (d.hidden) d.hidden = false; d.style.opacity = String(w); }
  }
}

function go(i, opts = {}) {
  if (!D.started || i < 0 || i >= N || i === D.cur) return;
  if (D.prev >= 0) { const p = recs[D.prev]; if (p.inst.leave) p.inst.leave(); D.prev = -1; }
  if (i > D.cur) D.advances = (D.advances || 0) + 1;
  D.prev = D.cur; D.tPrev = D.t; D.cur = i; D.t = 0; D.tr = 0; D.trDur = opts.dur ?? defs[i].enterDur ?? 1.7; D.interacted = false;
  recs[i].state._last = -1; if (recs[i].inst.enter) recs[i].inst.enter();
  audio.cue(defs[i].bed ?? (i % 14) + 1, { from: D.prev + 1 }); updateNav();
}
const next = () => go(D.cur + 1), back = () => go(D.cur - 1);
function setAuto(on) { D.auto = on; el.auto.classList.toggle('on', on); }

let lastNow = 0, slow = 0, frames = 0;
function tick(now) {
  requestAnimationFrame(tick);
  let dt = Math.min(.05, (now - lastNow) / 1000 || 0); lastNow = now;
  if (!recs[D.cur] || !recs[D.cur].inst) return;
  if (!D.started) return; // nothing to draw behind the loader
  if (D.paused || !D.started) dt = 0;
  U.time.value += dt;
  pointer.sx += (pointer.x - pointer.sx) * Math.min(1, dt * 3); pointer.sy += (pointer.y - pointer.sy) * Math.min(1, dt * 3);
  D.t += dt;
  if (D.prev >= 0) { D.tPrev += dt; D.tr += dt / D.trDur; if (D.tr >= 1) { const p = recs[D.prev]; if (p.inst.leave) p.inst.leave(); D.prev = -1; } }
  if (D.auto && D.prev < 0 && D.cur < N - 1 && D.t >= (defs[D.cur].duration ?? 8)) next();
  render(dt); D.seeking = false;
  if (D.started) {
    updateText(); updateClock(); updatePanels();
    const def = defs[D.cur], call = D.cur < N - 1 && D.prev < 0 && (!!def.interactive || D.t > (def.cueAt ?? (def.duration ?? 8) - 1.5));
    if (call !== D.call) { D.call = call; el.next.classList.toggle('call', call); el.next.firstElementChild.textContent = def.interactive || D.advances >= 2 ? 'next' : (coarse ? 'tap anywhere' : 'click or press space'); }
  }
  // adaptive resolution: drop the pixel budget if the device cannot keep up
  if (!TESTING && D.started && !D.paused && dt > 0) { frames++; slow = lerp(slow, dt, .05); if (frames > 90 && slow > .028 && Q.scale > .5) { Q.scale *= .82; frames = 0; resize(); } }
}

// ---------- input ----------
function evt(type, e, extra) { const r = canvas.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; return { type, x, y, nx: (x / r.width) * 2 - 1, ny: -((y / r.height) * 2 - 1), dx: 0, dy: 0, camera: cams[D.cur], ev: e, ...extra }; }
let pd = null; let inputLock = 0;
canvas.addEventListener('pointerdown', (e) => {
  if (!D.started || performance.now() < inputLock) return;
  pd = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), id: e.pointerId, moved: 0 }; pointer.down = true;
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  const def = defs[D.cur], inst = recs[D.cur].inst; if (def.interactive && inst.pointer && D.prev < 0) inst.pointer(evt('down', e));
});
canvas.addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX / V.cssW) * 2 - 1; pointer.y = -((e.clientY / V.cssH) * 2 - 1);
  if (!D.started) return; const def = defs[D.cur], inst = recs[D.cur].inst;
  if (pd && e.pointerId === pd.id) { const dx = e.clientX - pd.lx, dy = e.clientY - pd.ly; pd.lx = e.clientX; pd.ly = e.clientY; pd.moved += Math.abs(dx) + Math.abs(dy); if (def.interactive && inst.pointer && D.prev < 0) inst.pointer(evt('move', e, { dx, dy, drag: true })); }
  else if (def.interactive && inst.pointer && D.prev < 0 && e.pointerType === 'mouse') inst.pointer(evt('move', e, { drag: false }));
});
function pup(e) {
  pointer.down = false; if (!pd || e.pointerId !== pd.id || !D.started) { pd = null; return; }
  const def = defs[D.cur], inst = recs[D.cur].inst; const dx = e.clientX - pd.x, dy = e.clientY - pd.y, dtm = performance.now() - pd.t; const tap = pd.moved < 12 && dtm < 500; pd = null;
  if (def.interactive) { if (inst.pointer && D.prev < 0) { inst.pointer(evt('up', e)); if (tap) inst.pointer(evt('tap', e)); } return; }
  if (e.type === 'pointercancel') return;
  if (tap) next(); else if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx > 0) back(); else next(); }
}
canvas.addEventListener('pointerup', pup); canvas.addEventListener('pointercancel', pup);
canvas.addEventListener('wheel', (e) => { if (!D.started) return; const def = defs[D.cur], inst = recs[D.cur].inst; if (def.interactive && inst.pointer) { inst.pointer(evt('wheel', e, { dz: e.deltaY })); } }, { passive: true });
el.next.addEventListener('click', next); el.back.addEventListener('click', back);
ui.root.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('#nav button, #tr button'); if (b && e.detail > 0) b.blur(); });
el.auto.addEventListener('click', () => setAuto(false));
el.sound.addEventListener('click', () => toggleSound());
$('#bHelp').addEventListener('click', () => { el.help.hidden = !el.help.hidden; });
el.help.addEventListener('click', () => { el.help.hidden = true; });
function toggleSound() { audio.setMuted(!audio.muted); el.sound.classList.toggle('off', audio.muted); if (!audio.muted) audio.resume(); }
function fullscreen() { try { if (document.fullscreenElement) document.exitFullscreen(); else { const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (p && p.catch) p.catch(() => {}); } } catch (_) {} }
window.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || ''; if (tag === 'INPUT' || tag === 'TEXTAREA') { return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!D.started) return;
  if (tag === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
  const k2 = e.key;
  if (k2 === 'ArrowRight' || k2 === ' ' || k2 === 'Enter' || k2 === 'PageDown') { e.preventDefault(); next(); }
  else if (k2 === 'ArrowLeft' || k2 === 'PageUp') { e.preventDefault(); back(); }
  else if (k2 === 'a' || k2 === 'A') setAuto(!D.auto);
  else if (k2 === 'f' || k2 === 'F') fullscreen();
  else if (k2 === 'm' || k2 === 'M') toggleSound();
  else if (k2 === '?' || k2 === '/' || k2 === 'h' || k2 === 'H') el.help.hidden = !el.help.hidden;
  else if (k2 === 'Escape') el.help.hidden = true;
});
window.addEventListener('resize', () => { resize(); });
document.addEventListener('visibilitychange', () => { lastNow = performance.now(); });

// ---------- public test hooks ----------
window.FILM = {
  ready: false, get scene() { return D.cur + 1; }, get time() { return D.t; }, get count() { return N; },
  // seek(i, t): jump to scene i (counted from 1) at t seconds and hold there. play() resumes.
  seek(i, t = 0) { if (!this.ready) return false; if (!D.started) startFilm(true); L.root.hidden = true; ui.root.style.transition = 'none'; i = clamp((i | 0) - 1, 0, N - 1); if (D.prev >= 0) D.prev = -1; if (i !== D.cur) { const p = recs[D.cur]; if (p.inst.leave) p.inst.leave(); D.cur = i; if (recs[i].inst.enter) recs[i].inst.enter(); } recs[i].state._last = t; D.t = t; D.tr = 1; D.paused = true; D.seeking = true; D.interacted = false; updateNav(); return true; },
  audioRunning: () => audio.running(),
  // What the film is made of, for the checks: one entry per scene with its beats.
  scenes: () => defs.map((d, i) => ({ id: i + 1, name: d.name || '', label: d.label || '', part: d.part || 0, tag: (d.part && PARTS[d.part - 1] && PARTS[d.part - 1].tag) || '', chip: d.chip || '', duration: d.duration ?? 8, interactive: !!d.interactive, stub: !!d.stub, beats: beatsOf(d).map((b) => ({ at: b.at, until: b.until ?? null, kicker: b.kicker || '', title: b.title || '', small: b.small || '', pos: b.pos || d.textPos || 'bl' })) })),
  play() { D.paused = false; }, pause() { D.paused = true; }, next, back, go: (i) => go(i - 1), auto: setAuto,
  state: () => ({ scene: D.cur + 1, t: D.t, transition: D.prev >= 0, paused: D.paused, started: D.started, auto: D.auto, w: V.w, h: V.h, mobile: Q.mobile, hdr: HDR, ms: Math.round(slow * 1000), calls: D.calls || 0, errors: recs.filter((r) => r && r.err).map((r) => r.state.n) }),
};

