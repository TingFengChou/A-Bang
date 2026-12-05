// 2026-12-05 第八批走查（正式環境設定、不接模型）：答錯的問法
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent, rawStationOf } from '../core/agent/demo-intent.js';
import { compareSay } from '../core/agent/demo-summary.js';
import { createAgentHandler } from '../server/agent.js';
import { createServices } from '../core/index.js';
import { planTrip } from '../core/services/trip.js';
import { nextStepOf } from '../core/tools/trip.js';
import { workdaySay } from '../core/tools/gov.js';

const NOW = Date.parse('2026-12-05T11:00:00+08:00'); // 週六上午
const at = (t, now = NOW) => parseIntent(t, { history: [], now });
const ask = async (q, clock = '10:00') => {
  const h = createAgentHandler({ svc: createServices({ forceMock: true }), env: { DEMO_MODE: '1', DEMO_CLOCK: clock }, provider: null });
  const chunks = [];
  const res = { writeHead() {}, write: (c) => chunks.push(c), end() { this.writableEnded = true; }, writableEnded: false };
  await h.handle(res, { messages: [{ role: 'user', content: q }] });
  const ev = chunks.join('').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { text: ev.filter((e) => e.type === 'text').map((e) => e.delta).join(''), tools: ev.filter((e) => e.type === 'tool_start').map((e) => e.name), calls: ev.filter((e) => e.type === 'tool_start') };
};

test('長途、目的地附近沒有車站（墾丁、日月潭）：坐到最近的車站再轉客運或叫車，不是只剩叫車', async () => {
  const svc = createServices({ forceMock: true });
  const from = { name: '台北車站', lat: 25.0478, lon: 121.517 };
  const r = await planTrip(svc, { from, to: { name: '墾丁', lat: 21.946, lon: 120.797 }, now: NOW });
  const far = r.options.filter((o) => o.farEgress);
  assert.ok(far.length, '有轉客運或叫車的鐵路方案');
  assert.ok(far.every((o) => /＋轉客運或叫車$/.test(o.name) && o.estimated));
  assert.ok(r.options.find((o) => o.id === r.best).role !== 'ridehail', '不推叫車 300 多公里');
  const best = r.options.find((o) => o.id === r.best);
  assert.match(nextStepOf(best), /後轉客運或叫車（約 \d+ 公里/);
  assert.ok(far.every((o) => o.est?.minutes), '轉車那段是估的：決策保守看');
  // 回程（從墾丁回台北）：起點那一端先坐客運或叫車到車站
  const back = await planTrip(svc, { from: { name: '墾丁', lat: 21.946, lon: 120.797 }, to: from, now: NOW });
  const b = back.options.find((o) => o.farAccess);
  assert.ok(b && /^客運或叫車＋/.test(b.name));
  assert.match(nextStepOf(b), /^先坐客運或叫車到.+站（約 \d+ 公里/);
  // 近的目的地照舊：沒有轉客運
  const near = await planTrip(svc, { from, to: { name: '台北101', lat: 25.034, lon: 121.564 }, now: NOW });
  assert.ok(near.options.every((o) => !o.farEgress));
});

test('YouBike、站牌：內建地標沒有的站名交給找地點；「公館站 YouBike 還有車嗎」不是捷運末班', () => {
  assert.deepEqual([at('頂溪站附近有 YouBike 嗎').intent, at('頂溪站附近有 YouBike 嗎').places], ['youbike', ['頂溪站']]);
  assert.deepEqual([at('頂溪站附近的公車站').intent, at('頂溪站附近的公車站').places], ['nearby_bus', ['頂溪站']]);
  assert.equal(at('公館站 YouBike 還有車嗎').intent, 'youbike');
  assert.equal(at('公館站還有車嗎').intent, 'metro');
  for (const q of ['附近有 YouBike 嗎', '捷運站附近有 YouBike 嗎', '公車站有 YouBike 嗎']) assert.equal(rawStationOf(q), null, q);
  for (const q of ['我想知道頂溪站附近有YouBike嗎', '請問一下頂溪站有YouBike嗎', '我在頂溪站附近有YouBike嗎']) assert.equal(rawStationOf(q), '頂溪站', q);
  assert.equal(rawStationOf('南京復興站附近有YouBike嗎'), '南京復興站');
});

test('「這附近有公車到台大嗎」是坐公車去台大；「307 往板橋的末班車」是問末班', () => {
  const b = at('這附近有公車到台大嗎');
  assert.deepEqual([b.intent, b.to, b.mode], ['trip', '國立臺灣大學', 'bus']);
  assert.deepEqual([at('有沒有公車可以到台北101').intent, at('有沒有公車可以到台北101').mode], ['trip', 'bus']);
  assert.equal(at('附近的公車站').intent, 'nearby_bus');
  const t = at('明天早上有沒有公車到台大');
  assert.deepEqual([t.intent, t.mode, t.tomorrow], ['trip', 'bus', true], '明天照原句');
  assert.ok(at('我腳受傷了，有沒有公車到台大').states.includes('mobility'));
  const l = at('307 往板橋的末班車');
  assert.deepEqual([l.intent, l.route, l.toward, l.last], ['bus_route', '307', '板橋', true]);
  assert.equal(at('307 往板橋').last, undefined);
});

test('「高鐵還是捷運比較快」：排行程並比兩種方式；沒說去哪照原本', async () => {
  const c = at('台北車站到南港 高鐵還是捷運比較快');
  assert.deepEqual([c.intent, c.from, c.to, c.compare, c.mode], ['trip', '臺北車站', '南港車站', { roles: ['thsr', 'metro'], by: 'time' }, undefined]);
  assert.deepEqual(at('去101坐公車還是捷運比較便宜').compare, { roles: ['bus', 'metro'], by: 'cost' });
  assert.equal(at('高鐵還是台鐵比較快').compare, undefined);
  const data = { options: [{ role: 'bus', name: '公車 棕9', minutes: 34, cost: 15 }, { role: 'metro', name: '捷運 淡水信義線', minutes: 23, cost: 25 }] };
  assert.match(compareSay({ compare: { roles: ['walk', 'bus'], by: 'cost' } }, { options: [{ role: 'walk', name: '步行', minutes: 20, cost: 0 }, data.options[0]] }), /^「步行」約 20 分、不用錢；/);
  assert.equal(compareSay({ compare: { roles: ['bus', 'metro'], by: 'cost' } }, data), '「公車 棕9」約 34 分、15 元；「捷運 淡水信義線」約 23 分、25 元；「公車 棕9」便宜 10 元。');
  assert.match(compareSay({ compare: { roles: ['thsr', 'metro'], by: 'time' } }, data), /^高鐵這段路沒有列入比較.*「捷運 淡水信義線」約 23 分/);
  assert.match(compareSay({ compare: { roles: ['thsr', 'metro'], by: 'time' } }, { ...data, straightKm: 7.2 }), /^這段不到 30 公里，阿幫沒有比高鐵；/);
  assert.match((await ask('去101坐公車還是捷運比較便宜')).text, /便宜 \d+ 元/);
});

test('「去桃園機場搭7點的飛機」：國際線提早 2 小時到、國內線 1 小時；總結先說', async () => {
  const f = at('明天早上要去桃園機場搭7點的飛機');
  assert.deepEqual([f.arriveBy, f.tomorrow, f.flight], ['05:00', true, { at: '07:00', lead: 120 }]);
  assert.deepEqual([at('去松山機場搭下午3點的飛機').arriveBy, at('去松山機場搭下午3點的飛機').flight.lead], ['14:00', 60]);
  assert.equal(at('去桃園機場搭7點半的國際線').arriveBy, '17:30', '07:30 已過：晚上的班機');
  assert.equal(at('明天早上9點前要到桃園機場').flight, undefined);
  assert.match((await ask('明天早上要去桃園機場搭7點的飛機')).text, /^（07:00 的飛機：國際線建議起飛前 2 小時到機場，以 05:00 前到算。）/);
});

test('補班是哪天：找辦公日曆接下來的補班日；沒有就照實說查到哪一年', async () => {
  assert.deepEqual(at('補班是哪天'), { ...at('補班是哪天'), intent: 'workday', makeup: true });
  assert.equal(at('今年還有補班嗎').makeup, true);
  assert.equal(at('明天要補班嗎').makeup, undefined);
  const svc = createServices({ forceMock: true });
  const none = await svc.govOffice.workday({ now: NOW, makeup: true });
  assert.deepEqual(none, { makeup: true, none: true, from: 2026, through: 2026, unpublished: 2027 });
  assert.equal(workdaySay({ makeup: true, none: true, from: 2026, through: 2027 }, 2026), '2026～2027 年的辦公日曆接下來都沒有補班日。');
  assert.equal(workdaySay(none, 2026), '2026 年接下來沒有補班日；2027 年的辦公日曆還沒公布，公布後才知道有沒有補班。');
  assert.equal(workdaySay({ makeup: true, date: '2/7（六）', ymd: '2027-02-07', dayOffset: 64, note: '補行上班' }, 2026), '下一個補班日是 2027 年 2/7（六）（補行上班），那天要上班。');
  assert.match((await ask('補班是哪天')).text, /沒有補班日/);
});

test('說了對方怎麼講的詐騙：先說像哪一種手法、給建議，再請他到防詐比對', async () => {
  for (const [q, cat] of [['有人打電話說我健保卡被盜用', '假冒檢警'], ['投資群組說保證獲利是詐騙嗎', '假投資'], ['有人說我中獎了要先付手續費', '要求付款']]) {
    const it = at(q);
    assert.deepEqual([it.intent, it.scamHint?.category], ['scamAsk', cat], q);
  }
  for (const q of ['朋友說要借錢', '朋友打電話說他明天要來台北']) assert.notEqual(at(q).intent, 'scamAsk', q);
  assert.equal(at('這是詐騙嗎').scamHint, undefined);
  const out = (await ask('有人打電話說我健保卡被盜用')).text;
  assert.match(out, /^聽起來像常見的「假冒檢警」詐騙手法：.*撥 165/);
  assert.doesNotMatch(out, /你/);
});

test('天氣問「這禮拜」「這幾天」：只查得到今明兩天，照實說（不拿現在的天氣充數）', async () => {
  for (const q of ['這禮拜會下雨嗎', '這幾天天氣', '這週會冷嗎']) assert.equal(at(q).later, true, q);
  const r = await ask('這禮拜會下雨嗎');
  assert.deepEqual(r.tools, []);
  assert.match(r.text, /只查得到現在和明天/);
});
