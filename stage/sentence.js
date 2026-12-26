// 圆里那一句怎么排。“滴”和“环”都用它，所以从一个换到另一个，这句话一动不动。
export const SERIF = '"Songti SC","Noto Serif CJK SC","Source Han Serif SC",serif';
const HANG = /[，。、：；！？…,.:;!?”’》）」』]+$/, NO_HEAD = /^[，。、：；！？…,.:;!?”’》）」』]/, OPEN = /^[“‘《（「『]/;
const ruler = document.createElement('canvas').getContext('2d');
const words = globalThis.Intl?.Segmenter ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
/** 拆不开的一小截一小截：词不从中间断，标点跟着前一个词，开头的引号跟着后一个词 */
function chunks(text) {
  const out = []; let open = '';
  for (const p of words ? [...words.segment(text)].map((x) => x.segment) : text) {
    if (OPEN.test(p)) { open += p; continue; }
    if (out.length && !open && NO_HEAD.test(p)) out[out.length - 1] += p; else { out.push(open + p); open = ''; }
  }
  if (open) out.push(open);
  return out;
}

/** 返回 { fs, lh, lines: [{ text, x, y }], glyphs: [{ ch, x, y }] }，原点是圆心，x、y 是每个字的中心。weight 给 canvas 的 font 用。 */
export function fitSentence(text, r) {
  const weightOf = (fs) => fs > 60 ? 700 : 600;
  const at = (fs) => { ruler.font = `${weightOf(fs)} ${fs}px ${SERIF}`; return (s) => ruler.measureText(s).width; };
  const parts = chunks(text.trim());
  const phrases = text.trim().match(/[^，。、：；！？…]+[，。、：；！？…”’》）」』]*|[，。、：；！？…”’》）」』]+/g) ?? [text];
  const lay = (fs, force) => {
    const wide = at(fs), core = (s) => wide(s.trim().replace(HANG, '')), lh = fs * 1.42, most = r * 1.62;
    let lines = [];
    if (text.length <= 16 && phrases.length > 1 && phrases.every((p) => core(p) <= most)) lines = [...phrases];
    else {
      let line = '';
      for (const p of parts) if (!line || core(line + p) <= most) line += p; else { lines.push(line); line = p; }
      if (line) lines.push(line);
      if (!force && lines.length > 1 && [...lines.at(-1).replace(HANG, '')].length < 2) return null;
    }
    const h = lines.length * lh;
    const ok = lines.every((l, i) => { const y = Math.max(Math.abs(i * lh - h / 2), Math.abs((i + 1) * lh - h / 2)) - lh * 0.18, w = core(l) / 2; return y < r * 0.64 && w * w < r * r * 0.86 - y * y; });
    return ok || force ? { fs, lh, lines: lines.map((l) => l.trim()) } : null;
  };
  let L = null;
  for (let fs = Math.round(r * 0.36); fs >= 13 && !L; fs -= fs > 30 ? 2 : 1) L = lay(fs);
  L ??= lay(13, true);
  if (L.lines.length * L.lh > r * 1.5) { const n = Math.max(1, Math.floor(r * 1.5 / L.lh)); L.lines = L.lines.slice(0, n); L.lines[n - 1] = `${L.lines[n - 1].slice(0, -1)}…`; L.cut = true; }   // 真的太长：放得下多少放多少，后面用省略号，不挤成一团
  const wide = at(L.fs), glyphs = [], top = -L.lines.length * L.lh / 2 - r * 0.035;
  const lines = L.lines.map((l, i) => {
    const open = OPEN.test(l) ? wide(l[0]) : 0, body = wide(l.replace(HANG, '')), x0 = -open - (body - open) / 2, y = top + (i + 0.5) * L.lh;   // 行首行尾的标点悬在外面，字才是正的
    let x = x0;
    for (const ch of l) { const w = wide(ch); if (ch.trim()) glyphs.push({ ch, x: x + w / 2, y }); x += w; }
    return { text: l, x: x0, y };
  });
  return { fs: L.fs, lh: L.lh, lines, glyphs, weight: weightOf(L.fs), cut: !!L.cut };
}
