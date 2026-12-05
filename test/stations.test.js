// 問停靠站（2026-11-29 V 驗證 F11）：「高鐵停哪些站」「板南線有哪些站」以前被當成去某地的行程、回「資料來源連不上」；
// 現在高鐵列 12 站、問「有停 X 嗎」直接回答；台鐵說明每班停的站不一樣；捷運照站序列那一條線；公車路線交給公車卡片
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent, stopListOf } from '../core/agent/demo-intent.js';
import { runDemo } from '../core/agent/run.js';
import { prefetchCalls } from '../core/agent/model-loop.js';
import { callTool } from '../core/tools/index.js';
import { createServices } from '../core/index.js';

const p = (q) => parseIntent(q, { history: [] });

test('問法：高鐵、台鐵、捷運某一線、機場捷運、公車路線；有停 X 嗎', () => {
  assert.deepEqual(stopListOf('高鐵停哪些站'), { intent: 'stations', system: 'THSR' });
  assert.deepEqual(stopListOf('高鐵有沒有停苗栗'), { intent: 'stations', system: 'THSR', has: '苗栗' });
  assert.equal(stopListOf('自強號停哪站').system, 'TRA');
  assert.equal(stopListOf('這班自強號有停板橋嗎').has, '板橋');
  assert.deepEqual(stopListOf('板南線有哪些站'), { intent: 'stations', metro: 'TRTC', line: 'BL', label: '板南線' });
  assert.equal(stopListOf('文湖線有停台北車站嗎').has, '台北車站', '「車站」不拆');
  assert.equal(stopListOf('機場捷運停哪幾站').metro, 'TYMC');
  for (const q of ['307停哪些站', '307公車停哪裡', '紅30停哪']) assert.equal(p(q).intent, 'bus_route', q);
  assert.equal(p('307停哪些站').route, '307');
});

test('不是問停靠站：停車、開車去 X 停哪裡、地名裡的數字、高鐵去台中', () => {
  assert.equal(p('高鐵有停車場嗎').intent, 'parking');
  assert.equal(p('台北101停哪').intent, 'parking', '101 是地名，不是公車');
  assert.equal(p('西門町停哪裡').intent, 'parking');
  assert.equal(p('開車到101停哪裡').intent, 'trip');
  assert.equal(p('高鐵去台中').intent, 'trip');
});

test('工具 metro_stations 給 line：只列那一條線、照行駛順序；路線名也可以；沒有這條線說可以說哪些', async () => {
  const svc = createServices({ forceMock: true });
  const r = await callTool(svc, 'metro_stations', { system: 'TRTC', line: 'BL' });
  assert.deepEqual(r.data.map((x) => x.name), ['頂埔', '板橋', '西門', '台北車站', '忠孝復興', '市政府', '南港展覽館']);
  assert.ok(r.data.every((x) => x.nav), '每站有導航連結');
  assert.match(r.speak, /^板南線共 7 站：頂埔、板橋/);
  assert.equal((await callTool(svc, 'metro_stations', { system: 'TRTC', line: '文湖線' })).data[0].name, '動物園');
  await assert.rejects(callTool(svc, 'metro_stations', { system: 'TRTC', line: '火星線' }), /沒有「火星線」這條線；可以說板南線、淡水信義線/);
  assert.equal((await callTool(svc, 'metro_stations', { system: 'TRTC', line: 'bl' })).data.length, 7, '代碼大小寫都可以');
});

test('示範模式回答：高鐵列站、有停新竹、沒有宜蘭；台鐵說每班不同；捷運列整條線；示範資料查不到照實說', async () => {
  const ask = async (q) => {
    const out = [];
    await runDemo(createServices({ forceMock: true }), { messages: [{ role: 'user', content: q }] }, (e) => out.push(e));
    return { text: out.filter((e) => e.type === 'text').map((e) => e.delta).join(''), tools: out.filter((e) => e.type === 'tool_start').map((e) => e.name) };
  };
  const a = await ask('高鐵停哪些站');
  assert.deepEqual(a.tools, ['rail_stations']);
  assert.match(a.text, /^高鐵共 12 站，由北到南：南港、台北、板橋.*左營。每一班停的站不一樣/);
  assert.match((await ask('高鐵有停新竹嗎')).text, /^有，高鐵有「新竹」站。不過不是每一班都停/);
  assert.match((await ask('高鐵有停宜蘭嗎')).text, /^高鐵沒有「宜蘭」站/);
  assert.match((await ask('自強號停哪站')).text, /^台鐵每一班停的站不一樣.*告訴我從哪一站到哪一站/);
  assert.match((await ask('板南線有哪些站')).text, /^板南線共 7 站，依行駛順序：頂埔、板橋、西門/);
  assert.match((await ask('板南線有停龍山寺嗎')).text, /^示範資料只收了部分車站，查不到「龍山寺」站/, '示範資料沒有的站不說成沒有');
  assert.doesNotMatch((await ask('板南線有哪些站')).text, /連不上/);
});

test('模型模式：問停靠站先查好清單', () => {
  assert.deepEqual(prefetchCalls(p('板南線有哪些站'), {}, null), [{ name: 'metro_stations', args: { system: 'TRTC', line: 'BL' } }]);
  assert.deepEqual(prefetchCalls(p('高鐵停哪些站'), {}, null), [{ name: 'rail_stations', args: { system: 'THSR' } }]);
});
