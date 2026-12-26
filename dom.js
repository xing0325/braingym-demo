// 小工具：造节点、写时间。外面来的文字只走 textContent。
export const $ = (id) => document.getElementById(id);
export const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null && k !== undefined)); return n; };
export const svg = (tag, attrs = {}, text) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text !== undefined) n.textContent = text; return n; };

/** 只换掉真的变了的那几个孩子。实时更新时，正在看、正在选的地方就不会被打断。 */
export function patch(parent, kids) {
  const old = [...parent.children];
  kids.forEach((k, i) => { if (!old[i]) parent.append(k); else if (!old[i].isEqualNode(k)) old[i].replaceWith(k); });
  old.slice(kids.length).forEach((n) => n.remove());
}

const SG = { timeZone: 'Asia/Singapore', hour12: false };
const format = (o) => { const f = new Intl.DateTimeFormat('zh-CN', { ...SG, ...o }); return (t) => f.format(t); };
const hm = format({ hour: '2-digit', minute: '2-digit' }), hms = format({ hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const day = format({ month: 'numeric', day: 'numeric' });
export const clock = (t, seconds = true) => (seconds ? hms : hm)(t);
export const lasted = (ms) => ms < 60e3 ? `${Math.round(ms / 1000)} 秒` : `${(ms / 60e3).toFixed(1)} 分钟`;
export const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? `${s} 秒前` : s < 3600 ? `${Math.round(s / 60)} 分钟前` : s < 86400 ? `${Math.round(s / 3600)} 小时前` : `${Math.round(s / 86400)} 天前`; };
export const signed = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;

export const FLAG = { stall: '停住了', skim: '翻得很快', back: '往回翻' };
export const seal = () => el('span', { className: 'jia', textContent: '假', title: '这是假人的数据' });
