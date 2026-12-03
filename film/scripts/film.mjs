#!/usr/bin/env node
// film.mjs: the tools around a film folder (film.json, BRIEF.md, src/).
//   node film.mjs new    <dir> --title "Twenty *Looks*" --kind lesson --scenes 12
//   node film.mjs build  <dir> [NN[,NN]]      full film -> <dir>/<Title>.html; with NN -> <dir>/build/sNN.html, every other scene a stub
//   node film.mjs shoot  <dir> <tag> <WxH> "<scene>:<t>,<t> <scene>:<t>" [html]      -> <dir>/shots/<tag>-<scene>-<t>.png
//   node film.mjs sheet  <out.png> <cols> <cellWidth> <a.png> <b.png> ...             contact sheet
//   node film.mjs verify <dir> [WxH]          every beat of every scene, input, navigation, autoplay -> JSON, exit 1 on a failure
// Env: FILM_GPU=1 renders on the machine's GPU (much faster when it has one). FILM_BROWSER=<path> uses that Chromium.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, copyFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve, basename, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url)), SKILL = dirname(HERE), KIT = join(SKILL, 'kit');
const die = (m) => { console.error(m); process.exit(1); };
const pad = (n) => String(n).padStart(2, '0');
const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const plain = (t) => t.replace(/\*/g, '');

function config(dir) {
  const f = join(dir, 'film.json'); if (!existsSync(f)) die('No film.json in ' + dir + '. Start one with: node film.mjs new <dir> --title "..." --scenes N');
  const c = JSON.parse(readFileSync(f, 'utf8'));
  if (!c.title || !(c.scenes > 0)) die('film.json needs "title" and "scenes".');
  c.kind = c.kind || 'explainer'; c.parts = c.parts || [];
  return c;
}

// ---------------------------------------------------------------- build
function build(dir, only) {
  const c = config(dir), src = join(dir, 'src');
  const files = new Map();   // basename -> path. A film file with a kit file's name replaces it.
  for (const f of readdirSync(KIT)) files.set(f, join(KIT, f));
  if (existsSync(src)) for (const f of readdirSync(src)) files.set(f, join(src, f));
  const want = only ? only.split(',').map((n) => pad(+n)) : null;
  const sceneNo = (f) => (/^50-scene-(\d+)\.js$/.exec(f) || [])[1];
  const js = [...files.keys()].filter((f) => f.endsWith('.js')).sort().filter((f) => !want || !sceneNo(f) || want.includes(sceneNo(f)));
  const css = [...files.keys()].filter((f) => f.endsWith('.css')).sort();
  const rd = (f) => readFileSync(files.get(f), 'utf8');
  const title = plain(c.title), ck = c.clock || {};
  const fill = { aria: esc(title + (c.about ? ', ' + c.about : '')), kicker: esc(c.kicker || ''), scenes: String(c.scenes), titleHtml: esc(c.title).replace(/\*([^*]+)\*/g, '<em>$1</em>'), clock0: esc((ck.prefix || '') + (0).toFixed(ck.decimals ?? 0) + (ck.suffix || '')) };
  const markup = rd('01-markup.html').replace(/\{\{(\w+)\}\}/g, (_, k) => fill[k] ?? '');
  const cut = markup.lastIndexOf('<script type="module">') + '<script type="module">'.length;
  let mod = markup.slice(cut); const marks = [];
  const add = (name, text) => { marks.push([mod.split('\n').length, name]); mod += '\n// ---- ' + name + ' ----\n' + text; };
  add('film.json', 'const CFG = ' + JSON.stringify({ title, kind: c.kind, scenes: c.scenes, parts: c.parts, clock: c.clock ?? {} }) + ';');
  for (const f of js) add(f, rd(f));
  // A syntax error or the same top-level name in two files stops the whole film. Catch it here, and say which file.
  const tmp = join(tmpdir(), 'film-check-' + process.pid + '.mjs'); writeFileSync(tmp, mod);
  const chk = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' }); rmSync(tmp, { force: true });
  if (chk.status !== 0) {
    const line = +(/\.mjs:(\d+)/.exec(chk.stderr) || [0, 0])[1]; let at = marks[0];
    for (const m of marks) if (m[0] <= line) at = m;
    die('BUILD FAILED in ' + at[1] + ' near line ' + Math.max(1, line - at[0] - 1) + '\n' + chk.stderr.split('\n').slice(1, 6).join('\n'));
  }
  const out = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<title>' + esc(title) + '</title>\n' +
    '<style>html, body { margin: 0; padding: 0; background: #000; } [hidden] { display: none !important; } html:not(.lit) body > * { visibility: hidden !important; }</style>\n' +
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..500;1,9..144,300..500&family=Instrument+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap">\n' +
    rd('00-style.html') + (css.length ? '<style>\n' + css.map(rd).join('\n') + '</style>\n' : '') + '</head>\n<body>\n' + markup.slice(0, cut) + mod + '\n</script>\n</body>\n</html>\n';
  if (want) mkdirSync(join(dir, 'build'), { recursive: true });
  const dest = want ? join(dir, 'build', 's' + want.join('-') + '.html') : join(dir, title.replace(/[\/\\:?"<>|]/g, '') + '.html');
  writeFileSync(dest, out);
  const have = js.map(sceneNo).filter(Boolean).length;
  console.log(dest + '  ' + out.length + ' bytes, ' + have + ' of ' + c.scenes + ' scenes' + (have < c.scenes ? ' (the rest are placeholders)' : ''));
  return dest;
}
const filmHtml = (dir) => join(dir, plain(config(dir).title).replace(/[\/\\:?"<>|]/g, '') + '.html');

// ---------------------------------------------------------------- browser
async function launch() {
  let chromium; try { ({ chromium } = await import('playwright')); } catch (_) { die('Playwright is not installed. One-time setup:\n  cd ' + HERE + ' && npm i && npx playwright install chromium'); }
  const args = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', ...(process.env.FILM_GPU ? ['--use-angle=gl', '--enable-gpu'] : [])];
  return chromium.launch({ headless: true, executablePath: process.env.FILM_BROWSER || undefined, args });
}
async function open(html, w, h) {
  const mob = w < 600, browser = await launch();
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: mob, isMobile: mob });
  const errs = []; page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 400)); }); page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e.stack || e).slice(0, 600)));
  await page.goto(pathToFileURL(html).href + '?test');
  try { await page.waitForFunction(() => window.FILM && window.FILM.ready, null, { timeout: 240000 }); }
  catch (_) { console.log('NOT READY: the film did not finish loading.\n' + [...new Set(errs)].join('\n')); await browser.close(); process.exit(1); }
  // seek a little before t, let it run, then stop: the frame is what a viewer sees at t, with motion settled
  const hold = async (sc, t) => { await page.evaluate(([a, b]) => { window.FILM.seek(a, Math.max(0, b - .25)); window.FILM.play(); }, [sc, t]); await page.waitForTimeout(330); await page.evaluate(() => window.FILM.pause()); await page.waitForTimeout(90); };
  return { browser, page, errs, hold, mob, st: () => page.evaluate(() => window.FILM.state()) };
}
const size = (s = '1440x810') => s.split('x').map(Number);

// ---------------------------------------------------------------- shoot
async function shoot(dir, tag = 'd', sz, spec = '', html = '') {
  const [w, h] = size(sz), shots = [];
  for (const part of spec.split(' ').filter(Boolean)) { const [sc, ts] = part.split(':'); for (const t of ts.split(',')) shots.push([+sc, +t]); }
  if (!shots.length) die('Nothing to shoot. Example: film.mjs shoot <dir> d 1440x810 "3:1,6,12"');
  mkdirSync(join(dir, 'shots'), { recursive: true });
  const f = await open(html ? (isAbsolute(html) ? html : join(dir, html)) : filmHtml(dir), w, h);
  for (const [sc, t] of shots) { await f.hold(sc, t); await f.page.screenshot({ path: join(dir, 'shots', `${tag}-${pad(sc)}-${String(t).padStart(4, '0')}.png`) }); }
  console.log(JSON.stringify(await f.st()));
  if (f.errs.length) console.log('CONSOLE:\n' + [...new Set(f.errs)].join('\n'));
  await f.browser.close();
}

// ---------------------------------------------------------------- sheet
async function sheet(dest, cols, cw, files, browser) {
  const html = `<body style="margin:0;background:#111;font:11px monospace;color:#bbb"><div style="display:grid;grid-template-columns:repeat(${+cols},${+cw}px);gap:6px;padding:6px">` +
    files.map((f) => `<div><img src="data:image/png;base64,${readFileSync(f).toString('base64')}" style="width:${+cw}px;display:block"><div style="padding:2px 0 4px">${esc(basename(f, '.png'))}</div></div>`).join('') + '</div></body>';
  const own = !browser; if (own) browser = await launch();
  const page = await browser.newPage({ viewport: { width: +cols * (+cw + 6) + 6, height: 600 } });
  await page.setContent(html, { waitUntil: 'load' }); await page.screenshot({ path: dest, fullPage: true }); await page.close();
  if (own) await browser.close();
  return dest;
}

// ---------------------------------------------------------------- verify
async function verify(dir, sz) {
  const c = config(dir), [w, h] = size(sz), N = c.scenes;
  const html = filmHtml(dir); if (!existsSync(html)) die('Build the film first: node film.mjs build ' + dir);
  mkdirSync(join(dir, 'shots'), { recursive: true });
  const f = await open(html, w, h), { page, hold, st, mob } = f, tag = mob ? 'vp' : 'vd';
  const out = { film: plain(c.title), kind: c.kind, size: w + 'x' + h, checks: [] };
  const ok = (name, pass, info) => out.checks.push({ name, pass: !!pass, info: info === undefined || info === '' ? undefined : info });
  const shot = async (n) => { const p = join(dir, 'shots', `${tag}-${n}.png`); await page.screenshot({ path: p }); return p; };
  const tap = async (x, y) => { if (mob) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
  const hud = () => page.evaluate(() => {
    const g = (id) => { const e = document.getElementById(id); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
    const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
    const live = (e) => { for (let p = e; p; p = p.parentElement) if (p.hidden || p.inert) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
    return { clock: g('clockv'), label: g('clockl'), chip: g('chip'), kick: document.getElementById('kick').hidden ? '' : g('kick'), title: g('title'), small: g('small'), ems: document.querySelectorAll('#title em').length, pos: document.getElementById('text').dataset.pos,
      rTitle: r('title'), rSmall: r('small'), rClock: r('clock'), go: [...document.querySelectorAll('#layer [data-go]')].filter(live).map((e) => e.dataset.go), inputs: [...document.querySelectorAll('#layer input, #layer textarea, #layer select')].filter(live).length };
  });
  const S = await page.evaluate(() => window.FILM.scenes()); const norm = (t) => plain(t).replace(/\s+/g, ' ').trim();
  out.total = Math.round(S.slice(0, N - 1).reduce((a, s) => a + s.duration, 0));
  ok('all ' + N + ' scenes are in the film', S.length === N && S.every((s) => !s.stub), S.filter((s) => s.stub).map((s) => s.id).join(','));

  // 1. Every beat of every scene: the line is on screen, has its one warm phrase, fits the frame and stays off the clock.
  const bad = { missing: [], warm: [], frame: [], clock: [], brief: [] }, files = [], last = {};
  for (const s of S) {
    const beats = s.beats.length ? s.beats : [null];
    for (let j = 0; j < beats.length; j++) {
      const b = beats[j], end = b ? Math.min(b.until ?? Infinity, s.beats[j + 1] ? s.beats[j + 1].at : s.duration) : Math.min(s.duration, 30);
      const t = b ? +Math.max(b.at + .6, Math.min(end - .3, b.at + 4.5)).toFixed(2) : +(end * .9).toFixed(2), id = s.id + (b ? '.' + (j + 1) : '');
      await hold(s.id, t); const u = await hud(); last[s.id] = { u, t }; files.push(await shot(pad(s.id) + '-b' + (j + 1)));
      if (!b) continue;
      if (b.title && u.title !== norm(b.title)) bad.missing.push(id);
      if (b.title && ((b.title.match(/\*/g) || []).length !== 2 || u.ems < 1)) bad.warm.push(id);
      for (const r of [u.rTitle, u.rSmall]) { if (!r || r[2] <= r[0] || r[3] <= r[1]) continue; if (r[0] < -1 || r[2] > w + 1 || r[1] < -1 || r[3] > h + 1) bad.frame.push(id); else if (u.rClock && r[1] < u.rClock[3] && r[0] < u.rClock[2] && r[3] > u.rClock[1]) bad.clock.push(id); }
      if (end - b.at < 3) bad.brief.push(id);
    }
  }
  const uniq = (a) => [...new Set(a)].join(', ');
  ok('every line appears as written', !bad.missing.length, uniq(bad.missing));
  ok('every line has exactly one *warm phrase*', !bad.warm.length, uniq(bad.warm));
  ok('copy stays inside the frame', !bad.frame.length, uniq(bad.frame));
  ok('copy stays clear of the clock', !bad.clock.length, uniq(bad.clock));
  ok('every line is up for 3 seconds or more', !bad.brief.length, uniq(bad.brief));
  out.hud = S.map((s) => ({ scene: s.id, label: last[s.id].u.label, chip: last[s.id].u.chip, clock: last[s.id].u.clock, ends: last[s.id].u.kick + (last[s.id].u.kick ? ': ' : '') + last[s.id].u.title }));
  const tagged = S.filter((s) => s.tag);
  if (tagged.length) ok('labels carry their part', tagged.every((s) => last[s.id].u.label.startsWith(s.tag + ' ')), tagged.filter((s) => !last[s.id].u.label.startsWith(s.tag + ' ')).map((s) => s.id).join(','));
  if (c.kind === 'lesson') {
    const withCopy = S.filter((s) => s.beats.length), noTake = withCopy.filter((s) => { const b = s.beats[s.beats.length - 1]; return !/takeaway/i.test(b.kicker) || s.duration - b.at < 5; });
    ok('every scene ends on a takeaway held 5 seconds or more', !noTake.length, noTake.map((s) => s.id).join(','));
    const openers = c.parts.filter((p) => p.tag).map((p) => S[p.from - 1]).filter(Boolean), noCard = openers.filter((s) => !s.beats[0] || s.beats[0].pos !== 'c' || !s.beats[0].kicker);
    ok('every part opens on a centred question card', !noCard.length, noCard.map((s) => s.id).join(','));
  }

  // 2. Interactive scenes: real input stays in the scene, keys inside a control do not navigate, autoplay still leaves.
  for (const s of S.filter((x) => x.interactive)) {
    await hold(s.id, Math.min(s.duration, 40) * .55); await page.evaluate(() => window.FILM.play()); await page.waitForTimeout(300);
    const x0 = w * (mob ? .3 : .5), y0 = h * (mob ? .32 : .45);
    if (mob) {
      const cdp = await page.context().newCDPSession(page), tp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
      await tp('touchStart', x0, y0); for (let i = 1; i <= 12; i++) { await tp('touchMove', x0 + i * w * .035, y0); await page.waitForTimeout(20); } await tp('touchEnd', 0, 0);
    } else { await page.mouse.move(x0, y0); await page.mouse.down(); for (let i = 1; i <= 12; i++) { await page.mouse.move(x0 + i * w * .03, y0); await page.waitForTimeout(20); } await page.mouse.up(); }
    for (const [fx, fy] of mob ? [[.5, .28], [.5, .42]] : [[.62, .3], [.62, .5]]) { const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && (e.id === 'gl' || !!e.closest('#layer')) && !e.closest('[data-go]'); }, [w * fx, h * fy]); if (hit) { await tap(w * fx, h * fy); await page.waitForTimeout(300); } }
    await page.waitForTimeout(400); files.push(await shot(pad(s.id) + '-input'));
    ok('scene ' + s.id + ' stays put under drags and taps', (await st()).scene === s.id, 'now on scene ' + (await st()).scene);
    const n = await page.evaluate(() => { const live = (e) => { for (let p = e; p; p = p.parentElement) if (p.hidden || p.inert) return false; return e.getBoundingClientRect().width > 0; }; const a = [...document.querySelectorAll('#layer input, #layer textarea')].filter(live); a.forEach((e, i) => e.setAttribute('data-film-check', i)); return a.length; });
    for (let i = 0; i < n; i++) { try { await page.locator(`[data-film-check="${i}"]`).focus({ timeout: 3000 }); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(150); } catch (_) {} }
    if (n) ok('scene ' + s.id + ' keeps arrow keys inside its ' + n + ' control' + (n > 1 ? 's' : ''), (await st()).scene === s.id, 'now on scene ' + (await st()).scene);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    // a scene may lengthen itself while the viewer plays, so read its duration as it is now
    if (s.id < N) { await page.evaluate((a) => { window.FILM.seek(a, window.FILM.scenes()[a - 1].duration - 1); window.FILM.auto(true); window.FILM.play(); }, s.id); await page.waitForTimeout(3800); ok('autoplay leaves interactive scene ' + s.id, (await st()).scene === s.id + 1, 'now on scene ' + (await st()).scene); await page.evaluate(() => window.FILM.auto(false)); }
  }

  // 3. Links inside a scene (a recap's rows): each [data-go] jumps to the scene it names.
  for (const s of S.filter((x) => last[x.id].u.go.length)) {
    const want = last[s.id].u.go, got = [];
    for (let i = 0; i < want.length; i++) {
      await hold(s.id, last[s.id].t); await page.evaluate(() => window.FILM.play()); await page.waitForTimeout(400);
      const p = await page.evaluate((idx) => { const live = (e) => { for (let q = e; q; q = q.parentElement) if (q.hidden || q.inert) return false; return e.getBoundingClientRect().width > 0; }; const e = [...document.querySelectorAll('#layer [data-go]')].filter(live)[idx]; if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, i);
      if (!p) { got.push('?'); continue; } await tap(p[0], p[1]); await page.waitForTimeout(2600); got.push(String((await st()).scene));
    }
    ok('scene ' + s.id + ' links jump to ' + want.join(', '), got.join(',') === want.join(','), got.join(','));
  }

  // 4. Navigation with real input through every transition, then back, then autoplay.
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); window.FILM.auto(false); window.FILM.seek(1, 1); window.FILM.play(); }); await page.waitForTimeout(300);
  const walk = [];
  for (let i = 0; i < N - 1; i++) { if (mob) await page.locator('#bNext').click(); else await page.keyboard.press('ArrowRight'); await page.waitForTimeout(2200); walk.push((await st()).scene); }
  if (N > 1) ok('next walks 2..' + N, walk.join(',') === Array.from({ length: N - 1 }, (_, i) => i + 2).join(','), walk.join(','));
  if (N > 1) { if (mob) await page.locator('#bBack').click(); else await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(2300); ok('back goes to ' + (N - 1), (await st()).scene === N - 1, (await st()).scene); }
  const plainScene = S.find((s) => !s.interactive && s.id < N);
  if (plainScene) { await page.evaluate(([a, t]) => { window.FILM.seek(a, t); window.FILM.auto(true); window.FILM.play(); }, [plainScene.id, plainScene.duration - 1]); await page.waitForTimeout(3800); ok('autoplay advances ' + plainScene.id + ' -> ' + (plainScene.id + 1), (await st()).scene === plainScene.id + 1, (await st()).scene); }

  // 5. The film's own checks, if it has any: <dir>/checks.mjs, export default async ({ page, ok, hold, st, hud, shot, tap, w, h, mob, scenes }) => {}
  if (existsSync(join(dir, 'checks.mjs'))) { try { await (await import(pathToFileURL(join(dir, 'checks.mjs')).href)).default({ page, ok, hold, st, hud, shot, tap, w, h, mob, scenes: S }); } catch (e) { ok('checks.mjs ran', false, String(e.stack || e).slice(0, 400)); } }

  out.audioRunning = await page.evaluate(() => window.FILM.audioRunning());
  const fin = await st(); out.final = fin;
  ok('no scene errors', fin.errors.length === 0, JSON.stringify(fin.errors)); ok('no console output', f.errs.length === 0, [...new Set(f.errs)].join(' || '));
  // contact sheets of every beat, to look at
  out.sheets = []; const per = mob ? 24 : 16, cols = mob ? 8 : 4, cw = mob ? 220 : 470;
  for (let i = 0; i * per < files.length; i++) out.sheets.push(await sheet(join(dir, 'shots', `sheet-${tag}-${i + 1}.png`), cols, cw, files.slice(i * per, i * per + per), f.browser));
  out.failed = out.checks.filter((x) => !x.pass).map((x) => x.name + (x.info ? ' [' + x.info + ']' : ''));
  console.log(JSON.stringify(out, null, 1));
  await f.browser.close(); process.exit(out.failed.length ? 1 : 0);
}

// ---------------------------------------------------------------- new
function create(dir, args) {
  const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
  const title = opt('title'), kind = opt('kind', 'explainer'), scenes = +opt('scenes', 12);
  if (!title) die('new needs --title "..." (mark the warm word: "Twenty *Looks*")');
  if (existsSync(join(dir, 'film.json'))) die(dir + ' already has a film.json.');
  mkdirSync(join(dir, 'src'), { recursive: true });
  const c = { title, kind, about: '', kicker: kind === 'lesson' ? 'A lesson in N questions' : '', scenes, parts: kind === 'lesson' ? [{ from: 1, tag: 'Q1' }, { from: scenes }] : [], clock: { prefix: '', decimals: 0, suffix: '' } };
  writeFileSync(join(dir, 'film.json'), JSON.stringify(c, null, 2) + '\n');
  copyFileSync(join(SKILL, 'briefs', 'scene-brief.md'), join(dir, 'BRIEF.md'));
  console.log('Made ' + join(dir, 'film.json') + ', BRIEF.md and src/. Next: fill in film.json and every <<...>> in BRIEF.md.');
}

// ---------------------------------------------------------------- main
const [cmd, a1, ...rest] = process.argv.slice(2);
const D = a1 ? resolve(a1) : '';
if (cmd === 'new' && a1) create(D, rest);
else if (cmd === 'build' && a1) build(D, rest[0]);
else if (cmd === 'shoot' && a1) await shoot(D, rest[0], rest[1], rest[2], rest[3]);
else if (cmd === 'sheet' && rest.length >= 3) console.log(await sheet(D, rest[0], rest[1], rest.slice(2).map((p) => resolve(p))));
else if (cmd === 'verify' && a1) await verify(D, rest[0]);
else die(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 9).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
