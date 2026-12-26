// 把一次阅读读成舞台要的样子：按先后排好的句子、任何一刻的心率、开场停在哪一句。
// 没有的就是 null，不编：没戴手环就没有心率，没做刻度就没有张力。舞台上的每一样都要受得了 null。
import { toSheets, wordsOf } from '../text.js';
import { tooFar } from '../track.js';
import { clamp } from './math.js';

const lastWhere = (a, f) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (f(a[m])) lo = m + 1; else hi = m; } return lo - 1; };   // 最后一个让 f 成立的下标，没有是 -1
const NARROW = 10;   // 心率的起伏至少按 10 次来画，一两次的抖动不演成大起大落

/** S = /api/session 给的那一份 */
export function readingOf(S, sheets = toSheets(S)) {
  const marks = (v, s) => v.marks.filter((m) => !m.removed && m.type !== 'unhighlight' && m.c0 < s.c1 && m.c1 > s.c0);
  const titled = (v, s) => v.sheet.lines.some((l) => l.title && s.c0 >= l.a && s.c0 < l.b);
  const heads = S.visits.map((v) => new Set(v.paraStart));
  const sents = S.sentences.filter((s) => s.read).map((s, i) => {
    const v = S.visits[s.visit];
    return { i, visit: s.visit, page: v.page, c0: s.c0, c1: s.c1, text: wordsOf(v.sheet, s.c0, s.c1), t0: s.t0, t1: s.t1, tension: s.tension, title: titled(v, s), para: heads[s.visit].has(s.c0), marks: marks(v, s) };
  });
  // 一页的头一行，服务器一律当成新的一段。上一句话没说完就翻了页的，不算
  sents.forEach((s, i) => { if (s.c0 === 0 && i && !s.title && !/[。！？…”’」』）.!?]$/.test(sents[i - 1].text)) { s.para = false; s.carried = true; } });

  const t0 = S.t0, t1 = Math.max(S.t1, S.t0 + 1000);
  const hr = (S.tracks.find((k) => k.metric === 'hr')?.points ?? []).filter((p) => p.t >= t0 - 30e3 && p.t <= t1 + 30e3);
  const gap = tooFar(hr);
  const bpm = (t) => {
    const i = lastWhere(hr, (p) => p.t <= t), a = hr[i], b = hr[i + 1];
    if (a && b && b.t - a.t <= gap) return a.v + (b.v - a.v) * (t - a.t) / (b.t - a.t);
    const near = [a, b].filter((p) => p && Math.abs(p.t - t) <= 12e3).sort((p, q) => Math.abs(p.t - t) - Math.abs(q.t - t))[0];
    return near ? near.v : null;
  };
  const inside = hr.filter((p) => p.t >= t0 && p.t <= t1).map((p) => p.v);
  const lo = inside.length ? Math.min(...inside) : null, hi = inside.length ? Math.max(...inside) : null;
  const pad = Math.max(0, NARROW - (hi - lo)) / 2, span = lo === null ? null : [lo - pad, hi + pad];

  const R = {
    S, id: S.id, title: S.title ?? '没有书名', live: S.live, simulated: S.simulated || !!S.tracks.find((k) => k.metric === 'hr')?.simulated,
    t0, t1, sents, visits: S.visits, breaks: S.breaks, hr, bpm, lo, hi, span, scaled: sents.some((s) => s.tension !== null),
    /** span：心率按多大的起伏来画，[底, 顶]。warmth：这一刻在里面算高还是低，0–1。没有心率都是 null */
    warmth: (t) => { const v = bpm(t); return v === null ? null : clamp((v - span[0]) / (span[1] - span[0])); },
    clamp: (t) => clamp(t, t0, t1),
    /** 这一刻读到第几句。停在两句之间就算前一句 */
    sentenceAt: (t) => Math.max(0, lastWhere(sents, (s) => s.t0 <= t)),
    /** 这一刻设备是不是合着的 */
    shut: (t) => S.breaks.some(([a, b]) => t >= a && t < b),
  };
  R.landing = () => landing(R);
  return R;
}

/**
 * 开场停在哪一句：先找我自己留过话的，再找划过线的，再找心跳抬得最高的，最后是停得最久的。
 * 太长的排进圆里就小了，太短的撑不住，四到二十四个字最合适。离结尾太近的先不要，落下来没几句就读完了。
 * 只是挑一个落脚的地方，不说明什么。
 */
function landing({ sents, bpm, t0, t1 }) {
  const late = t0 + (t1 - t0) * 0.85, fits = (s) => !s.title && s.t1 <= late && s.text.length >= 4 && s.text.length <= 24;
  const best = (list, f) => list.reduce((b, s) => { const v = f(s); return v !== null && (b === null || v > b.v) ? { s, v } : b; }, null)?.s;
  const pool = sents.some(fits) ? sents.filter(fits) : sents, dwell = (s) => s.t1 - s.t0;
  const has = (type) => pool.filter((s) => s.marks.some((m) => m.type === type));
  return best(has('note'), dwell) ?? best(has('highlight'), dwell) ?? best(pool, (s) => bpm((s.t0 + s.t1) / 2)) ?? best(pool, dwell) ?? sents[0] ?? null;
}
