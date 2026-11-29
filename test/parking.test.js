// 附近停車場（2026-11-29 Austin「停車位資訊有嗎？」「尤其我選擇自行開車時這資訊更重要」）：
// 工具 parking_nearby、卡片 parking、問法（停車場不再被當成 YouBike）、開車方案的停車費照停車場公告
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { hourlyFare } from '../core/services/parking.js';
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
  assert.equal(parkingOf('機車停車格在哪'), null, '機車停車格沒有資料，不硬查汽車停車場');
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
