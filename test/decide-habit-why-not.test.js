// 習慣不同時先說為什麼（2026-12-07 Austin：「常開車的人，先給他為何不建議開車的原因；習慣坐公車的人，也要給現在不建議坐公車的理由」）
// 手機帶來最常用的方式（userState.habitMode，只有方式代碼）；第一名不是它時，理由先說「您平常 X，這次不建議：…」，數字都來自方案資料。權重不變。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decide, habitWhyNot, effMinutes, PARK_FEW } from '../core/decide.js';
import { planTrip } from '../core/services/trip.js';
import { resolvePoint } from '../core/services/places.js';
import { createServices } from '../core/index.js';
import { runDemo, validateRequest, withHabit } from '../core/agent/run.js';
import { groundedPrefs } from '../core/agent/model-loop.js';
import { escalationBody } from '../core/agent/escalate.js';
import { answerFacts } from '../core/agent/answer-facts.js';
import { checkRewrite, factLines } from '../core/edge-write.js';
import { validate } from '../public/ui/cards/schema/validate.js';

const NOW = Date.parse('2026-11-18T08:00:00+08:00');
const metro = { id: 'metro', role: 'metro', name: '捷運 板南線', minutes: 30, waitMin: 5, walkMin: 8, cost: 30, exposure: 0.2, effort: 0.2, delayRisk: 0 };
const bus = { id: 'bus-307', role: 'bus', name: '公車 307', minutes: 52, waitMin: 18, walkMin: 5, cost: 15, exposure: 0.3, effort: 0.3, delayRisk: 0.8 };
const drive = (parking) => ({ id: 'drive', role: 'drive', name: '自己開車', minutes: 45, waitMin: 0, walkMin: 6, cost: 120, exposure: 0.05, effort: 0.25, delayRisk: 0.9, ...(parking && { parking }) });

/** 理由句裡的數字都要對得上方案資料（habit＝平常的方式、best＝第一名） */
function numbersMatch(items, h, best) {
  for (const s of items) {
    let m;
    if ((m = /多花 (\d+) 分/.exec(s))) assert.equal(Number(m[1]), Math.round(effMinutes(h) - effMinutes(best)), s);
    if ((m = /^多 (\d+) 元/.exec(s))) assert.equal(Number(m[1]), h.cost - best.cost, s);
    if ((m = /要等 (\d+) 分/.exec(s))) assert.equal(Number(m[1]), h.waitMin, s);
    if ((m = /要走 (\d+) 分/.exec(s))) assert.equal(Number(m[1]), h.walkMin, s);
    if ((m = /只剩 (\d+) 位/.exec(s))) assert.equal(Number(m[1]), h.parking.find((l) => l.picked).available, s);
  }
}

test('常開車＋塞車、停車場只剩幾位：先說為什麼不建議開車，再說建議；數字來自方案資料', () => {
  const d = drive([{ name: '市府停車場', available: 3, picked: true }]);
  const r = decide([metro, d], { states: ['traffic'], habitMode: 'drive' });
  assert.equal(r.best.id, 'metro');
  assert.equal(r.whyNot.role, 'drive');
  assert.equal(r.whyNot.kind, 'worse');
  assert.equal(r.whyNot.items[0], '停車場只剩 3 位', '停車先說（卡片也列）');
  assert.equal(r.whyNot.items.length, 2, '最多兩項');
  assert.ok(3 <= PARK_FEW);
  assert.match(r.reason, /^您平常開車，這次不建議：停車場只剩 3 位、[^。]+。選「捷運 板南線」/, '順序：先說不建議平常的方式，再說建議');
  assert.match(r.whyNot.textEn, /^You usually drive; not the best choice this time: only 3 parking spaces left, /);
  numbersMatch(r.whyNot.items, r.ranked.find((o) => o.id === 'drive'), r.best);
});

test('常開車＋下雨、目的地停車場都滿了：說停車場都滿了', () => {
  const d = drive([{ name: 'A', full: true }, { name: 'B', available: 0 }]);
  const r = decide([metro, d], { states: ['rain'], habitMode: 'drive' });
  assert.equal(r.best.id, 'metro');
  assert.match(r.reason, /^您平常開車，這次不建議：目的地附近停車場都滿了/);
  assert.match(r.whyNot.textEn, /parking near the destination is full/);
});

test('常開車、沒有停車資料：取比第一名差最多的一兩項（多花幾分、多幾元、塞車）', () => {
  const r = decide([metro, drive()], { states: ['traffic'], habitMode: 'drive' });
  assert.equal(r.whyNot.items.length, 2);
  for (const s of r.whyNot.items) assert.match(s, /^(多花 \d+ 分|多 \d+ 元|路上正在塞車|要走 \d+ 分|比較累)$/, s);
  numbersMatch(r.whyNot.items, r.ranked.find((o) => o.id === 'drive'), r.best);
});

test('常坐公車＋要等很久、塞車：說現在不建議坐公車的理由（等幾分、塞車）', () => {
  const r = decide([metro, bus], { states: ['traffic'], habitMode: 'bus' });
  assert.equal(r.best.id, 'metro');
  assert.match(r.reason, /^您平常坐公車，這次不建議：/);
  assert.ok(r.whyNot.items.some((s) => /要等 18 分|路上正在塞車|多花 22 分/.test(s)), r.whyNot.items.join('、'));
  numbersMatch(r.whyNot.items, r.ranked.find((o) => o.id === 'bus-307'), r.best);
  assert.match(r.whyNot.textEn, /^You usually take the bus; /);
});

test('平常的方式就是第一名、沒有習慣、使用者指定方式：都不說', () => {
  const base = decide([metro, bus], {});
  const same = decide([metro, bus], { habitMode: 'metro' });
  assert.equal(same.whyNot, undefined);
  assert.equal(same.reason, base.reason, '習慣就是第一名：理由不變');
  assert.equal(base.whyNot, undefined, '沒有習慣不說');
  assert.doesNotMatch(base.reason, /平常/);
  const picked = decide([metro, bus], { habitMode: 'bus', mode: 'metro' });
  assert.equal(picked.whyNot, undefined, '使用者指定方式：照他說的，不說');
  assert.equal(habitWhyNot(base.best, base.ranked, [], null), null);
});

test('平常的方式被排除：說排除的原因（會遲到、狀態不適合）；使用者自己說不要的不說', () => {
  const late = decide([{ ...metro, arriveAt: '09:05' }, { ...bus, arriveAt: '09:40' }], { arriveBy: '09:30', habitMode: 'bus' });
  assert.match(late.reason, /^您平常坐公車，這次公車 307 09:40 才到，會超過 09:30，不建議。選「捷運 板南線」/);
  assert.doesNotMatch(late.reason, /會遲到已排除/, '前面說過，後面不重複');
  assert.equal(late.whyNot.textEn, 'You usually take the bus, but it arrives 09:40, after 09:30.');
  const bike = { id: 'bike', role: 'bike', name: 'YouBike', minutes: 25, waitMin: 0, walkMin: 4, cost: 10, exposure: 1, effort: 0.8, delayRisk: 0 };
  const elder = decide([metro, bike], { states: ['elder'], habitMode: 'bike' });
  assert.match(elder.reason, /^您平常騎 YouBike，這次帶長輩不適合，不建議。選「捷運 板南線」/);
  const avoid = decide([metro, bus], { avoid: ['bus'], habitMode: 'bus' });
  assert.equal(avoid.whyNot, undefined, '您說不要的：您自己知道');
});

test('差一點點（分數差 < 2）：說「這次稍差一點」，不說「不建議」', () => {
  const a = { ...metro, id: 'a', minutes: 30 };
  const b = { ...metro, id: 'b', role: 'bus', name: '公車 99', minutes: 31, delayRisk: 0 };
  const r = decide([a, b], { habitMode: 'bus' });
  assert.equal(r.best.id, 'a');
  assert.equal(r.whyNot.kind, 'close');
  assert.match(r.reason, /^您平常坐公車，這次稍差一點：多花 1 分。/);
});

async function trip(f, t, prefs = {}, demo = {}) {
  const svc = createServices({ forceMock: true, demo });
  const [from, to] = await Promise.all([resolvePoint(svc.places, f), resolvePoint(svc.places, t)]);
  return planTrip(svc, { from, to, departAt: '09:00', prefs, now: NOW });
}

test('plan_trip：我有車＋常開車 → ranking.whyNot 與理由；卡片契約；沒說有車就沒有開車方案、不說', async () => {
  const r = await trip('台北車站', '台北101', { car: true, habitMode: 'drive' });
  const best = r.options.find((o) => o.id === r.best);
  assert.notEqual(best.role, 'drive');
  assert.equal(r.habitMode, 'drive');
  assert.equal(r.ranking.whyNot.role, 'drive');
  assert.ok(r.ranking.reason.startsWith(r.ranking.whyNot.text), r.ranking.reason);
  numbersMatch(r.ranking.whyNot.items, r.options.find((o) => o.role === 'drive'), best);
  const schema = JSON.parse(await readFile(new URL('../public/ui/cards/schema/trip.v1.json', import.meta.url), 'utf8'));
  assert.deepEqual(validate(schema, r), [], '卡片契約');
  const noCar = await trip('台北車站', '台北101', { habitMode: 'drive' });
  assert.equal(noCar.ranking.whyNot, undefined, '沒有開車方案（沒說有車）：不說');
});

test('plan_trip：平常的方式這次根本沒列入（太遠、附近沒有站）→ 照沒列入的原因說', async () => {
  const r = await trip('台北車站', '高雄', { habitMode: 'bus' });
  assert.equal(r.ranking.whyNot.kind, 'missing');
  assert.match(r.ranking.reason, /^您平常坐公車，這次沒辦法：[\d.]+ 公里太遠。選「/);
  assert.match(r.ranking.whyNot.textEn, /^You usually take the bus, but not this time: [\d.]+ km is too far\.$/);
});

test('問阿幫（示範）：userState.habitMode 帶進 plan_trip；總結、決策事件、英文都有；模型帶的 habitMode 不採用', async () => {
  assert.ok(validateRequest({ messages: [{ role: 'user', content: '去台北101' }], userState: { car: true, habitMode: 'drive' } }));
  assert.throws(() => validateRequest({ messages: [{ role: 'user', content: '去台北101' }], userState: { habitMode: 'plane' } }));
  assert.deepEqual(withHabit({ prefs: { habitMode: 'bus' } }, null, false, false, 'drive').prefs, { habitMode: 'drive' }, '只採用手機的');
  assert.equal(withHabit({ prefs: { habitMode: 'bus' } }, null).prefs, undefined, '手機沒送：模型帶的拿掉');
  assert.equal(groundedPrefs({ habitMode: 'bus' }).habitMode, undefined);
  assert.equal(escalationBody({ messages: [{ role: 'user', content: '去台北101' }], userState: { habitMode: 'bus' } }).userState.habitMode, 'bus', '升級時一樣帶（只有方式代碼）');
  const run = async (content) => {
    const es = [];
    await runDemo(createServices({ forceMock: true }), { messages: [{ role: 'user', content }], userState: { car: true, habitMode: 'drive' }, clientTools: ['device_location'], clientToolResults: [{ id: 'l', ok: true, result: { lat: 25.0478, lon: 121.517 } }] }, (e) => es.push(e), { now: NOW });
    return es;
  };
  const es = await run('從台北車站去台北101');
  const text = es.filter((e) => e.type === 'text').map((e) => e.delta).join('');
  const dec = es.find((e) => e.type === 'decision');
  assert.equal(dec.habitMode, 'drive');
  assert.equal(dec.whyNot.role, 'drive');
  assert.ok(dec.reason.startsWith('您平常開車，這次不建議：'));
  assert.match(text, /您平常開車，這次不建議：[^。]+。選「/, text);
  const en = await run('How do I get from Taipei Main Station to Taipei 101?');
  const enText = en.filter((e) => e.type === 'text').map((e) => e.delta).join('');
  assert.match(enText, /You usually drive; not the best choice this time: [^.]+\. Best: /, enText);
});

test('手機改寫：事實清單有「平常的方式這次不建議」這一行；照著說的改寫通過，拿掉就不通過', async () => {
  const d = drive([{ name: '市府停車場', available: 3, picked: true }]);
  const r = decide([metro, d], { states: ['traffic'], habitMode: 'drive' });
  const data = { options: [metro, d], best: 'metro', departAt: '09:00', ranking: { ranked: r.ranked, excluded: [], reason: r.reason, whyNot: r.whyNot } };
  const facts = answerFacts({ intent: 'trip' }, { plan_trip: [{ data }] });
  assert.equal(facts.trip.whyNot, r.whyNot.text);
  assert.ok(!facts.trip.reason.includes('您平常'), '理由不重複那一段');
  assert.ok(factLines(facts).some((l) => l.line.startsWith('平常的方式這次不建議：您平常開車')));
  const draft = r.reason;
  const ok = checkRewrite(`您平常開車，但這次${r.whyNot.items.join('、')}，建議改搭「捷運 板南線」，${r.reason.split('：').at(-1)}`, { draft, facts });
  assert.ok(ok.ok, JSON.stringify(ok));
  const dropped = checkRewrite('建議搭「捷運 板南線」，路上正在塞車。', { draft: '選「捷運 板南線」：路上正在塞車。您平常開車，這次不建議：路上正在塞車。', facts });
  assert.equal(dropped.reason, 'keep', '拿掉「您平常…」不採用');
  const en = answerFacts({ intent: 'trip' }, { plan_trip: [{ data }] }, { lang: 'en' });
  assert.equal(en.trip.whyNot, r.whyNot.textEn);
});

test('規則刻意排後面的（不划算）：說「不建議」不說「稍差一點」；開車不說「比較累」「在戶外」', () => {
  const ride = { id: 'ridehail', role: 'ridehail', name: '叫車（Uber）', minutes: 27, waitMin: 2, walkMin: 0, cost: 150, exposure: 0, effort: 0, delayRisk: 0 };
  const m = { ...metro, minutes: 32, waitMin: 7, walkMin: 12, cost: 25, exposure: 0.6, effort: 0.5 };
  const r = decide([m, ride], { habitMode: 'ridehail' });
  assert.equal(r.best.id, 'metro');
  assert.ok(r.ranked[1].notWorth, '叫車被「花錢換時間要划算」排到捷運後面 1 分');
  assert.equal(r.whyNot.kind, 'worse', '不是差一點點');
  assert.match(r.reason, /^您平常叫車，這次不建議：比捷運 板南線多 125 元，只快 5 分。選/);
  const d = decide([metro, drive()], { habitMode: 'drive' });
  assert.ok(!d.whyNot.items.some((s) => /比較累|在戶外/.test(s)), d.whyNot.items.join('、'));
});

test('模型模式：模型沒說平常的方式，程式在開頭補', async () => {
  const { mustSay } = await import('../core/agent/model-loop.js');
  const r = decide([metro, drive()], { states: ['traffic'], habitMode: 'drive' });
  const trip = { options: [metro, drive()], best: 'metro', ranking: { whyNot: r.whyNot } };
  assert.ok(mustSay('建議搭捷運板南線。', trip, { intent: 'trip' }).startsWith(r.whyNot.text));
  assert.equal(mustSay('您平常開車，但今天塞車，建議搭捷運板南線。', trip, { intent: 'trip' }), '您平常開車，但今天塞車，建議搭捷運板南線。');
  assert.ok(mustSay('Take the MRT.', trip, { intent: 'trip', lang: 'en' }).startsWith('You usually drive'));
});
