// 字模：每个不同的字只画一次，存进显卡，画面上的几千个字都从这里印。
// 一盒是河里的小字，用到新字就加；一盒是圆里、标题上那句大字，格子有限，久不用的让出来。
import { SERIF } from '../sentence.js';

export const SIDE = 2048;     // 一层多大。所有显卡都至少有这么大，书再厚也只是多几层
export const ROOM = 1.25;     // 格子比字大一圈，悬出去的笔画才不会切掉
const MIPS = 5;
const FACES = { book: `400 %px ${SERIF}`, 600: `600 %px ${SERIF}`, 700: `700 %px ${SERIF}`, label: '400 %px "PingFang SC", system-ui, -apple-system, sans-serif' };
const fontOf = (face, px) => FACES[face].replace('%', px);

const ruler = document.createElement('canvas').getContext('2d'), widths = new Map();
/** 这个字占几个字宽 */
export function widthOf(ch, face = 'book') {
  const key = face + ch;
  if (!widths.has(key)) { ruler.font = fontOf(face, 100); widths.set(key, ruler.measureText(ch).width / 100); }
  return widths.get(key);
}

/** em：字模里的字号。layers：先开几层。fixed：层数不再长，满了就用最久没用的那格 */
export function typecase(gl, { em, layers, fixed = false }) {
  const cell = Math.round(em * ROOM / 2) * 2, cols = Math.floor(SIDE / cell), per = cols * cols;
  const pen = Object.assign(document.createElement('canvas'), { width: cell, height: cell }), cx = pen.getContext('2d', { alpha: false, willReadFrequently: true });
  cx.textAlign = 'center'; cx.textBaseline = 'middle';
  const slots = new Map();
  let tex = null, stale = false, turn = 0;

  const open = () => {
    if (tex) gl.deleteTexture(tex);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, MIPS, gl.R8, SIDE, SIDE, layers);
    for (const [k, v] of [['MIN_FILTER', 'LINEAR_MIPMAP_LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl[`TEXTURE_${k}`], gl[v]);
  };
  const cut = ({ ch, face, as, n }) => {
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#000'; cx.fillRect(0, 0, cell, cell); cx.fillStyle = '#fff';
    if (as) cx.setTransform(as.dpr, 0, 0, as.dpr, cell / 2 + as.dx, cell / 2 + as.dy);
    cx.font = fontOf(face, as ? as.fs : em); cx.fillText(ch, as ? 0 : cell / 2, as ? 0 : cell / 2);
    const k = n % per;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, (k % cols) * cell, Math.floor(k / cols) * cell, Math.floor(n / per), cell, cell, 1, gl.RED, gl.UNSIGNED_BYTE, pen);
    stale = true;
  };
  const oldest = () => { let o = null; for (const s of slots.values()) if (!o || s.used < o.used) o = s; return o; };
  open();

  return {
    cell, cols,
    /**
     * 这个字在第几格，没有就现刻。
     * as：不刻成大字再缩，照它在屏幕上的大小和零点几像素的位置刻。小字在 mac 上会被描粗，大字缩小了就细一截，
     * 所以圆里那一句要和“滴”用浏览器写的一模一样，只能这么刻
     */
    slot(ch, face = 'book', as = null) {
      const key = face + ch + (as ? [as.fs, as.dpr, as.dx.toFixed(3), as.dy.toFixed(3)] : ''); let s = slots.get(key);
      if (!s) {
        let n = slots.size;
        if (n >= layers * per) {
          if (fixed) { const o = oldest(); slots.delete(o.key); n = o.n; }
          else { layers = Math.ceil(layers * 1.5); open(); slots.forEach(cut); }
        }
        slots.set(key, s = { key, ch, face, as, n }); cut(s);
      }
      s.used = ++turn;
      return s.n;
    },
    /** 画之前：新刻的字要补上缩小的几级 */
    bind(unit) {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      if (stale) { gl.generateMipmap(gl.TEXTURE_2D_ARRAY); stale = false; }
    },
    free() { gl.deleteTexture(tex); },
  };
}
