
// ============================================================================
// kit, part two: the pieces a film is drawn with. Instanced boxes, instanced
// sheets of numbers, a sky, a floor, halos and dust. One draw call each.
// Colours here are linear RGB triples for instance attributes.
// ============================================================================
const C = { warm: [1, .584, .254], amber: [1, .323, .074], cool: [.212, .687, 1], blue: [.03, .17, 1], violet: [.287, .246, 1], paper: [.905, .847, .761], ink: [.004, .006, .014] };
const HASH21 = 'float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }';

// Lit boxes. setColor(i, r, g, b, glow): rgb is the surface, glow is how much of it shines by itself.
function boxes(n, o = {}) {
  const src = new THREE.BoxGeometry(1, 1, 1), geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(src.index); geo.setAttribute('position', src.attributes.position); geo.setAttribute('normal', src.attributes.normal);
  const iPos = new Float32Array(n * 3), iScl = new Float32Array(n * 3).fill(1), iCol = new Float32Array(n * 4);
  const A = { iPos: new THREE.InstancedBufferAttribute(iPos, 3), iScl: new THREE.InstancedBufferAttribute(iScl, 3), iCol: new THREE.InstancedBufferAttribute(iCol, 4) };
  for (const a in A) geo.setAttribute(a, A[a]); geo.instanceCount = n;
  const uniforms = { uFog: { value: o.fog ?? .012 }, uFogCol: { value: new THREE.Color(o.fogColor ?? 0x030409) }, uAmb: { value: o.ambient ?? .08 }, uDiff: { value: o.diffuse ?? .6 }, uRim: { value: o.rim ?? .45 }, uEdge: { value: o.edge ?? .035 }, uEdgeGain: { value: o.edgeGain ?? .5 }, uGain: { value: 1 }, uOpacity: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: !!o.transparent, depthWrite: !o.transparent,
    vertexShader: `attribute vec3 iPos, iScl; attribute vec4 iCol; varying vec3 vN, vV, vL, vS; varying vec4 vC; varying float vD;
      void main(){ vec4 mv = modelViewMatrix * vec4(position * iScl + iPos, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vD = -mv.z; vC = iCol; vL = position; vS = iScl; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uFog, uAmb, uDiff, uRim, uEdge, uEdgeGain, uGain, uOpacity; uniform vec3 uFogCol; varying vec3 vN, vV, vL, vS; varying vec4 vC; varying float vD;
      void main(){ vec3 n = normalize(vN); float d = max(dot(n, normalize(vec3(.35, .8, .5))), 0.); float rim = pow(1. - max(dot(n, vV), 0.), 3.);
        vec3 dd = (.5 - abs(vL)) * vS; float mid = max(min(dd.x, dd.y), min(max(dd.x, dd.y), dd.z)); float edge = 1. - smoothstep(0., uEdge, mid);
        vec3 c = vC.rgb * (uAmb + d * uDiff + rim * uRim) + vC.rgb * edge * uEdgeGain * (.4 + vC.a);
        c += vC.rgb * vC.a * uGain;
        c = mix(uFogCol, c, exp(-vD * uFog)); gl_FragColor = vec4(c, uOpacity); }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  return {
    mesh, n, uniforms, iPos, iScl, iCol,
    setPos(i, x, y, z) { iPos[i * 3] = x; iPos[i * 3 + 1] = y; iPos[i * 3 + 2] = z; },
    setScale(i, x, y, z) { iScl[i * 3] = x; iScl[i * 3 + 1] = y; iScl[i * 3 + 2] = z; },
    setColor(i, r, g, b, glow = 0) { iCol[i * 4] = r; iCol[i * 4 + 1] = g; iCol[i * 4 + 2] = b; iCol[i * 4 + 3] = glow; },
    setGlow(i, glow) { iCol[i * 4 + 3] = glow; },
    commit() { A.iPos.needsUpdate = A.iScl.needsUpdate = A.iCol.needsUpdate = true; },
    commitColor() { A.iCol.needsUpdate = true; },
  };
}

// Flat glowing sheets. mode 0: a sheet of numbers (a weight matrix). mode 1: a page of text. mode 2: a plain strip of light.
// set(i, { pos, size, yaw, pitch, color, gain, seed, reveal, morph, flash }).
function sheets(n, o = {}) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  const iPos = new Float32Array(n * 3), iSize = new Float32Array(n * 2).fill(1), iRot = new Float32Array(n * 2), iCol = new Float32Array(n * 4).fill(1), iPar = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { iPar[i * 4] = Math.random(); iPar[i * 4 + 1] = 1; }
  const A = { iPos: new THREE.InstancedBufferAttribute(iPos, 3), iSize: new THREE.InstancedBufferAttribute(iSize, 2), iRot: new THREE.InstancedBufferAttribute(iRot, 2), iCol: new THREE.InstancedBufferAttribute(iCol, 4), iPar: new THREE.InstancedBufferAttribute(iPar, 4) };
  for (const a in A) geo.setAttribute(a, A[a]); geo.instanceCount = n;
  const uniforms = { uCells: { value: new THREE.Vector2(o.cols ?? 22, o.rows ?? 22) }, uMode: { value: o.mode ?? 0 }, uTime: U.time, uOpacity: { value: 1 }, uGap: { value: o.gap ?? .16 }, uFlick: { value: o.flicker ?? 0 }, uFog: { value: o.fog ?? .01 }, uFill: { value: o.fill ?? .05 }, uRole: { value: o.role ?? 0 }, uFirst: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: o.depthTest ?? true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 iPos; attribute vec2 iSize, iRot; attribute vec4 iCol, iPar; varying vec2 vUv; varying vec4 vC, vP; varying float vD;
      void main(){ vUv = uv; vC = iCol; vP = iPar; vec3 p = vec3(position.xy * iSize, 0.);
        float cx = cos(iRot.y), sx = sin(iRot.y); p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
        float cy = cos(iRot.x), sy = sin(iRot.x); p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
        vec4 mv = modelViewMatrix * vec4(p + iPos, 1.); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec2 uCells; uniform float uMode, uTime, uOpacity, uGap, uFlick, uFog, uFill, uRole, uFirst; varying vec2 vUv; varying vec4 vC, vP; varying float vD; ${HASH21}
      void main(){ float a = 0.; vec3 col = vC.rgb;
        if (uMode < .5) {
          vec2 g = vUv * uCells; vec2 id = floor(g); vec2 f = fract(g);
          float m = smoothstep(uGap * .5, uGap, f.x) * smoothstep(uGap * .5, uGap, f.y);
          float v = h21(id + vP.x * 91.7), w = h21(id * 1.7 + vP.x * 13.1 + 5.);
          float val = mix(v, w, vP.z);
          float rev = step(h21(id + 3.3) * .3 + vUv.x * .7, vP.y * 1.02 - .01);
          float fl = 1. + uFlick * sin(uTime * (1.5 + v * 5.) + v * 40.);
          a = m * rev * ((.08 + .92 * val * val) * fl + vP.w * (.3 + w)) + uFill * rev;
        } else if (uMode < 1.5) {
          float rows = uCells.y, y = (1. - vUv.y) * rows, r = floor(y), fy = fract(y);
          float len = .4 + .55 * h21(vec2(r, vP.x * 57.)), ind = step(.78, h21(vec2(r + 9., vP.x * 31.))) * .14;
          float wd = step(.2, fract(vUv.x * uCells.x * (.5 + h21(vec2(r, 3.))) + h21(vec2(r, vP.x * 7.))));
          float line = step(.3, fy) * step(fy, .64) * step(.08 + ind, vUv.x) * step(vUv.x, len) * wd * step(.5, r) * step(r, rows - 1.5);
          float rev = step(1. - vUv.y, vP.y * 1.05 - .02);
          vec2 e = min(vUv, 1. - vUv); float border = 1. - smoothstep(0., .025, min(e.x, e.y));
          float rh = h21(vec2(r * 1.31, vP.x * 17.));
          vec3 rc = rh < .16 ? vec3(1., .42, .12) : rh < .5 ? vec3(.36, .3, 1.) : rh < .78 ? vec3(.2, .66, 1.) : vec3(.5, .47, .42);
          col = mix(col, rc, uRole);
          float head = step(r, 3.5) * step(.5, r) * uFirst;
          col = mix(col, mix(vec3(.2, .66, 1.), vec3(1., .5, .16), vP.z) * 2.6, head);
          a = (line * (1. - .7 * uFirst * (1. - head)) + uFill + border * .35) * rev + vP.w * .5;
        } else {
          vec2 e = min(vUv, 1. - vUv); a = smoothstep(0., .12, e.x) * smoothstep(0., .12, e.y) * step(vUv.x, vP.y * 1.02) * (1. + vP.w);
        }
        a *= exp(-vD * uFog);
        gl_FragColor = vec4(col * vC.a * a, uOpacity); }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  return {
    mesh, n, uniforms, iPos, iSize, iRot, iCol, iPar,
    set(i, p) {
      if (p.pos) { iPos[i * 3] = p.pos[0]; iPos[i * 3 + 1] = p.pos[1]; iPos[i * 3 + 2] = p.pos[2]; }
      if (p.size) { iSize[i * 2] = p.size[0]; iSize[i * 2 + 1] = p.size[1]; }
      if (p.yaw !== undefined) iRot[i * 2] = p.yaw; if (p.pitch !== undefined) iRot[i * 2 + 1] = p.pitch;
      if (p.color) { iCol[i * 4] = p.color[0]; iCol[i * 4 + 1] = p.color[1]; iCol[i * 4 + 2] = p.color[2]; }
      if (p.gain !== undefined) iCol[i * 4 + 3] = p.gain;
      if (p.seed !== undefined) iPar[i * 4] = p.seed; if (p.reveal !== undefined) iPar[i * 4 + 1] = p.reveal;
      if (p.morph !== undefined) iPar[i * 4 + 2] = p.morph; if (p.flash !== undefined) iPar[i * 4 + 3] = p.flash;
    },
    commit() { A.iPos.needsUpdate = A.iSize.needsUpdate = A.iRot.needsUpdate = A.iCol.needsUpdate = A.iPar.needsUpdate = true; },
  };
}

// A backdrop that follows the camera: a vertical gradient plus one soft glow in a direction.
function sky(o = {}) {
  const uniforms = { uTop: { value: new THREE.Color(o.top ?? 0x04060e) }, uBot: { value: new THREE.Color(o.bottom ?? 0x020308) }, uGlow: { value: new THREE.Color(o.glow ?? 0x0b1830) }, uDir: { value: new THREE.Vector3(...(o.dir || [0, -.15, -1])).normalize() }, uPow: { value: o.pow ?? 3 }, uGain: { value: o.gain ?? 1 } };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); }',
    fragmentShader: 'uniform vec3 uTop, uBot, uGlow, uDir; uniform float uPow, uGain; varying vec3 vDir; void main(){ vec3 d = normalize(vDir); vec3 c = mix(uBot, uTop, smoothstep(-.4, .8, d.y)); c += uGlow * pow(max(dot(d, uDir), 0.), uPow) * uGain; gl_FragColor = vec4(c, 1.); }',
  }));
  mesh.renderOrder = -100; mesh.frustumCulled = false; mesh.uniforms = uniforms; return mesh;
}

// A ground plane: faint grid that fades with distance from a centre, plus a pool of light.
function floor(o = {}) {
  const uniforms = { uColor: { value: new THREE.Color(o.color ?? 0x7fd8ff) }, uCenter: { value: new THREE.Vector2(...(o.center || [0, 0])) }, uFall: { value: o.fall ?? .06 }, uGrid: { value: o.grid ?? 1 }, uCell: { value: o.cell ?? 1 }, uPool: { value: o.pool ?? .25 }, uGain: { value: o.gain ?? 1 } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(o.size ?? 400, o.size ?? 400), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vW; varying float vD; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xz; vec4 mv = viewMatrix * w; vD = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform vec3 uColor; uniform vec2 uCenter; uniform float uFall, uGrid, uCell, uPool, uGain; varying vec2 vW; varying float vD;
      void main(){ vec2 g = vW / uCell; vec2 fw = fwidth(g) * 1.2; vec2 l = smoothstep(fw, vec2(0.), abs(fract(g - .5) - .5)); float line = max(l.x, l.y) * clamp(1. - max(fw.x, fw.y) * 2.2, 0., 1.);
        float r = length(vW - uCenter); float fade = exp(-r * uFall);
        float a = (line * uGrid * .22 + uPool * exp(-r * r * uFall * uFall * 6.)) * fade * uGain; gl_FragColor = vec4(uColor * a, 1.); }`,
  }));
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = o.y ?? 0; mesh.frustumCulled = false; mesh.uniforms = uniforms; return mesh;
}

// A soft round glow that always faces the camera. Size in world units.
function halo(o = {}) {
  const uniforms = { uColor: { value: new THREE.Color(o.color ?? 0xffc98a) }, uSize: { value: o.size ?? 2 }, uGain: { value: o.gain ?? 1 }, uPow: { value: o.pow ?? 2.4 } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: o.depthTest ?? true, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float uSize; varying vec2 vUv; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.); mv.xy += position.xy * uSize; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uGain, uPow; varying vec2 vUv; void main(){ float r = length(vUv - .5) * 2.; float a = pow(max(1. - r, 0.), uPow); gl_FragColor = vec4(uColor * a * uGain, 1.); }',
  }));
  mesh.frustumCulled = false; mesh.uniforms = uniforms; return mesh;
}

// Slow floating motes that give a scene depth. box = [x, y, z] half sizes around center.
function dust(n, o = {}) {
  const p = points(Q.n(n), { size: o.size ?? .05, twinkle: o.twinkle ?? .7 }); const r = rng(o.seed ?? 7), b = o.box || [14, 8, 14], c = o.center || [0, 4, 0], col = o.color || C.paper;
  for (let i = 0; i < p.n; i++) { p.pos.set([c[0] + (r() - .5) * 2 * b[0], c[1] + (r() - .5) * 2 * b[1], c[2] + (r() - .5) * 2 * b[2]], i * 3); p.size[i] = (o.size ?? .05) * (.4 + r() * 1.4); p.color.set([col[0], col[1], col[2], (o.alpha ?? .35) * (.3 + r() * .7)], i * 4); }
  p.commit(); return p;
}

// Camera helpers. fit(s) is how much further back to stand on a tall screen.
const fit = (s, max = 2.3) => clamp(1.3 / Math.max(.2, s.aspect), 1, max);
function look(cam, px, py, pz, tx, ty, tz) { cam.position.set(px, py, pz); cam.lookAt(tx, ty, tz); }

// A laptop on a desk at night: a ready-made place to start or end a film.
function desk(scene, o = {}) {
  const b = boxes(3, { fog: .01, ambient: .1, rim: .7, edgeGain: .9 });
  b.setPos(0, 0, .06, 0); b.setScale(0, 3.3, .12, 2.2); b.setColor(0, .09, .1, .13, 0);
  b.setPos(1, 0, 1.2, -1.14); b.setScale(1, 3.3, 2.2, .08); b.setColor(1, .09, .1, .13, 0);
  b.setPos(2, 0, -.06, 0); b.setScale(2, 14, .12, 6.5); b.setColor(2, .035, .03, .03, 0);
  b.commit(); scene.add(b.mesh);
  const screen = sheets(1, { mode: 1, cols: 26, rows: 15, fill: .1, fog: 0 });
  screen.set(0, { pos: [0, 1.22, -1.09], size: [3.05, 1.95], color: o.color || C.cool, gain: 1.5, seed: .37, reveal: 1 }); screen.commit(); scene.add(screen.mesh);
  const glow = halo({ color: o.haloColor ?? 0x7fd8ff, size: 9, gain: .16, pow: 2 }); glow.position.set(0, 1.3, -.6); scene.add(glow);
  const keys = sheets(1, { mode: 0, cols: 15, rows: 5, gap: .22, fog: 0 });
  keys.set(0, { pos: [0, .125, .1], size: [2.7, 1.3], pitch: -Math.PI / 2, color: C.cool, gain: .22, seed: .2, reveal: 1 }); keys.commit(); scene.add(keys.mesh);
  return { boxes: b, screen, glow, keys };
}

Object.assign(kit, { C, boxes, sheets, sky, floor, halo, dust, fit, look, desk, HASH21 });

// ---------- kit: framing ----------
// shot(cam, s, { c: [x, y, z], w, h, yaw, pitch, zoom }) stands the camera where a w by h subject at c fits the part
// of the frame the copy leaves free: the right side on a wide screen, the upper part on a tall one.
function shot(cam, s, o) {
  const c = o.c, yaw = o.yaw || 0, pitch = o.pitch || 0, port = s.aspect < .85, T = 2 * Math.tan(Math.PI / 8);
  const fx = o.fx ?? (port ? .9 : .56), fy = o.fy ?? (port ? .5 : .72);
  const d = Math.max(o.h / fy, o.w / (s.aspect * fx)) / T * (o.zoom ?? 1), VH = T * d, VW = VH * s.aspect;
  const ox = (o.ox ?? (port ? 0 : -.17)) * VW, oy = (o.oy ?? (port ? -.19 : -.07)) * VH;
  const cp = Math.cos(pitch), tx = c[0] + Math.cos(yaw) * ox, ty = c[1] + oy, tz = c[2] - Math.sin(yaw) * ox;
  cam.position.set(tx + Math.sin(yaw) * cp * d, ty + Math.sin(pitch) * d, tz + Math.cos(yaw) * cp * d); cam.lookAt(tx, ty, tz); return d;
}
const _sm = { c: [0, 0, 0] };
function shotMix(cam, s, a, b, t) {
  _sm.c[0] = lerp(a.c[0], b.c[0], t); _sm.c[1] = lerp(a.c[1], b.c[1], t); _sm.c[2] = lerp(a.c[2], b.c[2], t);
  _sm.w = lerp(a.w, b.w, t); _sm.h = lerp(a.h, b.h, t); _sm.yaw = lerp(a.yaw || 0, b.yaw || 0, t); _sm.pitch = lerp(a.pitch || 0, b.pitch || 0, t); _sm.zoom = lerp(a.zoom ?? 1, b.zoom ?? 1, t);
  for (const key of ['fx', 'fy', 'ox', 'oy']) _sm[key] = (a[key] === undefined && b[key] === undefined) ? undefined : lerp(a[key] ?? defShot(s, key), b[key] ?? defShot(s, key), t);
  return shot(cam, s, _sm);
}
function defShot(s, key) { const port = s.aspect < .85; return { fx: port ? .9 : .56, fy: port ? .5 : .72, ox: port ? 0 : -.17, oy: port ? -.19 : -.07 }[key]; }
Object.assign(kit, { shot, shotMix });
