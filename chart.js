// 时间轴。上面是墨（读到哪），下面是朱（身体在干嘛）。高度由页面定，行数多少都刚好排满，所以来了新数据页面不会跳。
import { svg, clock, FLAG } from './dom.js';
import { roomFor, segments } from './track.js';
import { calm } from './stage/motion.js';

const HEAD = 21, GAP = 13, PAGES = 24, MARKS = 18, AXIS = 20, L = 26, R = 6;
const STEPS = [15e3, 30e3, 60e3, 120e3, 300e3, 600e3, 1800e3, 3600e3];
const BODY = [['hr', 4, 0], ['eda', 1, 2], ['hrv', 1, 0]];   // 哪条、占几份高、几位小数

const smooth = (pts, w) => pts.map((p) => { const a = pts.filter((q) => Math.abs(q.t - p.t) <= w); return { t: p.t, v: a.reduce((s, q) => s + q.v, 0) / a.length }; });

/** 画出来的那条线在 t 这一刻有多高。线断着的地方是 null */
function onCurve(segs, t) {
  for (const seg of segs) {
    if (t < seg[0].t || t > seg.at(-1).t) continue;
    const i = Math.max(1, seg.findIndex((p) => p.t >= t)), a = seg[i - 1], b = seg[i] ?? a;
    return b.t > a.t ? a.v + (b.v - a.v) * (t - a.t) / (b.t - a.t) : a.v;
  }
  return null;
}

/** drawn：这张图已经让人看见过了。没有的话先空着，等露出来了再由一支笔画过去（见 motion.js） */
export function drawChart(root, S, now, drawn) {
  const W = root.clientWidth, H = root.clientHeight, t0 = S.t0, seen = S.live ? now : S.t1;
  const t1 = t0 + (S.live ? roomFor(now - t0) : Math.max(S.t1 - t0, 60e3));
  const x = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R), inv = (px) => Math.min(seen, Math.max(t0, t0 + ((px - L) / (W - L - R)) * (t1 - t0)));
  root.replaceChildren(); root.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const put = (tag, attrs, text) => root.appendChild(svg(tag, attrs, text));
  const band = put('rect', { class: 'band', y: HEAD, height: H - HEAD - AXIS });
  const pen = svg('rect', { x: 0, y: 0, width: drawn ? W : 0, height: H }), clip = put('clipPath', { id: 'pen' }); clip.append(pen);
  const rules = put('g'), ink = put('g', { 'clip-path': 'url(#pen)' });   // 格子垫在底下，数据由笔来画
  const rule = (attrs) => rules.append(svg('line', { x1: L, x2: W - R, class: 'rule', ...attrs })), mark = (tag, attrs, text) => ink.appendChild(svg(tag, attrs, text));

  const scaled = S.sentences.filter((s) => s.tension !== null && s.read);
  const body = BODY.map(([metric, share, digits]) => { const tr = S.tracks.find((t) => t.metric === metric); return { metric, share, digits, tr, pts: (tr?.points ?? []).filter((p) => p.t >= t0 && p.t <= seen) }; })
    .filter((b) => b.metric === 'hr' || b.pts.length > 1);
  if (!body[0].pts.length) body[0].share = 1.5;
  const shares = body.reduce((n, b) => n + b.share, 1 + !!scaled.length), count = body.length + 2 + !!scaled.length;
  const unit = (H - AXIS - MARKS - PAGES - count * HEAD - (count - 1) * GAP) / shares;

  let y = 0; const rows = [];
  const row = (name, h, { fake, source = '', idle = '', read }) => {
    if (fake) { put('rect', { class: 'jia-box', x: 0.75, y: y + 0.75, width: 14.5, height: 14.5, rx: 2.5 }); put('text', { class: 'jia-word', x: 8, y: y + 12, 'text-anchor': 'middle' }, '假'); }
    const label = put('text', { x: fake ? 22 : 0, y: y + 12.5, class: 'name' }, name);
    if (source) label.append(svg('tspan', { dx: 8, class: 'source' }, source));
    const r = { top: y + HEAD, h, idle, read, label, val: put('text', { x: W - R, y: y + 12.5, 'text-anchor': 'end' }) };
    rows.push(r); y += HEAD + h + GAP; return r;
  };
  const visitAt = (t) => S.visits.findLast((v) => t >= v.t0);

  // 一、页
  const pages = row('页', PAGES, { fake: S.simulated, read: (t) => { const v = visitAt(t); return v ? [`第 ${v.page} 页`, ...v.flags.map((f) => FLAG[f])].join('，') : ''; } });
  let open = null;
  for (const v of S.visits) {
    const a = x(v.t0), w = Math.max(1, x(v.t1) - a - 1.5);
    const box = mark('rect', { x: a, y: pages.top, width: w, height: PAGES, class: v.flags.length ? 'leaf odd' : 'leaf' });
    if (v.open && S.live) open = { box, a };
    if (w > 18 && !S.breaks.some(([b]) => x(b) > a && x(b) < a + 18)) mark('text', { x: a + 5, y: pages.top + 16, class: 'ink' }, w > 72 && v.flags.length ? `${v.page} ${FLAG[v.flags[0]]}` : v.page);
  }
  let free = -Infinity;
  for (const m of S.visits.flatMap((v) => v.marks.filter((m) => !m.removed))) {
    const name = { highlight: '划', note: '批', lookup: '查' }[m.type];
    if (!name || (m.type === 'highlight' && S.visits.some((v) => v.marks.some((n) => n.type === 'note' && n.text === m.text)))) continue;   // 写了批注的那句，只标“批”
    const px = x(m.t); mark('line', { x1: px, x2: px, y1: pages.top + PAGES, y2: pages.top + PAGES + 5, class: 'tie' });
    if (px > free) { mark('text', { x: px, y: pages.top + PAGES + 17, 'text-anchor': 'middle', class: 'ink' }, name); free = px + 14; }
  }
  y += MARKS;

  // 二、情节张力
  if (scaled.length) {
    const r = row('情节张力', unit, { source: '书的刻度', read: (t) => scaled.find((s) => t >= s.t0 && t < s.t1)?.tension.toFixed(2) ?? '' }), base = r.top + r.h;
    let d = '', last = null;
    for (const s of scaled) {
      const a = x(s.t0).toFixed(1), top = (base - Math.max(1, s.tension * r.h)).toFixed(1);
      if (last === null || s.t0 - last > 1000) d += `${last === null ? '' : `V${base}Z`}M${a} ${base}V${top}`; else d += `H${a}V${top}`;
      last = Math.min(s.t1, seen); d += `H${x(last).toFixed(1)}`;
    }
    mark('path', { d: `${d}V${base}Z`, class: 'tension' });
  }

  // 三、身体
  let spot = null;   // 心率线上那个点：指着哪一刻，它就在哪一刻
  for (const { metric, share, digits, tr, pts } of body) {
    const meta = S.metrics[metric], vs = pts.map((p) => p.v), min = Math.min(...vs), max = Math.max(...vs);
    const near = (t) => { let b = null; for (const p of pts) if (Math.abs(p.t - t) <= 12e3 && (!b || Math.abs(p.t - t) < Math.abs(b.t - t))) b = p; return b ? b.v.toFixed(digits) : ''; };
    const r = row(`${meta.label}（${meta.unit}）`, share * unit, { fake: pts.length && tr.simulated, read: near, idle: pts.length ? `${min.toFixed(digits)}–${max.toFixed(digits)}` : '',
      source: pts.length ? `${tr.label}${metric === 'hr' ? '' : '，Fitbit Air 没有这条'}` : '' });
    const mid = r.top + r.h / 2;
    if (!pts.length) { put('line', { x1: L, x2: W - R, y1: mid, y2: mid, class: 'missing' }); r.empty = svg('text', { x: (L + W - R) / 2, y: mid - 8, 'text-anchor': 'middle' }, '还没有心率'); continue; }
    const extra = Math.max((max - min || 1) * 0.08, metric === 'hr' ? (10 - (max - min)) / 2 : 0), lo = min - extra, hi = max + extra;   // 心率至少给 10 次的范围，一两次的抖动不画成大起大落
    const Y = (v) => r.top + r.h - ((v - lo) / (hi - lo)) * r.h;
    const path = (seg, cls) => mark('path', { class: cls, d: seg.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${Y(p.v).toFixed(1)}`).join('') });
    if (metric === 'hr') {
      const step = [5, 10, 20, 50].find((s) => (r.h * s) / (hi - lo) > 26) ?? 100;
      for (let g = Math.ceil(lo / step) * step; g < hi; g += step) { rule({ y1: Y(g), y2: Y(g) }); put('text', { x: L - 6, y: Y(g) + 4, 'text-anchor': 'end', class: 'tick' }, g); }
    }
    const curve = [];
    for (const seg of segments(pts)) {
      if (metric !== 'hr') path(seg, 'body thin');
      else if (seg.length > 7) { const s = smooth(seg, 12e3); path(seg, 'body raw'); path(s, 'body'); curve.push(s); }
      else { path(seg, 'body thin'); if (metric === 'hr') curve.push(seg); for (const p of seg) mark('circle', { cx: x(p.t), cy: Y(p.v), r: 2.2, class: 'bead' }); }   // 就几个点，不硬画成曲线
    }
    if (metric !== 'hr') continue;
    const tip = curve.at(-1).at(-1);
    if (S.live && now - tip.t >= 60e3 && x(now) - x(tip.t) > 90) put('text', { x: (x(now) + x(tip.t)) / 2, y: mid, 'text-anchor': 'middle' }, '等手环同步');
    // 手环的数总是晚几秒到，正在读的时候，点就停在最后那个数上
    spot = (t) => { const late = S.live && t > tip.t && t - tip.t < 60e3, v = late ? tip.v : onCurve(curve, t); return v === null ? null : [x(late ? tip.t : t), Y(v)]; };
  }

  // 四、节奏稳不稳
  const flow = row('节奏稳', unit, { fake: S.simulated, source: '只看翻页，不等于沉浸', read: (t) => String(visitAt(t)?.flow ?? '') }), floor = flow.top + flow.h;
  rule({ y1: floor + 0.5, y2: floor + 0.5 });
  for (const v of S.visits) if (v.flow !== null) {
    const h = (v.flow / 100) * flow.h, w = Math.max(1, x(v.t1) - x(v.t0) - 1.5);
    mark('rect', { x: x(v.t0), y: floor - h, width: w, height: h, class: 'leaf' }); mark('rect', { x: x(v.t0), y: floor - h - 1, width: w, height: 2, class: 'flow' });
  }

  // 合上设备的时间
  for (const [a, b] of S.breaks) {
    const w = Math.max(2, x(b) - x(a)); for (const r of rows) put('rect', { x: x(a), y: r.top - 1, width: w, height: r.h + 1, class: 'away' });
    if (w > 26) put('text', { x: x(a) + w / 2, y: pages.top + 16, 'text-anchor': 'middle' }, '合上');
  }

  // 时间刻度、现在、指针
  const foot = H - 5, tooClose = (t) => S.live && Math.abs(x(t) - x(now)) < 46, step = STEPS.find((s) => ((W - L - R) * s) / (t1 - t0) > (s < 60e3 ? 74 : 50)) ?? 7200e3;
  for (let t = Math.ceil(t0 / step) * step; t < t1; t += step) if (x(t) > L + 20 && x(t) < W - 28 && !tooClose(t)) put('text', { x: x(t), y: foot, 'text-anchor': 'middle', class: 'tick' }, clock(t, step < 60e3));
  const bar = (cls) => { const n = put('g', { class: cls }); n.append(svg('line', { y1: pages.top - 4, y2: H - AXIS })); return n; };
  const nowBar = S.live ? bar('now') : null; nowBar?.append(svg('text', { y: foot, 'text-anchor': 'middle' }, '现在'));
  const hair = bar('hair'); hair.append(svg('path', { d: `M-4.5 ${pages.top - 7}h9l-4.5 6z` }));
  const ring = put('circle', { class: 'ring', r: 3 }), dot = put('circle', { class: 'bead', r: 3.4 }); let at = null;
  for (const r of rows) root.append(...[r.label, r.empty, r.val].filter(Boolean));   // 字压在线上面
  const to = (g, t) => g.setAttribute('transform', `translate(${x(t).toFixed(1)} 0)`);

  return {
    inv, pen, width: W,
    full: (t) => S.live && t >= t1,
    /** 正在读：现在这条线和手上这一页一起往右长 */
    tick(t) { if (!nowBar) return; to(nowBar, t); open?.box.setAttribute('width', Math.max(1, x(t) - open.a - 1.5)); },
    /** 指到某一刻。t = null：没指着。s = 那一刻读的那句 */
    point(t, s, { following, pinned }) {
      for (const r of rows) { r.val.textContent = t === null ? r.idle : r.read(t); r.val.setAttribute('class', t === null ? 'source' : 'val'); }
      hair.style.display = t === null || following ? 'none' : ''; hair.classList.toggle('pinned', pinned);
      if (t !== null) to(hair, t);
      at = t === null ? null : spot?.(t) ?? null;
      for (const c of [ring, dot]) { c.style.display = at ? '' : 'none'; if (at) { c.setAttribute('cx', at[0].toFixed(1)); c.setAttribute('cy', at[1].toFixed(1)); } }
      band.style.display = s ? '' : 'none';
      if (s) { const a = x(Math.max(s.t0, t0)), b = x(Math.min(s.t1, seen)); band.setAttribute('x', a); band.setAttribute('width', Math.max(1, b - a)); }
    },
    /** 心跳了一下：点上荡开一圈 */
    beat(k) { if (at && !calm()) ring.animate([{ r: '3px', opacity: 0.55 }, { r: `${3 + 9 * k}px`, opacity: 0 }], { duration: 620, easing: 'cubic-bezier(.1,.6,.3,1)' }); },
  };
}
