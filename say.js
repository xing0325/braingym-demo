// 顶上那句总结怎么说。只看一次阅读，所以永远只说“这一次”，不下定论。
import { lasted } from './dom.js';

const chance = (p) => p < 0.001 ? '不到 0.1%' : `${(p * 100).toFixed(1)}%`;
/** 断了几次：合上设备，或者在一页上停住了 */
export const timesBroken = (S) => S.breaks.length + S.visits.filter((v) => !v.open && v.flags.includes('stall')).length;
export const readFor = (S) => S.visits.reduce((n, v) => n + v.active_ms, 0);

/** 返回 [大字, 小字]。bodies = 现在接着哪些身体来源 */
export function say(S, bodies) {
  const c = S.coupling, tiny = '真人的反应可能每分钟不到 1 次，';
  if (!S.tracks.some((t) => t.metric === 'hr')) return ['这次还没有心率。', bodies.some((b) => !!b.simulated === S.simulated && b.state !== 'needs_auth') ? '手环同步之后会自己补上，不用守着。' : '手环还没有连上。点上面的“连接”，最近几天的会自己补上。'];
  if (!c) {
    const n = timesBroken(S);
    return [`${S.live ? '正在读，已经读了' : '这次读了'} ${lasted(readFor(S))}，${n ? `断了 ${n} 次` : '中间没有断'}。`, '想看心跳有没有跟着情节走，要先给这本书做一份刻度，就是给每一段标一个张力。做法见项目文件夹里的 docs/接口.md。'];
  }
  // 边读边算，看的次数多了总会碰巧像一回，所以读完才算
  if (S.live) return ['还在读，读完再算。', '读完会看一看，心跳有没有跟着情节走。'];
  if (c.flat) return ['这次读到的地方张力都一样，没有起伏可以比。', '刻度书给这几段标的是同一个数。标出高低来才能比。'];
  if (!c.enough) return ['读得还不够久，先不下结论。', '至少要三分钟连着的心率。'];
  const fake = S.simulated ? `这是假人，心跳跟不跟情节走是写程序时定的，这里只能看系统认不认得出来。${tiny}方向也不一定，别拿这个当预期。` : '';
  if (c.p < 0.05) return [`这一次，紧张的地方心跳偏${c.r > 0 ? '快' : '慢'}。`, `相关 ${c.r.toFixed(2)}。把心率整段错开再比，碰巧这么像的机会：${chance(c.p)}。只有一次，不算数，要好几次都这样才算。${fake}`];
  return ['这次还看不出心跳和情节有没有关系。', `相关 ${c.r.toFixed(2)}，碰巧就有 ${chance(c.p)} 的机会这么像。只比了 ${c.minutes.toFixed(0)} 分钟。${fake || `${tiny}读一次常常测不出来，要攒几十个小时。`}`];
}
