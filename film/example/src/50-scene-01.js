// ============================================================================
// Scene 01. Opens part 1 on a question card. A plain scene: nothing to touch, every frame a pure function of t.
// Twenty-five cool blocks arrive, then seven turn warm one at a time while the clock counts them.
// ============================================================================
const s01 = { RISE: 1, WARM: 13, GAP: .7, PICK: [6, 12, 18, 8, 16, 2, 22] };
defineScene({
  id: 1, bed: 10, name: 'Two colours', label: 'TWO COLOURS', chip: 'k.boxes · 25 blocks · one draw call',
  duration: 27, scale: 9,
  text: [
    { at: .6, until: 4.4, pos: 'c', kicker: 'Question 1 of 2', title: 'What do the two colours *mean?*' },
    { at: 5.2, until: 11.6, title: 'Blue is what is *given.*', small: 'The parts that are the same for everyone. Here, twenty-five blocks.' },
    { at: 12.4, until: 18.8, title: 'Amber is what *changes.*', small: 'Seven blocks change, and the clock counts each one as it does.' },
    { at: 19.6, kicker: 'Takeaway', title: 'One colour for what is given, one for what is *yours.*' },
  ],
  post: { bloom: .7, threshold: .9, vignette: .85 },
  build(k) {
    const { THREE, C, lerp, seg, smooth, ease } = k;
    const scene = new THREE.Scene(); scene.add(k.sky({ top: 0x050814, bottom: 0x010205, glow: 0x0c2040, dir: [0, .1, -1], pow: 2, gain: .9 }));
    scene.add(k.floor({ color: 0x3aa0ff, fall: .09, cell: 1.3, pool: .3, gain: .7, y: -.01 }));
    const B = k.blocks(k); scene.add(B.group);
    scene.add(k.dust(160, { box: [9, 4, 9], center: [0, 3, 0], color: C.cool, alpha: .3 }).mesh);
    const L = k.text.labels(['25 GIVEN', '7 CHANGED'], { font: 'mono', weight: 500, px: 44, height: .34, depthTest: false }); L.mesh.renderOrder = 6; scene.add(L.mesh);
    const SH = { c: [0, .6, 0], w: 9.6, h: 5.4, yaw: .6, pitch: .5 };
    let count = 0;
    return {
      scene,
      update(t, s) {
        count = 0;
        for (let i = 0; i < B.N; i++) {
          const d = Math.hypot(B.xOf(i), B.zOf(i)), show = ease.out3(seg(t, s01.RISE + d * .45, s01.RISE + d * .45 + 1.2));
          const j = s01.PICK.indexOf(i), w = j < 0 ? 0 : smooth(seg(t, s01.WARM + j * s01.GAP, s01.WARM + j * s01.GAP + .6));
          if (w > .5) count++;
          B.set(i, w, .22 * w + .03 * Math.sin(t * .8 + d * 1.3), show);
        }
        B.commit();
        const a0 = smooth(seg(t, 5.6, 6.6)), a1 = smooth(seg(t, s01.WARM + .4, s01.WARM + 1.4));
        L.setPos(0, -B.size * .5 + .9, 1.25, -B.size * .5); L.setColor(0, C.cool[0], C.cool[1], C.cool[2], .95 * a0);
        L.setPos(1, B.xOf(8) + .3, 1.75, B.zOf(8)); L.setColor(1, C.warm[0], C.warm[1], C.warm[2], a1);
        L.commit();
        s.ui.clock = count;
        s.fx.exposure = lerp(.42, 1, smooth(seg(t, 4, 6)));        // quiet behind the question card
        for (let j = 0; j < 7; j++) if (s.crossed(s01.WARM + j * s01.GAP + .3)) k.audio.fx('pluck', { freq: 392 + j * 49, gain: .035 });
        if (s.crossed(19.6)) k.audio.fx('bell', { freq: 587.33, gain: .03 });
      },
      camera(t, cam, s) {
        SH.yaw = .6 - t * .012; SH.pitch = lerp(.62, .5, smooth(seg(t, 0, 8))); SH.zoom = lerp(1.35, 1, ease.io2(seg(t, 2.6, 8)));
        k.shot(cam, s, SH);
      },
    };
  },
});
