// 纸。两幕用的是同一张：“滴”在着色器里铺，“河”是透明的，底下垫着舞台铺的这一张。所以换幕的时候纸不动。
import { dice } from './math.js';

export const GRAIN = 512;
let made = null;
/** 三层不同粗细的斑，算一次。前两层铺 512 像素一格，第三层放大一倍铺 */
export function grain() {
  if (made) return made;
  const rand = dice(20261223), n = GRAIN, d = new Uint8Array(n * n * 4).fill(255);
  const layer = (s) => {   // s × s 个随机数，中间平滑地过渡
    const g = Float32Array.from({ length: s * s }, rand), ease = (f) => f * f * (3 - 2 * f);
    return (x, y) => {
      x *= s / n; y *= s / n; const i = x | 0, j = y | 0, u = ease(x - i), v = ease(y - j), a = j * s, b = ((j + 1) % s) * s, r = (i + 1) % s;
      return (g[a + i] * (1 - u) + g[a + r] * u) * (1 - v) + (g[b + i] * (1 - u) + g[b + r] * u) * v;
    };
  };
  const mixes = [[layer(256), 0.6, layer(128), 0.4], [layer(64), 0.55, layer(32), 0.45], [layer(8), 0.6, layer(16), 0.4]];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) mixes.forEach(([f, a, g, b], k) => { d[(y * n + x) * 4 + k] = 255 * (f(x, y) * a + g(x, y) * b); });
  return (made = d);
}

/** 一整块能无缝平铺的纸。color 是 0–1 的三个数。深浅的算法和 drop/shaders.js 里的 paper 是同一条，改一处要改两处 */
export function sheetOf(color) {
  const n = GRAIN * 2, g = grain(), c = Object.assign(document.createElement('canvas'), { width: n, height: n }), x = c.getContext('2d'), img = x.createImageData(n, n);
  for (let v = 0, i = 0; v < n; v++) for (let u = 0; u < n; u++, i += 4) {
    const near = ((v % GRAIN) * GRAIN + u % GRAIN) * 4, far = ((v >> 1) * GRAIN + (u >> 1)) * 4 + 2, k = 1 - ((g[near] + g[near + 1]) * 0.030 + g[far] * 0.028) / 255 + 0.044;
    for (let j = 0; j < 3; j++) img.data[i + j] = 255 * color[j] * k + 0.5;
    img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0); return c;
}
