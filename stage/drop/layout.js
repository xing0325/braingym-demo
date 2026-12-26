// 把读过的句子排成一整面不分页的字：一行一行，行行排满。中文一格一个字，英文整词换行。
import { SERIF } from '../sentence.js';

// 认字：一个英文词带上它的标点；一段空白；别的一个字一格
const PIECE = /[“‘(]*[\x21-\x7e\u00a1-\u024f]+[”’)…—\x21-\x7e]*|\s+|./gsu;
const LATIN = /[\x21-\x7e\u00a1-\u024f]/, CLOSE = /^[，。、：；！？…”’》）」』]$/, OPEN = /^[“‘《（「『]$/;
const ruler = document.createElement('canvas').getContext('2d');

/** 一样的句子排出来一样，来新数据时前面那些不用重排 */
const keyOf = (s) => `${s.text}|${s.title}|${s.para}|${s.tension}|${s.marks.map((m) => `${m.type}${m.c0}-${m.c1}`)}`;

export function layout({ fs, width, cell }) {
  const items = [], rows = [], starts = [], lens = [], keys = [];   // 第 i 句从 items 的第 starts[i] 个开始，有 lens[i] 个字
  const widths = new Map(), font = (bold) => `${bold ? 700 : 400} ${fs}px ${SERIF}`;
  const wide = (text, bold) => { const k = bold + text; if (!widths.has(k)) { ruler.font = font(bold); widths.set(k, ruler.measureText(text).width); } return widths.get(k); };

  /** 一句话 → 一个个字。raw 是设备给的原文，划线是按原文的位置记的；text 里可能多补了空格，两边一起走才对得上 */
  function add(s, i, raw) {
    const before = items.at(-1), gap = (w, text, k) => items.push({ text, w, s: i, k, n: 0, line: 0, tension: s.tension ?? 0 });
    if (before && (s.para || s.title)) gap(cell * (s.title ? 2 : 1), '', 0);
    else if (before && LATIN.test(before.text.at(-1) ?? '') && LATIN.test(s.text[0])) gap(wide(' ', false), ' ', 0);
    starts[i] = items.length; lens[i] = Math.max(1, s.text.length);
    let k = 0, c = s.c0;
    for (const text of s.text.match(PIECE) ?? []) {
      const from = c; for (const ch of text) if (raw.startsWith(ch, c)) c += ch.length;
      const hit = (type) => s.marks.some((m) => m.type === type && m.c0 < Math.max(c, from + 1) && m.c1 > from);
      const space = !text.trim(), grid = !space && !LATIN.test(text);
      items.push({ text: space ? ' ' : text, w: grid ? cell : wide(space ? ' ' : text, s.title), s: i, k, n: text.length, line: hit('highlight') ? 1 : hit('lookup') ? 2 : 0, tension: s.tension ?? 0, bold: s.title });
      k += text.length;
    }
    if (s.title) gap(cell, '', s.text.length);
  }

  /** 从第 a 个字起能排下多少，返回下一行的头 */
  function breakAt(a) {
    let b = a, x = 0;
    while (b < items.length && (b === a || x + items[b].w <= width + 0.01 || items[b].text === ' ')) x += items[b++].w;
    if (b >= items.length) return b;
    let cut = b;   // 行首不留收尾的标点，行尾不留开头的引号：带着旁边那个字一起换行
    while (cut > a + 1 && cut > b - 4 && (CLOSE.test(items[cut].text) || OPEN.test(items[cut - 1].text))) cut--;
    return CLOSE.test(items[cut].text) || OPEN.test(items[cut - 1].text) ? b : cut;
  }
  function row(a, b) {
    const xs = new Float32Array(b - a + 1), last = b >= items.length;
    let used = 0, spaces = 0, end = b; while (end > a && items[end - 1].text === ' ') end--;
    for (let i = a; i < end; i++) { used += items[i].w; if (items[i].text === ' ') spaces++; }
    const slack = width - used, bySpace = spaces * 4 > end - a, joints = bySpace ? spaces : end - a - 1;   // 英文把空出来的摊在词和词之间，中文摊在每两个字之间
    const each = last || joints < 1 || slack > width * 0.3 ? 0 : slack / joints;
    let x = 0;
    for (let i = a; i < b; i++) { xs[i - a] = Math.min(x, width); if (i < end) x += items[i].w + (!bySpace || items[i].text === ' ' ? each : 0); }
    xs[b - a] = Math.min(x, width);
    return { a, b, xs };
  }

  const lastRow = (i) => { let lo = 0, hi = rows.length; while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m].a <= i) lo = m + 1; else hi = m; } return Math.max(0, lo - 1); };
  return {
    fs, width, cell, items, rows, font,
    /** 读进来。前面没变的行原样留着（还是同一个对象），返回从第几个字起是新的 */
    read(sents, visits) {
      const next = sents.map(keyOf); let same = 0; while (same < keys.length && same < next.length && keys[same] === next[same]) same++;
      if (same === keys.length && same === next.length) return items.length;
      let from = same < starts.length ? starts[same] : items.length;
      while (from > 0 && items[from - 1].s === same) from--;   // 段前空的那一格也算新句子的
      items.length = from; starts.length = lens.length = keys.length = same;
      for (let i = same; i < sents.length; i++) add(sents[i], i, visits[sents[i].visit].text);
      keys.push(...next.slice(same));
      while (rows.length && rows.at(-1).b + 4 >= from) rows.pop();   // 行尾的标点会牵动上一行，多退几个字
      for (let a = rows.at(-1)?.b ?? 0; a < items.length;) { const b = breakAt(a); rows.push(row(a, b)); a = b; }
      return from;
    },
    /** 第 i 句读到 k（0–1）的地方：整数部分是第几行，小数部分是这一行走了多远 */
    place(i, k) {
      if (!items.length) return 0;
      const c = Math.min(k, 0.9999) * lens[i]; let n = starts[i];
      while (n + 1 < items.length && items[n + 1].s === i && items[n + 1].k <= c) n++;
      const r = lastRow(n), { a, xs } = rows[r], x = xs[n - a] + (xs[n - a + 1] - xs[n - a]) * Math.min(1, (c - items[n].k) / Math.max(1, items[n].n));
      return r + Math.min(x / width, 0.9999);
    },
    /** 反过来：第 r 行、横着 x 的地方是哪一句的哪儿。blank 是说那儿没有字 */
    find(r, x) {
      const R = rows[r]; if (!R) return null;
      let n = R.a; while (n < R.b - 1 && R.xs[n + 1 - R.a] <= x) n++;
      const it = items[n], into = Math.min(1, Math.max(0, (x - R.xs[n - R.a]) / Math.max(1, it.w)));
      return { i: it.s, k: Math.min(1, (it.k + it.n * into) / lens[it.s]), blank: !it.text.trim() || x < -cell / 2 || x > R.xs[R.b - R.a] + cell / 2 };
    },
  };
}
