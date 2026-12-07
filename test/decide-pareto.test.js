// Pareto 排除（ADR-0010 2026-12-07）：各方面都不比另一個方案好的，不參與正規化與排名，照樣列在最後並註明原因。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, dominates, CRITERIA, CLOSE_SCORE } from '../core/decide.js';

const opt = (id, role, minutes, waitMin, walkMin, cost, exposure = 0.2, effort = 0.2, delayRisk = 0.3, extra = {}) =>
  ({ id, role, name: { bus: `公車 ${id}`, metro: `捷運 ${id}`, walk: '步行', bike: 'YouBike', ridehail: '叫車', tra: `台鐵 ${id}`, thsr: '高鐵' }[role], minutes, waitMin, walkMin, cost, exposure, effort, delayRisk, ...extra });

const metro = opt('m', 'metro', 30, 3, 5, 25, 0.1, 0.2, 0);
const slowBus = opt('b', 'bus', 35, 5, 6, 30, 0.3, 0.3, 0.5); // 每一項都比捷運差
const cheapBus = opt('c', 'bus', 40, 6, 4, 15, 0.3, 0.3, 0.6); // 比較便宜、少走路：不被支配
const ride = opt('r', 'ridehail', 20, 6, 0, 260, 0, 0, 0.6);

test('被支配：每一項都不比對方好、至少一項比較差 → 不參與排名，排最後並註明原因', () => {
  assert.equal(dominates(metro, slowBus), true);
  const r = decide([slowBus, metro, cheapBus, ride]);
  const last = r.ranked.at(-1);
  assert.equal(last.id, 'b');
  assert.deepEqual(last.dominated, { vs: 'm', why: '各方面都不比捷運 m好' });
  assert.ok(r.ranked.slice(0, -1).every((o) => !o.dominated && o.score > last.score), '分數也排在最後一個沒被支配的方案後面');
  assert.ok((last.breakdown.dominated ?? 0) <= 0, '本來就排在後面時不用再扣分');
  assert.notEqual(r.best.id, 'b');
});

test('不被支配：有取捨（便宜但慢）就照常計分，不標 dominated', () => {
  assert.equal(dominates(metro, cheapBus), false);
  assert.equal(dominates(cheapBus, metro), false);
  const r = decide([metro, cheapBus, ride]);
  assert.ok(r.ranked.every((o) => !o.dominated && o.breakdown.dominated === undefined));
});

test('平手：七項完全相同 → 誰都不支配誰', () => {
  const twin = { ...metro, id: 'm2', name: '捷運 m2' };
  assert.equal(dominates(metro, twin), false);
  assert.equal(dominates(twin, metro), false);
  assert.ok(decide([metro, twin, cheapBus]).ranked.every((o) => !o.dominated));
});

test('只差一項：其他都一樣、只貴 5 元 → 被支配', () => {
  const pricier = { ...metro, id: 'm3', name: '捷運 m3', cost: 30 };
  assert.equal(dominates(metro, pricier), true);
  const r = decide([pricier, metro, cheapBus]);
  assert.equal(r.ranked.at(-1).id, 'm3');
  assert.equal(r.ranked.at(-1).dominated.vs, 'm');
});

test('每一項都用比較的那個值：總時間含深夜多等的時間（longWait）、0–1 程度值超過 1 視為 1', () => {
  const late = { ...metro, id: 'm4', name: '捷運 m4', longWait: { extra: 40 } }; // 看起來一樣快，其實要多等 40 分
  assert.equal(dominates(metro, late), true);
  assert.equal(dominates(late, metro), false);
  const a = { ...metro, id: 'x1', exposure: 1 }, b = { ...metro, id: 'x2', exposure: 3 };
  assert.equal(dominates(a, b), false, '夾在 0～1 後一樣：平手');
});

test('含估算值的方案：估的部分照 UNCERTAIN 放大後仍不比對方差才算支配；被估算的一方照原值比', () => {
  const estCheap = { ...metro, id: 'e1', name: '客運 e1', role: 'intercity', cost: 24, est: { cost: true } }; // 24 × 1.3 ≈ 31 > 25
  assert.equal(dominates(estCheap, metro), false, '估的票價可能不準，不拿來把別人比下去');
  const estOk = { ...estCheap, id: 'e2', cost: 15 }; // 15 × 1.3 = 19.5 ≤ 25
  assert.equal(dominates(estOk, metro), true);
  const estSlow = { ...slowBus, est: { minutes: true } }; // 被比的一方有估算：照原值，仍被捷運支配
  assert.equal(dominates(metro, estSlow), true);
  const partEst = { ...metro, id: 'e3', minutes: 29, est: { minutes: 20 } }; // 只有 20 分是估的：29 + 20×0.15 = 32 > 30
  assert.equal(dominates(partEst, metro), false);
});

test('叫車（時間與車資本來就是估算、多人時是每人分攤）不拿來把別人比下去，但自己可以被比下去', () => {
  const cheapRide = opt('r2', 'ridehail', 25, 3, 0, 20, 0, 0, 0); // 多人分攤後很便宜
  assert.equal(dominates(cheapRide, metro), false);
  const slowRide = opt('r3', 'ridehail', 40, 8, 1, 300, 0.1, 0.2, 0.6);
  const bestRide = opt('r4', 'ridehail', 30, 5, 0, 250, 0, 0, 0.5);
  assert.equal(dominates(bestRide, slowRide), false);
  const better = opt('t', 'tra', 30, 5, 0, 250, 0, 0, 0.5);
  assert.equal(dominates(better, slowRide), true);
});

test('到站時間不明的公車（等車是估的）不比也不被比，交給既有的 unsure 規則', () => {
  const unknown = { ...slowBus, etaUnknown: true };
  assert.equal(dominates(metro, unknown), false);
  assert.equal(dominates({ ...metro, etaUnknown: true }, slowBus), false);
  const r = decide([unknown, metro, cheapBus]);
  assert.ok(!r.ranked.find((o) => o.id === 'b').dominated);
});

test('加入被支配的方案：其他方案的分數與先後完全不變（有沒有狀況都一樣）', () => {
  for (const states of [[], ['rain'], ['budget'], ['rush'], ['luggage']]) {
    const a = decide([metro, cheapBus, ride], { states });
    const b = decide([metro, cheapBus, ride, slowBus], { states });
    const view = (r) => r.ranked.filter((o) => o.id !== 'b').map((o) => `${o.id}:${o.score}`).join(' ');
    assert.equal(view(b), view(a), states.join(',') || '無狀態');
    assert.equal(b.reason, a.reason);
  }
});

test('使用者指定方式：不做 Pareto 排除，照他選的、分數照舊', () => {
  const r = decide([slowBus, metro, cheapBus], { mode: 'bus' });
  assert.ok(r.ranked.every((o) => !o.dominated));
  const off = decide([slowBus, metro, cheapBus], { mode: 'bus', pareto: false });
  assert.deepEqual(r.ranked.map((o) => [o.id, o.score]), off.ranked.map((o) => [o.id, o.score]));
  assert.equal(r.best.id, decide([slowBus, metro, cheapBus], { mode: 'bus', pareto: false }).best.id, '公車裡分數最高的，跟排除前一樣');
  assert.match(r.reason, /^照您說的選「公車 /);
  const pick = decide([slowBus, metro], { mode: 'bus' });
  assert.equal(pick.best.id, 'b', '指定的方式只有被支配的那一個：照樣選它');
});

test('使用者說了狀況：被支配的照樣排除（任何權重下都不會勝出）', () => {
  for (const states of [['rain'], ['budget'], ['rush'], ['luggage'], ['elder']]) {
    const r = decide([slowBus, metro, cheapBus, ride], { states, said: true });
    assert.equal(r.ranked.at(-1).id, 'b', states[0]);
    assert.notEqual(r.best.id, 'b');
  }
});

test('習慣加分不能讓各方面都比較差的方案勝出', () => {
  const close = opt('b2', 'bus', 31, 3, 5, 25, 0.1, 0.2, 0.05); // 只比捷運慢 1 分、塞車風險高一點
  const r = decide([close, metro], { habit: { bus: 1 } });
  assert.equal(r.best.id, 'm');
  assert.equal(r.ranked.find((o) => o.id === 'b2').breakdown.habit, undefined);
  const off = decide([close, metro], { habit: { bus: 1 }, pareto: false });
  assert.equal(off.best.id, 'b2', '排除前習慣 +8 分會讓它勝出（對照）');
});

test('理由句：第二名跟沒被支配的比；其他方案都被比下去時才跟它比，而且不說「也差不多」', () => {
  const r = decide([slowBus, metro, cheapBus]);
  assert.doesNotMatch(r.reason, /公車 b/, '被支配的不當第二名來比');
  const close = { ...metro, id: 'm5', name: '捷運 m5', minutes: 31 }; // 只慢 1 分：分數很近
  const only = decide([close, metro]);
  assert.equal(only.ranked[1].dominated.vs, 'm');
  assert.ok(only.ranked[0].score - only.ranked[1].score < CLOSE_SCORE + 1);
  assert.match(only.reason, /^選「捷運 m」：比捷運 m5快 1 分。$/);
  assert.doesNotMatch(only.reason, /差不多/);
});

test('ctx.pareto === false（報表對照用）不排除；ctx.base 只換基本權重', () => {
  const r = decide([slowBus, metro, cheapBus], { pareto: false });
  assert.ok(r.ranked.every((o) => !o.dominated));
  const base = Object.fromEntries(CRITERIA.map((c) => [c.key, c.base]));
  assert.deepEqual(decide([metro, cheapBus], { base }).ranked, decide([metro, cheapBus]).ranked);
  const cheap = decide([metro, cheapBus], { base: { ...base, cost: base.cost * 2 } });
  assert.ok(cheap.weights.cost > decide([metro, cheapBus]).weights.cost);
  assert.ok(cheap.ranked.find((o) => o.id === 'c').score > decide([metro, cheapBus]).ranked.find((o) => o.id === 'c').score);
});

test('平常的方式被比下去（習慣不同時先說為什麼不建議）：照數字項目說；「差一點點」不算比下去扣的分', () => {
  const long = opt('m6', 'metro', 33, 3, 5, 25, 0.1, 0.2, 0);
  const near = opt('b2', 'bus', 34, 3, 5, 25, 0.1, 0.2, 0); // 只慢 1 分、其他都一樣：被支配，但分數很近
  const r = decide([near, long], { habitMode: 'bus' });
  assert.equal(r.ranked[1].dominated.vs, 'm6');
  assert.equal(r.whyNot.kind, 'close');
  assert.match(r.reason, /^您平常坐公車，這次稍差一點：多花 1 分。/);
  const far = decide([slowBus, metro], { habitMode: 'bus' });
  assert.equal(far.whyNot.kind, 'worse');
  assert.match(far.reason, /^您平常坐公車，這次不建議：/);
});
