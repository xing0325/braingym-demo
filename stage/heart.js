// 心。手环几秒才给一个心率，没有每一下的时刻，所以每一下都是按心率推算的：相位是心率的积分，满一圈跳一下。
// 没有心率就不跳。
export function heart() {
  let phase = 0;
  return {
    /** 过了 dt 秒。跳了就返回 true */
    step(dt, bpm) { if (bpm === null) { phase = 0; return false; } phase += (bpm / 60) * dt; if (phase < 1) return false; phase %= 1; return true; },
    /** 刚刚跳过，从这一下重新数 */
    reset() { phase = 0; },
  };
}
/** 跳一下的形状：0.09 秒冲到头，再慢慢松开。s = 跳了多久（秒） */
export const thump = (s) => s < 0 ? 0 : (s / 0.09) * Math.exp(1 - s / 0.09);

/** 心音，现算的，不带音频文件。默认不出声 */
export function heartSound() {
  let ctx = null, out = null, on = false;
  const hit = (t, from, to, len, g) => {
    const o = ctx.createOscillator(), a = ctx.createGain();
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    a.gain.setValueAtTime(1e-4, t); a.gain.exponentialRampToValueAtTime(g, t + 0.012); a.gain.exponentialRampToValueAtTime(1e-4, t + len);
    o.connect(a).connect(out); o.start(t); o.stop(t + len + 0.02);
  };
  return {
    toggle() {
      ctx ??= new AudioContext();
      if (!out) { out = ctx.createGain(); out.gain.value = 0; out.connect(ctx.destination); }
      on = !on; ctx.resume(); out.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.1);
      return on;
    },
    /** 一下心跳是两声：咚、哒。心越快，两声挨得越近 */
    beat(bpm, k = 1) {
      if (!on) return;
      const t = ctx.currentTime + 0.005, u = t + 0.413 - 0.0017 * bpm;
      hit(t, 72, 38, 0.14, k); hit(t, 144, 70, 0.05, k * 0.25); hit(u, 105, 62, 0.09, k * 0.45); hit(u, 210, 120, 0.04, k * 0.16);
    },
  };
}
