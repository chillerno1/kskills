// ============================================================================
// Scene 02. Opens part 2. An interactive scene: tap a block to turn it amber, tap again to turn it back.
// Until the viewer touches it the scene plays by itself (a pure function of t); the first tap hands it over for good.
// ============================================================================
const s02 = { T0: 6, GAP: 1.1, ORDER: [12, 7, 17, 11, 13, 3, 21, 9, 15] };
defineScene({
  id: 2, bed: 6, name: 'Yours', label: 'TRY IT', chip: 'interactive: true · pointer(e)',
  duration: 26, scale: 9, interactive: true,
  text: [
    { at: .6, until: 4.4, pos: 'c', kicker: 'Question 2 of 2', title: 'What makes a scene *stay* with you?' },
    { at: 5.2, until: 13.2, title: 'Being able to *change* it.', small: 'Tap any block to turn it amber. Tap it again to turn it back. The clock keeps count.' },
    { at: 14, kicker: 'Takeaway', title: 'Let the viewer *touch* the idea. Then it is theirs.' },
  ],
  post: { bloom: .7, threshold: .9, vignette: .85 },
  build(k) {
    const { THREE, C, lerp, seg, smooth, ease } = k;
    const scene = new THREE.Scene(); scene.add(k.sky({ top: 0x060712, bottom: 0x010205, glow: 0x2a160a, dir: [0, .1, -1], pow: 2, gain: .8 }));
    scene.add(k.floor({ color: 0xffa860, fall: .09, cell: 1.3, pool: .3, gain: .45, y: -.01 }));
    const B = k.blocks(k); scene.add(B.group);
    scene.add(k.dust(160, { box: [9, 4, 9], center: [0, 3, 0], color: C.warm, alpha: .26 }).mesh);
    const L = k.text.labels(['PLAYING BY ITSELF', 'YOURS NOW'], { font: 'mono', weight: 500, px: 44, height: .34, depthTest: false }); L.mesh.renderOrder = 6; scene.add(L.mesh);
    const dom = k.ui.panel('<div class="hint">Tap a block</div>'), hint = dom.firstChild;
    const on = new Uint8Array(B.N), val = new Float32Array(B.N); let user = false, hover = -1, mine = 0;
    const scripted = (i, t) => { const j = s02.ORDER.indexOf(i); return j >= 0 && t >= s02.T0 + j * s02.GAP ? 1 : 0; };
    const SH = { c: [0, .6, 0], w: 9.6, h: 5.4, yaw: -.5, pitch: .56 };
    return {
      scene, dom,
      enter() { user = false; hover = -1; mine = 0; },
      leave() { user = false; hover = -1; },
      pointer(e) {
        const i = B.cell(k.ray(e).ray);
        if (e.type === 'move' && !e.drag) hover = i;
        if (e.type !== 'tap' || i < 0) return;
        user = true; on[i] = on[i] ? 0 : 1; k.ui.interacted();
        k.audio.fx('pluck', { freq: on[i] ? 523.25 : 329.63, gain: .045 });
      },
      update(t, s) {
        let count = 0; const snap = s._seek || !s.active, f = snap ? 1 : Math.min(1, s.dt * 7);
        for (let i = 0; i < B.N; i++) {
          if (!user) on[i] = scripted(i, t);
          val[i] += (on[i] - val[i]) * f; count += on[i];
          B.set(i, val[i], .22 * val[i] + (i === hover ? .1 : 0) + .03 * Math.sin(t * .8 + i * .7));
        }
        B.commit();
        mine += ((user ? 1 : 0) - mine) * f;
        const a = smooth(seg(t, 5.6, 6.6));
        for (let j = 0; j < 2; j++) L.setPos(j, 0, 1.5, -B.size * .5 - .2);
        L.setColor(0, C.cool[0], C.cool[1], C.cool[2], .9 * a * (1 - mine)); L.setColor(1, C.warm[0], C.warm[1], C.warm[2], a * mine); L.commit();
        hint.style.opacity = t > 5.2 && !user ? '1' : '0';
        s.ui.clock = count;
        s.fx.exposure = lerp(.42, 1, smooth(seg(t, 4, 6)));
        if (!user) for (let j = 0; j < s02.ORDER.length; j++) if (s.crossed(s02.T0 + j * s02.GAP)) k.audio.fx('pluck', { freq: 392 + j * 37, gain: .03 });
        if (s.crossed(14)) k.audio.fx('bell', { freq: 587.33, gain: .03 });
      },
      camera(t, cam, s) {
        SH.yaw = -.5 + t * .008; SH.zoom = lerp(1.3, 1, ease.io2(seg(t, 2.6, 7)));
        k.shot(cam, s, SH);
      },
    };
  },
});
