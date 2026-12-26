// 舞台底下那条线：整次阅读的心率，也是拖时间的把手。上面是朱，下面一道是墨：页的边界、我划过线的地方、合上设备的时间。
import { svg, clock } from '../dom.js';
import { roomFor, segments } from '../track.js';
import { thump } from './heart.js';

const TOP = 10, PAGES = 26;   // 曲线离顶上多远；底下那道墨线下面，给页码留多高

export function drawAxis(root, R, now) {
  const W = root.clientWidth, H = root.clientHeight, small = W < 620, L = small ? 26 : 34, RIGHT = small ? 4 : 8, base = H - PAGES;
  const end = R.live ? R.t0 + roomFor(now - R.t0) : R.t1;   // 正在读：右边留着给还没读到的
  const x = (t) => L + (t - R.t0) / (end - R.t0) * (W - L - RIGHT);
  const [low, high] = R.span ?? [0, 1], y = (v) => base - 8 - (v - low) / (high - low) * (base - 8 - TOP);
  root.replaceChildren(); root.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const put = (tag, attrs, text) => root.appendChild(svg(tag, attrs, text));

  // 过去的浓，还没到的淡：同一条线画两遍，浓的那遍只露出左边
  const past = svg('rect', { x: 0, y: 0, width: 0, height: H }), clip = put('clipPath', { id: 'past' });
  clip.append(past);
  const d = segments(R.hr.filter((p) => p.t >= R.t0 && p.t <= R.t1)).map((seg) => seg.length > 1 ? seg.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join('') : `M${x(seg[0].t).toFixed(1)} ${y(seg[0].v).toFixed(1)}h.1`).join('');
  if (d) {
    put('path', { class: 'body rest', d }); put('path', { class: 'body', d, 'clip-path': 'url(#past)' });
    for (const v of new Set([R.hi, R.lo])) put('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, Math.round(v));
  }

  const shore = pages(put, R, x, base, W);
  const ghost = put('g', { class: 'ghost' }), when = svg('text', { y: TOP - 1 }); ghost.append(svg('line', { y1: TOP + 6, y2: base + 5 }), when);
  const hair = put('line', { class: 'hair', y1: TOP - 6, y2: base + 5 }), dot = put('circle', { class: 'dot', r: 3.6 });
  const inv = (px) => R.t0 + (Math.min(W - RIGHT, Math.max(L, px)) - L) / (W - L - RIGHT) * (end - R.t0);

  return {
    inv,
    full: (t) => R.live && t >= end,
    /** heartAt：看哪一刻的心率（见 moment.js）。since：上一下心跳过去了多少秒 */
    at(t, heartAt, since) {
      const k = x(t).toFixed(1), bpm = R.bpm(heartAt);
      shore?.(Date.now());
      past.setAttribute('width', k); hair.setAttribute('x1', k); hair.setAttribute('x2', k);
      dot.setAttribute('cx', bpm === null ? k : x(heartAt).toFixed(1)); dot.setAttribute('cy', (bpm === null ? base : y(bpm)).toFixed(1));
      dot.classList.toggle('ink', bpm === null);   // 没有心率的时候是墨点，搁在页上
      dot.setAttribute('r', (3.6 + (bpm === null ? 0 : 2.6 * thump(since))).toFixed(2));
    },
    /** 指着但没按下：先告诉我这儿是几点 */
    peek(px) {
      ghost.classList.toggle('on', px !== null);
      if (px === null) return;
      const t = inv(px), k = Math.min(W - RIGHT, Math.max(L, px)), right = k > W - 70;
      ghost.setAttribute('transform', `translate(${k.toFixed(1)} 0)`);
      when.textContent = clock(t); when.setAttribute('x', right ? -6 : 6); when.setAttribute('text-anchor', right ? 'end' : 'start');
    },
  };
}

/** 正在读的，返回一个函数：把“现在”和这道线一起往右推 */
function pages(put, R, x, base, W) {
  const last = x(R.t1), ground = put('line', { class: 'edge', x1: x(R.t0), x2: last, y1: base, y2: base });
  const thick = (last - x(R.t0)) / R.visits.length > 4;   // 几百页挤在一起就不一页一竖了，只留有页码的
  let free = -Infinity;
  R.visits.forEach((v, i) => {
    const a = x(v.t0), b = x(v.t1), label = a >= free && b - a > 14 || a > free + 26;
    if (i && (thick || label)) put('line', { class: 'edge', x1: a, x2: a, y1: base, y2: base + 5 });
    if (!label || a > W - 24) return;
    const text = i ? String(v.page) : `第 ${v.page} 页`;
    put('text', { x: a + (i ? 4 : 0), y: base + 18 }, text); free = a + text.length * 7 + (i ? 22 : 26);
  });
  for (const s of R.sents) if (s.marks.some((m) => m.type === 'highlight' || m.type === 'note')) put('line', { class: 'marked', x1: x(s.t0), x2: Math.max(x(s.t0) + 2, x(s.t1)), y1: base, y2: base });
  for (const [a, b] of R.breaks) {
    const p = x(a), w = Math.max(2, x(b) - p);
    put('rect', { class: 'away', x: p, y: TOP, width: w, height: base - TOP + 6 });
    if (w > 28) put('text', { x: p + w / 2, y: base - 14, 'text-anchor': 'middle' }, '合上');
  }
  if (!R.live) return null;
  const now = put('text', { class: 'now', y: base + 4 }, '现在');
  return (t) => { const k = Math.min(W, x(t)); ground.setAttribute('x2', k); now.setAttribute('x', k + 7); };
}
