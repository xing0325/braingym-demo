// 几样纸上的动作：盖章、翻页、笔画过去。都很短，做完就停，不循环。
const still = matchMedia('(prefers-reduced-motion: reduce)');
/** 不要动画 */
export const calm = () => still.matches;

/** 第一次露出来的时候做一件事 */
export function firstSeen(node, f, share = 0.4) {
  const eye = new IntersectionObserver((all) => { if (all.some((e) => e.isIntersecting)) { eye.disconnect(); f(); } }, { threshold: share });
  eye.observe(node);
  return () => eye.disconnect();
}

/** 盖章：提起来，带着分量压下去，纸跟着沉一下，再松开。章一直看得见，不许有一刻是没盖的 */
export function stamp(seal, sheet) {
  if (calm()) return;
  const turn = 'rotate(-4deg)';
  seal.animate([
    { transform: turn, easing: 'cubic-bezier(.2,.6,.3,1)' },
    { transform: 'rotate(-10deg) scale(1.75)', offset: 0.42, easing: 'cubic-bezier(.7,0,.9,.4)' },
    { transform: `${turn} scale(.92)`, offset: 0.66, easing: 'ease-out' },
    { transform: `${turn} scale(.92)`, offset: 0.78, easing: 'cubic-bezier(.3,0,.3,1)' },
    { transform: turn },
  ], { duration: 620 });
  sheet.animate([{ transform: 'none' }, { transform: 'translateY(2px)', offset: 0.25 }, { transform: 'none' }], { duration: 240, delay: 400, easing: 'ease-out' });
}

let turned = -Infinity;
/** 翻一页。leaf 是那张纸，change 换上新的字。翻得太急就直接换，不让人等 */
export function turnPage(leaf, forward, change) {
  const now = performance.now(), hurry = now - turned < 420;
  turned = now;
  for (const n of leaf.parentElement.querySelectorAll('.old')) n.remove();
  for (const a of leaf.getAnimations()) a.cancel();
  if (calm() || hurry) return change();
  const old = leaf.cloneNode(true);
  for (const n of [old, ...old.querySelectorAll('[id]')]) n.removeAttribute('id');
  old.classList.add('old'); old.ariaHidden = 'true';
  change();
  const flat = { transform: 'rotateY(0)', filter: 'brightness(1)' }, up = { transform: 'rotateY(-104deg)', filter: 'brightness(.82)' };
  if (forward) { leaf.after(old); old.animate([flat, up], { duration: 520, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'forwards' }).onfinish = () => old.remove(); }
  else { leaf.before(old); leaf.animate([up, flat], { duration: 520, easing: 'cubic-bezier(.3,0,.3,1)' }).onfinish = () => old.remove(); }
}

/** 一支笔从左到右画过去：pen 是裁剪用的那块长方形，width 是画完的宽 */
export function draw(pen, width) {
  pen.setAttribute('width', width);
  if (!calm()) pen.animate([{ width: '0px' }, { width: `${width}px` }], { duration: 1500, easing: 'cubic-bezier(.5,0,.3,1)' });
}
