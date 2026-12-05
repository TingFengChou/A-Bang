// 第一句就問「要多久」「多少錢」的行程（2026-12-04 上線前走查）：總結先回答問的；「搭捷運去台北101要多久」是行程不是捷運看板；「去台北101多久」不是公車 101
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent } from '../core/agent/demo-intent.js';
import { createAgentHandler } from '../server/agent.js';
import { createServices } from '../core/index.js';

const NOW = Date.parse('2026-12-02T10:00:00+08:00'); // 週三上午（解析用；回答用 DEMO_CLOCK 10:00）
const at = (t) => parseIntent(t, { history: [], now: NOW });

test('問法：新的行程問時間、問錢會記下 askWhat；捷運＋目的地＋多久是行程；地名裡的數字不是公車', () => {
  const p = (t) => { const it = at(t); return [it.intent, it.askWhat || null, it.mode || null, it.to || null]; };
  assert.deepEqual(p('騎機車去台北101要多久'), ['trip', 'time', 'scooter', '台北101']);
  assert.deepEqual(p('搭捷運去台北101要多久'), ['trip', 'time', 'metro', '台北101']);
  assert.deepEqual(p('捷運去台北101多久'), ['trip', 'time', 'metro', '台北101']);
  assert.deepEqual(p('去台北101多久'), ['trip', 'time', null, '台北101']);
  assert.deepEqual(p('從板橋到台北101要多少錢'), ['trip', 'cost', null, '台北101']);
  assert.deepEqual(p('去台北101'), ['trip', null, null, '台北101']);
  // 反例：查下一班、公車 101 照舊
  assert.equal(at('捷運台北車站下一班').intent, 'metro');
  assert.equal(at('板南線往南港還要等多久').intent, 'metro');
  assert.equal(at('捷運要等多久').intent, 'metro');
  assert.deepEqual([at('101 多久').intent, at('101 多久').route], ['bus_route', '101']);
  assert.deepEqual([at('101還要多久').intent, at('101還要多久').route], ['bus_route', '101']);
});

const ask = async (q, extra = {}) => {
  const svc = createServices({ forceMock: true });
  const h = createAgentHandler({ svc, env: { DEMO_MODE: '1', DEMO_CLOCK: '10:00' }, provider: null }) // 固定上午 10 點（捷運、公車都有車）;
  const chunks = [];
  const res = { writeHead() {}, write: (c) => chunks.push(c), end() { this.writableEnded = true; }, writableEnded: false };
  await h.handle(res, { messages: [{ role: 'user', content: q }], ...extra });
  return chunks.join('').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.type === 'text').map((e) => e.delta).join('');
};

test('回答：「騎機車去台北101要多久」第一句講騎機車幾分', async () => {
  const out = await ask('騎機車去台北101要多久');
  assert.match(out, /^「[^」]*機車[^」]*」約 \d+ 分/);
});

test('回答：「搭捷運去台北101要多久」排行程並講幾分，不是捷運看板', async () => {
  const out = await ask('搭捷運去台北101要多久');
  assert.match(out, /約 \d+ 分/);
  assert.doesNotMatch(out, /往.+的車|進站中/);
});

test('「現在幾點了」直接說日期與時間（不回功能清單）', async () => {
  const it = parseIntent('現在幾點了', { history: [], now: Date.parse('2026-12-05T00:27:00+08:00') });
  assert.equal(it.clock, '12/5（六）00:27');
  assert.match(await ask('現在幾點了'), /^現在是 \d{1,2}\/\d{1,2}（[日一二三四五六]）10:00（台灣時間）。$/);
  assert.equal(parseIntent('307幾點來', { history: [] }).intent, 'bus_route');
});

test('火車票多少：查票價不是班次', () => {
  for (const q of ['台北到花蓮火車票多少', '台北到台中高鐵票多少', '高鐵票多少']) assert.equal(at(q).fare, true, q);
  assert.equal(at('台北到花蓮火車幾點').fare, undefined);
});

test('急診：沒說醫院說明急診在醫院、緊急撥 119；說了醫院照排行程但趕時間、少走路，先提醒 119', async () => {
  for (const q of ['附近哪裡有夜間急診', '我肚子很痛要去急診']) assert.equal(at(q).er, true, q);
  const go = at('去台大醫院掛急診');
  assert.deepEqual([go.intent, go.er, go.to, go.states.includes('rush'), go.states.includes('lessWalk')], ['trip', true, '臺大醫院', true, true]);
  assert.match(await ask('附近哪裡有夜間急診'), /^有急診的醫院 24 小時都看診.*119/);
  const out = await ask('去台大醫院掛急診');
  assert.match(out, /^如果狀況緊急，請直接撥 119 叫救護車（免費）/);
  assert.doesNotMatch(out, /選「(?:YouBike|步行)」/);
});

test('機場捷運當起點、「我想去陽明山看夕陽」：起訖照說的', () => {
  const a = at('桃園機場捷運到台北多久');
  assert.deepEqual([a.intent, a.from, a.to, a.mode, a.askWhat], ['trip', '臺灣桃園國際機場', '臺北車站', 'metro', 'time']);
  assert.deepEqual([at('我想去陽明山看夕陽').intent, at('我想去陽明山看夕陽').to], ['trip', '陽明山']);
  assert.deepEqual([at('我們想去九份吃芋圓').intent, at('我們想去九份吃芋圓').to], ['trip', '九份老街']);
  for (const q of ['我想去看電影', '我要去吃飯', '我想去散步', '我想去爬山']) assert.notEqual(at(q).intent, 'trip', q);
  for (const q of ['去市場', '去博物館']) assert.notEqual(at(q).intent, 'trip', `${q}：只說通稱照原本的流程`);
});

test('急診：手機上的判斷層給的狀態（沒有趕時間）不蓋掉規則加的趕時間、少走路', async () => {
  const out = await ask('去台大醫院掛急診', { deviceJudge: { intent: 'trip', states: [], engine: 'gemini-nano' } });
  assert.match(out, /^如果狀況緊急，請直接撥 119/);
  assert.match(out, /趕時間/);
  assert.doesNotMatch(out, /選「(?:YouBike|步行)」/);
});
