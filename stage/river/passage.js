// 换幕。每一种都是时间的函数：过了 u 秒，水弯成什么样、每个字在哪儿。
// 中途被打断也不要紧，字的位置和速度都在 index.js 手里，弹簧从那一刻接着走。
import { thump } from '../heart.js';
import { clamp, mix, smooth } from '../math.js';
import { noise, shells } from './layout.js';

const TAU = Math.PI * 2;
const ease = (x) => { x = clamp(x); return x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2; };
const soft = (x) => smooth(0, 1, x);
const nearest = (d) => d - Math.round(d / TAU) * TAU;
const blend = (a, b, k, o) => { for (let j = 0; j < 8; j++) o[j] = mix(a[j], b[j], k); };
/** 圆里那句话飞上标题（k 从 0 到 1），或者照原路落回来。圆里的两行到了标题上常常是一行：第二行先往旁边让，再升上去，才不会撞上第一行 */
const fly = (circle, title, k, o) => {
  const x = mix(circle[0], title[0], 1 - (1 - k) ** 2.2), y = mix(circle[1], title[1], k ** 1.9);
  blend(circle, title, k, o); o[0] = x; o[1] = y;
};
const P = new Float32Array(8), Q = new Float32Array(8);

const SWEEP = .44, SPREAD = .5, FALL = .62;      // 先悬一会儿，再照读的先后一个个归位
const BEAT = SWEEP + SPREAD + FALL - .06, CUT = BEAT + .18, OPEN = .92, RISE = .84;
/** 上场以后多久，圆里那句话离开圆，从这一刻起归河画；下场以后多久它落回圆里，还给“滴” */
export const LIFT = CUT + .16, HAND = .74;

/** 滴 → 河：从圆的边上炸开，悬住，按读的次序收成一圈，跳一下，从顶上剪开，摊平，圆里那句话飞上标题 */
export function burst(S) {
  const { ids, frame, own } = S, half = Math.hypot(Math.max(frame.cx, frame.w - frame.cx), Math.max(frame.cy, frame.h - frame.cy));
  const mine = new Map(), rest = [];
  for (const i of ids) { const g = own(i, 'fit'); if (g) mine.set(i, g); else if (S.inRing(i)) rest.push(i); }
  const edge = (a) => { const s = Math.sin(a), c = Math.cos(a); return Math.min((s > 0 ? frame.w - frame.cx : frame.cx) / Math.abs(s), (c > 0 ? frame.foot - frame.cy : frame.cy - frame.top) / Math.abs(c)); };
  const Z = shells(S.B, rest, { hole: frame.r * 1.24, rim: half * 1.03, edge }), at = new Map(rest.map((i, k) => [i, k])), heart = S.beating;

  const flying = (k, u, o) => {          // 冲出去，几乎停住，还在慢慢地涨、慢慢地转
    const v = Math.max(0, u - (1 - Z.order[k]) * .09), w = 1 - Math.exp(-v / .1), per = 1 - Z.z[k] * w / 1200;
    const a = Z.angle[k] - .5 * Math.exp(-v / .2) + .07 * v * (1.4 - Z.order[k]), r = mix(frame.r, Z.far[k] * (1 + .07 * v) * (1 + .22 * Math.exp(-v / .22)), w) * per;
    o[0] = a; o[1] = r; o[2] = Z.z[k] * w; o[3] = Z.size[k] * mix(.12, 1, w) * per; o[4] = Z.tilt[k] * 1.6 * w; o[5] = -Z.tilt[k] * 1.2 * w; o[6] = -a + Z.tilt[k] * w; o[7] = clamp(v / .1) * mix(.6, 1, Z.order[k]);
  };
  const gather = (i, k, u, o) => {       // 收：绕着圆心走，不从圆里穿过去
    const e = ease((u - SWEEP - k / rest.length * SPREAD - noise(i, 11) * .05) / FALL);
    if (e >= 1) return S.strip(i, S.b, o);
    flying(k, u, P);
    if (e > 0) {
      S.strip(i, 1, Q);
      const a = Math.atan2(Q[0], Q[1]), r = Math.hypot(Q[0], Q[1]), turn = nearest(a - P[0]) * e, spin = nearest(Q[6] - P[6]);
      P[0] += turn; P[1] = Math.exp(mix(Math.log(P[1]), Math.log(r), e)); P[2] *= 1 - e; P[3] = Math.exp(mix(Math.log(P[3]), Math.log(Q[3]), e)); P[4] *= 1 - e; P[5] *= 1 - e; P[6] += spin * e; P[7] = mix(P[7], Q[7], e);
    }
    o.set(P); o[0] = Math.sin(P[0]) * P[1]; o[1] = Math.cos(P[0]) * P[1];
  };
  return {
    kind: 'enter', length: LIFT + RISE + .1,
    water(u) {
      S.b = 1 - ease((u - CUT) / OPEN); S.gap = 1 + .035 * soft((u - CUT + .06) / .16);
      S.radius = mix(frame.r, S.ringR, ease(u / 1.5)) * (1 + (heart ? .06 * thump(u - BEAT) : 0));
      S.swell = ease((u - .5) / 1.1); S.line = clamp(u / .12); S.thick = 1 + 1.4 * Math.exp(-u / .5) + (heart ? 1.6 * thump(u - BEAT) : 0);
      S.closed = 1 - soft((u - CUT) / .2); S.marks = soft((u - CUT - OPEN + .25) / .4); S.lift = ease((u - LIFT) / (RISE - .1)); S.pulse = heart ? u - BEAT : -1;
    },
    pose(i, u, o) {
      const g = mine.get(i), k = at.get(i), up = ease((u - LIFT - (i - S.start) * Math.min(.012, .2 / mine.size)) / (RISE - .2));
      if (g && up < 1) {
        S.stand(g, 'fit', P); if (up > 0) { S.rest(i, Q); fly(P, Q, up, P); P[2] += Math.sin(Math.PI * up) * 90; }
        o.set(P); S.bold[i] = own(i, 'head') ? 1 : 0; return;
      }
      if (g) return S.rest(i, o);
      if (k === undefined) { S.rest(i, o); return; }      // 这一圈装不下的，等河摊平了再从两头露出来
      gather(i, k, u, o);
      if (up > 0 && own(i, 'head')) { S.rest(i, Q); blend(o, Q, up, o); S.bold[i] = up; }
    },
  };
}

/** 河 → 滴：卷回一圈，那句话落回圆里，别的字往外散掉 */
export function curl(S) {
  const { b, gap, closed, lift, swell, line, marks, radius } = S;       // 可能是上场上到一半就退，从当时的样子接着弯
  return {
    kind: 'leave', length: 1.1,
    water(u) {
      S.b = mix(b, 1, ease(u / HAND)); S.gap = mix(b < 1 ? mix(gap, 1.035, soft(u / .15)) : gap, 1, soft((u - .5) / .2)); S.closed = mix(closed, 1, soft((u - .4) / .3)); S.lift = lift * (1 - ease((u - .04) / (HAND - .04)));
      S.radius = mix(radius, S.frame.r, soft((u - .5) / .5)); S.swell = swell * (1 - soft((u - .55) / .4)); S.line = line * (1 - soft((u - .75) / .32)); S.thick = 1;
      S.marks = marks * (1 - clamp(u / .16)); S.pulse = -1;
    },
    pose(i, u, o) {
      const g = S.own(i, 'fit');
      S.rest(i, o);
      if (g) { S.stand(g, 'fit', Q); fly(Q, o, S.lift, o); S.bold[i] = S.own(i, 'head') ? 1 : 0; return; }
      const d = soft((u - .5 - noise(i, 7) * .2) / .4), out = 1 + .38 * d * d;
      o[0] *= out; o[1] *= out; o[3] *= 1 + .2 * d; o[6] += (noise(i, 6) - .5) * .7 * d; o[7] *= 1 - d;
    },
  };
}

/** 没有上一幕：水从下面涨上来，字跟着浮起来 */
export function tide(S) {
  return {
    kind: 'enter', length: 1,
    water(u) { const k = soft(u); S.b = 0; S.gap = 1; S.closed = 0; S.radius = S.ringR; S.swell = k; S.line = k; S.thick = 1; S.marks = k; S.pulse = -1; },
    pose(i, u, o) {
      S.rest(i, o);
      const k = soft((u - Math.abs(o[0]) / S.frame.w * .5) / .7);
      o[1] += (1 - k) * (S.own(i, 'head') ? 26 : 70); o[7] *= k; S.bold[i] = S.own(i, 'head') ? 1 : 0;
    },
  };
}
