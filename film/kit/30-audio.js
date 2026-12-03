// ============================================================================
// audio: a generative WebAudio score. One bed per scene, cross faded; one shot effects for the scenes.
// Nothing is loaded: every sound is made from oscillators and filtered noise.
// ============================================================================
const audio = (() => {
  const A = { muted: false };
  let ctx = null, master, comp, verb, bedBus, fxBus, noiseBuf, cur = null, curN = 0, intensity = 0;
  const now = () => ctx.currentTime;
  const ok = () => !!ctx && ctx.state === 'running';

  function impulse(dur) {
    const sr = ctx.sampleRate, len = Math.floor(sr * dur), buf = ctx.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const x = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); lp += (x - lp) * .55; d[i] = lp; } }
    return buf;
  }
  A.init = () => {
    if (ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = A.muted ? 0 : .85;
      comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = .008; comp.release.value = .3;
      master.connect(comp); comp.connect(ctx.destination);
      verb = ctx.createConvolver(); verb.buffer = impulse(3.4); const wet = ctx.createGain(); wet.gain.value = .55; verb.connect(wet); wet.connect(master);
      bedBus = ctx.createGain(); bedBus.connect(master); fxBus = ctx.createGain(); fxBus.gain.value = .9; fxBus.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      ctx.onstatechange = () => { if (ok() && curN && !cur) A.cue(curN, { from: 0 }); };
      document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (A.started) ctx.resume(); });
    } catch (_) { ctx = null; }
  };
  A.running = () => ok();
  A.resume = () => { A.started = true; if (!ctx) A.init(); if (!ctx) return Promise.resolve(); const p = ctx.resume(); return p || Promise.resolve(); };
  A.setMuted = (m) => { A.muted = m; if (ctx) master.gain.setTargetAtTime(m ? 0 : .85, now(), .05); };
  A.set = (name, v) => { if (name === 'intensity') intensity = Math.max(0, Math.min(1, v)); };
  A.freeze = (on) => { if (!ctx) return; bedBus.gain.cancelScheduledValues(now()); bedBus.gain.setTargetAtTime(on ? 0 : 1, now(), on ? .006 : .4); };

  // ---- building blocks ----
  function out(node, pan, rev) { let n = node; if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; n.connect(p); n = p; } n.connect(fxBus); if (rev) { const s = ctx.createGain(); s.gain.value = rev; n.connect(s); s.connect(verb); } }
  function blip(type, f, g, dur, o = {}) {
    const t0 = now() + (o.when || 0), osc = ctx.createOscillator(), gn = ctx.createGain(); osc.type = type; osc.frequency.setValueAtTime(f, t0);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t0 + dur);
    gn.gain.setValueAtTime(0, t0); gn.gain.linearRampToValueAtTime(g, t0 + (o.attack ?? .004)); gn.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    osc.connect(gn); out(gn, o.pan || 0, o.rev ?? .3); osc.start(t0); osc.stop(t0 + dur + .05);
  }
  function burst(ftype, f, q, g, dur, o = {}) {
    const t0 = now() + (o.when || 0), s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), gn = ctx.createGain(); s.buffer = noiseBuf; s.loop = true;
    fl.type = ftype; fl.frequency.setValueAtTime(f, t0); fl.Q.value = q; if (o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t0 + dur * (o.sweep ?? 1));
    gn.gain.setValueAtTime(0, t0); gn.gain.linearRampToValueAtTime(g, t0 + (o.attack ?? .005)); gn.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    s.connect(fl); fl.connect(gn); out(gn, o.pan || 0, o.rev ?? .2); s.start(t0, Math.random()); s.stop(t0 + dur + .05);
  }
  const FX = {
    key: (o) => { burst('bandpass', 2600 + Math.random() * 1800, 3, (o.gain ?? .07), .035, { rev: .05, pan: (Math.random() - .5) * .3 }); blip('sine', 190 + Math.random() * 40, .03, .04, { rev: 0 }); },
    send: (o) => { blip('sine', 420, o.gain ?? .12, .22, { f2: 1320, rev: .5 }); burst('bandpass', 700, 1.2, .05, .4, { f2: 4200, rev: .5 }); },
    ping: (o) => blip('sine', o.freq ?? 1760, o.gain ?? .06, o.dur ?? .7, { pan: o.pan, rev: .7 }),
    tick: (o) => { blip('square', o.freq ?? 2100, (o.gain ?? .03), .018, { pan: o.pan, rev: .08 }); },
    shatter: (o) => { burst('highpass', 3800, .7, o.gain ?? .1, .35, { rev: .5 }); for (let i = 0; i < 12; i++) blip('sine', 1400 + Math.random() * 4200, .03, .25 + Math.random() * .3, { when: i * .022 + Math.random() * .02, pan: Math.random() * 1.6 - .8, rev: .6 }); },
    pluck: (o) => { const f = o.freq ?? 440; blip('triangle', f, o.gain ?? .11, o.dur ?? .9, { pan: o.pan, rev: .55 }); blip('sine', f * 2, (o.gain ?? .11) * .35, .35, { pan: o.pan, rev: .5 }); },
    whoosh: (o) => burst('bandpass', 260, .9, o.gain ?? .09, o.dur ?? 1.5, { f2: 3200, attack: (o.dur ?? 1.5) * .55, rev: .4, pan: o.pan }),
    drop: (o) => blip('sine', o.freq ?? 130, o.gain ?? .28, .55, { f2: 38, rev: .25 }),
    bell: (o) => { const f = o.freq ?? 587.33, g = o.gain ?? .1; [[1, 1, 2.8], [2.76, .45, 1.8], [5.4, .22, 1.1], [8.93, .1, .6]].forEach(([m, a, d]) => blip('sine', f * m, g * a, d * (o.dur ?? 1), { rev: .7, pan: o.pan })); },
    exhale: (o) => burst('lowpass', 1100, .4, o.gain ?? .1, o.dur ?? 1.7, { f2: 260, attack: .22, rev: .35 }),
    shimmer: (o) => { for (let i = 0; i < 7; i++) blip('sine', (o.freq ?? 1174.66) * [1, 1.25, 1.5, 2, 2.5, 3, 4][i], (o.gain ?? .03), 1.6 + i * .15, { attack: .25, when: i * .05, pan: (i % 2 ? .5 : -.5), rev: .8 }); },
  };
  A.fx = (name, o = {}) => { if (!ok() || A.muted || !FX[name]) return; try { FX[name](o); } catch (_) {} };

  // ---- beds ----
  function tone(B, type, f, g, o = {}) { const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = f; if (o.detune) osc.detune.value = o.detune; const gn = ctx.createGain(); gn.gain.value = g; osc.connect(gn); gn.connect(o.dest || B.out); osc.start(); B.srcs.push(osc); return { o: osc, g: gn }; }
  function nz(B, ftype, f, q, g, dest) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = ftype; fl.frequency.value = f; fl.Q.value = q; const gn = ctx.createGain(); gn.gain.value = g; s.connect(fl); fl.connect(gn); gn.connect(dest || B.out); s.start(0, Math.random() * 1.5); B.srcs.push(s); return { s, f: fl, g: gn }; }
  function lfo(B, rate, depth, param) { const osc = ctx.createOscillator(); osc.frequency.value = rate; const g = ctx.createGain(); g.gain.value = depth; osc.connect(g); g.connect(param); osc.start(); B.srcs.push(osc); }
  function pad(B, freqs, o = {}) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = o.cut ?? 700; fl.Q.value = o.q ?? .5; const gn = ctx.createGain(); gn.gain.value = 1; fl.connect(gn); gn.connect(B.out); for (const f of freqs) { tone(B, o.type || 'sawtooth', f, o.g ?? .035, { dest: fl, detune: -(o.det ?? 7) }); tone(B, o.type || 'sawtooth', f, o.g ?? .035, { dest: fl, detune: o.det ?? 7 }); } lfo(B, o.lfoRate ?? .07, o.lfoDepth ?? (o.cut ?? 700) * .3, fl.frequency); return { f: fl, g: gn }; }
  function every(B, fn, minMs, maxMs) { const run = () => { if (B.dead) return; if (ok() && !A.muted && !document.hidden) { try { fn(); } catch (_) {} } const d = typeof minMs === 'function' ? minMs() : minMs + Math.random() * ((maxMs ?? minMs) - minMs); setTimeout(run, d); }; setTimeout(run, typeof minMs === 'function' ? minMs() : minMs * Math.random()); }
  const N_ = { D1: 36.71, A1: 55, D2: 73.42, F2: 87.31, G2: 98, A2: 110, C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, Fs3: 185, G3: 196, A3: 220, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392, A4: 440, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, A5: 880 };
  const BEDS = {
    // 1 the desk: a quiet room at night, a few keys
    1: (B) => { nz(B, 'lowpass', 300, .4, .05); pad(B, [N_.D2, N_.A2, N_.F3], { cut: 420, g: .028 }); every(B, () => FX.key({ gain: .035 }), 140, 900); every(B, () => FX.pluck({ freq: [N_.D4, N_.F4, N_.A4, N_.C5][Math.random() * 4 | 0], gain: .03, pan: Math.random() - .5 }), 2600, 5200); },
    // 2 one recording: tokens ticking past
    2: (B) => { pad(B, [N_.D3, N_.F3, N_.A3], { cut: 600, g: .022 }); tone(B, 'sine', N_.D2, .06); every(B, () => FX.tick({ freq: 1500 + Math.random() * 1600, gain: .012, pan: Math.random() * 1.4 - .7 }), 60, 170); every(B, () => FX.pluck({ freq: [N_.A4, N_.D5, N_.F5][Math.random() * 3 | 0], gain: .028 }), 1800, 3600); },
    // 3 the habit: something slightly off
    3: (B) => { pad(B, [N_.D2, N_.A2, N_.E3, N_.F3], { cut: 480, g: .026, det: 11 }); nz(B, 'bandpass', 900, 2, .012); every(B, () => FX.pluck({ freq: [N_.E4, N_.F4, N_.A4][Math.random() * 3 | 0], gain: .035, pan: Math.random() - .5 }), 1500, 3200); },
    // 4 the model: something very large
    4: (B) => { tone(B, 'sine', N_.D1, .16); tone(B, 'sine', N_.A1, .07); pad(B, [N_.D2, N_.A2, N_.D3, N_.F3], { cut: 520, g: .03, lfoRate: .05 }); nz(B, 'lowpass', 180, .5, .07); every(B, () => FX.shimmer({ freq: N_.D4, gain: .012 }), 5000, 9000); },
    // 5 the grain: dry and precise
    5: (B) => { pad(B, [N_.G2, N_.D3, N_.G3], { cut: 380, g: .026, type: 'triangle' }); tone(B, 'sine', N_.G2 / 2, .08); every(B, () => FX.tick({ freq: [600, 800, 1200][Math.random() * 3 | 0], gain: .014, pan: Math.random() - .5 }), 400, 1300); },
    // 6 thin sheets: warmth arrives
    6: (B) => { pad(B, [N_.F2, N_.C3, N_.F3, N_.A3], { cut: 700, g: .03 }); tone(B, 'sine', N_.F2 / 2, .1); every(B, () => FX.bell({ freq: [N_.C5, N_.F5, N_.A4][Math.random() * 3 | 0], gain: .028, pan: Math.random() - .5 }), 2200, 4400); },
    // 7 the crossing: distance, and a line across it
    7: (B) => { pad(B, [N_.D2, N_.A2, N_.E3], { cut: 520, g: .028 }); nz(B, 'bandpass', 420, 1.2, .03); tone(B, 'sine', N_.D1, .12); every(B, () => FX.ping({ freq: [N_.A5, N_.E5][Math.random() * 2 | 0], gain: .022, pan: Math.random() * 1.6 - .8 }), 900, 2400); },
    // 8 one step: a slow pulse
    8: (B) => { pad(B, [N_.D2, N_.A2, N_.F3], { cut: 520, g: .028 }); tone(B, 'sine', N_.D1, .13); every(B, () => FX.drop({ freq: 90, gain: .1 }), 1900, 1900); },
    // 9 the run: an arpeggio that opens as the loss falls
    9: (B) => { const p = pad(B, [N_.D2, N_.A2, N_.D3, N_.Fs3], { cut: 500, g: .03 }); tone(B, 'sine', N_.D1, .14); const sc = [N_.D4, N_.Fs4, N_.A4, N_.D5, N_.A4, N_.Fs4, N_.E4, N_.A4]; let i = 0; every(B, () => { p.f.frequency.setTargetAtTime(500 + intensity * 2200, now(), .3); FX.pluck({ freq: sc[i++ % sc.length] * (intensity > .6 && i % 4 === 0 ? 2 : 1), gain: .03 + intensity * .03, dur: .5, pan: (i % 2 ? .4 : -.4) }); }, () => 210 - intensity * 90); },
    // 10 the probes: curious, patient
    10: (B) => { pad(B, [N_.D3, N_.A3, N_.E4], { cut: 620, g: .024, type: 'triangle' }); tone(B, 'sine', N_.D2, .07); every(B, () => FX.ping({ freq: [N_.A4, N_.D5, N_.E5][Math.random() * 3 | 0], gain: .02, pan: Math.random() - .5 }), 2400, 5000); },
    // 11 the merge: gathering
    11: (B) => { pad(B, [N_.G2, N_.D3, N_.G3, N_.D4], { cut: 760, g: .03 }); tone(B, 'sine', N_.G2 / 2, .11); every(B, () => FX.bell({ freq: [N_.D5, N_.G4][Math.random() * 2 | 0], gain: .022 }), 2600, 4800); },
    // 12 the difference: bright and plain
    12: (B) => { pad(B, [N_.D3, N_.Fs3, N_.A3, N_.E4], { cut: 900, g: .026 }); tone(B, 'sine', N_.D2, .08); every(B, () => FX.pluck({ freq: [N_.Fs4, N_.A4, N_.D5, N_.E5][Math.random() * 4 | 0], gain: .035, pan: Math.random() - .5 }), 900, 2200); },
    // 13 home: the room again, warmer
    13: (B) => { nz(B, 'lowpass', 300, .4, .04); pad(B, [N_.D2, N_.A2, N_.Fs3, N_.A3], { cut: 620, g: .03 }); every(B, () => FX.key({ gain: .03 }), 60, 420); every(B, () => FX.pluck({ freq: [N_.D4, N_.Fs4, N_.A4, N_.D5][Math.random() * 4 | 0], gain: .035, pan: Math.random() - .5 }), 2000, 4200); },
    // 14 yours: almost nothing
    14: (B) => { pad(B, [N_.D2, N_.A2], { cut: 300, g: .022, type: 'triangle' }); every(B, () => FX.pluck({ freq: [N_.D4, N_.A4, N_.Fs4][Math.random() * 3 | 0], gain: .022, pan: Math.random() - .5 }), 3500, 7000); },
  };
  function FX_safe(name, o) { A.fx(name, o || {}); }
  function stopBed(B, fade) { if (!B) return; B.dead = true; const t = now(); B.out.gain.cancelScheduledValues(t); B.out.gain.setTargetAtTime(0, t, fade / 3); setTimeout(() => { for (const s of B.srcs) { try { s.stop(); } catch (_) {} } try { B.out.disconnect(); } catch (_) {} }, fade * 1000 + 800); }
  A.cue = (n, o = {}) => {
    curN = n; if (!ok()) return;
    const fade = n === 14 ? 3.2 : 1.4; stopBed(cur, fade); cur = null; intensity = 0;
    bedBus.gain.cancelScheduledValues(now()); bedBus.gain.setTargetAtTime(1, now(), .3);
    if (o.from && n > 1 && n !== 14) FX_safe('whoosh', { gain: .06, dur: 1.7 });
    if (!BEDS[n]) return;
    const B = { out: ctx.createGain(), srcs: [], dead: false }; B.out.gain.value = 0; B.out.connect(bedBus); const send = ctx.createGain(); send.gain.value = .35; B.out.connect(send); send.connect(verb);
    try { BEDS[n](B); } catch (err) { console.warn('bed ' + n, err); }
    B.out.gain.setTargetAtTime(1, now() + .15, n === 1 ? .5 : .7); cur = B;
  };
  return A;
})();
kit.audio = audio;
