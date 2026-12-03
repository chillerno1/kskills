// ============================================================================
// boot: loader with real progress, sound gate, start.
// ============================================================================
function stubDef(i) {
  return {
    id: i + 1, stub: true, name: 'placeholder', label: 'SCENE ' + (i + 1), part: partOf(i), title: 'Scene ' + (i + 1) + ' is not in this build.', small: 'Placeholder.', duration: 5, scale: 10,
    build(k) {
      const scene = new THREE.Scene(); const p = k.points(300, { size: .12 }); const r = k.rng(i + 3);
      for (let j = 0; j < 300; j++) { p.pos.set([(r() - .5) * 16, (r() - .5) * 10, (r() - .5) * 16], j * 3); p.color.set([.5, .8, 1, .6], j * 4); }
      p.commit(); scene.add(p.mesh);
      return { scene, update(t) { p.mesh.rotation.y = t * .05; }, camera(t, cam) { cam.position.set(0, 0, 12); cam.lookAt(0, 0, 0); } };
    },
  };
}
const L = { root: $('#loader'), step: $('#loadstep'), pct: $('#loadpct'), bar: $('#barf'), loading: $('#loading'), note: $('#loadnote'), gate: $('#gate'), play: $('#bPlay'), mute: $('#bMute') };
function loadStep(label, f) { L.step.textContent = label; L.bar.style.width = (f * 100).toFixed(1) + '%'; L.pct.textContent = Math.round(f * 100) + '%'; }
const nextFrame = () => new Promise((r) => { let done = false; const fin = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(fin); setTimeout(fin, 80); });

function startFilm(silent) {
  if (D.started) return; D.started = true; D.cur = 0; D.t = 0; D.prev = -1; lastNow = performance.now(); inputLock = performance.now() + 600;
  if (silent) { L.root.hidden = true; ui.root.style.transition = 'none'; } else { L.root.classList.add('gone'); setTimeout(() => { L.root.hidden = true; }, 1300); }
  ui.root.classList.add('on'); recs[0].state._last = -1; if (recs[0].inst.enter) recs[0].inst.enter();
  if (!silent) audio.cue(defs[0].bed ?? 1, { from: 0 }); updateNav(); canvas.focus({ preventScroll: true });
}

async function boot() {
  resize();
  loadStep('Loading the typefaces', .02);
  const want = ['300 40px "Fraunces"', 'italic 300 40px "Fraunces"', '400 20px "Instrument Sans"', '500 20px "Instrument Sans"', '600 20px "Instrument Sans"', '400 20px "IBM Plex Mono"', '500 20px "IBM Plex Mono"'];
  await Promise.race([Promise.all(want.map((f) => document.fonts.load(f).catch(() => {}))), new Promise((r) => setTimeout(r, 4000))]);
  for (let i = 0; i < N; i++) {
    if (!defs[i]) defs[i] = stubDef(i);
    loadStep('Building scene ' + (i + 1) + ' of ' + N + ': ' + (defs[i].name || ''), .06 + .6 * (i / N)); await nextFrame();
    cams[i] = new THREE.PerspectiveCamera(45, V.aspect, .05, 4000);
    let inst; try { inst = defs[i].build(kit); } catch (err) { console.error('scene ' + (i + 1) + ' build failed', err); defs[i] = stubDef(i); inst = defs[i].build(kit); }
    recs[i] = { inst, state: mkState(i), err: false };
  }
  D.seeking = true;
  for (let i = 0; i < N; i++) {
    loadStep('Warming up the light: ' + (i + 1) + ' of ' + N, .66 + .28 * (i / N)); await nextFrame();
    // Draw each scene at three moments and compile everything in it (also what is still hidden), so the first real visit never stutters.
    try {
      const dur = defs[i].duration ?? 8;
      for (const tt of [dur * .9, dur * .45, .01]) { D.seeking = true; drawScene(i, rtA, tt, 0, 1, 0, 1); }
      renderer.compile(recs[i].inst.scene, cams[i]);
      recs[i].inst.scene.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) { if (m.map && m.map.isTexture) renderer.initTexture(m.map); if (m.uniforms) for (const u in m.uniforms) { const v = m.uniforms[u] && m.uniforms[u].value; if (v && v.isTexture) renderer.initTexture(v); } } });
    } catch (err) { console.error('scene ' + (i + 1) + ' warm up failed', err); }
    recs[i].state._last = -1;
  }
  // compile the post chain too (the transition mix is otherwise first compiled on the first transition)
  mixMat.uniforms.tA.value = rtA.texture; mixMat.uniforms.tB.value = rtB.texture; mixMat.uniforms.uMix.value = .5; mixMat.uniforms.uWarp.value = .2; pass(mixMat, rtMix); mixMat.uniforms.uMix.value = 0; mixMat.uniforms.uWarp.value = 0;
  D.cur = 0; D.t = 0; render(0);
  D.seeking = false; renderer.setRenderTarget(null);
  loadStep('Tuning the score', .97); audio.init(); await new Promise((r) => setTimeout(r, 220));
  loadStep('Ready', 1); await nextFrame();
  updateNav(); window.FILM.ready = true; requestAnimationFrame(tick);
  if (audio.running()) { startFilm(); return; }
  L.loading.hidden = true; L.note.hidden = true; L.gate.hidden = false;
  try { L.play.focus({ preventScroll: true }); } catch (_) {}
  L.play.addEventListener('click', () => { audio.resume(); startFilm(); });
  L.mute.addEventListener('click', () => { audio.setMuted(true); el.sound.classList.add('off'); startFilm(); });
}
boot().catch((err) => { console.error('boot failed', err); L.step.textContent = 'Something went wrong while loading. Reload to try again.'; });
