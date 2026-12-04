// 2026-12-05 第六、七批走查（正式環境設定、不接模型）：答錯的問法
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent, sameNameTown, pickTown } from '../core/agent/demo-intent.js';
import { createAgentHandler } from '../server/agent.js';
import { createServices } from '../core/index.js';
import { callTool } from '../core/tools/index.js';

const NOW = Date.parse('2026-12-05T07:10:00+08:00'); // 週六早上
const at = (t, now = NOW) => parseIntent(t, { history: [], now });
const ask = async (q, clock = '10:00') => {
  const h = createAgentHandler({ svc: createServices({ forceMock: true }), env: { DEMO_MODE: '1', DEMO_CLOCK: clock }, provider: null });
  const chunks = [];
  const res = { writeHead() {}, write: (c) => chunks.push(c), end() { this.writableEnded = true; }, writableEnded: false };
  await h.handle(res, { messages: [{ role: 'user', content: q }] });
  const ev = chunks.join('').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { text: ev.filter((e) => e.type === 'text').map((e) => e.delta).join(''), tools: ev.filter((e) => e.type === 'tool_start').map((e) => e.name), calls: ev.filter((e) => e.type === 'tool_start') };
};

test('公車「下一班」、捷運「停駛了嗎」「捷運站在哪裡」', () => {
  assert.deepEqual([at('紅30 下一班').intent, at('紅30 下一班').route], ['bus_route', '紅30']);
  assert.deepEqual([at('307 下一班').intent, at('307 下一班').route], ['bus_route', '307']);
  const w = at('捷運文湖線停駛了嗎');
  assert.deepEqual([w.intent, w.line, w.delayAsk], ['metro', '文湖線', true]);
  for (const q of ['捷運站在哪裡ㄚ', '附近的捷運站', '最近的捷運站在哪', '走路去最近的捷運站']) assert.deepEqual([at(q).intent, at(q).station], ['metro', null], q);
  assert.equal(at('最近的捷運站到101怎麼去').intent, 'trip', '從最近的捷運站去別的地方是行程');
  assert.notEqual(at('附近的捷運站有YouBike嗎').intent, 'metro');
});

test('行程：下雨天去X、不會騎腳踏車、從A回B、目的地後面接交通方式、同一處的起點', () => {
  const r = at('下雨天去101');
  assert.deepEqual([r.intent, r.to, r.states.includes('rain')], ['trip', '台北101', true]);
  assert.equal(at('下雨天去101會塞嗎').intent, 'traffic');
  const b = at('我不會騎腳踏車 去101');
  assert.deepEqual([b.intent, b.mode ?? null, b.avoid], ['trip', null, ['bike']]);
  assert.ok(at('我不能走太多路 去101').states.includes('lessWalk'));
  const h = at('晚上十點從信義區回板橋');
  assert.deepEqual([h.intent, h.from, h.to, h.departTime], ['trip', '信義商圈', '板橋車站', '22:00']);
  const d = at('從台北到花蓮自駕要多久');
  assert.deepEqual([d.intent, d.from, d.to, d.mode, d.askWhat], ['trip', '臺北車站', '花蓮車站', 'drive', 'time']);
  const m = at('我在新北投，要去北投溫泉博物館');
  assert.deepEqual([m.from, m.to], ['新北投溫泉', '北投溫泉博物館']);
});

test('台鐵某個車種、某個時段：從查到的班次挑出來說', async () => {
  const r = at('自強號台北到花蓮下午有幾班');
  assert.deepEqual([r.intent, r.trainType, r.period?.[0]], ['rail', '自強', '下午']);
  assert.equal(at('明天早上7點台北到新竹的火車').period, undefined, '說了幾點照原本');
  const { text } = await ask('明天自強號台北到花蓮下午有幾班'); // 明天：不隨跑測試的時間變
  assert.match(text, /^台北到花蓮明天下午有 \d+ 班自強號：\d{2}:\d{2} 出發（\d{2}:\d{2} 到）/);
  assert.match((await ask('明天台北到花蓮的太魯閣號')).text, /沒有太魯閣號/);
  assert.equal(at('今天好累，早上被罵，下午開會，等一下會不會下雨').todayPeriod, undefined, '講到好幾個時段、問等一下：看現在');
  assert.match((await ask('幫我訂明天早上台北到台中的高鐵票')).text, /官方訂票連結/);
});

test('高鐵明天第一班：說「明天第一班」不是「下一班」', async () => {
  assert.match((await ask('高鐵明天第一班幾點')).text, /往南港明天第一班 \d{2}:\d{2} 出發/);
});

test('同名的區（大安區、中正區）：查那個區，先說查哪一個；有位置挑近的', async () => {
  assert.equal(sameNameTown('大安區垃圾車'), '大安區');
  assert.equal(sameNameTown('今天大安區天氣'), '大安區');
  assert.equal(sameNameTown('新莊區垃圾車'), null, '只有一個的不算');
  const g = at('大安區垃圾車');
  assert.deepEqual([g.intent, g.places, g.townAmbig], ['garbage', ['大安區'], '大安區']);
  const list = [{ name: '臺北市大安區', lat: 25.0266, lon: 121.5345 }, { name: '臺中市大安區', lat: 24.3464, lon: 120.5877 }];
  assert.equal(pickTown(list, { lat: 24.2, lon: 120.6 }).name, '臺中市大安區');
  assert.equal(pickTown(list, null).name, '臺北市大安區');
  assert.match((await ask('中正區天氣')).text, /^（「中正區」不只一個，先查臺北市中正區；要查別的請連縣市一起說，例如「基隆市中正區」。）/);
});

test('藥局問別天（「星期天藥局有開嗎」）：查那天的登記時段', async () => {
  const sat = Date.parse('2026-12-05T10:00:00+08:00');
  const p = parseIntent('星期天藥局有開嗎', { history: [], now: sat });
  assert.equal(p.when?.dayOffset, 1);
  const r = await callTool(createServices({ forceMock: true }), 'pharmacy_search', { area: '臺北市中正區', dayOffset: 1 });
  assert.equal(r.data.dayOffset, 1);
  assert.match(r.speak, /明天（星期[日一二三四五六]）有營業時段的 \d+ 家/);
  const today = await callTool(createServices({ forceMock: true }), 'pharmacy_search', { area: '臺北市中正區' });
  assert.equal(today.data.dayOffset, undefined);
  assert.match(today.speak, /今天（星期[日一二三四五六]）/);
});

test('天氣：今天下午、晚上看預報（不是接下來 3 小時）；英文 this afternoon', async () => {
  assert.equal(at('今天下午會下雨嗎').todayPeriod, '下午');
  assert.equal(at('晚上會冷嗎 要穿外套嗎').todayPeriod, '晚上');
  assert.equal(at('今天下午會下雨嗎', Date.parse('2026-12-05T19:00:00+08:00')).todayPeriod, undefined, '下午已經過了');
  assert.equal(at('明天下午會下雨嗎').wxPeriod, '下午');
  assert.equal(at('Will it rain this afternoon').todayPeriod, '下午');
  const { text, calls } = await ask('今天下午會下雨嗎', '07:10');
  assert.ok(calls.some((c) => c.name === 'weather_tomorrow'));
  assert.match(text, /今天下午 /);
});

test('空氣、我在哪裡、招呼、找店（沒有資料照實說）', async () => {
  assert.equal(at('高雄今天空氣').intent, 'aqi');
  assert.deepEqual([at('我在哪裡').intent, at('我在哪裡').lost], ['nearby_bus', true]);
  assert.match((await ask('阿幫你好')).text, /^您好！我是阿幫。/);
  assert.deepEqual([at('帶我去最近的星巴克').noData, at('附近有什麼好吃的').topic], [true, '找附近的美食、餐廳']);
});

test('高鐵不順路不列（西門去九份：台北坐一站到南港、再走 20 公里）；台北去左營照常有高鐵', async () => {
  const { planTrip } = await import('../core/services/trip.js');
  const svc = createServices({ forceMock: true });
  const j = await planTrip(svc, { from: { name: '西門', lat: 25.0421, lon: 121.5081 }, to: { name: '九份老街', lat: 25.1097, lon: 121.8443 } });
  assert.ok(!j.options.some((o) => o.role === 'thsr'));
  assert.match(JSON.stringify(j.missing), /坐高鐵不順路/);
  const k = await planTrip(svc, { from: { name: '臺北車站', lat: 25.0478, lon: 121.517 }, to: { name: '駁二', lat: 22.6197, lon: 120.2817 } });
  assert.ok(!JSON.stringify(k.missing || []).includes('不順路'));
});

test('審查：新規則不搶原本的問法', () => {
  for (const q of ['能不能坐公車去101', '去101會不會坐捷運比較快', '方不方便坐捷運去101']) assert.deepEqual(at(q).avoid ?? [], [], q);
  assert.equal(at('能不能坐公車去101').mode, 'bus');
  assert.ok(!(at('我能不能走路去101').states || []).includes('lessWalk'));
  assert.deepEqual(at('我不能等 叫車去101').avoid ?? [], []);
  assert.ok(!(at('從板橋去台中不能走高速公路').states || []).includes('lessWalk'));
  assert.equal(at('東區有YouBike嗎').townAmbig, undefined, '一個字的區（東區）不算同名區');
  assert.equal(at('我想呼吸新鮮空氣').intent === 'aqi', false);
  assert.equal(at('明天中午前要到台中，高鐵幾點').period, undefined);
  assert.equal(at('區間快車台北到桃園').trainType, '區間快');
  assert.equal(at('晚點會下雨嗎', Date.parse('2026-12-05T14:10:00+08:00')).todayPeriod, undefined);
  assert.equal(at('去101附近的星巴克').intent, 'trip');
  assert.notEqual(at('捷運停駛怎麼去台北車站').intent, 'metro');
  assert.notEqual(at('從今天開始回台北住').intent, 'trip');
});

test('同名的區要手機位置（挑近的那個）', async () => {
  const { needsLocation } = await import('../core/agent/demo-intent.js');
  assert.equal(needsLocation(at('大安區天氣')), true);
});
