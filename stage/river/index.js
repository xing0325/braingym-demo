// 河：全程。读过的字从心率线上垂下来，横着是时间。
// 换幕时水弯成一圈（环），正好接住“滴”中间那个圆。
import { fitSentence } from '../sentence.js';
import { spring } from '../spring.js';
import { thump } from '../heart.js';
import { lasted } from '../../dom.js';
import { clamp, mix } from '../math.js';
import { widthOf } from './atlas.js';
import { pens, POINT, STRIDE } from './gl.js';
import { bend, columns, headline, lettersOf, noise } from './layout.js';
import { PACE, paceToFit, water } from './water.js';
import { burst, curl, HAND, LIFT, tide } from './passage.js';

const TAU = Math.PI * 2, STOP = /[。？！.!?]/, SHUTTER = 1 / 260;
const firstAfter = (a, n, t) => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < t) lo = m + 1; else hi = m; } return lo; };
/** 心跳推出去的那一圈波：离得多远、跳了多久 */
const ripple = (d, s) => s < 0 || s > 2.4 ? 0 : Math.exp(-(((d - s * 760) / 80) ** 2) - s * 1.15);

export async function create(canvas, R0, env) {
  const S = {
    frame: env.frame, colors: env.colors, clock: 0, t: R0.t0, how: 'jump', focus: -1, turned: -9, beats: [], act: null, waiting: null,
    b: 0, gap: 1, closed: 0, radius: 1, swell: 1, line: 1, thick: 1, marks: 1, lift: 1, pulse: -1,
    // 上面是水的样子：弯几成、缺口、头尾接上几成、圈多大、起伏几成、线多浓多粗、标注多浓、那一句离开圆几成、环上那一跳过了多久
    start: 0, ids: [], tick: 0,
  };
  let R, B, C, W, was = null, wasUntil = 0, pace = null, geo, big = { fit: null, head: null };
  let X, V, D, DV, red, awake, data = new Float32Array(0);        // 每个字八个数：x y z 大小、三个转、墨。X 位置，V 速度，D、DV 是接过来时差多少
  const T = new Float32Array(8), Z = new Float32Array(4), pts = new Float32Array(POINT * 2 * 760);
  const cam = spring(0, .9), shore = spring(0, .9), bow = spring(0, .9);
  let held = true;                   // 那一句归不归这儿画

  // ———————————————— 量尺寸 ————————————————
  function measure() {
    const { w, r, cx, cy, top, foot } = S.frame, m = clamp(w * .07, 20, 110), width = w - 2 * m, tall = foot - top, swell = Math.min(tall * .13, width * .085), surface = top + tall * .47;
    const narrow = width < 700, roof = top + (narrow ? 98 : 10), floor = surface - swell * .55 - 18;       // 右上角留给心率和钟点，窄屏上标题让到它们下面
    geo = { width, swell, level: surface - cy, depth: Math.max(60, foot - 44 - surface), mid: w / 2 - cx, foot: foot - 11 - cy, left: m - cx,
      head: { w: narrow ? width : width - 240, h: Math.max(30, floor - roof), most: Math.round(clamp((floor - roof) * .52, 20, 96)), y: (roof + floor) / 2 - cy } };
    S.ringR = r * 1.03; S.radius = S.ringR;
  }
  const bigEm = () => clamp(Math.ceil(Math.max(S.frame.r * .36, geo.head.most) * S.frame.dpr / 16) * 16, 96, 320);
  const paceFor = () => R.live ? PACE : Math.max(PACE, paceToFit(R, geo.width));
  /** 镜头能走多远。正在读的时候，岸的右边留一块空纸 */
  const reach = () => W.length + (R.live ? geo.width * .16 : 0);
  const pans = () => reach() > geo.width + 1;
  /** 读到 x 时镜头对着哪儿。中间一段正对着它，靠近两头就慢下来，不让两边空着 */
  function aim(x) {
    const len = reach(), w = geo.width; if (len <= w) return R.live ? w / 2 : len / 2;
    const z = Math.min(w, len / 2), a = z === w ? .5 / w : (z - w / 2) / (z * z);
    return x < z ? w / 2 + a * x * x : x > len - z ? len - w / 2 - a * (len - x) ** 2 : x;
  }

  // ———————————————— 换上一次阅读 ————————————————
  function load(next) {
    R = S.R = next; pace ??= paceFor();
    W = water(R, { pace, swell: geo.swell }); B = S.B = lettersOf(R); C = columns(B, W, geo.depth);
    const room = Math.ceil(B.n * 1.2) + 1500; X = new Float32Array(room * 8); V = new Float32Array(room * 8); D = new Float32Array(room * 8); DV = new Float32Array(room * 8);
    red = new Float32Array(room); S.bold = new Float32Array(room); awake = new Int32Array(room).fill(-9);
    shore.jump(W.length, S.clock);
  }
  /** 正在读：老字不动，只重排最后几列；多出来的字从水底浮上来 */
  function grow(next) {
    const old = { R, B, C, W, n: B.n }, key = (b, r, i) => `${r.sents[b.of[i]].visit}:${r.sents[b.of[i]].c0}:${i - b.first[b.of[i]]}`;
    R = S.R = next; B = S.B = lettersOf(R);
    W = water(R, { pace, swell: geo.swell }); was = old.W; wasUntil = S.clock + .8;
    let same = 0; const most = Math.min(old.B.seen, B.seen); while (same < most && old.B.ch[same] === B.ch[same] && Math.abs(old.B.t[same] - B.t[same]) < 2) same++;
    C = columns(B, W, geo.depth, old.C, old.C.starts.findLast((s) => s <= same - 40) ?? 0);
    const from = new Map(); for (let i = same; i < old.n; i++) from.set(key(old.B, old.R, i), i);
    const keep = [X, V, D, DV].map((a) => a.slice(same * 8, old.n * 8)), keepRed = red.slice(same, old.n), keepBold = S.bold.slice(same, old.n), keepAwake = awake.slice(same, old.n);
    if (B.n * 8 > X.length) { const wider = (a, k) => { const n = new a.constructor((B.n + 3000) * k); n.set(a); return n; }; [X, V, D, DV] = [X, V, D, DV].map((a) => wider(a, 8)); red = wider(red, 1); S.bold = wider(S.bold, 1); awake = wider(awake, 1); }
    for (let i = same; i < B.n; i++) {
      const j = from.get(key(B, R, i)) - same;
      if (j >= 0) { [X, V, D, DV].forEach((a, k) => a.set(keep[k].subarray(j * 8, j * 8 + 8), i * 8)); red[i] = keepRed[j]; S.bold[i] = keepBold[j]; awake[i] = keepAwake[j]; continue; }
      X.set([C.x[i] + geo.mid, geo.level + C.y[i] + 60, 0, C.size[i], 0, 0, C.lie[i] * TAU / 4, 0], i * 8); V.fill(0, i * 8, i * 8 + 8); red[i] = S.bold[i] = 0; awake[i] = S.tick;
    }
    shore.to(W.length, S.clock);
    if (S.focus >= 0) { S.start = B.first[S.focus]; setBig(); }
  }

  // ———————————————— 那一句 ————————————————
  function setBig() {
    const s = R.sents[S.focus]; if (!s) { big = { fit: null, head: null }; S.start = 0; return; }
    S.start = B.first[S.focus]; const fit = fitSentence(s.text, S.frame.r); big = { fit: { ...fit, glyphs: fit.glyphs.map((g) => pin(g, fit.fs)) }, head: headline(s.text, geo.head) };
  }
  /** 圆里那个字落在哪个像素、零头是多少。字照着零头刻，格子就能正好盖在屏幕的像素上，和“滴”写的分不出来 */
  function pin(g, fs) {
    const { dpr, cx, cy } = S.frame, X = (cx + g.x) * dpr, Y = (cy + g.y) * dpr, x = Math.floor(X), y = Math.floor(Y);
    return { ...g, x: x / dpr - cx, y: y / dpr - cy, as: { fs, dpr, dx: X - x, dy: Y - y } };
  }
  const isFocus = (i) => S.focus >= 0 && B.of[i] === S.focus;
  /** 第 i 个字在圆里（fit）或标题上（head）排第几。不是这一句的、排不下的，返回 undefined */
  S.own = (i, where) => isFocus(i) ? big[where].glyphs[i - S.start] : undefined;
  S.stand = (g, where, o) => { const L = big[where], up = where === 'head'; o[0] = g.x + (up ? geo.left : 0); o[1] = g.y + (up ? geo.head.y : 0); o[2] = 0; o[3] = L.fs; o[4] = o[5] = o[6] = 0; o[7] = 1; };

  // ———————————————— 水 ————————————————
  const fresh = () => was ? clamp(1 - (wasUntil - S.clock) / .8) : 1;       // 新数据来了，水面慢慢变过去
  const high = (x) => { const k = fresh(); return k < 1 ? mix(was.rise(x), W.rise(x), k) : W.rise(x); };
  const rise = (x) => {
    let h = high(x);
    if (S.closed > 0) { const { a, b, long } = S.ring, near = Math.min(x - a, b - x) / long; if (near < .07) { const k = 1 - Math.max(0, near) / .07; h = mix(h, (high(a) + high(b)) / 2, k * k * (3 - 2 * k) * S.closed); } }   // 接成一圈的时候，头尾要一样高
    return h * S.swell;
  };
  const heat = (x) => { const k = fresh(), v = W.warm(x) ? 1 : 0; return k < 1 ? mix(was.warm(x) && x <= was.length ? 1 : 0, v, k) : v; };
  /** 弯成环的是哪一段：这一屏里有字的地方，窄屏上往两边多取一点，不然圈上的字太大。字太少也按六成来弯，缺的那段就让它缺着 */
  function chooseRing() {
    const c = cam.at(S.clock)[0], full = Math.max(geo.width, S.ringR * TAU / 1.45), a = Math.max(0, c - full / 2), b = Math.min(W.length, c + full / 2), long = Math.max(b - a, full * .62);
    S.ring = { a: (a + b - long) / 2, b: (a + b + long) / 2, mid: (a + b) / 2, long };
  }
  S.inRing = (i) => i < B.seen && C.x[i] >= S.ring.a && C.x[i] <= S.ring.b;
  /** 河里的一点 → 画面上的一点。b 是弯了几成 */
  function onWater(x, y, b, c) {
    const { mid, long } = S.ring, k = TAU / (long * S.gap), size = mix(1, S.radius * k, b);
    bend(k * b, x - mid, y, Z);
    Z[0] = Z[0] * size + (mid - c + geo.mid) * (1 - b); Z[1] = Z[1] * size + mix(geo.level, S.radius, b); Z[2] *= size;
  }
  const waves = (d) => { let q = 0; for (const s of S.beats) q += s.k * ripple(d, S.clock - s.at); return q; };
  const outside = (x) => x < S.ring.a || x > S.ring.b;
  /** 两头伸出屏幕的，到边上淡掉 */
  const edge = (x) => { if (!pans()) return 1; const s = x + S.frame.cx; return clamp(Math.min(s, S.frame.w - s) / 70); };
  S.strip = (i, b, o) => {
    const x = C.x[i], y = C.y[i], c = S.cam;
    let q = env.calm ? 0 : waves(Math.abs(x - S.nowX) + y * .35) * (1 - b); if (S.pulse >= 0) q += .7 * Math.exp(-(((y - S.pulse * 520) / 60) ** 2) - S.pulse * 1.4) * b;
    const sway = env.calm ? 0 : Math.sin(S.clock * .7 + x * .011 + y * .006) * y * .01;
    onWater(x + sway, y - rise(x) * (1 - .5 * b) + q * 7, b, c);
    o[0] = Z[0]; o[1] = Z[1]; o[2] = 0; o[3] = C.size[i] * Z[2] * (1 + .16 * q); o[4] = o[5] = 0; o[6] = Z[3] + C.lie[i] * TAU / 4;
    o[7] = i >= B.seen ? 0 : Math.min(1, B.ink[i] + q * .3) * clamp((geo.depth + 14 - y + Math.min(0, rise(x))) / (geo.depth * .16)) * mix(edge(o[0]), 1, b) * (b > 0 && outside(x) ? (1 - b) ** 6 : 1);
  };
  S.rest = (i, o) => {
    const g = S.own(i, 'head');
    if (!g || (!S.far && S.clock < S.turned + Math.min(.28, (i - S.start) * .014))) return S.strip(i, S.b, o);
    S.stand(g, 'head', o); if (isStop(i) && !env.calm) o[3] *= 1 + .16 * S.thump;
  };
  /** 标题最后那个句号跟着心跳。没有心率，它就只是墨 */
  const isStop = (i) => i === B.first[S.focus] + big.head.glyphs.length - 1 && STOP.test(B.ch[i]);

  // ———————————————— 走一步 ————————————————
  /** 这一步要管哪些字：镜头前面的，加上这一句，加上刚放回去、还在路上的 */
  function gatherIds() {
    const half = Math.max(S.frame.w / 2 + 90, S.act ? S.ring.long / 2 : 0), a = firstAfter(B.t, B.n, W.timeAt(S.cam - half)), z = firstAfter(B.t, B.n, W.timeAt(S.cam + half) + 1), ids = [];
    for (let i = a; i < z; i++) ids.push(i);
    const extra = new Set(S.loose); if (S.focus >= 0) extra.add(S.focus);
    for (const f of extra) for (let i = B.first[f]; i < B.first[f + 1]; i++) if (i < a || i >= z) ids.push(i);
    S.ids = ids;
  }
  function focusOn(f) {
    if (S.focus >= 0) { S.loose.push(S.focus); if (S.loose.length > 6) S.loose.shift(); }
    const hurry = S.clock - S.turned < .3 || Math.abs(S.camV) > 1500;
    S.focus = f; S.turned = S.clock; setBig(); if (env.calm || f < 0) return;
    S.far = hurry || Math.abs(C.x[S.start] - S.cam) > S.frame.w;       // 翻得飞快，或者一下跳出很远：字来不及从河里飞上来，就在标题上直接浮出来
    if (S.far) { awake.fill(-9, B.first[f], B.first[f + 1]); return; }
    for (let i = B.first[f]; i < B.first[f + 1]; i++) { const p = i * 8; V[p + 2] += 700 + 700 * noise(i, 8); V[p + 4] += (noise(i, 15) - .5) * 14; V[p + 5] += (noise(i, 16) - .5) * 14; }
  }
  S.loose = [];
  const wanted = () => R.sents.length ? R.sentenceAt(S.t) : -1;

  function step(dt) {
    if (S.act?.done) return;
    S.clock += dt; S.tick++;
    if (was && S.clock >= wasUntil) was = null;
    const before = S.cam; S.cam = cam.at(S.clock)[0]; S.camV = dt ? (S.cam - before) / dt : 0; S.nowX = Math.min(W.xOf(S.t), shore.at(S.clock)[0]);
    S.beats = S.beats.filter((s) => S.clock - s.at < 2.4); S.beating = R.bpm(S.t) !== null; S.thump = S.beats.reduce((m, s) => Math.max(m, s.k * thump(S.clock - s.at)), 0);
    const f = wanted(); if (!S.act && f !== S.focus && (S.how !== 'drag' || S.clock - S.turned > .24)) focusOn(f);
    gatherIds();
    if (S.act) perform(dt); else settle(dt, S.cam - before);
    for (const i of S.ids) { awake[i] = S.tick; red[i] += ((isFocus(i) && S.beating && isStop(i) && !(S.act && S.b > .5) ? 1 : 0) - red[i]) * (env.calm ? 1 : 1 - Math.exp(-dt * 10)); }
  }
  /** 换幕：位置是算出来的，速度是量出来的 */
  function perform(dt) {
    const A = S.act, u = A.u = Math.min(A.length, A.u + dt), w = TAU / .42, k = Math.exp(-w * u);
    A.water(u);
    for (const i of S.ids) {
      const p = i * 8, known = awake[i] === S.tick - 1;
      A.pose(i, u, T); T[0] += S.cam;
      for (let j = 0; j < 8; j++) {
        const x = T[j] + (A.carry ? (D[p + j] + (DV[p + j] + w * D[p + j]) * u) * k : 0);
        V[p + j] = known && dt ? clamp((x - X[p + j]) / dt, -5000, 5000) : 0; X[p + j] = x;
      }
    }
    if (u < A.length) return;
    if (A.kind === 'leave') { A.done = true; return; }
    S.act = null; bow.jump(0, S.clock); rested(1); S.turned = -9;
    if (S.waiting) { grow(S.waiting); S.waiting = null; }
  }
  /** 水回到平常的样子 */
  function rested(k) { S.gap = mix(S.gap, 1, k); S.closed *= 1 - k; S.radius = mix(S.radius, S.ringR, k); for (const n of ['swell', 'line', 'thick', 'marks', 'lift']) S[n] = mix(S[n], 1, k); S.pulse = -1; }
  /** 平时：每个字一组弹簧，追着自己的位置 */
  function settle(dt, moved) {
    if (env.calm) { S.b = 0; rested(1); } else { S.b = clamp(bow.at(S.clock)[0]); if (S.b < 1e-4) S.b = 0; rested(1 - Math.exp(-dt * 7)); }
    for (const i of S.ids) {
      const p = i * 8, mine = !!S.own(i, 'head');
      S.rest(i, T); T[0] += S.cam;
      if (S.loose.length && Math.abs(T[0] - S.cam) > S.frame.w) { T[0] = S.cam + Math.sign(T[0] - S.cam) * S.frame.w * .7; T[7] = 0; }   // 放回去的地方已经在屏幕外了，飘出去就好
      if (env.calm || (awake[i] !== S.tick - 1 && awake[i] !== S.tick)) { X.set(T, p); V.fill(0, p, p + 8); S.bold[i] = mine ? 1 : 0; if (S.far && mine && !env.calm) { X[p + 1] += 24; X[p + 7] = 0; } continue; }
      if (mine) X[p] += moved;                      // 标题不跟着水走
      S.bold[i] += ((mine ? 1 : 0) - S.bold[i]) * (1 - Math.exp(-dt * 9));
      wander(i, p, dt);
      const w = TAU / (mine ? (S.far ? .16 : .42) + .17 * noise(i, 7) : .4 + .3 * noise(i, 7)), e = Math.exp(-w * dt);
      for (let j = 0; j < 8; j++) { const d = X[p + j] - T[j], c = V[p + j] + w * d; X[p + j] = T[j] + (d + c * dt) * e; V[p + j] = (c - (d + c * dt) * w) * e; }
    }
    S.loose = S.loose.filter((f) => f !== S.focus && X[B.first[f] * 8 + 7] > .02 && S.clock - S.turned < 3);
  }
  /** 路远的字不走直线，像被水带着 */
  function wander(i, p, dt) {
    const dx = T[0] - X[p], dy = T[1] - X[p + 1], far = Math.hypot(dx, dy); if (far < 24) return;
    const q = Math.min(far, 420) * 6 * dt, a = Math.sin(X[p + 1] * .006 + S.clock * 1.3 + noise(i, 7) * 2) + Math.cos((X[p] - S.cam) * .005 - S.clock);
    V[p] -= dy / far * a * q; V[p + 1] += dx / far * a * q; V[p + 2] += q * 3 * noise(i, 10);
  }

  // ———————————————— 画 ————————————————
  const pen = pens(canvas, (measure(), { letters: new Set(R0.sents.flatMap((s) => [...s.text])).size, bigEm: bigEm() }));
  let count = 0;
  const room = (n) => { if (n * STRIDE > data.length) { const d = new Float32Array(Math.ceil(n * 1.3) * STRIDE); d.set(data); data = d; } };
  const put = (...v) => { room(count + 1); data.set(v, count++ * STRIDE); };
  function putLetters() {
    count = 0; room(S.ids.length + 400);
    for (const i of S.ids) {
      const p = i * 8, q = count * STRIDE, ink = X[p + 7], own = isFocus(i), bold = S.bold[i], fit = S.lift < 1 && S.own(i, 'fit'); if (ink < .004 || (fit && S.act && !held)) continue;
      const small = pen.small(B.ch[i]), large = bold > .01 ? pen.big(S.own(i, 'head')?.ch ?? B.ch[i], big.head?.weight ?? 600) : small;
      data[q] = X[p] - S.cam; data[q + 1] = X[p + 1]; data[q + 2] = X[p + 2]; data[q + 3] = X[p + 3]; data[q + 4] = X[p + 4]; data[q + 5] = X[p + 5]; data[q + 6] = X[p + 6]; data[q + 7] = fit ? pen.seen(fit.ch, big.fit.weight, fit.as) : small;
      data[q + 8] = V[p] - (own ? 0 : S.camV); data[q + 9] = V[p + 1]; data[q + 10] = V[p + 2]; data[q + 11] = Math.min(1, ink);
      data[q + 12] = red[i]; data[q + 13] = clamp((X[p + 2] - 380) * .02, 0, 9); data[q + 14] = large; data[q + 15] = fit ? S.lift : bold > .01 ? Math.min(1, bold) : 0;
      count++;
    }
  }
  /** 水上的小字：钟点、标注。(x, y) 是正中 */
  function label(text, x, y, { size = 11.5, ink = .72, zhu = 0, face = 'label' } = {}) {
    let at = x - [...text].reduce((s, ch) => s + widthOf(ch, face), 0) * size / 2;
    for (const ch of text) { const w = widthOf(ch, face) * size; if (ch.trim()) put(at + w / 2, y, 0, size, 0, 0, 0, pen.small(ch, face), 0, 0, 0, ink * S.marks, zhu, 0, 0, 0); at += w; }
  }
  const toScreen = (x) => x - S.cam + geo.mid, inView = (x, pad = 0) => Math.abs(toScreen(x) - geo.mid) < S.frame.w / 2 - 20 + pad;
  const shutName = (s) => { const [n, unit] = lasted(s.ms).replace('.0', '').split(' '); return ['合', '上', '了', n, ...unit]; };
  function putLabels() {
    if (S.marks < .01) return;
    const edgeX = shore.at(S.clock)[0];
    if (R.live && inView(edgeX)) label('现在', toScreen(edgeX), geo.foot, { ink: .95 });
    for (const t of W.ticks(S.cam - S.frame.w / 2, S.cam + S.frame.w / 2)) if (inView(t.x) && !(R.live && Math.abs(t.x - edgeX) < 52)) label(t.text, toScreen(t.x), geo.foot);
    for (const p of W.peaks) { const x = W.xOf(p.t); if (inView(x) && Math.abs(x - S.nowX) > 34) label(String(Math.round(p.v)), toScreen(x), geo.level - rise(x) + (p.top ? -15 : -13), { zhu: 1, ink: .9, face: 'book', size: 13 }); }
    for (const s of W.shuts) if (s.x1 - s.x0 > 18 && inView((s.x0 + s.x1) / 2, 60)) {        // 竖着写，和河里的字一样垂下去
      const x = toScreen((s.x0 + s.x1) / 2), side = s.squeezed ? 9 : 0;
      shutName(s).forEach((w, i) => label(w, x + side, geo.level + 62 + i * 15, { size: 12 }));
      if (s.squeezed) [...'这段画短了'].forEach((w, i) => label(w, x - side, geo.level + 62 + i * 15, { size: 12, ink: .5 }));
    }
  }
  const rule = (x0, y0, x1, y1, ink, half = .5) => {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1, e = half + 1.5, nx = -(y1 - y0) / l * e, ny = (x1 - x0) / l * e;
    pts.set([x0 + nx, y0 + ny, e, half, 0, ink, x0 - nx, y0 - ny, -e, half, 0, ink, x1 + nx, y1 + ny, e, half, 0, ink, x1 - nx, y1 - ny, -e, half, 0, ink]); pen.line(pts, 4);
  };
  /** 水面：有心率的地方是朱线，没有的地方是一道细墨线，平的 */
  function drawSurface() {
    const c = S.cam, pad = S.frame.w / 2 + 40, end = Math.min(W.length, shore.at(S.clock)[0]), a = S.b > 0 ? Math.max(0, S.ring.a) : Math.max(0, c - pad), b = S.b > 0 ? Math.min(end, S.ring.b) : Math.min(end, c + pad); if (b <= a) return;
    const n = Math.min(740, Math.max(2, Math.ceil((b - a) / 2))), shut = 1 - S.swell * (1 - S.b);
    const at = (i) => { const x = mix(a, b, i / n), q = env.calm || !S.beating ? 0 : waves(Math.abs(x - S.nowX)) * 5 * (1 - S.b); onWater(x, (q - rise(x) * (1 - .5 * S.b)), S.b, c); return [Z[0], Z[1], heat(x)]; };
    let prev = null, here = at(0), k = 0;
    const loop = S.b === 1 && S.gap < 1.001 && b - a >= S.ring.long - 1 && shut >= 0;
    for (let i = 0; i <= n; i++) {
      const next = i < n ? at(i + 1) : loop ? at(1) : null, p = prev ?? (loop ? at(n - 1) : here), q = next ?? here, dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
      const half = mix(.5, 1.15, here[2]) * S.thick, e = half + 1.5, nx = -dy / l * e, ny = dx / l * e, ink = S.line * mix(.7, 1, here[2]) * mix(edge(here[0]), 1, S.b);
      pts.set([here[0] + nx, here[1] + ny, e, half, here[2], ink, here[0] - nx, here[1] - ny, -e, half, here[2], ink], k); k += POINT * 2; prev = here; here = next;
    }
    pen.line(pts, (n + 1) * 2);
  }
  function drawMarks() {
    const ink = S.marks; if (ink < .01) return;
    for (const s of W.shuts) {
      if (!inView((s.x0 + s.x1) / 2, 140)) continue;
      const x = toScreen((s.x0 + s.x1) / 2), w = s.x1 - s.x0;
      if (w > 18) for (const [y, f] of [[18, .5], [30, .32], [42, .16]]) { const l = w * f / 2 * (env.calm ? 1 : 1 + .12 * Math.sin(S.clock * .8 + y)); rule(x - l, geo.level + y, x + l, geo.level + y, .34 * ink); }   // 没有字的水，几道水纹
      if (s.squeezed) for (const d of [-3, 3]) rule(x + d - 3, geo.level + 7, x + d + 3, geo.level - 7, .8 * ink, .6);                                     // 断开的两撇：这里压窄了
    }
    if (R.live) { const x = toScreen(shore.at(S.clock)[0]); rule(x, geo.level - 26, x, geo.foot - 14, .5 * ink); }
  }
  function drawNow() {
    const ink = S.marks * (1 - S.b), x = toScreen(S.nowX), y = geo.level - rise(S.nowX), last = S.beats.at(-1), color = S.beating ? S.colors.zhu : S.colors.ink; if (ink < .01) return;
    if (last && S.beating && !env.calm) { const e = (S.clock - last.at) / .8; if (e < 1) pen.dot(x, y, 5 + 22 * (1 - (1 - e) ** 3), .7, color, .6 * (1 - e) ** 1.5 * ink); }
    pen.dot(x, y, 0, 4.4 * (1 + .4 * S.thump), color, ink);
  }
  function draw() {
    if (S.act?.done) return pen.clear(0);        // 已经退完了，那句话归“滴”管
    putLetters(); putLabels();
    pen.clear(S.b); drawSurface(); drawMarks(); pen.words(data, count, SHUTTER, big.fit?.fs ?? 1); drawNow();
  }

  // ———————————————— 开始 ————————————————
  /** 直接站好，不走过程 */
  function place() {
    const x = W.xOf(S.t); cam.jump(aim(x), S.clock); shore.jump(W.length, S.clock); bow.jump(0, S.clock); S.cam = aim(x); S.camV = 0; S.act = null; S.b = 0; S.loose = []; chooseRing(); rested(1);
    S.focus = wanted(); setBig(); S.turned = -9; S.far = false; awake.fill(-9); step(0);
  }
  function begin(act, carry) {
    chooseRing(); act = act(S); act.u = 0; act.carry = carry; S.act = null;
    if (carry) {                         // 从现在的样子接过去：差多少、多快，都带着
      act.water(0); for (const i of S.ids) { const p = i * 8; act.pose(i, 0, T); T[0] += S.cam; for (let j = 0; j < 8; j++) { D[p + j] = X[p + j] - T[j]; DV[p + j] = V[p + j]; } }
    }
    S.act = act; if (!carry) awake.fill(-9);
    perform(0); return act.length;
  }
  const quit = () => { const b = S.b; S.act = null; bow.jump(b, S.clock); bow.to(0, S.clock); S.turned = -9; };

  pen.size(S.frame); pen.paint(S.colors); load(R0); place();

  return {
    resize(frame) {
      const same = ['w', 'h', 'cx', 'cy', 'r', 'top', 'foot'].every((k) => frame[k] === S.frame[k]); S.frame = frame;
      if (same) { pen.size(frame); pen.recut(bigEm()); setBig(); return; }       // 只是清晰度变了，字都不用动
      measure(); if (!R.live) pace = null; pen.size(frame); pen.recut(bigEm()); if (S.waiting) { R = S.waiting; S.waiting = null; } load(R); place();
    },
    paint(colors) { S.colors = colors; pen.paint(colors); },
    read(next) { if (S.act) S.waiting = next; else { grow(next); if (env.calm) place(); } },
    seek(t, how) {
      t = R.clamp(t); const moved = t !== S.t; S.t = t; S.how = how;
      if (S.act && moved && how !== 'play' && S.act.kind === 'enter') quit();
      if (how === 'jump' || env.calm) { if (!S.act) place(); return; }
      cam.pace(how === 'drag' ? .12 : .9, S.clock); cam.to(aim(W.xOf(t)), S.clock);
    },
    beat({ k = 1 }) { if (!env.calm) S.beats.push({ at: S.clock, k }); },
    step, draw,
    stir(x, y, dx, dy) {
      if (S.act || env.calm) return; x += S.cam - S.frame.cx; y -= S.frame.cy;
      for (const i of S.ids) { const p = i * 8, q = Math.exp(-((X[p] - x) ** 2 + (X[p + 1] - y) ** 2) / 3600); if (q > .02 && !isFocus(i)) { V[p] += dx * q * 9; V[p + 1] += dy * q * 9; } }
    },
    drag(t, dx) {
      const x = W.xOf(t); if (!pans()) return R.clamp(W.timeAt(x + dx));
      let lo = 0, hi = W.length; const want = aim(x) - dx; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (aim(m) < want) lo = m; else hi = m; }   // 手走多少，水就走多少
      return R.clamp(W.timeAt(hi));
    },
    at(x, y) {
      x += S.cam - S.frame.cx - geo.mid; y -= S.frame.cy;
      if (S.act || x < 0 || x > W.length || y < geo.level - rise(x) - 24 || y > geo.foot + 12) return null;
      let best = null, near = 1; for (const i of S.ids) if (!isFocus(i) && i < B.seen) { const p = i * 8, d = Math.max(Math.abs(X[p] - geo.mid - x), Math.abs(X[p + 1] - y)) / X[p + 3]; if (d < near) { near = d; best = i; } }
      return best === null ? W.timeAt(x) : B.t[best];
    },
    enter(from) {
      if (env.calm) { place(); return { secs: 0, hand: 0 }; }
      if (S.act?.kind === 'leave' && S.act.u < HAND) { quit(); return { secs: .9, hand: 0 }; }        // 还没走完就回来了，顺着摊开
      place(); return { secs: begin(from === 'drop' ? burst : tide, false), hand: from === 'drop' ? LIFT : 0 };
    },
    leave() { return env.calm ? { secs: 0, hand: 0 } : { hand: S.lift > 0 ? HAND : 0, secs: begin(curl, true) }; },
    hold(yes) { held = yes; },
    destroy: () => pen.free(),
  };
}
