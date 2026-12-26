// 开场的本子：一页书被墨淹没，一滴朱悬着、落进去，水纹照见墨里的字，少跳一下、炸开，墨退到纸边，收紧成一整本书，那句话踩着心跳一行一行来。
// 有心率就按那一刻的心率数拍子。没有就没有拍子：落下来的是一滴清水，炸开的只有纸和墨。
import { smooth } from '../math.js';

const START = 1.15, FALLING = 0.44, TIGHTEN = 1.6;   // 第一下心跳、落下要多久、炸开之后多久墨才让得出地方写字
/** 墨从四边淹过来，淹了几成 */
export const flood = (s) => smooth(0.3, 1.15, s);

/** 按秒排好的一张表。lines：那句话有几行 */
export function script(bpm, lines) {
  const calm = bpm === null, beat = calm ? 0.9 : 60 / bpm, at = (k) => START + k * beat, after = (s, k) => { while (at(k) < s) k++; return k; };
  const fall = calm ? 1.75 : at(1) + 0.16, hit = fall + FALLING, boom = after(hit + 0.55, 2), word = after(at(boom) + TIGHTEN, boom + 1), steps = Math.min(3, Math.max(1, lines));
  const rows = Array.from({ length: lines }, (_, i) => at(word + Math.floor(i * steps / lines)));
  const beats = calm ? [] : Array.from({ length: word + steps - boom }, (_, i) => boom + 1 + i).map((k) => ({ s: at(k), k: k < word ? 0.7 : 1, row: rows.indexOf(at(k)) }));
  return { calm, pulses: calm ? [] : [at(0), at(1)], fall, hit, boom: at(boom), rows, beats, end: at(word + steps) };   // 落在一拍上结束，后面的心跳接着数
}

/** 炸开之前的那一滴：高度、半径、尾巴、它照亮周围多少。心跳一下亮一下，没有心率就一直淡淡地亮着 */
export function hanging(p, s, cy, size) {
  if (s >= p.hit) return null;
  const grow = smooth(0.55, 1.9, s), swell = p.pulses.reduce((a, b) => a + (s > b ? Math.exp(-(s - b) * 5) : 0), 0), fall = Math.max(0, (s - p.fall) / FALLING), y = -14 + 60 * grow + 5 * swell;
  return { y: y + (cy - y) * fall * fall, glow: p.calm ? 0.32 * grow : Math.min(1, swell * 0.9 + (fall > 0 ? 0.75 : 0)), r: 16 * size * (0.55 + 0.45 * grow) * (1 + 0.18 * swell), tail: 13 + 34 * fall + (fall > 0 ? 0 : 26 * grow) };
}

/** 炸开之后第 z 秒，水和墨各是什么脾气 */
export function mood(z) {
  if (z === null) return { drag: 0.4, vort: 0, stir: 0, fade: 0.05, dry: 0, shore: 1, dilute: 1.42, knit: 0, soft: 0.07 };
  const late = smooth(0.8, 2.6, z);
  return { drag: 0.4 + late * 2.2, vort: 35 - 26 * late, stir: 26, fade: 0.05 + late * 1.2, dry: 0.06 + 3.4 * smooth(0.7, 1.8, z), shore: 1 - smooth(0.8, 1.7, z), dilute: 1.42, knit: 0.15 + 2.9 * smooth(1.0, 3.2, z), soft: 0.07 };
}

/** 炸开的头半秒：中心甩出一股一股的朱，墨的边上冲出一根一根的指头 */
export function burst(water, rand, { cx, cy }, radius, z, zhu) {
  if (z > 0.62) return;
  const k = Math.exp(-z * 2.4), many = z < 0.3 ? 5 : 2;
  for (let i = 0; i < many; i++) {   // 每个方向都分到一股，不会偏在一边
    const a = (i + rand()) / many * 6.283, d = radius * (0.05 + 0.62 * Math.sqrt(rand())), v = (900 + 1700 * rand()) * k, b = a + (rand() - 0.5) * 0.6, red = z < 0.5 && rand() < 0.8 ? 1.4 + rand() * 2.8 : 0;
    water.jet(cx + Math.cos(a) * d, cy + Math.sin(a) * d, Math.cos(b) * v, Math.sin(b) * v, 12 + rand() * 34, zhu ? red : 0, 6 + rand() * 17);
  }
  for (let i = 0; i < 8; i++) {
    const a = rand() * 6.283, d = radius * (0.9 + 0.22 * rand()), v = (rand() < 0.5 ? -1 : 1) * (500 + 1500 * rand()) * k;
    water.jet(cx + Math.cos(a) * d, cy + Math.sin(a) * d, Math.cos(a) * v, Math.sin(a) * v, 12 + rand() * 40);
  }
}

/** 退到纸边的墨不甘心，一根一根往回钻。只推水，不另外滴墨：钻进来的是边上剩的那些，头是尖的 */
export function roots(rand) {
  const list = Array.from({ length: 13 }, (_, i) => ({ a: (i + rand() * 0.8) / 13 * 6.283, z: 0.34 + rand() * 0.62, len: 0.34 + rand() * 0.36, v: 300 + rand() * 380, wide: 9 + rand() * 17, bend: (rand() - 0.5) * 2.4 }));
  return (water, { w, h }, z) => {
    for (const q of list) {
      const u = (z - q.z) / q.len; if (u < 0 || u > 1) continue;
      const x = Math.cos(q.a), y = Math.sin(q.a), edge = Math.min(w / 2 / Math.max(0.01, Math.abs(x)), h / 2 / Math.max(0.01, Math.abs(y))) * (0.97 - 0.3 * u), b = q.a + Math.PI + Math.sin(u * 9 + q.a * 3) * 0.7 + q.bend * (u - 0.5);
      water.jet(w / 2 + x * edge, h / 2 + y * edge, Math.cos(b) * q.v, Math.sin(b) * q.v, q.wide * (1.3 - 0.6 * u));
    }
  };
}
