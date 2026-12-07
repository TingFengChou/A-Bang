// 同意與升級（ADR-0025 第 1 點，HY-09）：沒帶同意時模型呼叫次數為 0；同意後只送對話文字、只給候選的 L1 工具、最多 3 輪、逾時改回規則版。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgentHandler } from '../server/agent.js';
import { createServices } from '../core/index.js';
import { validateRequest } from '../core/agent/run.js';
import { getTool } from '../core/tools/index.js';
import { escalationBody, escalateAsk } from '../core/agent/escalate.js';

const svc = createServices({ forceMock: true });

/** 假的模型 provider：依序回 script；記下每次對話開始時給模型的 system、工具與訊息 */
function fakeProvider(script = [{ text: '淡水老街在新北市淡水區，搭捷運到淡水站走路約 5 分鐘。' }], { mode = 'local', delay = 0 } = {}) {
  const p = {
    mode, model: 'fake-8b', calls: 0, starts: [],
    start(o) {
      p.starts.push(o);
      let i = 0;
      return {
        async next() {
          p.calls++;
          if (delay) await new Promise((r) => setTimeout(r, delay));
          const t = script[Math.min(i++, script.length - 1)];
          return { text: t.text || '', calls: t.calls || [], stop: t.calls?.length ? 'tool' : 'end', usage: { input: 120, output: 30 } };
        },
        addResults() {},
      };
    },
  };
  return p;
}

const CONTEXT = '剛查了公車 307；在首頁；步數 1200';
const HOME = { name: '家', lat: 25.0123, lon: 121.4567 };
/** 手機寫回答的請求（edge 模式）；clientCaps.escalate＝設定「每次問我」 */
const edgeBody = (content, extra = {}) => ({
  messages: [{ role: 'user', content: '我在台北車站' }, { role: 'assistant', content: '好' }, { role: 'user', content }],
  clientCaps: { edgeWrite: true, engine: 'gemini-nano', escalate: true },
  deviceJudge: { intent: 'unknown', states: [], engine: 'gemini-nano' },
  context: CONTEXT, savedPlaces: { 家: HOME }, userState: { car: true },
  ...extra,
});

async function handle(h, body, opts = {}) {
  const chunks = [];
  const res = { writableEnded: false, writeHead() {}, write: (c) => chunks.push(c), end() { this.writableEnded = true; } };
  await h.handle(res, body, { ip: '203.0.113.9', ...opts });
  return chunks.join('').trim().split('\n').map((l) => JSON.parse(l));
}
const askOf = (es) => es.find((e) => e.type === 'ask');
const notes = (es) => es.filter((e) => e.type === 'agent_note').map((e) => e.text);

test('聽不懂又像在範圍內：照規則回答，另外問要不要交給伺服器 AI（三個選項）；模型呼叫 0 次', async () => {
  const p = fakeProvider();
  const h = createAgentHandler({ svc, env: {}, provider: p });
  const es = await handle(h, edgeBody('淡水老街好玩嗎'));
  assert.equal(es[0].mode, 'edge');
  const a = askOf(es);
  assert.equal(a.about, 'escalate');
  assert.match(a.question, /本站|伺服器上的 AI 模型/, '地端模型：照實說送到哪裡');
  assert.match(a.question, /最近幾則/, '說明會送最近幾則對話');
  assert.deepEqual(a.options.map((o) => [o.label, o.kind, o.scope, o.reason]), [['交給伺服器 AI', 'escalate', 'thread', 'U1'], ['只送這一句', 'escalate', 'sentence', 'U1'], ['不用了', 'dismiss', undefined, undefined]]);
  assert.equal(es.filter((e) => e.type === 'ask').length, 1, '一輪只問一題（不放聽不懂的四個選項）');
  assert.ok(es.some((e) => e.type === 'answer_draft'), '照現行 edge 模式回答');
  assert.equal(p.calls, 0, '沒帶同意：模型呼叫 0 次');
  // Claude：文字說 Claude（Anthropic）
  const c = await handle(createAgentHandler({ svc, env: {}, provider: fakeProvider(undefined, { mode: 'claude' }) }), edgeBody('淡水老街好玩嗎'));
  assert.match(askOf(c).question, /Claude（Anthropic 的 AI）/);
});

test('不提議：網頁版與舊版 App（沒有 clientCaps.escalate）、示範模式（沒有模型）照舊放聽不懂的選項', async () => {
  const p = fakeProvider();
  const old = edgeBody('淡水老街好玩嗎', { clientCaps: { edgeWrite: true, engine: 'gemini-nano' } });
  const a = await handle(createAgentHandler({ svc, env: {}, provider: p }), old);
  assert.equal(askOf(a).about, 'unknown');
  const b = await handle(createAgentHandler({ svc, env: {}, provider: null }), edgeBody('淡水老街好玩嗎'));
  assert.equal(askOf(b).about, 'unknown');
  assert.equal(p.calls, 0);
});

test('聽懂的問題不提議；範圍外（訂餐廳）不提議', async () => {
  const p = fakeProvider();
  const h = createAgentHandler({ svc, env: {}, provider: p });
  const a = await handle(h, edgeBody('今天天氣如何', { deviceJudge: { intent: 'weather', states: [], engine: 'gemini-nano' } }));
  assert.notEqual(askOf(a)?.about, 'escalate');
  const b = await handle(h, edgeBody('幫我訂台北車站附近的餐廳'));
  assert.notEqual(askOf(b)?.about, 'escalate');
  assert.equal(p.calls, 0);
});

test('按了「交給伺服器 AI」：理由碼對得上才呼叫模型；只送對話文字（沒有情境、常用地點、座標）、只給候選的查資料工具', async () => {
  const p = fakeProvider();
  const logs = [];
  const h = createAgentHandler({ svc, env: {}, provider: p, log: (o) => logs.push(o) });
  const es = await handle(h, edgeBody('淡水老街好玩嗎', { escalate: { consent: true, mode: 'ask', reason: 'U1', scope: 'thread' } }));
  assert.equal(p.calls, 1);
  assert.deepEqual(es[0].escalate, { reason: 'U1' }, 'status 帶理由碼');
  assert.equal(es[0].mode, 'local');
  assert.ok(notes(es).some((t) => /交給阿幫伺服器上的 AI 模型/.test(t)), '回答上方照實說交給了誰');
  assert.match(es.find((e) => e.type === 'text').delta, /淡水老街/);
  assert.ok(!es.some((e) => e.type === 'ask' && e.about === 'escalate'), '不再提議');
  const s = p.starts[0];
  assert.deepEqual(s.messages.map((m) => m.content), ['我在台北車站', '好', '淡水老街好玩嗎'], 'thread：這一句與最近的對話');
  const sent = JSON.stringify(s);
  assert.ok(!sent.includes('步數') && !sent.includes('剛查了公車'), '手機的情境不送');
  assert.ok(!sent.includes('25.0123') && !sent.includes('121.4567'), '常用地點座標不送');
  assert.ok(s.tools.length > 0 && s.tools.length <= 12, `工具只給候選子集（${s.tools.length} 個）`);
  for (const t of s.tools) assert.equal(getTool(t.name).tier, 'L1', `${t.name} 是查資料的 L1`);
  assert.ok(s.tools.some((t) => t.name === 'find_place'), '抽得到地名：有找地點');
  assert.equal(logs[0].escalate, 'U1', 'log 記理由碼');
  assert.ok(!JSON.stringify(logs).includes('淡水'), 'log 不記句子');
});

test('「只送這一句」：模型只看到這一句', async () => {
  const p = fakeProvider();
  await handle(createAgentHandler({ svc, env: {}, provider: p }), edgeBody('淡水老街好玩嗎', { escalate: { consent: true, mode: 'ask', reason: 'U1', scope: 'sentence' } }));
  assert.deepEqual(p.starts[0].messages, [{ role: 'user', content: '淡水老街好玩嗎' }]);
});

test('理由碼對不上、或這一句其實聽得懂：不升級，照規則回答並照實說', async () => {
  const p = fakeProvider();
  const h = createAgentHandler({ svc, env: {}, provider: p });
  const a = await handle(h, edgeBody('淡水老街好玩嗎', { escalate: { consent: true, mode: 'ask', reason: 'U2', scope: 'thread' } }));
  assert.equal(a[0].mode, 'edge');
  assert.ok(notes(a).some((t) => /內建規則就回答得了/.test(t)));
  assert.notEqual(askOf(a)?.about, 'escalate', '這一輪提議過了，不再問');
  const b = await handle(h, edgeBody('307 到哪了', { deviceJudge: { intent: 'bus_route', states: [], engine: 'gemini-nano' }, escalate: { consent: true, mode: 'ask', reason: 'U1', scope: 'thread' } }));
  assert.equal(b[0].mode, 'edge');
  assert.equal(p.calls, 0);
});

test('設定「直接交給」（auto）：符合訊號才呼叫；聽得懂的照 T1 回答、不說明', async () => {
  const p = fakeProvider();
  const h = createAgentHandler({ svc, env: {}, provider: p });
  const auto = { consent: true, mode: 'auto', scope: 'thread' };
  const a = await handle(h, edgeBody('307 到哪了', { deviceJudge: { intent: 'bus_route', states: [], engine: 'gemini-nano' }, escalate: auto }));
  assert.equal(a[0].mode, 'edge');
  assert.deepEqual(notes(a).filter((t) => /伺服器的 AI/.test(t)), []);
  assert.equal(p.calls, 0, '同意只是允許，不是一定送');
  await handle(h, edgeBody('淡水老街好玩嗎', { escalate: auto }));
  assert.equal(p.calls, 1);
});

test('consent: false（不用了）、沒帶 escalate：模型呼叫 0 次', async () => {
  const p = fakeProvider();
  const h = createAgentHandler({ svc, env: {}, provider: p });
  await handle(h, edgeBody('淡水老街好玩嗎', { escalate: { consent: false, mode: 'ask', scope: 'thread' } }));
  await handle(h, edgeBody('淡水老街好玩嗎'));
  assert.equal(p.calls, 0);
});

test('升級逾時：中止模型、改回規則版並照實說；只有一個 status、一個 done', async () => {
  const p = fakeProvider(undefined, { delay: 300 });
  const logs = [];
  const h = createAgentHandler({ svc, env: { AGENT_ESCALATE_MS: '50' }, provider: p, log: (o) => logs.push(o) });
  const es = await handle(h, edgeBody('淡水老街好玩嗎', { escalate: { consent: true, mode: 'ask', reason: 'U1', scope: 'thread' } }));
  assert.equal(es.filter((e) => e.type === 'status').length, 1);
  assert.equal(es.filter((e) => e.type === 'done').length, 1);
  assert.ok(notes(es).some((t) => /太久沒回應，改用內建規則/.test(t)));
  assert.ok(es.some((e) => e.type === 'answer_draft'), '規則版（手機改寫）');
  assert.equal(logs[0].error, 'EscalateTimeout');
  await new Promise((r) => setTimeout(r, 350)); // 模型那邊晚到的結果不再送出（res 已結束）
});

test('模型出錯：改回規則版並照實說', async () => {
  const p = fakeProvider();
  p.start = () => ({ next: async () => { throw Object.assign(new Error('boom'), { status: 503 }); }, addResults() {} });
  const es = await handle(createAgentHandler({ svc, env: {}, provider: p }), edgeBody('淡水老街好玩嗎', { escalate: { consent: true, mode: 'ask', reason: 'U1', scope: 'thread' } }));
  assert.ok(notes(es).some((t) => /暫時沒有回應/.test(t)));
  assert.equal(es.at(-1).type, 'done');
  assert.ok(!es.some((e) => e.type === 'error'));
});

test('額度用完：不提議；同意了也不呼叫，照實說', async () => {
  const p = fakeProvider();
  const h = createAgentHandler({ svc, env: { AGENT_DAILY_BUDGET: '1' }, provider: p });
  await handle(h, edgeBody('淡水老街好玩嗎', { escalate: { consent: true, mode: 'ask', reason: 'U1', scope: 'thread' } }));
  assert.equal(p.calls, 1, '用掉今天唯一的一次');
  const a = await handle(h, edgeBody('淡水老街好玩嗎'));
  assert.equal(askOf(a).about, 'unknown', '額度用完：不提議，照舊放聽不懂的選項');
  const b = await handle(h, edgeBody('淡水老街好玩嗎', { escalate: { consent: true, mode: 'ask', reason: 'U1', scope: 'thread' } }));
  assert.ok(notes(b).some((t) => /次數用完/.test(t)));
  assert.equal(p.calls, 1);
});

test('模型想用白名單外的工具（叫車、訂票）：不執行；最多 3 輪', async () => {
  const p = fakeProvider([
    { calls: [{ id: 'c1', name: 'ridehail_link', input: { to: '淡水老街' } }] },
    { calls: [{ id: 'c2', name: 'find_place', input: { query: '淡水老街' } }] },
    { calls: [{ id: 'c3', name: 'find_place', input: { query: '淡水' } }] },
    { calls: [{ id: 'c4', name: 'find_place', input: { query: '淡水站' } }] },
    { text: '好了' },
  ]);
  const es = await handle(createAgentHandler({ svc, env: {}, provider: p }), edgeBody('淡水老街好玩嗎', { escalate: { consent: true, mode: 'ask', reason: 'U1', scope: 'thread' } }));
  assert.ok(!es.some((e) => e.type === 'tool_start' && e.name === 'ridehail_link'), '叫車連結（L2）沒有執行');
  assert.equal(p.calls, 4, '第 4 次還要查就停（3 輪工具）');
  assert.match(es.find((e) => e.type === 'text').delta, /查了好幾輪/);
});

test('請求驗證：escalate 只收列舉的欄位（strict）；按鈕同意要帶理由碼', () => {
  const m = { messages: [{ role: 'user', content: '淡水老街好玩嗎' }] };
  assert.throws(() => validateRequest({ ...m, escalate: { consent: true, mode: 'ask', reason: 'U1', scope: 'thread', tools: ['ridehail_link'] } }), /請求格式錯誤/);
  assert.throws(() => validateRequest({ ...m, escalate: { consent: true, mode: 'ask', scope: 'thread' } }), /理由碼/);
  assert.throws(() => validateRequest({ ...m, escalate: { consent: true, mode: 'ask', reason: 'U9', scope: 'thread' } }), /請求格式錯誤/);
  assert.ok(validateRequest({ ...m, escalate: { consent: true, mode: 'auto', scope: 'sentence' } }));
});

test('escalationBody：只留對話文字、定位結果與不含地點的偏好', () => {
  const req = validateRequest({ ...edgeBody('淡水老街好玩嗎'), userState: { car: true, picked: ['rush'] }, clientTools: ['device_location'], turn: 3, escalate: { consent: true, mode: 'ask', reason: 'U1', scope: 'thread' } });
  const b = escalationBody(req, 'thread');
  assert.deepEqual(Object.keys(b).sort(), ['clientTools', 'escalate', 'messages', 'turn', 'userState']);
  assert.deepEqual(b.userState, { picked: ['rush'], car: true });
  assert.equal(escalationBody(req, 'sentence').messages.length, 1);
});

test('同意按鈕的文字：英文提問用英文、不超過 120 字', () => {
  for (const model of ['claude', 'local']) for (const lang of [null, 'en']) {
    const a = escalateAsk({ model, lang, reason: 'U2' });
    assert.ok(a.question.length <= 120, a.question);
    if (lang === 'en') assert.doesNotMatch(a.question, /[一-鿿]/);
  }
});
