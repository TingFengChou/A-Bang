// 權重敏感度報表（ADR-0010 2026-12-07）：改權重前要看的報表，不是 CI 必過條件（test/decision-sensitivity.test.js 只確保能跑）。
// 資料：示範模式（沒有任何金鑰）、固定時間 2026-11-18（週三）09:00 出發的起訖批次——
//   市區：core/data/landmarks.json 台北市前 34 個地標兩兩配對（1122 組，ADR-0010 PR #119 審查用的同一組）
//   跨城：landmarks.json 的車站，不同縣市兩兩配對
// 每組起訖 × 5 種狀況（沒有狀況、趕時間、想省錢、下雨、帶行李）：
//   1. 每個基本權重 ±10%、±20%（其他不變、再正規化）重算，第一名會不會換
//   2. Pareto 排除前後（ctx.pareto === false 是排除前）：被支配的方案有多常出現、第一名有沒有變、拿掉一個沒勝出的方案時其他方案的先後會不會反轉
// 用法：npm run report:sensitivity -- [--out docs/research/decision-sensitivity.md] [--limit 每批最多幾組]
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decide, CRITERIA, STATES } from '../core/decide.js';
import { planTrip } from '../core/services/trip.js';
import { createServices } from '../core/index.js';
import { LANDMARKS } from '../core/services/places.js';

export const NOW = Date.parse('2026-11-18T08:00:00+08:00'); // 與 test/trip-od.test.js 相同（週三）
export const DEPART = '09:00';
export const FACTORS = [0.8, 0.9, 1.1, 1.2];
export const CASES = [[], ['rush'], ['budget'], ['rain'], ['luggage']];
const stateName = (s) => (s.length ? s.map((k) => STATES[k].label).join('＋') : '沒有狀況');
const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : '—');

/** 起訖批次（市區 1122 組、跨城車站） */
export function batches(limit = Infinity) {
  const items = LANDMARKS.items;
  const city = items.filter((x) => x.city === 'Taipei').slice(0, 34);
  const stations = items.filter((x) => x.kind === 'station');
  const pairs = (list, ok = () => true) => list.flatMap((a) => list.filter((b) => b !== a && ok(a, b)).map((b) => [a, b])).slice(0, limit);
  return [
    { key: 'city', label: '市區（台北市 34 個地標兩兩，1122 組）', pairs: pairs(city) },
    { key: 'intercity', label: '跨城（不同縣市的車站兩兩）', pairs: pairs(stations, (a, b) => a.city !== b.city) },
  ];
}

/** 一組起訖的方案與條件（plan_trip 示範模式；自動判斷的狀況照它的）。
 *  示範的公車、捷運到站時間跟著時鐘轉（core/services/transit-mock.js、metro-mock.js），查的時候把 Date.now 固定在報表時間，結果才能重現；查完還原 */
async function tripOf(svc, from, to) {
  const real = Date.now;
  Date.now = () => NOW;
  try {
    const r = await planTrip(svc, { from, to, departAt: DEPART, now: NOW });
    return { options: r.options, auto: r.states.map((s) => s.key) };
  } finally { Date.now = real; }
}

/** 依先後排的方案 id（拿掉 skip 那一個） */
const order = (r, skip) => r.ranked.map((o) => o.id).filter((id) => id !== skip);

/**
 * 跑整份報表。
 * @param {{ limit?: number }} [opt] limit：每批最多幾組起訖（測試用）
 */
export async function sensitivity({ limit = Infinity } = {}) {
  const svc = createServices({ forceMock: true });
  const out = { batches: [], weights: CRITERIA.map((c) => ({ key: c.key, label: c.label, base: c.base })) };
  for (const b of batches(limit)) {
    const flips = Object.fromEntries(CRITERIA.map((c) => [c.key, Object.fromEntries(FACTORS.map((f) => [f, 0]))]));
    const byState = CASES.map((s) => ({ state: stateName(s), n: 0, fragile: 0, flips: Object.fromEntries(CRITERIA.map((c) => [c.key, 0])) }));
    const list = []; // 會換第一名的案例
    const pareto = { n: 0, withDom: 0, dom: 0, domRoles: {}, bestChanged: [], rr: { before: { all: 0, flips: 0, nd: 0, dom: 0, domFlips: 0 }, after: { all: 0, flips: 0, nd: 0, dom: 0, domFlips: 0 } }, examples: [] };
    let n = 0, fragile = 0;
    for (const [from, to] of b.pairs) {
      const { options, auto } = await tripOf(svc, from, to);
      if (options.length < 2) continue;
      for (const [si, s] of CASES.entries()) {
        const states = [...new Set([...auto, ...s])];
        const ctx = { states, said: s.length > 0 };
        const base = decide(options, ctx);
        if (!base.best) continue;
        n++; byState[si].n++;
        // 1. 權重敏感度
        let hit = false;
        for (const c of CRITERIA) {
          let counted = false; // 依狀況表：每筆資料每個會換第一名的權重各算一次
          for (const f of FACTORS) {
            const w = Object.fromEntries(CRITERIA.map((x) => [x.key, x.key === c.key ? x.base * f : x.base]));
            const r = decide(options, { ...ctx, base: w });
            if (r.best?.id === base.best.id) continue;
            flips[c.key][f]++;
            if (!counted) byState[si].flips[c.key]++;
            counted = true;
            hit = true;
            list.push({ from: from.name, to: to.name, state: stateName(s), key: c.key, f, was: base.best.name, now: r.best?.name, gap: base.ranked[0].score - (base.ranked.find((o) => o.id === r.best?.id)?.score ?? 0) });
          }
        }
        if (hit) { fragile++; byState[si].fragile++; }
        // 2. Pareto 排除前後
        const before = decide(options, { ...ctx, pareto: false });
        const dom = base.ranked.filter((o) => o.dominated);
        pareto.n++;
        if (dom.length) pareto.withDom++;
        pareto.dom += dom.length;
        for (const o of dom) pareto.domRoles[o.role] = (pareto.domRoles[o.role] || 0) + 1;
        if (before.best?.id !== base.best.id) pareto.bestChanged.push({ from: from.name, to: to.name, state: stateName(s), was: before.best?.name, now: base.best.name });
        // 拿掉一個沒勝出的方案，其他方案的先後會不會變（排序反轉）
        const domIds = new Set(dom.map((o) => o.id));
        const nd = (ids) => ids.filter((id) => !domIds.has(id)); // 只看沒被支配的方案之間的先後（被支配的方案在排除後一定排最後，支配它的被拿掉時會回到依分數的位置）
        for (const [tag, ref, run] of [['before', before, (opts) => decide(opts, { ...ctx, pareto: false })], ['after', base, (opts) => decide(opts, ctx)]]) {
          for (const x of options) {
            if (x.id === ref.best.id || !ref.ranked.some((o) => o.id === x.id)) continue; // 硬限制排除的不算
            const r = run(options.filter((o) => o !== x));
            const flipped = order(ref, x.id).join('>') !== order(r).join('>');
            const t = pareto.rr[tag];
            t.all++; if (flipped) t.flips++;
            if (nd(order(ref, x.id)).join('>') !== nd(order(r)).join('>')) t.nd++;
            if (domIds.has(x.id)) { t.dom++; if (flipped) t.domFlips++; }
            if (tag === 'before' && flipped && domIds.has(x.id) && pareto.examples.length < 5) {
              pareto.examples.push({ from: from.name, to: to.name, state: stateName(s), drop: x.name, by: options.find((o) => o.id === base.ranked.find((y) => y.id === x.id).dominated.vs)?.name, with: order(ref, x.id).map((id) => options.find((o) => o.id === id).name), without: order(r).map((id) => options.find((o) => o.id === id).name) });
            }
          }
        }
      }
    }
    out.batches.push({ key: b.key, label: b.label, pairs: b.pairs.length, n, fragile, flips, byState, list, pareto });
  }
  return out;
}

/** 每個權重的「會換第一名」次數（±10%、±20% 任一）與最敏感的權重 */
function weightRank(bt) {
  return CRITERIA.map((c) => ({ c, total: FACTORS.reduce((a, f) => a + bt.flips[c.key][f], 0) })).sort((a, b) => b.total - a.total);
}

/** 報表 Markdown */
export function toMarkdown(rep) {
  const L = [];
  L.push('# 權重敏感度報表（決策引擎 `core/decide.js`）', '');
  L.push(`> 產生：\`npm run report:sensitivity\`（scripts/decision-sensitivity.js）。示範模式、${new Date(NOW).toISOString().slice(0, 10)}（週三）${DEPART} 出發；每組起訖 × ${CASES.length} 種狀況（${CASES.map(stateName).join('、')}）。`);
  L.push('> 改基本權重前先看這份：權重動一點點第一名就換的起訖，代表建議很脆弱（理由句可以說「差不多」，或問一句）。這份是參考，不是 CI 必過條件。ADR-0010。', '');
  L.push('基本權重：' + rep.weights.map((w) => `${w.label} ${w.base}`).join('、'), '');
  for (const bt of rep.batches) {
    const rank = weightRank(bt);
    L.push(`## ${bt.label}`, '');
    L.push(`- 起訖 ${bt.pairs} 組，有兩個以上方案、可比較的「起訖 × 狀況」${bt.n} 筆`);
    L.push(`- 任一個基本權重 ±10% 或 ±20% 就會換第一名：**${bt.fragile} 筆（${pct(bt.fragile, bt.n)}）**`);
    L.push(`- 最敏感的權重：**${rank[0].c.label}**（${rank[0].total} 次）${rank[1] ? `，其次 ${rank[1].c.label}（${rank[1].total} 次）` : ''}`, '');
    L.push('### 第一名會換的比例（每個權重單獨調）', '');
    L.push(`| 權重 | ${FACTORS.map((f) => `×${f}`).join(' | ')} |`, `|---|${FACTORS.map(() => '---:').join('|')}|`);
    for (const { c } of rank) L.push(`| ${c.label}（${c.base}） | ${FACTORS.map((f) => `${bt.flips[c.key][f]}（${pct(bt.flips[c.key][f], bt.n)}）`).join(' | ')} |`);
    L.push('', '### 依狀況', '', '| 狀況 | 筆數 | 會換第一名 | 最常是哪個權重 |', '|---|---:|---:|---|');
    for (const s of bt.byState) {
      const top = Object.entries(s.flips).sort((a, b) => b[1] - a[1])[0];
      L.push(`| ${s.state} | ${s.n} | ${s.fragile}（${pct(s.fragile, s.n)}） | ${top && top[1] ? `${CRITERIA.find((c) => c.key === top[0]).label}（${top[1]}）` : '—'} |`);
    }
    L.push('', `### 會換第一名的案例（${bt.list.length} 次；依分數差由小到大，最多列 40 次）`, '');
    if (bt.list.length) {
      L.push('| 起點 → 終點 | 狀況 | 權重 | 原本 → 換成 | 原本差幾分 |', '|---|---|---|---|---:|');
      for (const x of [...bt.list].sort((a, b) => a.gap - b.gap || Math.abs(1 - a.f) - Math.abs(1 - b.f)).slice(0, 40)) {
        L.push(`| ${x.from} → ${x.to} | ${x.state} | ${CRITERIA.find((c) => c.key === x.key).label} ×${x.f} | ${x.was} → ${x.now} | ${x.gap} |`);
      }
    } else L.push('（沒有）');
    const p = bt.pareto;
    L.push('', '### Pareto 排除前後', '');
    L.push(`- 有被支配方案的「起訖 × 狀況」：${p.withDom} 筆（${pct(p.withDom, p.n)}），共 ${p.dom} 個方案（${Object.entries(p.domRoles).sort((a, b) => b[1] - a[1]).map(([r, k]) => `${r} ${k}`).join('、') || '—'}）`);
    L.push(`- 第一名因 Pareto 排除而改變：${p.bestChanged.length} 筆${p.bestChanged.length ? `（${p.bestChanged.slice(0, 5).map((x) => `${x.from}→${x.to} ${x.state}：${x.was} → ${x.now}`).join('；')}）` : ''}`);
    const { before: rb, after: ra } = p.rr;
    L.push('- 拿掉一個沒勝出的方案，其餘方案的先後改變（排序反轉）：', '');
    L.push('| | 拿掉任一個沒勝出的方案 | 同左，只比沒被支配的方案之間 | 只看拿掉被支配的方案 |', '|---|---:|---:|---:|');
    L.push(`| 排除前 | ${rb.flips}／${rb.all}（${pct(rb.flips, rb.all)}） | ${rb.nd}／${rb.all}（${pct(rb.nd, rb.all)}） | ${rb.domFlips}／${rb.dom}（${pct(rb.domFlips, rb.dom)}） |`);
    L.push(`| 排除後 | ${ra.flips}／${ra.all}（${pct(ra.flips, ra.all)}） | ${ra.nd}／${ra.all}（${pct(ra.nd, ra.all)}） | ${ra.domFlips}／${ra.dom}（${pct(ra.domFlips, ra.dom)}） |`);
    if (p.examples.length) {
      L.push('', '排除前會反轉的例子（拿掉被支配的方案，其他方案先後就變）：', '');
      for (const e of p.examples) L.push(`- ${e.from} → ${e.to}（${e.state}）：有「${e.drop}」（各方面都不比${e.by}好）時 ${e.with.join(' > ')}；拿掉後 ${e.without.join(' > ')}`);
    }
    L.push('');
  }
  L.push('## 怎麼讀', '');
  L.push('- 「會換第一名」只看第一名，不看第二名以後的先後；分數差小（1～2 分）的換掉，理由句本來就會說「也差不多」。');
  L.push('- Pareto 排除只處理「被支配」的方案（七個計分項目都不比另一個好）。沒有被支配、但不會勝出的方案（例：0 元但要走很久的步行）仍參與相對正規化，仍可能讓其他方案先後改變；要再降低就得改正規化方式（固定參考點），屬權重決策，另議。');
  L.push('- 數字來自示範資料，不代表真實起訖分布；改權重時跟 `test/trip-od.test.js`、`test/scenarios/life.json` 一起看。', '');
  return L.join('\n');
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1]]] : a), []));
  const OUT = args.out || 'docs/research/decision-sensitivity.md';
  const t0 = Date.now();
  const rep = await sensitivity({ limit: Number(args.limit) || Infinity });
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, toMarkdown(rep));
  for (const bt of rep.batches) {
    const rank = weightRank(bt);
    const { before: rb, after: ra } = bt.pareto.rr;
    console.log(`${bt.label}：${bt.n} 筆；±10/20% 會換第一名 ${pct(bt.fragile, bt.n)}；最敏感 ${rank[0].c.label}；排序反轉 排除前 ${pct(rb.flips, rb.all)} → 排除後 ${pct(ra.flips, ra.all)}（沒被支配的之間 ${pct(rb.nd, rb.all)} → ${pct(ra.nd, ra.all)}；拿掉被支配的 ${pct(rb.domFlips, rb.dom)} → ${pct(ra.domFlips, ra.dom)}）`);
  }
  console.log(`寫到 ${OUT}（${((Date.now() - t0) / 1000).toFixed(1)} 秒）`);
}
