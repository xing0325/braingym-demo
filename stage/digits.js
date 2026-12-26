// 数字怎么变：哪一位变了，哪一位才动。变大从下面顶上来，变小从上面落下来。
const EASE = 'cubic-bezier(.2,.7,.2,1)';

/** 把 node 里的字换成 text。calm = 不要动画 */
export function roll(node, text, calm) {
  const before = node.dataset.text ?? '';
  if (before === text) return;
  node.dataset.text = text;
  const up = parseFloat(text) >= parseFloat(before), old = [...node.children], chars = [...text];
  const cells = chars.map((ch, i) => {
    const was = old[old.length - chars.length + i];   // 从右边对齐，个位对个位
    if (was?.dataset.ch === ch) return was;
    const cell = document.createElement('span'), now = document.createElement('span');
    cell.className = /\d/.test(ch) ? 'digit' : ''; cell.dataset.ch = ch; now.textContent = ch; cell.append(now);
    if (!calm && was && before) turn(cell, now, was.dataset.ch, up ? 1 : -1);
    return cell;
  });
  node.replaceChildren(...cells);
}
function turn(cell, now, ch, way) {
  const gone = document.createElement('i'), time = { duration: 420, easing: EASE };
  gone.textContent = ch; gone.ariaHidden = 'true'; cell.append(gone);
  now.animate([{ transform: `translateY(${way * 70}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], time);
  gone.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${way * -70}%)`, opacity: 0 }], time).onfinish = () => gone.remove();
}
