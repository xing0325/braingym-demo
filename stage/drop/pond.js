// 一池水：速度、压力、朱、湿、位移。只管物理，不知道书也不知道时间
import { FS } from './shaders.js';

const JETS = 24;

export function pond(G) {
  const P = {}; for (const k of ['copy', 'advect', 'curl', 'force', 'divergence', 'pressure', 'gradient', 'carry', 'correct', 'shift']) P[k] = G.program(FS[k]);
  let f = null, W = 0, H = 0, cell = 4, n = 0;
  const uJet = new Float32Array(JETS * 4), uJetV = new Float32Array(JETS * 3);

  function moveWater(dt, s, uRes) {
    P.advect(f.v.write, { uV: f.v.read, uRes, uDt: dt, uDamp: Math.exp(-dt * s.drag) }); f.v.swap();
    P.curl(f.curl, { uV: f.v.read });
    P.force(f.v.write, { uV: f.v.read, uCurl: f.curl, uRes, uC: s.C, uDt: dt, uVort: s.vort, uTime: s.time, uStir: s.stir, uEdge: s.R[0], uScroll: s.scroll, uJet, uJetV, uJets: n }); f.v.swap();
    P.divergence(f.div, { uV: f.v.read, uH: cell });
    P.copy(f.p.write, { uT: f.p.read, uK: 0.85 }); f.p.swap();
    for (let i = 0; i < s.rounds; i++) { P.pressure(f.p.write, { uP: f.p.read, uD: f.div }); f.p.swap(); }
    P.gradient(f.v.write, { uP: f.p.read, uV: f.v.read, uH: cell }); f.v.swap();
  }
  function moveInk(dt, s, uRes) {
    const flow = { uV: f.v.read, uRes, uC: s.C, uR: s.R };
    P.carry(f.forth, { ...flow, uT: f.dye.read, uDt: dt });
    P.carry(f.back, { ...flow, uT: f.forth, uDt: -dt });
    P.correct(f.dye.write, { ...flow, uT: f.dye.read, uForth: f.forth, uBack: f.back, uDt: dt, uFade: Math.exp(-dt * s.fade), uDry: Math.exp(-dt * s.dry), uDilute: s.dilute, uClear: s.clear, uShore: s.shore, uTime: s.time, uJet, uJetV, uJets: n }); f.dye.swap();
    P.shift(f.shift.write, { uT: f.shift.read, uV: f.v.read, uRes, uDt: dt, uKeep: Math.exp(-dt * s.knit), uSoft: s.soft }); f.shift.swap();
  }
  return {
    get dye() { return f.dye.read; }, get shift() { return f.shift.read; },
    resize(w, h) {
      const old = f, k = Math.min(1, 1500 / w, 1500 / h), nearest = { filter: G.gl.NEAREST }; W = w; H = h; cell = Math.max(2.4, Math.sqrt(w * h) / 420);
      const sw = Math.round(w / cell), sh = Math.round(h / cell), dw = Math.round(w * k), dh = Math.round(h * k), half = Math.min(0.5, 1000 / Math.max(w, h));
      f = { v: G.pair(sw, sh, 'rg'), p: G.pair(sw, sh, 'r', nearest), div: G.target(sw, sh, 'r', nearest), curl: G.target(sw, sh, 'r'), dye: G.pair(dw, dh, 'rg'), forth: G.target(dw, dh, 'rg'), back: G.target(dw, dh, 'rg'), shift: G.pair(Math.round(w * half), Math.round(h * half), 'rg') };
      if (!old) return;
      for (const q of ['v', 'dye', 'shift']) { P.copy(f[q].write, { uT: old[q].read, uK: 1 }); f[q].swap(); }
      for (const q in old) old[q].free();
    },
    /** 重来：wet 是 1 就是一潭墨，0 是干的 */
    reset(wet) { f.v.clear(); f.p.clear(); f.shift.clear(); f.dye.clear(0, wet); n = 0; },
    /** 一股冲进水里的流。vx、vy 是速度，wide 是粗细；zhu 是带进来多少朱，zhuWide 是朱的粗细 */
    jet(x, y, vx, vy, wide, zhu = 0, zhuWide = wide) {
      if (n >= JETS) return;
      uJet.set([x, y, wide, zhu ? zhuWide : 0], n * 4); uJetV.set([vx, vy, zhu], n * 3); n++;
    },
    step(dt, s) { const uRes = [W, H]; moveWater(dt, s, uRes); moveInk(dt, s, uRes); n = 0; },
  };
}
