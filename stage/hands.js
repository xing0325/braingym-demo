// 舞台上的手：拖、点、划过、横着滚、按键。竖着滚永远是滚页面，谁也不许拦。
import { $ } from '../dom.js';

const KEEP = 0.32;   // 松手以后，手上的劲还能滑多少秒

export function takeHands(root, M, stage) {
  const field = $('scenes'), axis = $('axis');
  let held = null, flying = 0;   // held：按下的那一刻；flying：松手后每秒还要走多少毫秒的书

  /** 只能横着动的时候（手指、横滚）：横的也当竖的拖一点，不然在“滴”里划满一屏才走一行 */
  const along = (t, dx) => stage.scene().drag(t, dx, dx * 0.45);

  // ———— 在字上 ————
  field.addEventListener('pointerdown', (e) => {
    if (e.button || !stage.scene() || stage.veiled()) return;
    flying = 0;
    held = { x: e.clientX, y: e.clientY, t: M.t, moved: false, at: e.timeStamp, speed: 0, touch: e.pointerType === 'touch' };
    field.setPointerCapture(e.pointerId);
  });
  field.addEventListener('pointermove', (e) => {
    const scene = stage.scene();
    if (!scene || stage.veiled()) return;
    const box = field.getBoundingClientRect();
    scene.stir(e.clientX - box.left, e.clientY - box.top, e.movementX, e.movementY);
    if (!held) return;
    const dx = e.clientX - held.x, dy = e.clientY - held.y;
    if (!held.moved && Math.hypot(dx, dy) < 5) return;
    held.moved = true; field.classList.add('held');
    const was = M.t, took = Math.max(4, e.timeStamp - held.at);
    M.put(held.touch ? along(held.t, dx) : scene.drag(held.t, dx, dy), 'drag');
    held.speed = held.speed * 0.6 + 0.4 * (M.t - was) / took * 1000; held.at = e.timeStamp;
  });
  field.addEventListener('pointerup', (e) => {
    const h = held; letGo();
    if (!h) return;
    if (h.moved) { if (e.timeStamp - h.at < 80) flying = h.speed; return; }
    const box = field.getBoundingClientRect(), t = stage.scene()?.at(e.clientX - box.left, e.clientY - box.top) ?? null;
    if (t !== null) M.put(t, 'step');
  });
  field.addEventListener('pointercancel', () => letGo());   // 手指其实是想滚页面
  const letGo = () => { held = null; field.classList.remove('held'); };
  /** 松手以后顺着滑一小段 */
  const coast = (dt) => {
    if (!flying || held) return;
    if (M.by !== 'hand' || Math.abs(flying) < 60) { flying = 0; return; }
    M.put(M.t + flying * dt, 'drag'); flying *= Math.exp(-dt / KEEP);
  };

  // ———— 在底下那条线上 ————
  const px = (e) => e.clientX - axis.getBoundingClientRect().left;
  let sliding = false;
  axis.addEventListener('pointerdown', (e) => { if (e.button) return; sliding = true; flying = 0; axis.setPointerCapture(e.pointerId); if (e.pointerType === 'mouse') M.put(stage.line().inv(px(e)), 'step'); });
  axis.addEventListener('pointermove', (e) => { if (sliding) M.put(stage.line().inv(px(e)), 'drag'); stage.line()?.peek(sliding || e.pointerType !== 'mouse' ? null : px(e)); });
  axis.addEventListener('pointerup', (e) => { if (sliding && e.pointerType !== 'mouse') M.put(stage.line().inv(px(e)), 'step'); sliding = false; });
  axis.addEventListener('pointercancel', () => { sliding = false; });
  axis.addEventListener('pointerleave', () => stage.line()?.peek(null));

  // ———— 横着滚是拨时间 ————
  root.addEventListener('wheel', (e) => {
    if (stage.veiled() || Math.abs(e.deltaX) <= Math.abs(e.deltaY) || !stage.scene()) return;
    e.preventDefault(); flying = 0;
    M.put(along(M.t, -e.deltaX), 'drag');
  }, { passive: false });

  // ———— 键盘 ————
  const sentence = (d) => { const { R, t } = M, i = R.sentenceAt(t) + d; M.put(R.sents[Math.min(R.sents.length - 1, Math.max(0, i))].t0, 'step'); };
  const page = (d) => { const { R, t } = M, v = R.sents[R.sentenceAt(t)].visit, s = d > 0 ? R.sents.find((s) => s.visit > v) : R.sents.find((s) => s.visit === R.sents.findLast((s) => s.visit < v)?.visit); if (s) M.put(s.t0, 'step'); };
  const KEYS = {
    ArrowLeft: () => sentence(-1), ArrowRight: () => sentence(1), PageUp: () => page(-1), PageDown: () => page(1),
    Home: () => sentence(-Infinity), End: () => sentence(Infinity), ' ': () => $('play').click(), Escape: () => M.release(),
    1: () => stage.change('drop'), 2: () => stage.change('river'), m: () => $('sound').click(),
  };
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || !stage.scene()) return;
    const here = root.contains(e.target), free = e.target === document.body && stage.near();   // 焦点在别处的键，归别处；滚到下面去了，翻页键还是翻页面
    const go = (here || free) && KEYS[e.key];
    if (!go || (e.key === ' ' && e.target.tagName === 'BUTTON')) return;
    e.preventDefault(); go();
  });

  // ———— 开场：随便碰一下就跳过，这一下只用来跳过 ————
  const quiet = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);
  const pass = (e) => {
    if (!stage.veiled() || quiet.has(e.key)) return;
    if (e.type !== 'wheel' && e.key !== 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); }
    stage.skip();
  };
  for (const type of ['click', 'keydown', 'wheel']) addEventListener(type, pass, { capture: true, passive: type === 'wheel' });

  return { coast };
}
