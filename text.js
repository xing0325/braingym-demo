// 把一页页的字排回书的样子：左边那一页照着设备排，下面那篇连成段落。
import { el, clock, lasted, FLAG } from './dom.js';

const ruler = document.createElement('canvas').getContext('2d');
ruler.font = `100px ${getComputedStyle(document.documentElement).getPropertyValue('--serif')}`;
const wide = (s) => ruler.measureText(s.trim()).width / 100;   // 这一行有几个字宽
/** 下一行开头那个拆不开的词有多宽。中文是一个字带上它后面的标点。 */
const head = (l) => wide(l.t.trim().match(/^[“‘「『（《]*(?:[\x21-\x7e]+|.)[，。、；：！？…”’」』）》]*/u)?.[0] ?? '');
const STOPPED = /[。！？…”’」』）.!?]$/;

/** 同一页翻回来看过几次，字是一样的，就当同一张纸。纸上的划线、批注、哪几句，都归到纸上。 */
export function toSheets(S) {
  const sheets = new Map();
  S.visits.forEach((v, i) => {
    v.sentences = S.sentences.filter((s) => s.visit === i);
    if (!sheets.has(v.text)) sheets.set(v.text, { n: sheets.size, text: v.text, page: v.page, visits: [], marks: [] });
    v.sheet = sheets.get(v.text);
    v.sheet.visits.push(v);
    v.sheet.marks.push(...v.marks.filter((m) => m.type !== 'unhighlight' && !m.removed));
  });
  const list = [...sheets.values()];
  for (const p of list) p.sentences = p.visits.reduce((a, b) => (b.active_ms > a.active_ms ? b : a)).sentences;   // 看得最久的那次说了算
  setLines(list);
  return list;
}

/**
 * 哪一行是段落开头、哪一行是章名。一页里面的，服务器按每行的位置认好了（paraStart）。
 * 只有一页的头一行，服务器不知道它是不是接着上一页的，这里看长短来猜：
 * 上一页最后一行明明还放得下下一个词却换了行，就是一段完了；段首空两格，所以能排的字少两个。
 */
function setLines(sheets) {
  const all = sheets.flatMap((p) => {
    const { lineStart, paraStart } = p.visits[0], heads = new Set(paraStart);
    return (p.lines = lineStart.map((a, i) => { const b = lineStart[i + 1] ?? p.text.length, t = p.text.slice(a, b); return { p, i, a: a + t.search(/\S|$/), b, t: t.trimEnd(), w: wide(t), spaced: /^\s/.test(t), start: i > 0 && heads.has(a) }; }));
  });
  const full = Math.max(...all.map((l) => l.w));
  const room = (l, next, cap) => l.w + head(next) + 0.6 <= cap;
  let ended = true;   // 上一页是不是正好停在一段的末尾
  all.forEach((l, k) => {
    const next = all[k + 1], after = all[k + 2];
    if (!l.i) l.start = l.spaced || (ended && l.w < full - 1.5);
    if (next?.i) l.end = next.start;
    else if (next?.p.page !== l.p.page + 1) { l.end = l.w < full - 1.2; ended = true; }   // 后面没有了，或者跳到了别处
    // 正好排满的一行也可能是段尾：下一行还有空、话又没说完，那它只能是空了两格的新段；一句对白接着另一句对白，也是新段
    else l.end = ended = !/[“‘「『（《，、]$/.test(l.t) && !/^[”’」』）》，。、；：！？…]/.test(next.t)
      && (room(l, next, full - (l.start ? 2 : 0)) || (STOPPED.test(l.t) && !STOPPED.test(next.t) && !!after && room(next, after, full)) || (/[”」]$/.test(l.t) && /^[“「]/.test(next.t)));
    l.title = l.i === 0 && l.start && l.end && !/[。！？…”’」』）.!?，、：；,:;]$/.test(l.t);
  });
}

/** 设备给的英文行尾没有空格，接起来时补上 */
const spaceBefore = (l, k) => k > 0 && /[\x21-\x2c\x2e-\x7e”’][\x21-\x7e]|[\x21-\x2c\x2e-\x7e][“‘]/.test(l.p.lines[k - 1].t.slice(-1) + l.t[0]);
export function wordsOf(p, a, b) {
  let out = '', from = a;
  p.lines.forEach((l, k) => { if (l.a >= a && l.a < b && spaceBefore(l, k)) { out += `${p.text.slice(from, l.a)} `; from = l.a; } });
  return out + p.text.slice(from, b);
}

const key = (p, c) => `${p.n}:${c}`;
/** 一段字按句子、划线、查词切开。墨线是我划的，虚线是我查的。 */
function pieces(p, a, b) {
  const cuts = new Set([a, b]);
  for (const r of [...p.sentences, ...p.marks]) for (const c of [r.c0, r.c1]) if (c > a && c < b) cuts.add(c);
  const at = [...cuts].sort((x, y) => x - y);
  return at.slice(1).flatMap((c1, i) => {
    const c0 = at[i], s = p.sentences.find((s) => s.c0 <= c0 && s.c1 >= c1), on = (type) => p.marks.some((m) => m.type === type && m.c0 <= c0 && m.c1 >= c1);
    if (!s) return [];   // 句子之间的空白
    const n = el('span', { textContent: wordsOf(p, c0, c1), className: ['s', on('highlight') && 'marked', on('lookup') && 'looked'].filter(Boolean).join(' ') });
    n.dataset.s = key(p, s.c0);
    return [{ n, s }];
  });
}

/** 照着设备上的换行来排，一行一个 p */
export const pageLines = (p) => p.lines.map((l) => el('p', { className: [l.title ? 'title' : l.start && 'start', !l.end && 'full'].filter(Boolean).join(' ') }, ...(l.a < l.b ? pieces(p, l.a, l.b) : []).map((x) => x.n)));
/** 整次阅读里最宽的一行、最多的行数。左边那张纸按这个定字号，翻页时大小不变。 */
export const paperSize = (sheets) => ({ cols: Math.max(...sheets.flatMap((p) => p.lines.map((l) => l.w + (l.start && !l.title ? 2 : 0)))), rows: Math.max(...sheets.map((p) => p.lines.length)) });

export function pageNotes(p) {
  const words = [...new Set(p.marks.filter((m) => m.type === 'lookup').map((m) => m.word))];
  return [
    ...p.marks.filter((m) => m.type === 'note').map((m) => el('li', {}, el('b', { textContent: '批' }), el('span', { className: 'hand', textContent: m.note }))),
    ...(words.length ? [el('li', {}, el('b', { textContent: '查' }), el('span', { textContent: words.join('、') }))] : []),
  ];
}

/** 从头看一遍：左边是几点，中间是正文，右边是我留下的和我停下的地方 */
export function wholeText(S, sheets) {
  const paras = [];
  for (const p of sheets) for (const l of p.lines) {
    if (l.start || !paras.length) paras.push({ title: l.title, runs: [] });
    const runs = paras[paras.length - 1].runs, last = runs[runs.length - 1];
    if (last?.p === p) last.b = l.b; else runs.push({ p, a: l.a, b: l.b });
  }
  const side = sheets.flatMap((p) => [
    ...p.marks.filter((m) => m.type === 'note' || m.type === 'lookup').map((m) => ({ p, c: m.c0 ?? 0, name: m.type === 'note' ? '批' : '查', text: m.note ?? m.word, hand: m.type === 'note' })),
    ...(p.visits.some((v) => v.flags.length) ? [{ p, c: p.lines[0]?.a ?? 0, name: '页', text: [...new Set(p.visits.flatMap((v) => v.flags))].map((f) => FLAG[f]).join('，') }] : []),
  ]);
  for (const [a, b] of S.breaks) {
    const v = S.visits.findLast((v) => v.t0 <= a), s = v?.sentences.findLast((s) => s.t0 <= a);
    if (s) side.push({ p: v.sheet, c: s.c0, name: '合', text: `合上了 ${lasted(b - a)}` });
  }
  let shown = '';
  return paras.flatMap(({ title, runs }) => {
    const body = runs.flatMap((r) => pieces(r.p, r.a, r.b)).filter((x) => x.s.read);
    if (!body.length) return [];
    const at = clock(body[0].s.t0, false), fresh = at !== shown; shown = at;
    const here = side.filter((x) => runs.some((r) => r.p === x.p && x.c >= r.a && x.c < r.b));
    return [el('div', { className: title ? 'para title' : 'para' }, el('time', { textContent: fresh ? at : '' }), el('p', {}, ...body.map((x) => x.n)),
      here.length ? el('ul', {}, ...here.map((x) => el('li', {}, el('b', { textContent: x.name }), el('span', { className: x.hand ? 'hand' : '', textContent: x.text })))) : null)];
  });
}
