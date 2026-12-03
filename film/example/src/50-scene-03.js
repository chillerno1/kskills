// ============================================================================
// Scene 03. Recap. A lesson ends on a page of its questions and answers, drawn in the DOM over the last picture.
// Each row is a link: an element with data-go="N" that calls window.FILM.go(N). The checks follow every one.
// ============================================================================
defineScene({
  id: 3, bed: 14, name: 'Recap', label: 'RECAP', chip: 'film.mjs · new · build · shoot · verify',
  clockStopped: true, duration: 600, scale: 9, interactive: true,
  text: [],
  post: { bloom: .7, threshold: .9, vignette: .9 },
  build(k) {
    const { THREE, C, lerp, seg, smooth, ease } = k;
    const scene = new THREE.Scene(); scene.add(k.sky({ top: 0x060712, bottom: 0x010205, glow: 0x2a160a, dir: [0, .1, -1], pow: 2, gain: .8 }));
    scene.add(k.floor({ color: 0xffa860, fall: .09, cell: 1.3, pool: .3, gain: .4, y: -.01 }));
    const B = k.blocks(k); scene.add(B.group);
    const ROWS = [
      [1, 'What do the two colours mean?', 'Blue is what is given. Amber is what changes, and what is yours.'],
      [2, 'What makes a scene stay with you?', 'Being able to change it. Let the viewer touch the idea.'],
    ];
    const css = `
.s03page { position: absolute; left: var(--gl); right: var(--gr); top: calc(var(--gt) + 96px); bottom: calc(var(--gb) + 56px); overflow-y: auto; display: flex; flex-direction: column; justify-content: center; }
.s03wide .s03page { right: auto; width: min(760px, 56vw); }
.s03r { opacity: 0; }
.s03kick { margin: 0 0 10px; font-family: var(--mono); font-size: 10.5px; letter-spacing: .24em; text-transform: uppercase; color: var(--warm); }
.s03title { margin: 0 0 16px; font-family: var(--serif); font-weight: 300; font-size: clamp(32px, 3.2vw, 52px); line-height: 1.06; color: var(--paper); }
.s03title em { font-style: italic; color: var(--warm); }
.s03rows { list-style: none; margin: 0; padding: 0; }
.s03rows li { border-top: 1px solid var(--line); }
.s03rows li:last-child { border-bottom: 1px solid var(--line); }
#layer .s03row { display: grid; width: 100%; text-align: left; padding: 12px 0 13px; grid-template-columns: 1fr auto; row-gap: 5px; }
.s03q { font-family: var(--mono); font-size: 10.5px; letter-spacing: .18em; text-transform: uppercase; color: var(--dim); }
.s03q b { color: var(--warm); font-weight: 500; margin-right: .9em; }
.s03go { font-family: var(--mono); color: var(--warm); }
.s03a { grid-column: 1 / -1; font-family: var(--serif); font-weight: 300; font-size: clamp(17px, 1.5vw, 22px); line-height: 1.25; color: var(--paper); text-shadow: 0 1px 14px rgba(0,0,0,.9); }
@media (hover: hover) { #layer .s03row:hover { background: rgba(244,237,226,.045); } }
`;
    const dom = k.ui.panel('<style>' + css + '</style><div class="hint s03r">Tap a row to replay it</div><div class="s03page">' +
      '<header class="s03r"><p class="s03kick">Recap</p><h2 class="s03title">Blue and <em>amber.</em></h2></header><ol class="s03rows">' +
      ROWS.map((r, i) => '<li class="s03r"><button type="button" class="s03row" data-go="' + r[0] + '"><span class="s03q"><b>' + (i + 1) + '</b>' + r[1] + '</span><span class="s03go" aria-hidden="true">&#8594;</span><span class="s03a">' + r[2] + '</span></button></li>').join('') +
      '</ol></div>');
    const els = Array.from(dom.querySelectorAll('.s03r')), AT = [7, .9, 3, 5], shown = els.map(() => -1); let wideOn = null;
    for (const b of dom.querySelectorAll('.s03row')) b.addEventListener('click', () => { k.ui.interacted(); k.audio.fx('pluck', { freq: 392, gain: .04 }); window.FILM.go(+b.dataset.go); });
    const SH = { c: [0, .6, 0], w: 9.6, h: 5.4, yaw: .3, pitch: .56 };
    return {
      scene, dom,
      update(t, s) {
        const wide = k.V.cssW >= 900 && s.aspect > 1.25; if (wide !== wideOn) { wideOn = wide; dom.classList.toggle('s03wide', wide); }
        for (let i = 0; i < els.length; i++) {
          const p = Math.round(ease.out3(seg(t, AT[i], AT[i] + 1.1)) * 100); if (p === shown[i]) continue;
          shown[i] = p; els[i].style.opacity = p / 100; els[i].inert = p < 40;
        }
        // a slow warm wave crosses the field for as long as the page is up
        for (let i = 0; i < B.N; i++) { const w = Math.max(0, Math.sin(t * .5 - (B.xOf(i) + B.zOf(i)) * .45)); B.set(i, w * w, .18 * w * w); }
        B.commit();
        s.ui.clock = 25;
        s.fx.exposure = lerp(1, wide ? .7 : .35, smooth(seg(t, 1.2, 5)));
        for (let i = 2; i < 4; i++) if (s.crossed(AT[i])) k.audio.fx('pluck', { freq: 293.66 + i * 49, gain: .03 });
      },
      camera(t, cam, s) { SH.yaw = .3 - t * .01; k.shot(cam, s, SH); },
    };
  },
});
