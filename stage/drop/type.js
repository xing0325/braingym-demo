// 两样要印的字：围着圆流的整本书，和圆里的那一句。
// 书可能有几十页长，一张纹理放不下，所以墙是一圈转着用的行：只留眼前上下几十行，走到哪儿补到哪儿。
import { FS } from './shaders.js';
import { SERIF, fitSentence } from '../sentence.js';

const SPARE = 8, INFO = 128;   // 看得见的上下各多备几行；每一行的张力和露出多少，横着记 128 格
const blurred = (fs) => [fs * 0.05, fs * 0.184];   // 字的两层晕，一窄一宽

export function press(G) {
  // 画布放在内存里：每一帧都要往显卡上搬，放在显卡里反而要等它
  const blur = G.program(FS.blur), brush = document.createElement('canvas'), ink = brush.getContext('2d', { willReadFrequently: true });

  const fits = new Map();   // 一句话要试好多种字号才定得下来，排过的记着
  const fit = (text, r) => { const k = `${r}|${text}`; if (fits.size > 300) fits.clear(); if (!fits.has(k)) fits.set(k, fitSentence(text, r)); return fits.get(k); };

  /** 把一行字画到 brush 上 */
  function typeRow(L, row, k, h) {
    ink.setTransform(1, 0, 0, 1, 0, 0); ink.fillStyle = '#000'; ink.fillRect(0, 0, brush.width, brush.height);
    if (!row) return;
    const { items } = L, y = h / 2; ink.scale(k, k); ink.fillStyle = ink.strokeStyle = '#fff'; ink.textBaseline = 'middle'; ink.lineWidth = 1.3;
    let bold = null;
    for (let i = row.a; i < row.b; i++) {
      const it = items[i], x = row.xs[i - row.a]; if (!it.text.trim()) continue;
      if (it.bold !== bold) { bold = it.bold; ink.font = L.font(bold); }
      const [side, at] = it.w !== L.cell || /[”’]/.test(it.text) ? ['left', 0] : /[“‘]/.test(it.text) ? ['right', 1] : ['center', 0.5];   // 中文一格一个字，字在格子中间；引号靠着它括住的字
      ink.textAlign = side; ink.fillText(it.text, x + it.w * at, y);
    }
    for (let i = row.a; i < row.b; i++) {   // 我划的线是实的，查过的词是虚的，跟着字走
      const { line } = items[i]; if (!line) continue;
      let j = i; while (j + 1 < row.b && items[j + 1].line === line) j++;
      ink.setLineDash(line === 2 ? [2, 3] : []); ink.beginPath(); ink.moveTo(row.xs[i - row.a] + 1, y + L.fs * 0.66); ink.lineTo(row.xs[j - row.a] + items[j].w - 1, y + L.fs * 0.66); ink.stroke(); i = j;
    }
  }

  /** L 是排好的字，far 是圆心到最远那条边有多少像素，dpr 是一个像素画多细 */
  function wall(L, lineHeight, far, dpr) {
    const reach = Math.ceil(far / lineHeight) + 1, n = 2 * (reach + SPARE), k = Math.min(dpr, G.maxTex / L.width, G.maxTex / (n * lineHeight));
    const px = Math.round(lineHeight * k), lh = px / k, w = Math.floor(L.width * k), again = G.gl.REPEAT;
    const tex = G.sheet(w, px * n, 'r8', { wrapY: again }), info = G.sheet(INFO, n, 'rg8', { wrapY: again, mips: false });
    const sw = Math.ceil(L.width), sp = Math.max(1, Math.round(lh)), soft = G.target(sw, sp * n, 'rg8', { wrapY: again }), half = G.target(sw, sp * n, 'rg8', { wrapY: again });
    const held = new Array(n).fill(undefined), fresh = new Map(), facts = new Uint8Array(INFO * 2);   // held：每一条上现在印的是哪一行。fresh：刚来的字，正在慢慢洇出来
    brush.width = w; brush.height = px;
    const slotOf = (v) => ((v % n) + n) % n;

    function writeInfo(slot, row, from = Infinity, shown = 1) {
      facts.fill(0);
      if (row) for (let i = row.a, x = 0; x < INFO; x++) {
        while (i < row.b - 1 && row.xs[i + 1 - row.a] <= (x + 0.5) / INFO * L.width) i++;
        facts[x * 2] = L.items[i].tension * 255; facts[x * 2 + 1] = i < from ? 255 : shown * 255;
      }
      info.put(facts, slot, 1);
    }
    function soften(slots) {
      const [narrow, broad] = blurred(L.fs), sigma = [narrow * sw / L.width, broad * sw / L.width], all = slots.length > n / 2;
      const bands = (list) => all ? [undefined] : [...new Set(list)].map((s) => [s * sp, sp]);
      for (const b of bands(slots)) blur(half, { uT: tex, uStep: [1 / sw, 0], uSigma: sigma, uFirst: 1 }, b);
      for (const b of bands(slots.flatMap((s) => [slotOf(s - 1), s, slotOf(s + 1)]))) blur(soft, { uT: half, uStep: [0, 1 / (sp * n)], uSigma: sigma, uFirst: 0 }, b);
    }

    return {
      tex, soft, info, n, lh, reach, w: L.width,
      /**
       * 眼睛在第 at 行（shift 是书的第 0 行摆在第几条）。缺的行从近到远补，一次最多 most 行。
       * toward：正飞着往上（-1）还是往下（1）。飞的时候只备前面的，已经在眼前的字也别当着面换。from：第几个字起是刚来的。返回还缺不缺。
       */
      fill(at, shift, most, { toward = 0, from = Infinity } = {}) {
        const here = Math.floor(at), done = []; let missing = false;
        for (let d = 0; d <= n / 2 && !missing; d++) for (const v of d ? [here + d, here - d] : [here]) {
          if (v - here >= n / 2 || (toward && (v - here) * toward < 0)) continue;
          const slot = slotOf(v), row = L.rows[v - shift] ?? null;
          if (held[slot] === row || (toward && held[slot] && d <= reach)) continue;
          if (done.length >= most) { missing = true; break; }
          typeRow(L, row, k, lh); tex.put(brush, slot * px, px); held[slot] = row; done.push(slot); fresh.delete(slot);
          if (row && row.b > from) fresh.set(slot, { row, from, s: 0 });
          writeInfo(slot, row, from, 0);
        }
        if (done.length) { tex.mip(); soften(done); }
        return missing;
      },
      /** 新来的字洇出来一点。还有没洇完的就返回 true */
      soak(dt) { for (const [slot, f] of fresh) { f.s = Math.min(1, f.s + dt / 0.9); writeInfo(slot, f.row, f.from, f.s); if (f.s === 1) fresh.delete(slot); } return fresh.size > 0; },
      free() { for (const t of [tex, info, soft, half]) t.free(); },
    };
  }

  /** 圆里的那一句。排法只听 fitSentence 的，四边对齐屏幕的像素，一个字也不会糊 */
  function sentence() {
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); let tex = null, soft = null;
    return {
      text: null, box: [0, 0, 1, 1], row: [0, 1], lines: 0,
      get ready() { return this.text !== null; }, get tex() { return tex.tex; }, get soft() { return soft; },
      set(text, { cx, cy, r }, dpr) {
        const F = fit(text, r), room = (k) => Math.ceil((2 * F.glyphs.reduce((m, g) => Math.max(m, Math.abs(g[k])), 0) + F.fs * 1.3 + 8) * dpr / 128) * 128;   // 只留够用的一块，凑成整数，换一句不用总是重开一张
        const pw = room('x'), ph = room('y'), left = Math.round(cx * dpr - pw / 2) / dpr, top = Math.round(cy * dpr - ph / 2) / dpr;
        if (tex?.w !== pw || tex?.h !== ph) { tex?.free(); soft?.free(); c.width = pw; c.height = ph; tex = G.sheet(pw, ph, 'r8', { mips: false }); soft = G.target(Math.ceil(pw / dpr), Math.ceil(ph / dpr), 'rg8'); }
        x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#000'; x.fillRect(0, 0, pw, ph);
        x.setTransform(dpr, 0, 0, dpr, (cx - left) * dpr, (cy - top) * dpr); x.fillStyle = '#fff'; x.font = `${F.weight} ${F.fs}px ${SERIF}`; x.textAlign = 'center'; x.textBaseline = 'middle';
        for (const g of F.glyphs) x.fillText(g.ch, g.x, g.y);
        tex.put(c);
        const [narrow, broad] = blurred(F.fs), sigma = [Math.max(1.2, narrow * 0.7), Math.max(4, broad * 0.7)], half = G.target(soft.w, soft.h, 'rg8');
        blur(half, { uT: tex, uStep: [1 / soft.w, 0], uSigma: sigma, uFirst: 1 }); blur(soft, { uT: half, uStep: [0, 1 / soft.h], uSigma: sigma, uFirst: 0 }); half.free();
        Object.assign(this, { text, box: [left, top, pw / dpr, ph / dpr], row: [cy + F.lines[0].y - F.lh / 2, F.lh], lines: F.lines.length });
      },
      free() { tex?.free(); soft?.free(); tex = soft = null; this.text = null; },
    };
  }
  return { wall, sentence, lines: (text, r) => fit(text, r).lines.length };
}
