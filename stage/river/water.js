// 水：横着是时间，水面的高低是心率。
import { clock } from '../../dom.js';
import { clamp } from '../math.js';

export const PACE = 1240 / 480;      // 一秒多宽。1440 宽的屏幕正好一屏八分钟
const SHUT_MAX = 118;                // 合上再久，也只画这么宽
const DOT = 2;                       // 水面隔几个像素算一个点
const FLATTEN = 46;                  // 心率断了以后，水面用这么长慢慢平下来

/** 整次阅读刚好铺满 width 时，一秒该多宽 */
export function paceToFit(R, width) {
  const shut = R.breaks.map(([a, b]) => (b - a) / 1000), awake = Math.max(1, (R.t1 - R.t0) / 1000 - shut.reduce((a, b) => a + b, 0));
  let lo = 0, hi = width / awake;
  for (let i = 0; i < 30; i++) { const p = (lo + hi) / 2; if (awake * p + shut.reduce((s, d) => s + Math.min(SHUT_MAX, d * p), 0) < width) lo = p; else hi = p; }
  return hi;
}

export function water(R, { pace, swell }) {
  // 时间 → 横坐标，一段一段的直线。合上的那几段压窄
  const knots = [{ t: R.t0, x: 0 }], shuts = [];
  const walk = (t, w) => { const last = knots.at(-1); knots.push({ t, x: last.x + w }); };
  for (const [a, b] of R.breaks) {
    if (a > knots.at(-1).t) walk(a, (a - knots.at(-1).t) / 1000 * pace);
    const full = (b - a) / 1000 * pace, w = Math.min(SHUT_MAX, full);
    shuts.push({ x0: knots.at(-1).x, x1: knots.at(-1).x + w, ms: b - a, squeezed: full > w }); walk(b, w);
  }
  if (R.t1 > knots.at(-1).t) walk(R.t1, (R.t1 - knots.at(-1).t) / 1000 * pace);
  const between = (v, from, to) => {
    if (v <= knots[0][from]) return knots[0][to];
    for (let i = 1; i < knots.length; i++) { const a = knots[i - 1], b = knots[i]; if (v <= b[from]) return a[to] + (b[to] - a[to]) * (v - a[from]) / (b[from] - a[from] || 1); }
    return knots.at(-1)[to];
  };
  const xOf = (t) => between(t, 't', 'x'), timeAt = (x) => between(x, 'x', 't'), length = knots.at(-1).x;
  return { pace, xOf, timeAt, length, shuts, ...surface(R, timeAt, length, swell), ticks: (a, b) => ticks(R, { xOf, timeAt, pace }, a, b) };
}

/** 水面。心率断了的地方没有红线，水是平的。合上的时候也是：那会儿的心率说明不了阅读，又压得很窄，画出来只是一团刺 */
function surface(R, timeAt, length, swell) {
  const n = Math.ceil(length / DOT) + 2, high = new Float32Array(n), alive = new Uint8Array(n), [low, top] = R.span ?? [0, 1], mid = (low + top) / 2, span = top - low;
  // 只在相邻几秒之间揉圆，不改高低
  const smooth = (t) => { let s = 0, w = 0; for (let d = -6; d <= 6; d++) { const v = R.bpm(t + d * 1000); if (v !== null) { const k = Math.exp(-d * d / 14); s += v * k; w += k; } } return s / w; };
  if (R.hr.length) for (let i = 0; i < n; i++) { const t = timeAt(i * DOT); if (R.bpm(t) !== null && !R.shut(t)) { alive[i] = 1; high[i] = (smooth(t) - mid) / span * swell; } }
  const settle = (from, to, step) => { let h = 0, d = FLATTEN; for (let i = from; i !== to; i += step) if (alive[i]) { h = high[i]; d = 0; } else if ((d += DOT) < FLATTEN) { const k = 1 - d / FLATTEN; high[i] += h * k * k * (3 - 2 * k); } };
  settle(0, n, 1); settle(n - 1, -1, -1);
  const at = (x) => clamp(x / DOT, 0, n - 1.001);
  return {
    /** 这里的水面比平水高多少 */
    rise: (x) => { const f = at(x), i = f | 0; return high[i] + (high[i + 1] - high[i]) * (f - i); },
    /** 这里有没有心率 */
    warm: (x) => alive[Math.round(at(x))] === 1,
    peaks: R.hr.length && R.hi > R.lo ? [R.hi, R.lo].map((v) => { const p = R.hr.find((p) => p.v === v && p.t >= R.t0 && p.t <= R.t1); return { t: p.t, v, top: v === R.hi }; }) : [],
  };
}

const EVERY = [1, 2, 5, 10, 30, 60, 120, 300, 600, 1800, 3600];
/** 水底的钟点。合上的那一段压窄了，钟点挤在一起没有意思，不标 */
function ticks(R, { xOf, timeAt, pace }, from, to) {
  const every = EVERY.find((s) => s >= 60 ? s * pace >= 84 : s * pace >= 160 && 60 * pace > 420) ?? EVERY.at(-1), out = [];      // 能只标到分就不标秒
  for (let t = Math.ceil(timeAt(from) / 1000 / every) * every * 1000, end = timeAt(to); t <= end; t += every * 1000) if (!R.shut(t)) out.push({ x: xOf(t), text: clock(t, every < 60) });
  return out;
}
