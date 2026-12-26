// 全页只有一个此刻。舞台、底下的心率线、书桌上的页和图、下面的全文，都看这一个；谁动了它，大家一起动。
export function makeMoment() {
  let R = null, t = null, by = null, mine = false;
  const ears = new Set(), tell = (how) => { for (const f of ears) f(t, how); };
  const set = (next, who, how) => { t = next; by = who; tell(how); };

  const M = {
    /** 几点。null：还没指到哪一刻 */
    get t() { return t; },
    /** 谁定的：'now' 跟着现在，'play' 自己往前读，'hand' 我放在这儿的，null 谁也没动过 */
    get by() { return by; },
    /** 是不是我接手了：拖过、点过、按过停和接着读。接手了，又开一本新书也不把人拽走 */
    get mine() { return mine; },
    get R() { return R; },
    /** 看哪一刻的心率。手环的数总是晚几秒到：正在读的时候用最后那个数，超过一分钟就不算了 */
    get heartAt() {
      const tip = by === 'now' ? R.hr.at(-1)?.t : null;
      return tip && t > tip && t - tip < 60e3 ? tip : t;
    },
    /** how 是怎么到的，见 docs/舞台.md 里的 seek */
    on(f) { ears.add(f); return () => ears.delete(f); },

    /** 换了一次阅读，或者同一次阅读来了新数据。后一种情况，正看着的那一刻不动 */
    load(next, now = Date.now()) {
      const same = R?.id === next.id;
      R = next;
      if (!same) { t = R.live ? now : null; by = R.live ? 'now' : null; mine = false; }
      else if (by === 'now' && !R.live) { t = R.t1; by = null; }   // 刚读完：停在最后那一刻
      else if (by === null && R.live) { t = now; by = 'now'; }     // 又接着读了
    },
    /** 我放到这一刻 */
    put(next, how = 'jump') { if (!R) return; mine = true; set(Math.min(Math.max(next, R.t0), R.live ? Date.now() : R.t1), 'hand', how); },
    /** 舞台自己落在这一刻，不算我动过 */
    rest(next) { set(next, null, 'jump'); },
    play(byHand = false) { if (!R || by === 'now') return; mine ||= byHand; const end = t === null || t >= R.t1; set(end && !R.live ? R.t0 : t ?? R.t0, 'play', end ? 'jump' : 'play'); },
    hold() { if (by !== 'play') return; mine = true; set(t, 'hand', 'play'); },
    /** 松手：正在读的回到现在。读完的就停在这儿 */
    release() { mine = false; if (R?.live) set(Date.now(), 'now', 'jump'); else if (R) set(t, null, 'play'); },
    /** 没有舞台的时候，松手就是哪儿也不指 */
    clear() { if (R?.live) M.release(); else { mine = false; set(null, null, 'jump'); } },

    /** 过了 dt 秒 */
    tick(dt, now = Date.now()) {
      if (by === 'now') return set(now, 'now', 'play');
      if (by !== 'play') return;
      const next = t + dt * 1000, away = R.breaks.find(([a, b]) => next >= a && next < b);   // 合上设备的那几分钟没有字可读，跳过去
      if (away) return set(Math.min(away[1], R.t1), 'play', 'step');
      if (R.live ? next >= now : next >= R.t1) return set(R.live ? now : R.t1, R.live ? 'now' : null, 'play');   // 追上现在了，或者读到头了
      set(next, 'play', 'play');
    },
  };
  return M;
}
