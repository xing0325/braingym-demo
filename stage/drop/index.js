// 滴：此刻。圆里是正读到的那句，整本书绕着它流，心跳把朱送进来。
// 这里管“现在该是什么样”；水在 pond.js，字在 type.js 和 layout.js，开场的本子在 opening.js。
import { spring } from '../spring.js';
import { createGL } from './gl.js';
import { FS } from './shaders.js';
import { pond } from './pond.js';
import { layout } from './layout.js';
import { press } from './type.js';
import { grain, GRAIN } from '../paper.js';
import { script, hanging, flood, mood, burst, roots } from './opening.js';
import { clamp, dice, mix, smooth } from '../math.js';

const REST = { drag: 1.1, vort: 9, stir: 26, fade: 0.36, dry: 2.4, shore: 0, dilute: 0.3, knit: 2.6, soft: 0.02 };   // 静下来的水
const PACE = { slow: 4.6, rest: 0.75 }, ENTER = 1.15, LEAVE = 1.5, ARRIVE = 1.2, FAR = 1e5;
const SEED = 20261223;   // 开场每次从同一颗种子溅起，看过一次好看，就次次好看
const HURRY = 2.6;   // 开场看到一半不看了，剩下的按这个倍数放完
const pageSize = (w) => (w < 620 ? { fs: 20, side: 14 } : w < 1100 ? { fs: 22, side: 26 } : { fs: 25, side: 30 });

export async function create(canvas, R, env) {
  const { calm } = env; let { frame, colors, night } = env;
  const radius = spring(frame.r, PACE.rest), eye = spring(0, 0.5);   // eye：眼睛在墙的第几行，小数是这一行走了多远
  let rand = dice(SEED), G, water, print, wall, L, say, old, show, paper, crawl;
  let now = 0, flow = 0, quiet = 0, dirty = true;   // quiet：多久没有动静了
  let t = R.t0, shift = 0, flying = 0, speed = 0, last = 0, fresh = Infinity, freshS = 0;
  let sayAt = [], setAt = -9, late = false, soak = 0.34, oldAt = -9, beats = [];
  let play = null, gone = { from: 0, to: 0, s: 1, len: 1 }, arrive = null, free = 1, held = true;   // play：开场；gone：换幕时书散没散；arrive：回来看时的那一滴；held：圆里那句归不归这儿画

  // ———— 搭起来 ————
  function build() {
    G = createGL(canvas); water = pond(G); print = press(G); show = G.program(FS.show, true); [say, old] = [print.sentence(), print.sentence()];
    paper = G.sheet(GRAIN, GRAIN, 'rgba8', { wrapX: G.gl.REPEAT, wrapY: G.gl.REPEAT }); paper.put(grain()); paper.mip();
    crawl = roots(rand); fit(); water.reset(0);
  }
  function fit() {
    const { w, h, dpr, cy } = frame, { fs, side } = pageSize(w), cols = Math.floor((w - side * 2) / fs), width = w - side * 2;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    water.resize(w, h); wall?.free();
    L = layout({ fs, width, cell: width / cols }); L.read(R.sents, R.visits);
    wall = print.wall(L, fs * 1.76, Math.max(cy, h - cy), dpr); wall.x = side; shift = 0; look(true);
    if (say.ready) say.set(say.text, frame, dpr);
    dirty = true;
  }

  // ———— 眼睛在哪 ————
  const place = (at) => { const i = R.sentenceAt(at), s = R.sents[i]; return s ? L.place(i, clamp((at - s.t0) / Math.max(1, s.t1 - s.t0))) : 0; };
  /** 往 t 那儿看。要去的地方太远，就只飞两屏：眼前以外的字悄悄换成那边的，飞过去正好接上 */
  function look(atOnce, response = 0.5) {
    const here = eye.at(now)[0], leap = wall.reach * 2 + 2; let to = place(t) + shift;
    if (atOnce) { eye.jump(to, now); last = to; flying = 0; return; }
    if (Math.abs(to - here) > leap) { const by = Math.round(here + Math.sign(to - here) * leap - to); shift += by; to += by; response = Math.max(response, 0.5); }
    eye.pace(response, now); eye.to(to, now); if (Math.abs(to - here) > 0.02) quiet = 0;
  }
  function turnPages(dt) {
    const at = eye.at(now)[0], away = eye.goal - at, v = clamp((at - last) * wall.lh / dt, -2600, 2600);
    speed += (v - speed) * 0.3; last = at; flying = Math.abs(away) > 0.6 ? Math.sign(away) : 0;
    freshS -= dt; if (freshS < 0) fresh = Infinity;
    if (late) speak(R.sentenceAt(t));
    if (wall.fill(at, shift, now - setAt < dt * 1.5 ? 0 : flying || lostText() > 0 ? 3 : 2, { toward: flying, from: fresh }) || wall.soak(dt)) quiet = 0;
  }

  // ———— 圆里那句 ————
  /** 换成第 i 句。times：每一行几点出来，不给就现在 */
  function speak(i, times = null, long = 0.34) {
    const text = R.sents[i]?.text ?? null; if (text === null || (say.text === text && !times)) return;
    late = !times && now - setAt < 0.06; if (late) return;   // 拖得飞快时一秒换十几句就够看了，剩下的等一等，step 里会补上最后那句
    const rushed = now - setAt < 0.28; setAt = now;
    if (say.ready && !rushed) { [say, old] = [old, say]; oldAt = now; }
    say.set(text, frame, frame.dpr); quiet = 0; soak = rushed ? 0.14 : long;
    sayAt = times ?? Array.from({ length: 8 }, (_, k) => now + (rushed ? 0 : 0.06 + Math.min(k, 5) * 0.045));
  }
  const settled = () => { setAt = -9; sayAt = Array(8).fill(-9); oldAt = -9; };

  // ———— 心跳 ————
  function thud(k, warmth, y = frame.cy, much = 1) {
    const { cx, r } = frame, hot = warmth ?? 0.5, size = r / 275, first = much > 1, n = first ? 6 : 4, a0 = rand() * 6.283;
    beats.unshift({ s: now, k }); beats.length = Math.min(beats.length, 4); quiet = 0; if (gone.to || lostText() > 0.35) return;   // 正在下场，或者刚上场、圆还没合拢，不往里添朱
    for (let i = 0; i < n; i++) {
      const a = a0 + i * 6.283 / n + (rand() - 0.5) * 1.1, d = r * (first ? 0.08 : 0.05 + 0.2 * rand());
      const v = (first ? 150 + 190 * hot : 190 + 330 * hot) * k * (0.4 + 1.2 * rand()) * much * size, zhu = (first ? 0.2 + 0.3 * hot : 0.05 + 0.17 * hot) * k * much, wide = (first ? 22 + rand() * 16 : 30 + rand() * 34) * (0.6 + 0.4 * much) * size;
      water.jet(cx + Math.cos(a) * d * much, y + Math.sin(a) * d, Math.cos(a) * v, Math.sin(a) * v, (26 + rand() * 20) * size, zhu, wide);
    }
    radius.kick(r * (play ? 0.2 : 0.48) * k, now);
  }

  // ———— 开场 ————
  const wild = () => play?.boomed ? play.z : null;
  function boom() {
    const { cx, cy, w, h, r } = frame, far = Math.hypot(w, h) * 0.5;
    play.boomed = true; play.z = 0; radius.pace(PACE.slow, now); radius.jump(30, now); radius.to(r, now); radius.kick(far * 0.78 * Math.E * 2 * Math.PI / PACE.slow, now);
    water.jet(cx, cy, 0, 0, 30, play.calm ? 0 : 26, 10); beats.unshift({ s: now, k: 2.2 });
    if (!play.calm) env.onBeat?.({ k: 1.3, bpm: play.bpm });
  }
  function perform(dt) {
    const s = now - play.s0, p = play;
    if (!p.boomed && !p.skipped && s >= p.boom) boom();
    if (p.boomed) { p.z += dt * p.pace; burst(water, rand, frame, radius.at(now)[0], p.z, !p.calm); crawl(water, frame, p.z); }
    if (!p.skipped) {
      for (const q of p.pulses) if (s >= q && s - dt < q) env.onBeat?.({ k: 0.6, bpm: p.bpm });
      if (!p.spoken && s >= p.rows[0]) { p.spoken = true; speak(p.i, p.rows.map((q) => p.s0 + q), 0.8); }
      while (p.beats.length && s >= p.beats[0].s) { const b = p.beats.shift(); thud(b.k, R.warmth(t), b.row < 0 ? frame.cy : say.row[0] + (b.row + 0.5) * say.row[1], b.row < 0 ? 1 : 1.7); env.onBeat?.({ k: b.k, bpm: p.bpm }); }
      if (s >= p.end) { p.skipped = true; p.pace = 1; radius.pace(PACE.rest, now); }
    }
    if (p.skipped && p.z > 4.6) { play = null; radius.pace(PACE.rest, now); }
  }

  // ———— 换幕 ————
  const lostText = () => { const { from, to, s, len } = gone, x = clamp(s / len); return from + (to - from) * (to > from ? x ** 1.1 : 1 - (1 - x) ** 2.5); };
  function scatter(from, to, len) { gone = { from, to, s: 0, len: len * Math.max(0.3, Math.abs(to - from)) }; quiet = 0; return { secs: gone.len }; }   // 只散了一半的，回来也只要一半的工夫
  function splash() {   // 走的那一下，圆边上的水往外冲
    const { cx, cy, r } = frame;
    for (let i = 0; i < 16; i++) { const a = (i + rand()) / 16 * 6.283, v = 500 + 900 * rand(); water.jet(cx + Math.cos(a) * r * 1.05, cy + Math.sin(a) * r * 1.05, Math.cos(a) * v, Math.sin(a) * v, 24 + rand() * 40); }
  }
  function land(dt) {   // 回来看：一滴落下，字从它落的地方洇开
    const was = arrive.s; arrive.s += dt;
    if (was < 0.32 && arrive.s >= 0.32) {
      radius.jump(4, now); radius.pace(1.5, now); radius.to(frame.r, now); radius.kick(frame.r * 6, now); beats.unshift({ s: now, k: 1.2 });
      if (R.bpm(t) !== null) thud(1, R.warmth(t), frame.cy, 1.7);
      sayAt = Array.from({ length: 8 }, (_, k) => now + 0.14 + Math.min(k, 5) * 0.06); soak = 0.5;
    }
    if (arrive.s > 0.32 && arrive.s < 0.72) for (let i = 0; i < 6; i++) {   // 撑开的边是水冲出来的，不是圆规画的
      const a = rand() * 6.283, d = radius.at(now)[0] * (0.8 + 0.25 * rand()), v = (rand() < 0.4 ? -1 : 1) * (150 + 500 * rand()); water.jet(frame.cx + Math.cos(a) * d, frame.cy + Math.sin(a) * d, Math.cos(a + 0.5) * v, Math.sin(a + 0.5) * v, 10 + rand() * 26);
    }
    if (arrive.s >= ARRIVE + 0.3) { arrive = null; radius.pace(PACE.rest, now); }
  }
  const revealed = () => { if (!arrive) return FAR; const z = arrive.s - 0.32, x = clamp(z / 0.7); return z < 0 ? -1 : (1 - (1 - x) ** 2) * (Math.hypot(frame.w, frame.h) * 0.5 + 640); };

  // ———— 不要动画的人：水已经静下来的一张 ————
  function still() {
    if (R.hr.length) for (let i = 0; i < 150; i++) { if (i % 50 === 0) thud(1, 0.5); now += 1 / 60; flow = now; pour(1 / 60); }
    beats = []; radius.jump(frame.r, now); radius.pace(PACE.rest, now); quiet = 9;
  }

  // ———— 一步 ————
  function pour(dt) {
    const m = play ? mood(wild()) : arrive ? { ...REST, dilute: 1.5, fade: 2.4 } : REST, z = wild(), life = 1 - smooth(3, 6, quiet), k = play ? play.pace : 1, blank = !play && R.bpm(t) === null;
    water.step(dt, {
      ...m, C: [frame.cx, frame.cy], R: radius.at(now), time: flow, stir: m.stir * life, scroll: clamp(-speed * 2.6, -1500, 1500), dry: m.dry * k, knit: m.knit * k,
      fade: gone.to ? 4 : blank ? 1.8 : m.fade, clear: z !== null && z < 0.12 ? radius.at(now)[0] : 0, rounds: quiet < 0.6 || play ? 22 : 12,   // 没什么动静的时候压力少算几轮，看不出差别
    });
  }
  function step(dt) {
    if (!dt || calm || quiet > 7 || (gone.to && gone.s >= gone.len)) return;   // 书散完了就停在一张空纸上，等着收
    now += dt; quiet += dt; flow += dt * (1 - smooth(3, 6, quiet));
    if (play) perform(dt);
    if (arrive) land(dt);
    if (gone.s < gone.len) { gone.s += dt; quiet = 0; }
    free += ((gone.to || gone.s < gone.len ? 0 : 1) - free) * Math.min(1, dt * (gone.to ? 30 : 4));   // 换幕时圆里那句钉死不动
    if (play || arrive) quiet = 0;
    turnPages(dt); pour(dt); dirty = true;
  }

  function sayState() {
    const w = new Float32Array(16);
    for (let i = 0; i < 8; i++) { const a = now - (sayAt[i] ?? sayAt.at(-1) ?? 9e9); w.set([a >= soak ? 0 : smooth(0, soak, a) - 1, a < 0 ? 0 : 1], i * 2); }
    return w;
  }
  function dropState() {
    const { cx, cy } = frame;
    if (play) {
      const s = now - play.s0, d = play.boomed ? null : hanging(play, s, cy, frame.r / 275), ring = play.skipped ? 0 : s - play.hit, left = play.boomed ? clamp(1 - play.z / 0.35) : 1;
      return { uDrop: d ? [cx, d.y, d.r, d.tail] : [0, 0, 0, 0], uGlow: d?.glow ?? 0, uDropKind: play.calm ? 1 : 0, uRipple: [cx, cy, Math.max(0, ring), ring > 0 ? left * Math.exp(-ring * 0.9) : 0] };
    }
    const x = arrive ? arrive.s / 0.32 : 1;
    return { uDrop: x < 1 ? [cx, -40 + (cy + 40) * x * x, 11, 16 + 40 * x] : [0, 0, 0, 0], uGlow: 0, uDropKind: R.bpm(t) === null ? 2 : 0, uRipple: [0, 0, 0, 0] };
  }
  function draw() {
    if (!dirty) return;
    dirty = false;
    const { w, h, dpr, cx, cy, r, top, foot } = frame, z = wild(), at = eye.at(now)[0], soak = play ? flood(now - play.s0) : 1, uBeat = new Float32Array(16);
    beats.forEach((b, i) => uBeat.set([now - b.s, b.k], i * 4));
    const deep = night ? colors.sheet.map((v) => v * 0.8) : colors.ink.map((v) => v * 0.68), bpm = R.bpm(t), narrow = (w / 2 - r) / r;
    show(null, {
      uDyeT: water.dye, uShift: water.shift, uWall: wall.tex, uWallSoft: wall.soft, uInfo: wall.info, uSay: say.ready ? say : wall.tex, uSaySoft: say.ready ? say.soft : wall.soft, uOld: old.ready ? old : wall.tex, uOldSoft: old.ready ? old.soft : wall.soft, uGrain: paper,
      uRes: [w, h], uC: [cx, cy], uDpr: dpr, uTime: flow, uHead: top, uFoot: foot,
      uR: play && !play.boomed ? 0.01 : arrive && arrive.s < 0.32 ? 0.01 : radius.at(now)[0], uNarrow: smooth(0.9, 0.35, narrow), uKeepIn: 1 - smooth(w * 0.46, w * 0.55, radius.at(now)[0]),
      uWallSize: [wall.w, wall.lh * wall.n], uWallX: wall.x, uLine: wall.lh, uRow: ((at % wall.n) + wall.n) % wall.n, uFs: L.fs,
      uPaper: colors.sheet, uInk: colors.ink, uZhu: colors.zhu, uDeep: night && play ? deep.map((v, i) => mix(v, colors.ink[i], 0.8 * smooth(0.10, 0.45, z ?? 0))) : deep,   // 夜里，退回来的墨是亮的
      uNight: night ? 1 : 0, uPale: night ? 0.30 : 0.26, uLoose: 0.16, uSoak: soak, uPool: z === null ? (soak < 1 ? 0 : 1) : 1 - smooth(0.9, 1.5, z), uAllInk: play ? 1 - smooth(2.6, 4.6, z ?? 0) : 0, uToe: play ? 0.75 - 0.45 * smooth(3.4, 4.6, z ?? 0) : 0.3,
      uWarm: !calm ? 1 : bpm === null ? 0 : 0.55 + 0.75 * R.warmth(t), uBeat,
      uGone: lostText(), uFront: revealed(), ...dropState(),
      uSayBox: say.box, uSayRow: say.row, uSayW: say.ready && held ? sayState() : new Float32Array(16), uSayFree: free * (play ? 0 : 1), uOldBox: old.box, uOldW: old.ready && held ? -smooth(0, 0.24, now - oldAt) - 0.001 : -1,
    });
  }

  /** 着色器里 unwarp 的同一条：圆把书推开之后，屏幕上这一点原来是书的哪儿 */
  function unwarp(x, y) {
    const { w, cx, cy, r } = frame, dx = x - cx, dy = y - cy, rho = Math.hypot(dx, dy), out = Math.sqrt(Math.max(0, rho * rho - r * r)), k = smooth(0.9, 0.35, (w / 2 - r) / r), into = smooth(0, 1, (Math.abs(dx) - r) / Math.max(1, w / 2 - r));
    const round = [cx + dx / rho * out, cy + dy / rho * out], over = [x, cy + Math.sign(dy) * Math.sqrt(Math.max(0, dy * dy - Math.max(0, r * r - dx * dx)))];
    round[0] += (x - round[0]) * into; return round.map((v, i) => mix(v, over[i], k));
  }
  const timeOf = (hit) => { const s = R.sents[hit.i]; return R.clamp(Math.min(s.t0 + (s.t1 - s.t0) * hit.k + 1, Math.max(s.t0 + 1, s.t1 - 1))); };

  const scene = {
    resize(next) { frame = next; fit(); radius.to(frame.r, now); if (calm) { radius.jump(frame.r, now); water.reset(0); still(); wall.fill(eye.at(now)[0], shift, Infinity); } quiet = 0; },
    paint(c, n) { colors = c; night = n; dirty = true; },
    read(next) {
      const i = R.sentenceAt(t), s = R.sents[i], k = s ? clamp((t - s.t0) / Math.max(1, s.t1 - s.t0)) : 0; R = next;
      const before = s ? L.place(i, k) : null, from = L.read(R.sents, R.visits), j = s ? R.sents.findIndex((q) => q.visit === s.visit && q.c0 === s.c0) : -1;
      if (j >= 0) shift += Math.round(before - L.place(j, k));   // 前面多出来几行也好少了几行也好，正看着的这一行不动
      fresh = from; freshS = 0.6; quiet = 0; scene.seek(t, 'play');
    },
    seek(next, how) {
      if (play && !play.skipped) { if (how === 'play') return; scene.skip(); }
      t = R.clamp(next);
      const atOnce = calm || how === 'jump'; look(atOnce, how === 'drag' ? 0.16 : 0.5); if (atOnce) setAt = -9; speak(R.sentenceAt(t));
      if (atOnce) { settled(); if (!lostText() || calm) wall.fill(eye.goal, shift, Infinity); quiet = 0; dirty = true; }
    },
    beat({ k, warmth }) { if (!calm && !scene.opening) { thud(k, warmth); radius.pace(play ? PACE.slow / HURRY : PACE.rest, now); } },
    step, draw,
    stir(x, y, dx, dy) { if (calm || scene.opening) return; water.jet(x, y, clamp(dx * 26, -700, 700), clamp(dy * 26, -700, 700), 34); quiet = 0; },
    drag(from, dx, dy) {
      if (!L.rows.length) return R.clamp(from);
      const p = place(from) - dy / wall.lh - dx / wall.w, r = Math.floor(p); if (p <= 0) return R.t0;
      return r >= L.rows.length ? R.clamp(R.sents.at(-1).t1) : timeOf(L.find(r, (p - r) * wall.w));
    },
    at(x, y) {
      const { cx, cy, r, top, foot } = frame; if (scene.opening || gone.to || y < top || y > foot || Math.hypot(x - cx, y - cy) <= r) return null;
      const [sx, sy] = unwarp(x, y), hit = L.find(Math.floor(eye.at(now)[0] + (sy - cy) / wall.lh) - shift, sx - wall.x);
      return hit && !hit.blank ? timeOf(hit) : null;
    },
    enter(from) {
      play = null; beats = []; if (calm) { gone = { from: 0, to: 0, s: 1, len: 1 }; dirty = true; return { secs: 0 }; }
      const left = lostText(), midway = left > 0 && left < 1; if (!midway) water.reset(0);   // 散到一半又回来的，从散成的样子往回收
      radius.pace(PACE.rest, now); radius.jump(frame.r, now); settled(); quiet = 0; dirty = true;
      if (from) { free = 0; arrive = null; return scatter(midway ? left : 1, 0, ENTER); }
      gone = { from: 0, to: 0, s: 1, len: 1 }; arrive = { s: 0 }; sayAt = [9e9]; return { secs: ARRIVE };
    },
    hold(yes) {
      if (yes && !held && now - setAt < 1.5) { oldAt = now; soak = 0.34; sayAt = sayAt.map((_, k) => now + 0.06 + Math.min(k, 5) * 0.045); }   // 接过来之前刚换过一句，等拿到手再换给人看
      held = yes; dirty = true;
    },
    leave() { if (scene.opening) scene.skip(); if (calm) return { secs: 0 }; arrive = null; settled(); splash(); return scatter(lostText(), 1, LEAVE); },
    open(sentence, bpm) {
      if (calm) { if (sentence) scene.seek(sentence.t0 + 1, 'jump'); return; }
      rand = dice(SEED); crawl = roots(rand);
      const i = R.sents.indexOf(sentence); if (sentence) { t = R.clamp(sentence.t0 + 1); look(true); wall.fill(eye.goal, shift, Infinity); }
      gone = { from: 0, to: 0, s: 1, len: 1 }; arrive = null; beats = []; say.text = old.text = null; water.reset(1); radius.jump(0.01, now); quiet = 0; dirty = true;
      const lines = sentence ? print.lines(sentence.text, frame.r) : 1;
      play = { ...script(bpm, lines), i, bpm, s0: now, z: 0, pace: 1, boomed: false, skipped: false, spoken: !sentence };
    },
    get opening() { return !!play && !play.skipped; },
    skip() {
      if (!scene.opening) return;
      const p = play; p.skipped = true; p.pace = HURRY; beats = []; if (!p.boomed) boom();
      radius.pace(PACE.slow / HURRY, now);
      if (!p.spoken && p.i >= 0) { p.spoken = true; speak(p.i, Array.from({ length: 8 }, (_, k) => now + Math.max(0.05, (1.5 - p.z) / HURRY) + Math.min(k, 5) * 0.09), 0.5); }
      else sayAt = sayAt.map((s, k) => Math.min(s, now + k * 0.09));
    },
    destroy: () => G.destroy(),
  };

  build(); radius.jump(frame.r, now); if (calm) still(); scene.seek(t, 'jump');
  return scene;
}
