// Tool registry：定義完整性、參數驗證、執行結果格式
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listTools, getTool, listPacks, describeTool, callTool } from '../core/tools/index.js';
import { createServices } from '../core/index.js';
import { UserError } from '../core/util.js';

const svc = createServices({ forceMock: true });

test('每個 tool 都有 pack、tier、描述與 JSON Schema', () => {
  const tools = listTools();
  assert.equal(tools.length, 43);
  for (const t of tools) {
    assert.match(t.name, /^[a-z][a-z0-9_]*$/);
    assert.ok(t.description.length > 10, t.name);
    assert.ok(['L1', 'L2', 'L3'].includes(t.tier), t.name);
    const d = describeTool(t);
    assert.equal(d.inputSchema.type, 'object', t.name);
  }
  assert.deepEqual(listPacks(), ['transit', 'weather', 'ridehail', 'antifraud', 'life', 'finance', 'drama', 'gov']);
  assert.equal(listTools({ packs: ['nope'] }).length, 0);
});

test('callTool 回傳統一格式', async () => {
  const r = await callTool(svc, 'thsr_timetable', { from: '台北', to: '左營', date: '2026-12-01' });
  assert.equal(r.name, 'thsr_timetable');
  assert.equal(r.card, 'timetable');
  assert.equal(r.mode, 'demo');
  assert.ok(r.data.trains.length > 0);
  assert.match(r.text, /高鐵 台北 → 左營（2026-12-01）/);
  assert.ok(r.text.length <= 1600);
  assert.match(r.speak, /最早 \d{2}:\d{2} 出發/);
});

test('每個 tool 都有 speak（討論串用的一句話）', async () => {
  for (const t of listTools()) assert.equal(typeof t.speak, 'function', t.name);
  const yb = await callTool(svc, 'youbike_nearby', { lat: 25.0478, lon: 121.517 });
  assert.match(yb.speak, /還有 \d+ 台|暫時都沒有車/);
  assert.ok(yb.speak.length < 80);
});

test('rail_fare：示範模式兩系統、speak 用成人單程最低與最高', async () => {
  const t = await callTool(svc, 'rail_fare', { system: 'THSR', from: '台北', to: '左營' });
  const adult = t.data.fares.filter((f) => f.adultOneWay);
  assert.ok(adult.length >= 2 && t.data.fares[0].adultOneWay);
  assert.ok(adult.every((f) => f.cabin && Number.isInteger(f.price)));
  assert.equal(t.speak, `台北到左營高鐵成人單程 ${adult[0].price.toLocaleString('en-US')} 元起（最高 ${adult.at(-1).price.toLocaleString('en-US')} 元）。`);
  const r = await callTool(svc, 'rail_fare', { system: 'TRA', from: '臺北', to: '花蓮' });
  assert.ok(r.data.fares.every((f) => f.trainType && !f.cabin));
  assert.match(r.text, /^台鐵 臺北 → 花蓮 票價：/);
  await assert.rejects(callTool(svc, 'rail_fare', { system: 'THSR', from: '台北', to: '花蓮' }), /找不到高鐵車站/);
});

test('參數驗證：型別、範圍、未知 tool', async () => {
  await assert.rejects(callTool(svc, 'youbike_nearby', { lat: '25', lon: 121.5 }), (e) => e instanceof UserError && /lat/.test(e.message));
  await assert.rejects(callTool(svc, 'youbike_nearby', { lat: 0, lon: 0 }), UserError);
  await assert.rejects(callTool(svc, 'thsr_timetable', { from: '台北', to: '左營', date: '12/01' }), /YYYY-MM-DD/);
  await assert.rejects(callTool(svc, 'no_such_tool', {}), /沒有這個 tool/);
  assert.equal(getTool('no_such_tool'), null);
});

test('高鐵／台鐵：查今天時說「下一班」（現在之後），其他日期說最早一班；今天都開走了要說明', async () => {
  const { railSpeak, railText, upcomingTrains } = await import('../core/tools/transit.js');
  const NOW = Date.parse('2026-11-18T09:12:00+08:00');
  const trains = [['0603', '06:03', '06:54'], ['0915', '09:15', '10:06'], ['1031', '10:31', '11:20']].map(([trainNo, depart, arrive]) => ({ trainNo, depart, arrive, minutes: 50 }));
  const today = { system: 'THSR', from: '台北', to: '台中', date: '2026-11-18', trains };
  assert.deepEqual(upcomingTrains(today, NOW).map((t) => t.trainNo), ['0915', '1031']);
  assert.equal(railSpeak(today, NOW), '今天還有 2 班，下一班 09:15 出發、10:06 到台中；末班 10:31 出發、11:20 到。', '末班也講（地端模型曾把末班的到站時間說成出發）');
  assert.equal(railSpeak(today, Date.parse('2026-11-18T10:00:00+08:00')), '今天還有 1 班，下一班 10:31 出發、11:20 到台中。', '只剩一班：下一班就是末班，不重複');
  const text = railText(today, '高鐵', NOW);
  assert.match(text, /現在 09:12.*下一班 09:15/);
  assert.ok(!text.includes('06:03'), '已開出的班次不給模型看');
  assert.match(railSpeak({ ...today, date: '2026-11-19' }, NOW), /最早 06:03 出發/);
  assert.equal(upcomingTrains({ ...today, date: '2026-11-19' }, NOW), null);
  const late = Date.parse('2026-11-18T23:00:00+08:00');
  assert.match(railSpeak(today, late), /都開走了（末班 10:31）/);
  assert.match(railText(today, '高鐵', late), /請改查明天/);
  assert.match(railText({ ...today, trains: [] }, '高鐵', NOW), /沒有直達班次/);
  assert.match(railSpeak({ ...today, system: 'TRA', trains: [{ ...trains[2], type: '自強' }] }, NOW), /下一班 10:31 出發（自強）、11:20 到台中/);
});

test('問末班（「最晚一班」「最後一班」「末班」）：直接答末班幾點出發、幾點到；今天的末班開走了要說（2026-11-30 走查）', async () => {
  const { parseIntent } = await import('../core/agent/demo-intent.js');
  const { runDemo } = await import('../core/agent/run.js');
  const { createServices } = await import('../core/index.js');
  for (const q of ['台北到台中高鐵最晚一班幾點', '台北到台中高鐵末班車幾點', '台北到花蓮火車最後一班']) assert.equal(parseIntent(q, { history: [] }).lastTrain, true, q);
  assert.equal(parseIntent('台北到台中高鐵下一班', { history: [] }).lastTrain, undefined);
  const out = [];
  await runDemo(createServices({ forceMock: true }), { messages: [{ role: 'user', content: '台北到台中高鐵最晚一班幾點' }] }, (e) => out.push(e));
  assert.match(out.filter((e) => e.type === 'text').map((e) => e.delta).join(''), /^台北到台中的高鐵(?:今天)?末班是 \d\d:\d\d 出發、\d\d:\d\d 到台中。/);
});
