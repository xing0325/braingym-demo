// 字站在哪儿：在河里、在标题上、在半空的一圈圈里。
import { clamp, mix } from '../math.js';
import { SERIF } from '../sentence.js';
import { widthOf } from './atlas.js';

const HANG = /[，。、]/, LIE = /[“”‘’：…—\x21-\x7e\u00a1-\u024f]/;   // 竖排时：逗号句号靠右上；引号、冒号、英文躺下来
export const noise = (i, k = 0) => { const x = Math.sin(i * 127.1 + k * 311.7 + 74.7) * 43758.5453; return x - Math.floor(x); };

/** 把一次阅读拆成一个个字：几点读到、停了多久、在第几句。空格不算字，只留出它占的宽 */
export function lettersOf(R) {
  const n = R.sents.reduce((s, x) => s + [...x.text].length, 0);
  const B = { ch: [], t: new Float64Array(n), dt: new Float32Array(n), of: new Int32Array(n), wide: new Float32Array(n), lead: new Float32Array(n), ink: new Float32Array(n), first: [] };
  let k = 0;
  for (const s of R.sents) {
    const cs = [...s.text], shut = R.breaks.filter(([a, b]) => a >= s.t0 && a < s.t1 && b > a), away = shut.reduce((x, [a, b]) => x + b - a, 0), each = Math.max(0, s.t1 - s.t0 - away) / cs.length;
    let lead = 0;
    B.first.push(k);
    cs.forEach((ch, i) => {
      if (!ch.trim()) { lead += widthOf(' '); return; }
      let t = s.t0 + i * each; for (const [a, b] of shut) if (t >= a) t += b - a;   // 读到一半合上了，后半句是打开以后才读的
      B.ch.push(ch); B.t[k] = t; B.dt[k] = each; B.of[k] = s.i; B.wide[k] = widthOf(ch); B.lead[k] = lead; lead = 0; k++;
    });
  }
  B.first.push(k); B.n = k;
  B.seen = 0; while (B.seen < k && B.t[B.seen] <= R.t1) B.seen++;   // 正在读的那一句，还没读到的几个字先不进河里
  inkOf(R, B);
  return B;
}

/** 墨色：做过张力刻度的书，越紧越浓。没做过的不装懂，只按停留的长短略有深浅 */
function inkOf(R, B) {
  const usual = Float32Array.from(B.dt.subarray(0, B.n)).sort()[B.n >> 1] || 1;
  for (let i = 0; i < B.n; i++) {
    const s = R.sents[B.of[i]];
    B.ink[i] = R.scaled ? (s.tension === null ? .6 : .34 + .62 * s.tension ** 1.2) : .6 + .22 * clamp(Math.log2(B.dt[i] / usual) * .5, -.6, 1);
  }
}

const LEAST = 8.4, MOST = 64;         // 字最小、最大。挤不下的往深处沉，不缩成灰
/**
 * 河里的字一列一列从水面垂下来，一列有多宽，就是读这一列用了多久。
 * 怎么断列由动态规划决定：尽量填满水深，快慢差很多的字不放在同一列。
 * from 以前的列照旧（正在读的时候，新字不能惊动老字）。
 */
export function columns(B, W, depth, old = null, from = 0) {
  const n = B.seen, cost = new Float64Array(n + 1).fill(Infinity), back = new Int32Array(n + 1);
  cost[from] = 0;
  for (let e = from + 1; e <= n; e++) {
    let wide = 0, tall = 0, l1 = 0, l2 = 0;
    for (let a = e - 1, m = 1; a >= from; a--, m++) {
      wide += B.dt[a] / 1000 * W.pace; if (m > 1 && (wide > 60 || B.t[a + 1] - B.t[a] - B.dt[a] > 1500)) break;   // 中间合上过，就不是一列
      tall += B.wide[a] + B.lead[a];
      const l = Math.log(B.dt[a] + 1); l1 += l; l2 += l * l;
      const full = tall * wide / depth, uneven = l2 / m - (l1 / m) ** 2;
      const c = cost[a] + (full > 1 ? (full - 1) ** 2 * 26 : (1 - full) ** 2 * 1.6) + uneven * 2.2 + (wide < 9 ? (9 - wide) ** 2 * .8 : 0) + (wide > 46 ? (wide - 46) ** 2 * .02 : 0);
      if (c < cost[e]) { cost[e] = c; back[e] = a; }
    }
  }
  const C = { x: new Float32Array(B.n).fill(W.length), y: new Float32Array(B.n), size: new Float32Array(B.n).fill(LEAST), lie: new Uint8Array(B.n), starts: old ? old.starts.filter((s) => s < from) : [] };
  if (old) for (const k of ['x', 'y', 'size', 'lie']) C[k].set(old[k].subarray(0, from));
  const starts = [];
  for (let e = n; e > from; e = back[e]) { starts.push(back[e]); hang(B, W, depth, C, back[e], e); }
  C.starts.push(...starts.reverse());
  return C;
}
/** 第 a 到第 e 个字，排成一列 */
function hang(B, W, depth, C, a, e) {
  const x0 = W.xOf(B.t[a]), x1 = W.xOf(B.t[e - 1] + B.dt[e - 1]);
  let tall = 0; for (let i = a; i < e; i++) tall += B.wide[i] + (i > a ? B.lead[i] : 0);
  const size = clamp(Math.min((x1 - x0) * .93, depth * 1.06 / tall), LEAST, MOST);
  let y = 7;
  for (let i = a; i < e; i++) {
    const step = B.wide[i] * size * 1.06, corner = HANG.test(B.ch[i]) ? size * .56 : 0;
    if (i > a) y += B.lead[i] * size * 1.06;
    C.x[i] = (x0 + x1) / 2 + corner; C.y[i] = y + step / 2 - corner; C.size[i] = size; C.lie[i] = LIE.test(B.ch[i]) ? 1 : 0;
    y += step;
  }
}

const HEAD = /^[，。、；：！？…,.:;!?”’》）」』]/, TAIL = /[“‘《（「『]$/;
const pen = document.createElement('canvas').getContext('2d');
const BREATH = /[，。、；：！？…,.:;!?”’》）」』]\s*$/;
/** 断行。快排满的时候，刚过去的标点后面就是好断口，不把一句话拦腰切开 */
function fold(parts, wide, w) {
  const lines = []; let line = [];
  for (const p of parts) {
    if (line.length && wide(line.join('') + p.trimEnd()) > w) {
      const at = line.findLastIndex((x) => BREATH.test(x)) + 1, cut = at && wide(line.slice(0, at).join('')) > w * .55 ? at : line.length;
      lines.push(line.slice(0, cut).join('')); line = line.slice(cut);
    }
    line.push(p);
  }
  return [...lines, line.join('')];
}
/** 标题上那一句，左对齐。返回的样子和 fitSentence 一样，原点是这一块的左边、正中 */
export function headline(text, { w, h, most }) {
  const parts = [];
  for (const p of text.trim().match(/[^\s\u2e80-\uffff“”‘’…—]+\s*|\s+|./gu) ?? []) if (parts.length && (HEAD.test(p) || TAIL.test(parts.at(-1)))) parts[parts.length - 1] += p; else parts.push(p);
  let fs = most, lines, weight, wide;
  for (;; fs -= fs > 40 ? 4 : 2) {
    weight = fs > 60 ? 700 : 600; pen.font = `${weight} ${fs}px ${SERIF}`; wide = (s) => pen.measureText(s).width;
    lines = fold(parts, wide, w);
    const alone = lines.length > 1 && lines.at(-1).replace(/[^\p{L}\p{N}]/gu, '').length < 2;      // 最后一行不能只剩一个字
    if ((lines.length * fs * 1.4 <= h && !alone) || fs <= 17) break;
  }
  const room = Math.max(1, Math.floor(h / fs / 1.4));
  if (lines.length > room) { lines = lines.slice(0, room); lines[room - 1] = `${lines[room - 1].trimEnd().slice(0, -1)}…`; }
  const glyphs = [];
  lines.forEach((l, r) => { let x = 0; for (const ch of l) { const c = wide(ch); if (ch.trim()) glyphs.push({ ch, x: x + c / 2, y: (r - (lines.length - 1) / 2) * fs * 1.4 }); x += c; } });
  return { fs, weight, glyphs, height: lines.length * fs * 1.4 };
}

/**
 * 炸开以后悬在半空的样子：围着圆一圈一圈，越靠外越大。
 * 顺着读的次序绕一整圈，每一小片里的字还是一行一行连着的，停下来那一瞬读得出句子。
 * 几个冲到眼前的，大一些。angle 0 在正下方，和环一样往右转。edge(angle)：朝这个方向走多远就出画面了。
 */
export function shells(B, ids, { hole, rim, edge }) {
  const n = ids.length, em = ids.reduce((s, i) => s + B.wide[i] + B.lead[i], 0), span = Math.log(rim / hole);
  const around = Math.max(14, Math.sqrt(1.32 * 2 * Math.PI * em / span)), rows = Math.max(1, Math.round(em / around)), pages = clamp(Math.round(n / 150), 1, 14), row = around / pages, lens = Math.max(9, Math.round(n / 22));
  const out = { angle: new Float32Array(n), far: new Float32Array(n), size: new Float32Array(n), z: new Float32Array(n), tilt: new Float32Array(n), order: new Float32Array(n) };
  let run = 0;
  ids.forEach((i, k) => {
    const at = run + B.lead[i] + B.wide[i] / 2; run += B.lead[i] + B.wide[i];
    const line = Math.floor(at / row), page = Math.min(pages - 1, Math.floor(line / rows)), deep = Math.min(rows - 1, line - page * rows), q = (deep + .5) / rows;
    const angle = -Math.PI + (page + .5 + (at / row - line - .5) * .92) / pages * 2 * Math.PI + (noise(deep, 5) - .5) * .05, wall = edge(angle), near = k % lens === lens >> 1 && wall > hole * 1.35 && /\p{L}/u.test(B.ch[i]);
    out.order[k] = q; out.angle[k] = angle;
    out.far[k] = near ? mix(hole * 1.2, wall, .55 + .45 * noise(i, 2)) : hole * Math.exp(span * q);
    out.size[k] = near ? rim * (.05 + .06 * noise(i, 13)) : Math.min(72, out.far[k] * 2 * Math.PI / around);
    out.z[k] = near ? 120 + 200 * noise(i, 3) : (noise(i, 3) - .5) * 160;
    out.tilt[k] = (noise(i, 6) - .5) * (near ? .6 : .22);
  });
  return out;
}

/** 把直的河弯成圆：w = (e^{ikz} − 1) / ik。k = 0 是直线，k = 2π / 长度 首尾相接。只转、只缩放，字不会变形 */
export function bend(k, x, y, out) {
  if (k < 1e-6) { out[0] = x; out[1] = y; out[2] = 1; out[3] = 0; return out; }
  const e = Math.exp(Math.min(5, k * y)), a = k * x;
  out[0] = e * Math.sin(a) / k; out[1] = (e * Math.cos(a) - 1) / k; out[2] = e; out[3] = -a;
  return out;
}
