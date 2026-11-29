// 附近停車場（2026-11-29 Austin「停車位資訊有嗎？」「尤其我選擇自行開車時這資訊更重要」）：
// 工具 parking_nearby、卡片 parking、問法（停車場不再被當成 YouBike）、開車方案的停車費照停車場公告
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { hourlyFare, normAvail, motorView } from '../core/services/parking.js';
import { normTaipeiLot, normNtpcLot, motorFareOf } from '../core/services/parking-open.js';
import { parkingSpeak } from '../core/tools/transit.js';
import { callTool } from '../core/tools/index.js';
import { createServices } from '../core/index.js';
import { parseIntent, parkingOf } from '../core/agent/demo-intent.js';
import { runDemo } from '../core/agent/run.js';
import { validate } from '../public/ui/cards/schema/validate.js';

const P = { lat: 25.0336, lon: 121.5648 };

test('收費說明讀出每小時價格：元/時、元／小時、每小時 N 元；月租、讀不出來回 null', () => {
  assert.equal(hourlyFare('計時：小型車週一至週五100元/時'), 100);
  assert.equal(hourlyFare('小型車90元/時'), 90);
  assert.equal(hourlyFare('計時：小型車平日40元/時，假日60元/時，停車全程以半小時計'), 40, '有平日假日時取第一個');
  assert.equal(hourlyFare('30 元／小時（示範）'), 30);
  assert.equal(hourlyFare('每小時30元'), 30);
  assert.equal(hourlyFare('月租3000元'), null);
  assert.equal(hourlyFare(''), null);
  assert.equal(hourlyFare(undefined), null);
});

test('工具 parking_nearby：有空位的排前面、每筆有開車導航；資料符合卡片 parking 契約', async () => {
  const r = await callTool(createServices({ forceMock: true }), 'parking_nearby', P);
  const schema = JSON.parse(await readFile(new URL('../public/ui/cards/schema/parking.v1.json', import.meta.url), 'utf8'));
  assert.deepEqual(validate(schema, r.data), []);
  assert.equal(r.data.radius, 600);
  assert.equal(r.data.lots[0].name, '示範停車場 A');
  assert.match(r.data.lots[0].nav.google, /travelmode=driving/);
  assert.equal(r.data.lots[1].full, true);
  assert.match(r.speak, /^最近還有空位的是示範停車場 A（\d+ 公尺），剩 42 位；30 元／小時（示範）。$/);
});

test('停車場一句話：都滿了、沒有空位資料、沒有停車場、這一帶沒有資料', () => {
  const lot = (o) => ({ name: '甲停車場', distanceM: 120, available: null, full: false, ...o });
  assert.match(parkingSpeak({ radius: 600, lots: [lot({ available: 0, full: true })] }), /都滿了，最近的是甲停車場（120 公尺）/);
  assert.match(parkingSpeak({ radius: 600, lots: [lot({ fare: '每小時30元' })] }), /最近的是甲停車場（120 公尺），這裡沒有即時空位資料；每小時30元/);
  assert.equal(parkingSpeak({ radius: 600, lots: [] }), '附近 600 公尺內沒有找到停車場。');
  assert.match(parkingSpeak({ radius: 600, lots: [], noData: true }), /沒有停車場資料/);
});

test('問法：停車場、車位、好不好停車＝找停車場（不是 YouBike）；YouBike 的空位、開車去 X 照舊', () => {
  const p = (q) => parseIntent(q, { history: [] });
  for (const q of ['附近停車場還有空位嗎', '哪裡可以停車', '台北101附近好停車嗎', '附近有停車位嗎', '這邊停車方便嗎']) assert.equal(p(q).intent, 'parking', q);
  assert.ok(p('台北101附近好停車嗎').places?.length, '說了地點就查那裡');
  assert.equal(p('附近 YouBike 還有空位嗎').intent, 'youbike');
  assert.equal(p('開車去台北101').intent, 'trip');
  for (const q of ['附近哪裡可以停機車', '機車停車格在哪', '台北101附近機車格', '機車停車位']) assert.deepEqual(parkingOf(q, []), { intent: 'parking', vehicle: 'motor' }, q);
  assert.deepEqual(parkingOf('附近停車場', []), { intent: 'parking' }, '沒說機車＝汽車');
  // 2026-11-29 驗證：沒有「停車場」三個字的說法
  for (const q of ['西門町停車', '國父紀念館怎麼停車', '101附近哪裡好停', '西門町好停嗎', '西門町停哪裡', '停車']) assert.equal(p(q).intent, 'parking', q);
  assert.equal(p('開車到101停哪裡').intent, 'trip', '開車去 X 停哪裡：行程（開車方案列目的地停車場）');
  for (const q of ['台北101停哪', '台北車站停哪']) assert.equal(p(q).intent, 'parking', q);
  for (const q of ['307停哪些站', '307公車停哪裡', '紅30停哪', '高鐵停哪些站', '自強號停哪站', '機場捷運停哪幾站']) assert.notEqual(p(q).intent, 'parking', `${q}：問停靠站，不是停車`);
  // 判斷層說 YouBike（分類器會把「停車場還有空位嗎」當成 YouBike）：程式先認停車場
  assert.equal(parseIntent('附近停車場還有空位嗎', { history: [], intent: 'youbike' }).intent, 'parking');
});

test('示範模式：問停車場查 parking_nearby、回答說最近有空位的那一個', async () => {
  const out = [];
  await runDemo(createServices({ forceMock: true }), { messages: [{ role: 'user', content: '附近停車場還有空位嗎' }] }, (e) => out.push(e));
  assert.ok(out.some((e) => e.type === 'tool_result' && e.tool === 'parking_nearby' && e.ok));
  assert.match(out.filter((e) => e.type === 'text').map((e) => e.delta).join(''), /最近還有空位的是示範停車場 A/);
});

test('開車方案：停車費照開到的停車場每小時價格；卡片列目的地附近停車場（剩幾位、滿了、開到哪一個、每個能導航）', async () => {
  const r = await callTool(createServices({ forceMock: true }), 'plan_trip', { from: '臺北車站', to: '台北101', departAt: '09:00', prefs: { mode: 'drive' } });
  const o = r.data.options.find((x) => x.role === 'drive');
  assert.match(o.notes[0], /停車約 30 元（「示範停車場 A」每小時 30 元，停 1 小時）/);
  assert.deepEqual(o.parking.map((l) => [l.name, l.available ?? null, !!l.full, l.hourly ?? null, !!l.picked]), [['示範停車場 A', 42, false, 30, true], ['示範停車場 B', 0, true, 40, false]]);
  assert.ok(o.parking.every((l) => /travelmode=driving/.test(l.nav.google)));
  const schema = JSON.parse(await readFile(new URL('../public/ui/cards/schema/trip.v1.json', import.meta.url), 'utf8'));
  assert.deepEqual(validate(schema, r.data), []);
});

// 機車停車位（2026-11-29「機車停車位也要有」）
test('機車：台北清單的機車格數與收費（只收機車的停車場也收）、新北 TOTALMOTOR、TDX 即時 SpaceType 2；收費說明讀機車那一句', () => {
  const tp = (o) => normTaipeiLot({ id: 'TPE9', name: '甲', tw97x: '300988.3407', tw97y: '2770772.421', totalcar: 518, totalmotor: 1653, payex: '小型車：計時 50元/時，停車全程以半小時計;月租 全日4,800元。機車：機車收費20元/次;機車月租300元/月', ...o });
  const a = tp();
  assert.deepEqual([a.total, a.motorTotal, a.motorFare], [518, 1653, '機車收費20元/次']);
  const onlyMotor = tp({ totalcar: 0 });
  assert.ok(onlyMotor, '只收機車的停車場也收（汽車查詢時再濾掉）');
  assert.equal(onlyMotor.fare, undefined, '汽車 0 格不放汽車收費');
  assert.equal(tp({ totalcar: 0, totalmotor: 0 }), null, '汽機車都 0 格不收');
  assert.equal(normNtpcLot({ ID: '010056', NAME: '乙', TW97X: '296882', TW97Y: '2767068', TOTALCAR: '453', TOTALMOTOR: '120', PAYEX: '小型車計時60元;機車計次20元' }).motorTotal, 120);
  assert.equal(motorFareOf('小型車計時：30元/時、月租3600元、機車平日計次20元、假日30元'), '機車平日計次20元');
  assert.equal(motorFareOf('機車：30元/時，停車未滿1小時以1小時計'), '30元/時');
  assert.equal(motorFareOf('小型車計時60元'), '');
  const av = normAvail([{ CarParkID: 'TPE0006', TotalSpaces: 518, AvailableSpaces: 21, Availabilities: [{ SpaceType: 1, NumberOfSpaces: 518, AvailableSpaces: 21 }, { SpaceType: 2, NumberOfSpaces: 1653, AvailableSpaces: 559 }] }]);
  assert.deepEqual(av.get('TPE0006').motor, { available: 559, total: 1653 });
  const v = motorView({ name: '甲', available: 21, total: 518, fare: '汽車', motorTotal: 1653, motorFare: '20元/次', motor: { available: 0, total: 1653 } });
  assert.deepEqual([v.available, v.total, v.full, v.fare], [0, 1653, true, '20元/次'], '空位、格數、滿了、收費都換成機車的');
});

test('機車：工具 vehicle motor 只列有機車格的、說機車格；汽車查詢不列只收機車的；示範模式問「哪裡可以停機車」', async () => {
  const svc = createServices({ forceMock: true });
  const m = await callTool(svc, 'parking_nearby', { ...P, vehicle: 'motor' });
  const schema = JSON.parse(await readFile(new URL('../public/ui/cards/schema/parking.v1.json', import.meta.url), 'utf8'));
  assert.deepEqual(validate(schema, m.data), []);
  assert.equal(m.data.vehicle, 'motor');
  assert.deepEqual(m.data.lots.map((l) => [l.name, l.available, l.total, l.full]), [['示範停車場 A', 65, 200, false], ['示範機車停車場 C', 0, 300, true]]);
  assert.match(m.speak, /^最近還有機車格的是示範停車場 A（\d+ 公尺），剩 65 位；機車 20 元／次（示範）。$/);
  const c = await callTool(svc, 'parking_nearby', P);
  assert.ok(!c.data.lots.some((l) => /機車停車場/.test(l.name)), '汽車查詢不列只收機車的');
  assert.match(parkingSpeak({ radius: 600, vehicle: 'motor', lots: [] }), /沒有登記機車格的停車場；路邊機車格不在資料裡/);
  const out = [];
  await runDemo(svc, { messages: [{ role: 'user', content: '附近哪裡可以停機車' }] }, (e) => out.push(e));
  assert.ok(out.some((e) => e.type === 'tool_start' && e.name === 'parking_nearby' && e.input?.vehicle === 'motor') || out.some((e) => e.type === 'tool_result' && e.tool === 'parking_nearby' && e.data?.vehicle === 'motor'));
  assert.match(out.filter((e) => e.type === 'text').map((e) => e.delta).join(''), /最近還有機車格的是/);
});
