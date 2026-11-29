// 重算後名次變了就說原因（2026-11-29 Austin：三峽去國父紀念館，先推台鐵，改成公車後公車分數反而比台鐵高，看起來矛盾）。
// 分數每一輪都用當下的即時資料重算；同一段行程前後兩輪的第一名換人時，照資料說哪裡變了（不猜、不說分數算錯）。
// 純函式（node:test 可測），畫面在 pages/agent.js。

const WAIT_JUMP = 5; // 等車時間差 5 分以上才算「變了」

const ZH = {
  found: (n, w) => `${n} 剛剛還不知道車什麼時候來，現在查到了（等約 ${w} 分）`,
  lost: (n) => `${n} 現在查不到到站時間`,
  left: (n, w) => `${n} 剛剛那班開走了，下一班要等約 ${w} 分`,
  longer: (n, a, b) => `${n} 要等的時間從約 ${a} 分變成 ${b} 分`,
  sooner: (n, w) => `${n} 的車快到了（等約 ${w} 分）`,
  out: (n, why) => `${n} 這次不列入（${why}）`,
  states: '您說的狀況不一樣了',
  data: '即時資料更新了',
  lead: (r, b, a) => `重新查了一次：${r}，所以「${b}」排到「${a}」前面。`,
  sep: '；',
};
const EN = {
  found: (n, w) => `${n} had no arrival time a moment ago; now it does (about ${w} min wait)`,
  lost: (n) => `${n} has no arrival time right now`,
  left: (n, w) => `the ${n} I had in mind just left; the next one is in about ${w} min`,
  longer: (n, a, b) => `the wait for ${n} went from about ${a} to ${b} min`,
  sooner: (n, w) => `${n} is almost here (about ${w} min wait)`,
  out: (n, why) => `${n} is left out this time (${why})`,
  states: 'what you told me changed',
  data: 'the live data changed',
  lead: (r, b, a) => `I checked again: ${r}, so ${b} now ranks above ${a}.`,
  sep: '; ',
};

const wait = (o) => (Number.isFinite(o?.waitMin) ? Math.round(o.waitMin) : null);
const sameStates = (a = [], b = []) => a.length === b.length && a.every((s) => b.includes(s));
/** 這班車有沒有換（台鐵、高鐵的車次或出發時間；其他方式沒有班次就看等車時間） */
const trainChanged = (p, c) => (p?.train && c?.train ? JSON.stringify(p.train) !== JSON.stringify(c.train) : p?.leaveAt && c?.leaveAt ? p.leaveAt !== c.leaveAt : false);

/**
 * 同一段行程（目的地相同）前後兩輪，第一名換人時的一句說明；沒換、不是同一段、找不到可比的方案時回 null。
 * @param {object|null} prev 上一輪的 decision 事件（options、ranked、excluded、states、to）
 * @param {object|null} cur 這一輪的 decision 事件
 * @param {'en'|null} [lang]
 * @returns {string|null}
 */
export function rankChange(prev, cur, lang = null) {
  if (!prev || !cur || !prev.to || prev.to !== cur.to) return null;
  const T = lang === 'en' ? EN : ZH;
  const ids = (d) => (d.ranked || []).map((r) => r.id);
  const pr = ids(prev), cr = ids(cur);
  const shared = cr.filter((id) => pr.includes(id));
  const opt = (d, id) => (d.options || []).find((o) => o.id === id) || null;
  const nameOf = (id) => opt(cur, id)?.name || opt(prev, id)?.name || id;
  const a = pr[0]; // 上一輪的第一名
  if (!a) return null;
  // 上一輪的第一名這次被排除（會遲到、您說不要…）
  if (!cr.includes(a)) {
    const ex = (cur.excluded || []).find((x) => x.id === a);
    const b = cr[0];
    return ex && b ? T.lead(T.out(nameOf(a), ex.why), nameOf(b), nameOf(a)) : null;
  }
  if (shared.length < 2) return null;
  const order = (list) => list.filter((id) => shared.includes(id));
  const b = order(cr)[0]; // 這一輪的第一名（兩輪都有的方案裡）
  if (!b || b === a) return null;
  const [pa, ca, pb, cb] = [opt(prev, a), opt(cur, a), opt(prev, b), opt(cur, b)];
  const why = [];
  if (pb?.etaUnknown && !cb?.etaUnknown && wait(cb) != null) why.push(T.found(nameOf(b), wait(cb)));
  if (!pa?.etaUnknown && ca?.etaUnknown) why.push(T.lost(nameOf(a)));
  if (wait(ca) != null && wait(pa) != null && wait(ca) - wait(pa) >= WAIT_JUMP) why.push(trainChanged(pa, ca) ? T.left(nameOf(a), wait(ca)) : T.longer(nameOf(a), wait(pa), wait(ca)));
  if (!why.length && wait(cb) != null && wait(pb) != null && wait(pb) - wait(cb) >= WAIT_JUMP) why.push(T.sooner(nameOf(b), wait(cb)));
  if (!why.length) why.push(sameStates(prev.states, cur.states) ? T.data : T.states);
  return T.lead(why.join(T.sep), nameOf(b), nameOf(a));
}
