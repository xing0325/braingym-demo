// 闭式弹簧：随时改目标、随时踢一脚，都从当时的位置和速度接着走
export function spring(value = 0, response = .5, damping = 1) {
  let w = 2 * Math.PI / response, x0 = value, v0 = 0, goal = value, t0 = 0;
  const at = (now) => {
    const t = Math.max(0, now - t0), d = x0 - goal;
    if (damping >= 1) { const c = v0 + w * d, e = Math.exp(-w * t); return [goal + (d + c * t) * e, (v0 - w * c * t) * e]; }
    const wd = w * Math.sqrt(1 - damping * damping), k = damping * w, e = Math.exp(-k * t), b = (v0 + k * d) / wd, c = Math.cos(wd * t), s = Math.sin(wd * t);
    return [goal + e * (d * c + b * s), e * ((b * wd - k * d) * c - (d * wd + k * b) * s)];
  };
  const here = (now) => { [x0, v0] = at(now); t0 = now; };
  return { at, get goal() { return goal; }, to(g, now) { here(now); goal = g; }, kick(dv, now) { here(now); v0 += dv; }, jump(v, now) { x0 = goal = v; v0 = 0; t0 = now; }, pace(r, now) { here(now); w = 2 * Math.PI / r; } };
}
