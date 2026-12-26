// 一串按时间排好的数（心率这类）怎么连成线。舞台和书桌用同一条规矩，两边的线才断在同一个地方。

/** 两个数隔多久就算断了：平常间隔的三倍，至少 20 秒。手环没戴、没同步，就是没有数据，不连线 */
export function tooFar(pts) {
  const steps = pts.slice(1).map((p, i) => p.t - pts[i].t).sort((a, b) => a - b);
  return Math.max(20e3, 3 * (steps[steps.length >> 1] ?? 0));
}
/** 断成一截一截的 */
export function segments(pts) {
  const gap = tooFar(pts), out = []; let last = -Infinity;
  for (const p of pts) { if (p.t - last > gap) out.push([]); out.at(-1).push(p); last = p.t; }
  return out;
}

const SPANS = [2, 3, 5, 8, 12, 20, 30, 45, 60, 90, 120, 180, 240, 360].map((m) => m * 60e3);
/** 正在读的时候，图留多宽：一段一段地加长，不跟着每来一条数据挤一下 */
export const roomFor = (ms) => SPANS.find((s) => s > ms) ?? ms * 1.2;
