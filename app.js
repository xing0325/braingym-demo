import { $, el, patch, seal, clock, day, ago, lasted, signed, FLAG } from './dom.js';
import { toSheets, pageLines, paperSize, pageNotes, wholeText, wordsOf } from './text.js';
import { drawChart } from './chart.js';
import { say, readFor, timesBroken } from './say.js';
import { readingOf } from './stage/reading.js';
import { makeMoment } from './stage/moment.js';
import { makePulse } from './stage/pulse.js';
import { makeStage } from './stage/stage.js';
import { roll } from './stage/digits.js';
import { calm, firstSeen, stamp, turnPage, draw } from './stage/motion.js';

let state = null, S = null, R = null, sheets = [], chart = null;
let chosen = null;   // 我挑的那一次。null = 跟着最新的
let hover = null;    // 图上正指着的时刻。只有图和旁边那一页看它，不算数，手拿开就回到此刻

const M = makeMoment(), pulse = makePulse(M), stage = makeStage(M, pulse);

// ———— 取数据 ————
async function refresh() {
  state = await (await fetch('/api/state')).json();
  drawPipes(); drawWrong();
  const list = state.sessions.filter((s) => s.pages);
  // 上手说明一直留到有了我自己的阅读。假人正在演的时候不挡着它
  $('empty').hidden = list.some((s) => !s.simulated) || (!!list.length && state.bodies.some((b) => b.simulated && b.polled));
  const bare = (yes) => { $('main').hidden = $('pick').parentElement.hidden = yes; };
  if (!list.length) { bare(true); S = null; return; }
  if (M.mine && S && S.id !== list[0].id) chosen = S.id;   // 自己看着的时候又开了一本，不把人拽走
  const id = list.some((s) => s.id === chosen) ? chosen : list[0].id;
  const r = await fetch(`/api/session?id=${encodeURIComponent(id)}`);
  if (!r.ok) return;
  const next = await r.json(), other = S?.id !== next.id;
  S = next; sheets = toSheets(S); R = readingOf(S, sheets);
  M.load(R); bare(false);   // 数据到手了才露出来，不先闪一下空表格
  if (other) hover = null;
  drawPicker(list); drawSeals(); drawSummary(); drawBook(); drawTable(); redraw(); stage.show(R); point();
  if (other) greet();
}
let busy = false, again = false, asked = 0;
async function update() { if (busy) { again = true; return; } busy = true; asked = Date.now(); try { await refresh(); } catch (e) { console.error(e); } busy = false; if (again) { again = false; update(); } }

const named = (s) => s.title ?? '没有书名', began = (s) => `${day(s.t0)} ${clock(s.t0, false)}`;
function drawPicker(list) {
  patch($('pick'), list.map((s, i) => el('option', { value: i ? s.id : '', textContent: `${i ? '' : '最新　'}${began(s)}　${named(s)}${s.simulated ? '（假）' : ''}` })));
  $('pick').value = S.id === list[0].id ? '' : S.id;
  $('title').textContent = named(S); $('began').textContent = `${began(S)}${S.live ? '，正在读' : ''}`;
}
$('pick').onchange = (e) => { chosen = e.target.value || null; M.release(); update(); };

/** 页面上写死的几个“假”章，按这次的数据决定盖不盖 */
function drawSeals() {
  const fake = S.simulated || S.tracks.some((t) => t.simulated);
  for (const n of document.querySelectorAll('[data-fake]')) n.hidden = !fake;
}

function drawPipes() {
  const item = (fake, name, ...under) => el('li', {}, el('span', {}, fake ? seal() : null, name), ...under);
  const small = (text) => el('small', { textContent: text }), why = (text) => el('small', { className: 'why', textContent: text });
  patch($('pipes'), [
    ...state.devices.slice(0, 2).map((d) => item(d.simulated, d.model ?? d.kind, small(ago(d.last_seen)))),
    ...state.bodies.map((b) => item(b.simulated, b.label,
      ...(b.state === 'needs_auth' ? [el('a', { href: `/connect/${b.id}`, textContent: b.last_sample ? '重新连接' : '连接' }), b.error ? why(b.error) : null]
        : [b.state === 'error' ? why(b.error) : small(b.last_sample ? `${b.polled ? '心率到 ' : ''}${ago(b.last_sample)}` : '还没有数据')]))),
  ]);
}

/** 写坏了的刻度书。和看的是哪一次无关，一直摆着，改好了才消失 */
function drawWrong() {
  patch($('wrong'), state.scale_errors.map((e) => el('li', { textContent: `刻度书 ${e.file} 没有用上：${e.error}` })));
  $('wrong').hidden = !state.scale_errors.length;
}

// ———— 总结 ————
function drawSummary() {
  const done = S.visits.filter((v) => !v.open), sum = (a) => a.reduce((x, y) => x + y, 0), flows = done.filter((v) => v.flow !== null);
  drawFacts([
    ['读了', lasted(readFor(S))],
    ['翻过', `${new Set(S.visits.map((v) => v.page)).size} 页`],
    ['每分钟', done.length ? `${Math.round(sum(done.map((v) => v.chars)) / (sum(done.map((v) => v.active_ms)) / 60e3))} 字` : '—'],
    ['断了', `${timesBroken(S)} 次`],
    ['节奏稳', flows.length ? `${Math.round(sum(flows.map((v) => v.flow * v.active_ms)) / sum(flows.map((v) => v.active_ms)))}` : '—'],
  ]);
  const [big, more] = say(S, state.bodies);
  if ($('say').textContent !== big) $('say').replaceChildren(...big.split(/(心跳|心率)/).flatMap((t, i) => i % 2 ? [...t].map((ch) => el('em', { textContent: ch })) : t));
  $('more').textContent = more;
}
/** 数字变了，只动变了的那一位 */
function drawFacts(facts) {
  const box = $('facts');
  if (!box.children.length) box.append(...facts.map(([k]) => el('div', {}, el('dt', { textContent: k }), el('dd', {}, el('b'), el('span')))));
  facts.forEach(([, v], i) => { const [b, unit] = box.children[i].querySelector('dd').children, [n, u = ''] = v.split(' '); roll(b, n, calm()); unit.textContent = u; });
}

// ———— 书 ————
let paper = null, inked = [], book = null;   // 左边现在摆着哪张纸、墨正停在哪几个字上、摆的是哪一次阅读
function drawBook() {
  const { cols, rows } = S.visits.length ? paperSize(sheets) : { cols: 1, rows: 1 };
  for (const [k, v] of [['--cols', cols + 0.1], ['--rows', rows]]) $('paper').style.setProperty(k, v);
  $('notes').hidden = !S.live && !sheets.some((p) => pageNotes(p).length);
  const at = inked.map((n) => n.dataset.s);
  blot(); patch($('text'), wholeText(S, sheets));
  paper = book === S.id && paper ? sheets[paper.n] : null;
  if (paper) layPage();
  if (paper && at.length) ink(at[0]);   // 墨马上放回原处，不然每来一次数据就要重新洇一遍
  book = S.id;
}
const blot = () => { for (const n of inked) n.classList.remove('near'); inked = []; };
function ink(key) { blot(); inked = [...document.querySelectorAll(`#page [data-s="${key}"], #text [data-s="${key}"]`)]; for (const n of inked) n.classList.add('near'); }
function layPage() { patch($('page'), paper ? pageLines(paper) : []); patch($('notes'), paper ? pageNotes(paper) : []); }

// ———— 指到某一刻：左边翻到那一句 ————
let drawnFor = null, watching = null;   // 哪一次阅读的图已经画给人看过了
function redraw() {
  const now = Date.now();
  chart = drawChart($('chart'), S, now, drawnFor === S.id); chart.tick(now);
  watching?.();
  const mine = chart;
  watching = drawnFor === S.id ? null : firstSeen($('chart'), () => { drawnFor = S.id; watching = null; draw(mine.pen, mine.width); });
}

const visitAt = (t) => S.visits.findLast((v) => t >= v.t0) ?? S.visits[0];
/** 这一刻读的是哪一句。翻到了没有字的一页，就没有 */
const sentenceAt = (t, v) => { const s = R.sents[R.sentenceAt(t)]; return s && S.visits[s.visit] === v ? s : null; };
function point() {
  const t = hover ?? M.t, following = M.by === 'now' && hover === null;
  const v = t === null ? S.visits[0] : visitAt(t), s = t === null || !v ? null : sentenceAt(t, v);
  if ((v?.sheet ?? null) !== paper) {
    const to = v?.sheet ?? null, swap = () => { paper = to; layPage(); $('notes').scrollTop = 0; };
    if (paper && to) turnPage($('paper'), to.n > paper.n, swap); else swap();
  }
  const key = s && `${paper.n}:${s.c0}`;
  if (!s) blot(); else if (inked[0]?.dataset.s !== key || !inked.every((n) => n.isConnected)) ink(key);
  for (const id of ['page', 'text']) $(id).classList.toggle('lit', !!s);
  $('where').textContent = v ? `第 ${v.page} 页，共 ${v.pages} 页` : '没有停在哪一页';
  $('when').textContent = t === null ? clock(S.t0) : clock(t);
  $('doing').textContent = following ? '大概读到这儿' : t !== null && R.shut(t) ? '合上了' : '';
  $('doing').classList.toggle('on', following);
  drawFree();
  const said = s ? wordsOf(paper, s.c0, s.c1) : '';
  $('said').textContent = said;
  chart.point(t, s, { following, pinned: M.by === 'hand' && hover === null });
  tell(t, v, said, following);
}
function tell(t, v, said, following) {
  const c = $('chart');
  c.setAttribute('aria-valuemax', Math.round((S.t1 - S.t0) / 1000));
  if (following) return c.setAttribute('aria-valuetext', '正在读，跟着现在走');
  c.setAttribute('aria-valuenow', Math.round(((t ?? S.t0) - S.t0) / 1000));
  c.setAttribute('aria-valuetext', said ? `${clock(t)}，第 ${v.page} 页，大概读到：${said}` : '还没指到哪一刻');
}
/** 书桌上只有一个按钮：在走就停下，正在读的回到现在，读完的接着往下读。没有舞台就只能松开 */
function drawFree() {
  const b = $('free'), can = M.by === 'play' ? '停' : S.live ? '回到现在' : stage.up ? '接着读' : '松开';
  b.hidden = M.by === 'now' || (can === '松开' && M.by !== 'hand');
  b.textContent = can;
}
$('free').onclick = () => {
  if (M.by === 'play') M.hold(); else if (S.live) M.release(); else if (stage.up) M.play(true); else M.clear();
  if ($('free').hidden) plot.focus({ preventScroll: true });
};

/** 自己往前走的时候，一秒看十次就够了；换了一句，马上跟上 */
let looked = 0, last = null;
M.on((t, how) => {
  if (!chart || M.R !== R) return;
  const s = t === null ? null : R.sentenceAt(t), now = performance.now();
  if (how === 'play' && s === last && M.by !== 'hand' && now - looked < 100) return;
  looked = now; last = s; point();
});

const pin = (t) => { hover = null; M.put(t, 'step'); };
const plot = $('chart'), left = () => plot.getBoundingClientRect().left;
pulse.join({ el: plot, beat: (b) => { if (hover === null) chart?.beat(b.k); } });
let touched = null;   // 手指按下的位置
plot.addEventListener('pointerdown', (e) => { touched = e.pointerType === 'mouse' ? null : e.clientX; });
plot.addEventListener('pointermove', (e) => { if (S) { hover = chart.inv(e.clientX - left()); point(); } });
plot.addEventListener('pointerleave', () => { if (S && M.t !== null) { hover = null; point(); } });   // 哪一刻都没定过：手拿开，页还停在刚才那儿
plot.addEventListener('pointerup', (e) => { if (S && touched !== null && Math.abs(e.clientX - touched) > 8) pin(chart.inv(e.clientX - left())); });
plot.addEventListener('pointercancel', () => { if (S) { hover = null; point(); } });   // 手指其实是想滚页面
plot.addEventListener('click', (e) => { if (S) pin(chart.inv(e.clientX - left())); });
plot.addEventListener('keydown', (e) => {
  if (!S?.visits.length || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = hover ?? M.t ?? -Infinity, list = e.key.startsWith('Page') ? S.visits.map((v) => v.sentences[0]).filter(Boolean) : R.sents, i = list.findLastIndex((s) => s.t0 <= t);
  const go = { ArrowLeft: i - 1, ArrowRight: i + 1, PageUp: i - 1, PageDown: i + 1, Home: 0, End: list.length - 1 }[e.key];
  if (e.key === 'Escape') { hover = null; if (stage.up) M.release(); else M.clear(); }
  else if (e.key === ' ' && stage.up) $('free').click();
  else if (go === undefined || !list.length) return;
  else pin(list[Math.min(list.length - 1, Math.max(0, go))].t0);
  e.preventDefault();
});
for (const id of ['page', 'text']) $(id).addEventListener('click', (e) => {
  const n = e.target.closest('[data-s]');
  if (!n || !getSelection().isCollapsed) return;
  const [p, c] = n.dataset.s.split(':').map(Number);
  pin(sheets[p].sentences.find((s) => s.c0 === c).t0);
  if (id === 'text') plot.scrollIntoView({ block: 'center' });
});

function drawTable() {
  const note = (m) => ({ highlight: '划线', note: `批注：${m.note}`, lookup: `查词：${m.word}`, unhighlight: '删划线' })[m.type];
  patch($('rows'), S.visits.map((v) => el('tr', {}, ...[v.page, clock(v.t0), Math.round(v.active_ms / 1000), v.chars, v.open ? '—' : Math.round(v.chars / (v.active_ms / 60e3)), v.flow ?? '—', v.hr === null ? '—' : signed(v.hr),
    [...v.flags.map((f) => FLAG[f]), ...v.marks.map(note)].join('，')].map((c) => el('td', { textContent: c })))));
}

/** 换了一次阅读，头一回露出来：总结那句话上的朱点按这次的心跳一颗一颗落下来，假章盖下去 */
let greeting = null;
function greet() {
  const box = document.querySelector('.verdict'), bpm = R.lo === null ? 60 : (R.lo + R.hi) / 2;
  greeting?.(); box.classList.add('waiting');
  box.style.setProperty('--beat', `${(60 / bpm).toFixed(2)}s`);
  greeting = firstSeen(box, () => { box.classList.remove('waiting'); const big = box.querySelector('.jia'); if (!big.hidden) stamp(big, box); });
}

const stream = new EventSource('/api/stream');
stream.onmessage = () => { $('off').hidden = true; update(); };
stream.onerror = () => { $('off').hidden = false; };
new ResizeObserver(() => { if (S) { redraw(); point(); } }).observe(plot);
setInterval(() => {
  if (!S?.live) return;
  const now = Date.now();
  if (chart.full(now)) { redraw(); point(); } else chart.tick(now);
  M.tick(0);
  if (!document.hidden && now - asked > 5e3) update();   // 正在读的时候勤快些，舞台才跟得上读到的那一句
}, 500);
setInterval(() => { if (state) drawPipes(); }, 5000);
setInterval(update, 30e3);
