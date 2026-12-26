// 舞台：第一屏。它管幕、开场、圆里那几个字；几点归 moment.js，心跳归 pulse.js，手归 hands.js，画归每一幕（见 docs/舞台.md）。
// 任何一幕画不出来，整个舞台就收起来，下面的页面照旧。
//
// 截图用的三个网址参数：?at=秒 开场停在那一帧，?scrub=0..1 直接到那一刻，?scene=drop|river 从哪一幕开始。
import { $, el, clock } from '../dom.js';
import { drawAxis } from './axis.js';
import { heartSound } from './heart.js';
import { takeHands } from './hands.js';
import { roll } from './digits.js';
import { fitSentence } from './sentence.js';
import { sheetOf } from './paper.js';

const Q = new URLSearchParams(location.search), num = (k) => Q.has(k) ? Number(Q.get(k)) : null;
const HOOK = { at: num('at'), scrub: num('scrub'), scene: Q.get('scene') === 'river' ? 'river' : 'drop' };
const media = (q) => matchMedia(`(prefers-${q})`), STEP = 1 / 60;

// 哪几次的开场已经看过了。存不了就当没存过，不碍事
const SEEN = 'braingym.opened';
const opened = () => { try { return JSON.parse(localStorage.getItem(SEEN)) ?? []; } catch { return []; } };
const remember = (id) => { try { localStorage.setItem(SEEN, JSON.stringify([...opened().filter((x) => x !== id), id].slice(-300))); } catch { /* 隐私模式 */ } };

export function makeStage(M, pulse) {
  const root = $('stage'), still = media('reduced-motion: reduce'), dark = media('color-scheme: dark'), sound = heartSound();
  let R = null, on = null, off = null, offUntil = 0, holder = null, handAt = 0;   // on：台上这一幕；off：正在下场的那一幕；holder：圆里那句话现在归谁画，handAt 换给 on
  let cast = new Map(), turn = 0, raising = false, dead = false, lostAt = -Infinity;
  let frame = null, line = null, veiled = false, stale = false, dirty = true;
  let time = 0, beatAt = -9, thrift = 1, slow = 0, shown = {}, loud = false, frozen = false;
  const calm = () => still.matches;

  // ———— 尺寸和颜色 ————
  function measure() {
    const w = root.clientWidth, h = root.clientHeight, small = w < 700;
    const top = small ? 118 : 88, foot = h - $('foot').offsetHeight - 10;
    const dpr = Math.max(0.75, Math.min(devicePixelRatio || 1, 2) * thrift);
    return { w, h, dpr, cx: w / 2, cy: (top + foot) / 2, r: Math.max(60, Math.min(w * 0.43, (foot - top) * 0.43, 380)), top, foot };
  }
  function layout() {
    frame = measure();
    for (const k of ['cx', 'cy', 'r', 'top']) root.style.setProperty(`--${k}`, `${frame[k]}px`);
    ruleLine();
  }
  const heartNow = () => R.bpm(M.heartAt), lineAt = (since) => line.at(M.t, M.heartAt, since);
  const ruleLine = () => { line = drawAxis($('axis'), R, Date.now()); };
  function colors() {
    const css = getComputedStyle(document.documentElement), rgb = (k) => [1, 3, 5].map((i) => parseInt(css.getPropertyValue(k).trim().slice(i, i + 2), 16) / 255);
    return { sheet: rgb('--sheet'), ink: rgb('--ink'), zhu: rgb('--zhu') };
  }
  let laid = null;
  /** 铺纸 */
  function layPaper() {
    sheetOf(colors().sheet).toBlob((b) => { if (laid) URL.revokeObjectURL(laid); laid = URL.createObjectURL(b); $('scenes').style.backgroundImage = `url(${laid})`; });
  }

  // ———— 搭台、拆台 ————
  async function build(name) {
    const mine = turn, given = R, canvas = $('scenes').appendChild(el('canvas', { hidden: true, className: name }));
    let scene = null;
    try {
      const { create } = await import(`./${name}/index.js`);
      scene = await create(canvas, given, { calm: calm(), night: dark.matches, colors: colors(), frame, onBeat: ({ bpm, k }) => { if (bpm !== null) sound.beat(bpm, k); } });
    } catch (e) { canvas.remove(); throw e; }
    const one = { name, canvas, scene, struck: false };
    if (mine !== turn) { strikeOne(one); return null; }   // 等它的工夫换了别的书
    if (R !== given) scene.read(R);
    canvas.addEventListener('webglcontextlost', (e) => { if (!one.struck) { e.preventDefault(); lost(); } });
    cast.set(name, one);
    return one;
  }
  function strikeOne(one) { one.struck = true; try { one.scene.destroy(); } catch (e) { console.error(e); } one.canvas.remove(); }
  function strike() { turn++; for (const one of cast.values()) strikeOne(one); cast = new Map(); on = off = holder = null; }

  /** 收起来，说一句为什么，别的都不受影响 */
  function fold(e) {
    console.error(e);
    dead = true; strike(); veil(false); hide();
    if (loud) hush();
    $('folded').hidden = false;
    if (M.by !== 'hand') M.clear();
  }
  function hush() { loud = sound.toggle(); $('sound').setAttribute('aria-pressed', loud); }
  function hide() { root.hidden = true; document.body.classList.remove('staged'); }
  const guard = (f) => { try { return f(); } catch (e) { fold(e); return undefined; } };

  /** 显卡把画布收走了：重新搭一次。刚搭好又被收走，就不硬撑了 */
  function lost() {
    const again = performance.now() - lostAt < 10e3, name = on?.name;
    lostAt = performance.now();
    if (again || !name) return fold(new Error('画布接连被显卡收走'));
    const was = veiled;
    strike(); veil(false); raising = true;
    const mine = turn; setTimeout(() => { if (!dead && mine === turn) raise(name, was); }, 300);   // 等的工夫换了别的书，那边自己会搭
  }

  async function raise(name, fresh) {
    raising = true;
    try {
      const one = await build(name);
      if (!one) return;
      raising = false;
      cut(one);
      if (HOOK.at !== null) return freeze();
      if (veiled) return open();
      one.scene.seek(M.t, 'jump'); one.scene.enter(null); dirty = true;
      if (fresh) arrive();
    } catch (e) { fold(e); }
  }
  /** 台上只留这一幕，不演过程 */
  function cut(one) { on = one; off = null; give(one); reveal(); settle(one.name); dirty = true; }
  /** 圆里那句话交给这一幕。永远只有一幕在画它，不会叠成两个，也不会有一刻没人画 */
  function give(one) { for (const x of cast.values()) x.scene.hold(x === one); holder = one; }
  function reveal() {
    const { name } = on;
    root.dataset.scene = name;
    for (const one of cast.values()) one.canvas.hidden = one !== on && one !== off;
    for (const b of root.querySelectorAll('[data-to]')) b.setAttribute('aria-pressed', b.dataset.to === name);
  }

  // ———— 开场 ————
  /** 要不要演。搭台要一会儿，得先定下来：要演就一开始别亮出标题和按钮，不然会先闪一下 */
  const premiere = () => !R.live && !calm() && HOOK.scrub === null && HOOK.scene === 'drop' && M.by === null && !opened().includes(R.id);
  function veil(yes) { veiled = yes; root.classList.toggle('veiled', yes); document.body.classList.toggle('opening', yes); $('skip').hidden = !yes; }
  function open() {
    const s = R.landing();
    remember(R.id); veil(true);
    M.rest(s.t0);
    on.scene.seek(s.t0, 'jump');
    on.scene.open(s, R.bpm((s.t0 + s.t1) / 2));
  }
  /** 落定了：标题、线、按钮浮出来，从这一句接着往下读 */
  function arrive() {
    veil(false); pulse.restart();
    if (HOOK.scrub !== null) return M.put(R.t0 + HOOK.scrub * (R.t1 - R.t0));
    if (M.by === null && !calm()) M.play();
  }
  function skip() {
    if (!on) return veil(false);   // 台还没搭好就不想看了：搭好直接上场
    guard(() => on.scene.skip());
    if (dead) return;
    document.body.classList.add('hurried'); setTimeout(() => document.body.classList.remove('hurried'), 2700);
    arrive();
  }
  async function replay() {
    if (veiled || !on || R.live || calm()) return;
    const drop = cast.get('drop') ?? await build('drop').catch(fold);
    if (!drop || dead) return;
    cut(drop); scrollTo({ top: 0 });
    guard(open);
  }
  function freeze() {
    const s = R.landing();
    frozen = true; veil(true); M.rest(s.t0); on.scene.open(s, R.bpm((s.t0 + s.t1) / 2));
    for (let i = Math.round(HOOK.at / STEP); i > 0; i--) on.scene.step(STEP);
    on.scene.draw();
    if (!on.scene.opening) veil(false);
  }

  // ———— 换幕 ————
  async function change(name) {
    if (!on || veiled || name === on.name) return;
    const from = on; let next = cast.get(name);
    if (!next) {
      root.setAttribute('aria-busy', 'true');
      try { next = await build(name); } catch (e) { console.error(e); const b = root.querySelector(`[data-to=${name}]`); b.disabled = true; b.title = '这台机器画不出这一幕'; }
      root.removeAttribute('aria-busy');
    }
    if (!next || on !== from || veiled) return;
    guard(() => {
      on = next; off = from; from.wiped = false;
      next.scene.seek(M.t, 'jump');
      const out = from.scene.leave(name), into = next.scene.enter(from.name);
      handAt = holder === next ? 0 : time + (out.hand ?? into.hand);   // 换到一半又换回来，那句话还没交出去，就不用交了
      offUntil = Math.max(time + out.secs, handAt);
      if (calm()) return cut(next);
      next.scene.step(0); next.scene.draw();   // 画布上还留着上回下场时的样子，先画好新的再亮出来
      reveal(); moveMeta(name, Math.max(out.secs, into.secs)); dirty = true;
    });
  }
  /** 时间和心率直接待在这一幕该在的地方，没演完的淡入淡出不要了 */
  function settle(name) { const meta = $('meta'); for (const a of meta.getAnimations()) a.cancel(); meta.dataset.at = name; }
  /** 时间和心率从圆里挪到右上角，或者挪回来。换幕时满屏都是字，先收起来，等字落得差不多了再在新地方出来 */
  function moveMeta(name, secs) {
    const meta = $('meta');
    if (calm()) return settle(name);
    const { opacity } = getComputedStyle(meta);   // 换到一半又换的，从现在的深浅接着来
    for (const a of meta.getAnimations()) a.cancel();
    meta.animate([{ opacity }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).onfinish = () => {
      settle(name);
      meta.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, delay: Math.max(0, secs * 1000 - 700), fill: 'backwards', easing: 'ease-out' });
    };
  }

  // ———— 圆里的字、底下的线 ————
  let rolled = -9;
  function words() {
    if (M.t === null || !R.sents.length) return;
    const i = R.sentenceAt(M.t), s = R.sents[i], bpm = heartNow(), at = clock(M.t);
    if (shown.at !== at || shown.i !== i) { shown.at = at; shown.i = i; $('time').textContent = at; tell(at, bpm, s); }
    under(s.text);
    const beat = bpm === null ? '' : String(Math.round(bpm));
    if (shown.bpm !== beat) {
      $('beat').hidden = !beat;
      if (beat) roll($('bpm'), beat, calm() || time - rolled < 0.3);
      shown.bpm = beat; rolled = time;
    }
    const late = M.heartAt === M.t ? 0 : Math.round((M.t - M.heartAt) / 1000), aside = !R.hr.length ? '' : late > 1 ? `心率是 ${late} 秒前的` : beat ? '' : M.by === 'now' ? '等手环同步' : '这会儿没有心率';
    if (shown.aside !== aside) { shown.aside = aside; $('aside').textContent = aside; }
    const note = s.marks.filter((m) => m.type === 'note' && m.note).at(-1)?.note ?? '';
    if (shown.note !== note) { shown.note = note; write(note); }
  }
  /** 批注、心率、时间贴着圆底放。那句话长得占到底下来了，就跟着往下让，不压在字上 */
  function under(text) {
    const key = `${frame.cy}|${frame.r}|${text}`;
    if (shown.under === key) return;
    shown.under = key;
    const f = fitSentence(text, frame.r);
    root.style.setProperty('--low', `${Math.round(frame.cy + f.lines.at(-1).y + f.fs * 0.6 + 6)}px`);
  }
  /** 批注像刚写上去的，从左往右 */
  function write(note) {
    const n = $('note');
    n.textContent = note;
    if (note && !calm()) n.animate([{ clipPath: 'inset(-20% 100% -20% 0)' }, { clipPath: 'inset(-20% 0 -20% 0)' }], { duration: 260 + 60 * Math.min(20, note.length), easing: 'cubic-bezier(.4,0,.6,1)' });
  }
  function tell(at, bpm, s) {
    const a = $('axis');
    a.setAttribute('aria-valuemax', Math.round((R.t1 - R.t0) / 1000));
    a.setAttribute('aria-valuenow', Math.min(Math.round((R.t1 - R.t0) / 1000), Math.round((M.t - R.t0) / 1000)));
    a.setAttribute('aria-valuetext', M.by === 'now' ? '正在读，跟着现在走' : `${at}，第 ${s.page} 页，${bpm === null ? '' : `心率 ${Math.round(bpm)}，`}大概读到：${s.text}`);
  }
  function buttons() {
    const now = M.by === 'now', going = M.by === 'play';
    $('play').hidden = now; $('play').textContent = going ? '停' : '接着读';
    $('tonow').hidden = now || !R?.live; $('replay').hidden = !!R?.live || calm();
  }
  function legend() {
    const steps = R.hr.slice(1).map((p, i) => p.t - R.hr[i].t).sort((a, b) => a - b), every = Math.max(1, Math.round((steps[steps.length >> 1] ?? 0) / 1000));
    $('key').textContent = R.hr.length ? `心率，每 ${every} 秒左右一个数。一下一下的心跳是按它推算的` : R.live ? '还没有心率，手环同步了会自己补上' : '这次没有心率，只有翻过的页';
    root.classList.toggle('nohr', !R.hr.length);
  }

  // ———— 一帧一帧 ————
  function step(dt, took) {
    if (!on || frozen) return;
    time += dt;
    guard(() => {
      if (stale) { stale = false; if (!veiled) on.scene.seek(M.t, 'jump'); }
      if (holder !== on && time >= handAt) give(on);
      if (!calm() || dirty) for (const one of [off, on]) if (one) { one.scene.step(dt); one.scene.draw(); one.canvas.classList.add('lit'); }
      dirty = false;
      if (off && time >= offUntil) {
        if (!off.wiped) off.wiped = true;   // 句子已经交出去了。擦掉它的这一帧得真的上了屏，下一帧才能收，不然下次一亮出来还是旧的
        else { off = null; reveal(); on.scene.seek(M.t, 'play'); }   // 换幕时落下的时间补上
      }
      if (veiled) { if (!on.scene.opening) arrive(); return; }
      if (line.full(Date.now())) ruleLine();
      lineAt(calm() ? 9 : time - beatAt); words(); hands.coast(dt);
    });
    ease(took);
  }
  /** 显卡吃力：降一次清晰度，只降一次 */
  function ease(took) {
    slow = Math.min(99, Math.max(0, slow + (took > 0.026 ? 1 : -2)));
    if (slow < 45 || thrift < 1) return;
    thrift = 0.65; frame = measure(); guard(() => { for (const one of cast.values()) one.scene.resize(frame); });
  }
  function beat(b) {
    if (veiled) return;
    beatAt = time; sound.beat(b.bpm, b.k);
    if (on && !calm()) guard(() => on.scene.beat(b));
  }
  const part = { el: root, frame: step, beat };
  pulse.join(part);
  // 舞台滚出去了，书桌上听得见就接着响
  pulse.join({ el: $('chart'), beat: (b) => { if (!part.on) sound.beat(b.bpm, b.k); } });

  let sentence = -1, by = null;
  M.on((t, how) => {
    if (M.by !== by) { by = M.by; buttons(); }
    if (!on || veiled || t === null) return;
    if (!part.on) { stale = true; return; }
    if (off && how === 'play') return;   // 换幕的两三秒里不往下读，不然圆里那句换到一半又换了
    const i = R.sentenceAt(t);
    if (calm() && how === 'play' && i === sentence) return;   // 不要动画的人：一句一换，不一帧一帧挪
    if (off && how !== 'play' && on.name === 'river') handAt = 0;   // 换幕时又拨了时间：河马上去够新的那一句，圆里的就不留了
    sentence = i; dirty = true;
    guard(() => { on.scene.seek(t, calm() && how === 'play' ? 'step' : how); off?.scene.seek(t, how); });
  });

  // ———— 外面变了 ————
  let sized = 0;
  const resized = () => { clearTimeout(sized); sized = setTimeout(resize, 90); };
  function resize() {
    if (root.hidden) return;
    const was = JSON.stringify(frame);
    layout(); lineAt(9);
    if (JSON.stringify(frame) === was) return;
    guard(() => { for (const one of cast.values()) one.scene.resize(frame); if (off) cut(on); }); dirty = true;
  }
  new ResizeObserver(resized).observe(root); addEventListener('resize', resized);   // 挪到另一块屏幕上，尺寸没变，清晰度变了
  dark.addEventListener('change', () => { dirty = true; layPaper(); guard(() => { for (const one of cast.values()) one.scene.paint(colors(), dark.matches); }); });
  still.addEventListener('change', () => { if (on) { const name = on.name; strike(); veil(false); buttons(); raise(name, false); } });

  for (const b of root.querySelectorAll('[data-to]')) b.onclick = () => change(b.dataset.to);
  $('play').onclick = () => M.by === 'play' ? M.hold() : M.play(true);
  $('tonow').onclick = () => M.release();
  $('replay').onclick = replay;
  $('sound').onclick = hush;
  layPaper();
  const hands = takeHands(root, M, { scene: () => on?.scene, line: () => line, change, skip, veiled: () => veiled, near: () => part.on && root.getBoundingClientRect().bottom > innerHeight / 2 });

  return {
    /** 舞台现在开着吗 */
    get up() { return !root.hidden; },
    /** 换了一次阅读，或者同一次阅读来了新数据 */
    show(next) {
      const same = R?.id === next.id;
      R = next;
      if (dead) return;
      if (!R.sents.length) { strike(); hide(); return; }
      root.hidden = false; document.body.classList.add('staged');
      if (M.t === null) M.rest(R.landing().t0);
      shown = same ? shown : {}; legend(); buttons(); layout(); words(); lineAt(9); dirty = true;
      if (!same || (!on && !raising)) { strike(); veil(premiere()); raise(HOOK.scene, true); }
      else guard(() => { for (const one of cast.values()) one.scene.read(R); });
    },
  };
}
