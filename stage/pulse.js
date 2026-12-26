// 全页一个钟、一颗心。露在屏幕上的才动；一个都看不见、或者页面在后台，就全停下，不费电。
import { heart } from './heart.js';

export function makePulse(M) {
  const beating = heart(), parts = new Set();
  let last = 0, asked = 0;
  const seen = () => !document.hidden && [...parts].some((p) => p.on);
  const wake = () => { if (!asked && seen()) { last = 0; asked = requestAnimationFrame(frame); } };
  const eye = new IntersectionObserver((all) => { for (const e of all) for (const p of parts) if (p.el === e.target) p.on = e.isIntersecting; wake(); });
  document.addEventListener('visibilitychange', wake);

  function frame(now) {
    asked = 0;
    if (!seen()) return;
    const took = last ? (now - last) / 1000 : 1 / 60, dt = Math.min(0.05, took);
    last = now;
    M.tick(Math.min(0.25, took));
    const at = M.R && M.heartAt, bpm = at === null ? null : M.R.bpm(at), beat = beating.step(dt, bpm) ? { k: 1, bpm, warmth: M.R.warmth(at) } : null;
    for (const p of parts) if (p.on) { if (beat) p.beat?.(beat); p.frame?.(dt, took); }
    asked = requestAnimationFrame(frame);
  }

  return {
    /** part = { el, frame(dt, took), beat(b) }。el 露出来的时候才叫它。返回一个函数，叫一下就退出 */
    join(part) { part.on = [...parts].some((p) => p.el === part.el && p.on); parts.add(part); eye.observe(part.el); return () => { parts.delete(part); eye.unobserve(part.el); }; },
    /** 刚刚有人跳过一下了，从这一下重新数 */
    restart: () => beating.reset(),
  };
}
