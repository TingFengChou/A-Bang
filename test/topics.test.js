// HY-12 聽不懂的主題（ADR-0025 第 4 點）：請求只含允許的欄位、原句與數字被擋、沒開關時不送、log 裡沒有 IP、彙整腳本輸出報表
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reportableTopic, topicReport, TOPIC_CATEGORIES } from '../core/topic.js';
import { parseTopicReport, createTopicStore, aggregateTopics, isoWeek, topicsReportMarkdown } from '../core/topics.js';
import { createTopicsHandler } from '../server/topics.js';
import { createLogger } from '../server/log.js';
import { runTopicsReport } from '../scripts/topics-report.js';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { sendTopic, buildTopicReport, createTopicsFlow, packOf, setTopicsOn, topicsOn, topicsAsked, TOPICS_KEY, TOPICS_ASKED_KEY } = await import('../public/js/topic-report.js');

const NOW = Date.parse('2026-12-07T04:00:00Z'); // 台灣 12:00
const TODAY = '2026-12-07';
const OK = { topic: '訂餐廳', category: 'out-of-scope', app: '1.0.0', pack: '2026.12.07-0', engine: 'gemini-nano', date: TODAY };
const FIELDS = ['app', 'category', 'date', 'engine', 'pack', 'topic'];
const IP = '198.51.100.77';

test('主題：只收 cleanTopic 整理過、2～10 個字、只有文字的短語；原句、數字、網址、電話都擋', () => {
  for (const ok of ['訂餐廳', '寫信給老闆', '找酒吧', '請假', '買電影票']) assert.equal(reportableTopic(ok), ok, ok);
  const bad = [
    '幫我訂明天晚上的餐廳', '我想訂餐廳', '可以訂餐廳嗎', '你會訂房嗎', // 原句、像一句話
    '打給0912', '訂3人位', '訂３人', '撥零九一二', '1999', 'B1停車', // 數字（半形、全形、國字）
    'a.com', 'x@y.tw', 'https://x', // 網址、email
    '「訂餐廳」', ' 訂餐廳', '訂餐廳。', // 沒整理過（伺服器要收到整理好的）
    '訂', '這是一個超過十個字的很長主題', '訂餐廳🍜', 'unknown', '', null, 3, { topic: '訂餐廳' },
  ];
  for (const b of bad) assert.equal(reportableTopic(b), null, JSON.stringify(b));
});

test('組回報：只有六個欄位；有一個不對整筆不送', () => {
  const r = topicReport({ ...OK, text: '幫我訂明天晚上的餐廳', lat: 25.04, deviceId: 'abc' });
  assert.deepEqual(Object.keys(r).sort(), FIELDS, '多給的欄位（原句、座標、裝置 ID）不會被帶上');
  assert.equal(topicReport({ ...OK, category: 'other' }), null);
  assert.equal(topicReport({ ...OK, engine: 'gpt' }), null);
  assert.equal(topicReport({ ...OK, app: '1.0.0 (build 0912345678)' }), null);
  assert.equal(topicReport({ ...OK, pack: 'latest' }), null);
  assert.equal(topicReport({ ...OK, topic: '我想訂餐廳' }), null);
  assert.deepEqual(TOPIC_CATEGORIES, ['out-of-scope', 'escalated', 'declined']);
});

test('伺服器白名單（zod strict）：多一個欄位、原句、數字、日期不是今天都 400', () => {
  assert.deepEqual(parseTopicReport(OK, NOW), OK);
  assert.deepEqual(parseTopicReport({ ...OK, date: '2026-12-06' }, NOW), { ...OK, date: '2026-12-06' }, '跨午夜送出的昨天可以');
  for (const extra of [{ text: '幫我訂餐廳' }, { messages: [] }, { lat: 25 }, { ip: IP }, { deviceId: 'x' }, { time: '12:00' }]) {
    assert.equal(parseTopicReport({ ...OK, ...extra }, NOW), null, Object.keys(extra)[0]);
  }
  for (const topic of ['幫我訂明天晚上七點的餐廳', '打給0912345678', '訂2位', '撥零九一二三']) assert.equal(parseTopicReport({ ...OK, topic }, NOW), null, topic);
  for (const date of ['2026-12-05', '2026-12-08', '2026-13-01', '2026/12/07']) assert.equal(parseTopicReport({ ...OK, date }, NOW), null, date);
  for (const k of FIELDS) { const o = { ...OK }; delete o[k]; assert.equal(parseTopicReport(o, NOW), null, `少了 ${k}`); }
  assert.equal(parseTopicReport(null, NOW), null);
  assert.equal(parseTopicReport([OK], NOW), null);
});

/** 收集 log 的每一行（JSON 字串） */
const captureLog = () => { const lines = []; return { lines, log: createLogger({ write: (l) => lines.push(l), env: {} }) }; };

test('處理請求：存的只有六個欄位；400 不回傳收到的內容；限流的鍵是每天換鹽的雜湊；log 裡沒有 IP', async () => {
  let t = NOW;
  const store = createTopicStore({ dir: null, now: () => t });
  const { lines, log } = captureLog();
  const h = createTopicsHandler({ store, env: { TOPICS_RPD: '3' }, now: () => t, log });
  assert.deepEqual(await h.accept(OK, IP), { status: 200, body: { ok: true, stored: true } });
  const bad = await h.accept({ ...OK, topic: '幫我訂明天晚上的餐廳' }, IP);
  assert.equal(bad.status, 400);
  assert.ok(!JSON.stringify(bad).includes('餐廳'), '錯誤訊息不回傳收到的句子');
  const recs = await store.read();
  assert.equal(recs.length, 1);
  assert.deepEqual(Object.keys(recs[0]).sort(), FIELDS, '存檔沒有 IP、時間或其他欄位');
  // 限流：同一來源一天 3 次（含格式錯的那次）
  assert.equal((await h.accept(OK, IP)).status, 200);
  const lim = await h.accept(OK, IP);
  assert.equal(lim.status, 429);
  assert.equal((await h.accept(OK, '203.0.113.9')).status, 200, '別的來源不受影響');
  // 鍵：同一天同一個 IP 相同、不含 IP；換日換鹽（前一天的鍵對不回來）
  const k1 = h.keyOf(IP);
  assert.equal(h.keyOf(IP), k1);
  assert.ok(!k1.includes(IP) && !k1.includes('198'));
  t += 86_400_000;
  assert.notEqual(h.keyOf(IP), k1, '換日換鹽');
  assert.equal((await h.accept({ ...OK, date: '2026-12-08' }, IP)).status, 200, '換日後重新計數');
  // 存不了：log 只有事件與錯誤碼
  const broken = createTopicsHandler({ store: { add: async () => { throw Object.assign(new Error(`EACCES ${IP}`), { code: 'EACCES' }); } }, now: () => t, log });
  assert.equal((await broken.accept({ ...OK, date: '2026-12-08' }, IP)).status, 503);
  assert.ok(lines.length >= 1);
  for (const l of lines) { assert.ok(!l.includes(IP), l); assert.ok(!l.includes('訂餐廳'), l); }
});

test('伺服器關掉收集（TOPICS_COLLECT=0）：照樣驗證，但不存', async () => {
  const store = createTopicStore({ dir: null, now: () => NOW });
  const h = createTopicsHandler({ store, env: { TOPICS_COLLECT: '0' }, now: () => NOW });
  assert.deepEqual((await h.accept(OK, IP)).body, { ok: true, stored: false });
  assert.equal((await store.read()).length, 0);
});

test('存檔：一天一個檔、只有六個欄位；超過 90 天的刪掉', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abang-topics-'));
  try {
    await writeFile(join(dir, '2026-08-01.jsonl'), `${JSON.stringify({ ...OK, date: '2026-08-01' })}\n`); // 128 天前
    await writeFile(join(dir, '2026-09-10.jsonl'), `${JSON.stringify({ ...OK, date: '2026-09-10' })}\n`); // 88 天前
    const store = createTopicStore({ dir, now: () => NOW });
    await store.add({ ...OK, ip: IP, text: '原句' }); // 多的欄位不會寫進去
    const files = (await readdir(dir)).sort();
    assert.deepEqual(files, ['2026-09-10.jsonl', '2026-12-07.jsonl'], '第一次寫入時順便刪掉過期的');
    const raw = await readFile(join(dir, '2026-12-07.jsonl'), 'utf8');
    assert.ok(!raw.includes(IP) && !raw.includes('原句'));
    assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), FIELDS);
    await writeFile(join(dir, '2026-12-06.jsonl'), '{壞掉的行\n{"topic":"打給0912345678","category":"out-of-scope","app":"web","pack":"none","engine":"server","date":"2026-12-06"}\n');
    assert.equal((await store.read({ from: '2026-12-01' })).length, 1, '壞的、不合格的行讀的時候也跳過');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('每週彙整：出現 5 次以上才列；不列 App 與 edge pack 版本；分項有一格少於 5 就整個不列', () => {
  assert.equal(isoWeek('2026-12-07'), '2026-W50');
  assert.equal(isoWeek('2026-12-06'), '2026-W49');
  assert.equal(isoWeek('2027-01-01'), '2026-W53');
  assert.equal(isoWeek('2026-01-01'), '2026-W01');
  const recs = [
    ...Array.from({ length: 6 }, (_, i) => ({ ...OK, engine: i === 0 ? 'apple' : 'gemini-nano' })),
    ...Array.from({ length: 4 }, () => ({ ...OK, topic: '寫信給老闆' })),
    ...Array.from({ length: 5 }, () => ({ ...OK, topic: '訂機票', category: 'declined', date: '2026-12-01', app: '9.9.9', pack: '2026.11.30-3' })),
  ];
  const agg = aggregateTopics(recs);
  assert.deepEqual(agg.weeks.map((w) => w.week), ['2026-W50', '2026-W49']);
  const [w50, w49] = agg.weeks;
  assert.deepEqual(w50.topics.map((t) => [t.topic, t.count]), [['訂餐廳', 6]]);
  assert.equal(w50.hidden, 1, '寫信給老闆只有 4 次：不列');
  assert.deepEqual(w50.topics[0].category, { 'out-of-scope': 6 });
  assert.equal(w50.topics[0].engine, null, 'apple 只有 1：整個引擎分項不列（只遮一格的話，6 − 5 就知道了）');
  assert.equal(w50.total, 6, '總數只算列出的主題');
  assert.deepEqual(w49.topics.map((t) => t.topic), ['訂機票']);
  const json = JSON.stringify(agg), md = topicsReportMarkdown(agg, { generated: TODAY });
  for (const s of [json, md]) {
    assert.ok(!s.includes('寫信給老闆'));
    assert.ok(!s.includes('9.9.9') && !s.includes('2026.11.30-3') && !s.includes('1.0.0'), '不列版本');
  }
  assert.match(md, /\| 訂餐廳 \| 6 \| 阿幫沒有這項服務 6 \| — \|/);
});

test('彙整腳本：輸出報表、彙整 JSON 與給離線提案的主題清單（字串陣列）', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abang-topics-'));
  try {
    const store = createTopicStore({ dir, now: () => NOW });
    for (let i = 0; i < 5; i++) await store.add(OK);
    await store.add({ ...OK, topic: '訂機票' });
    const out = join(dir, 'out', 'report.md'), topicsOut = join(dir, 'out', 'topics.json'), jsonOut = join(dir, 'out', 'agg.json');
    const logs = [];
    const r = await runTopicsReport(['--dir', dir, '--out', out, '--topics-out', topicsOut, '--json', jsonOut], { env: {}, now: () => NOW, log: (s) => logs.push(s) });
    assert.match(await readFile(out, 'utf8'), /# 聽不懂的主題（每週彙整）[\s\S]*\| 訂餐廳 \| 5 \|/);
    const topics = JSON.parse(await readFile(topicsOut, 'utf8'));
    assert.deepEqual(topics, ['訂餐廳']);
    assert.ok(Array.isArray(topics) && topics.every((t) => typeof t === 'string'), 'edge-pack-propose.js --topics 的格式');
    assert.equal(JSON.parse(await readFile(jsonOut, 'utf8')).weeks[0].hidden, 1);
    assert.deepEqual(r.topics, ['訂餐廳']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// ───── 手機端（public/js/topic-report.js）─────
const UNKNOWN = { intent: 'unknown', source: 'device', engine: 'gemini-nano', topic: '訂餐廳' };
const fakeFetch = () => { const calls = []; const f = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: true }; }; f.calls = calls; return f; };

test('手機：沒打開「幫阿幫補功能」時什麼都不送（預設關閉）', async () => {
  mem.clear();
  const f = fakeFetch();
  assert.equal(topicsOn(), false, '預設關閉');
  assert.equal(await sendTopic(UNKNOWN, 'out-of-scope', { fetchImpl: f, now: NOW }), false);
  const flow = createTopicsFlow({ send: (j, c) => sendTopic(j, c, { fetchImpl: f, now: NOW }), mount: () => ({ el: {} }) });
  flow.afterTurn({ judge: UNKNOWN, ask: null });
  flow.escalateAnswered({ judge: UNKNOWN }, 'dismiss');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(f.calls.length, 0);
});

test('手機：打開後只送六個欄位（不含原句、座標）；同一主題 7 天只送一次；送失敗不記；聽得懂的不送', async () => {
  mem.clear();
  setTopicsOn(true);
  const f = fakeFetch();
  assert.equal(await sendTopic({ ...UNKNOWN, text: '幫我訂明天晚上的餐廳', lat: 25 }, 'out-of-scope', { fetchImpl: f, now: NOW, app: '1.0.0', pack: '2026.12.07-0' }), true);
  assert.equal(f.calls.length, 1);
  assert.match(f.calls[0].url, /\/api\/v1\/topics$/);
  assert.deepEqual(f.calls[0].body, OK);
  assert.equal(await sendTopic(UNKNOWN, 'out-of-scope', { fetchImpl: f, now: NOW }), false, '今天送過');
  assert.equal(await sendTopic(UNKNOWN, 'out-of-scope', { fetchImpl: f, now: NOW + 6 * 86_400_000 }), false, '7 天內送過');
  assert.ok(!JSON.stringify([...mem.values()]).includes('訂餐廳'), '手機只存雜湊');
  assert.equal(await sendTopic({ ...UNKNOWN, intent: 'trip' }, 'out-of-scope', { fetchImpl: f, now: NOW }), false);
  assert.equal(await sendTopic({ ...UNKNOWN, topic: '打給0912345678' }, 'declined', { fetchImpl: f, now: NOW }), false);
  assert.equal(f.calls.length, 1);
  // 送失敗（離線、伺服器忙）：不記，下次還會送
  const down = async () => { throw new Error('offline'); };
  assert.equal(await sendTopic({ ...UNKNOWN, topic: '寫信給老闆' }, 'out-of-scope', { fetchImpl: down, now: NOW }), false);
  assert.equal(await sendTopic({ ...UNKNOWN, topic: '寫信給老闆' }, 'out-of-scope', { fetchImpl: async () => ({ ok: false, status: 503 }), now: NOW }), false);
  assert.equal(await sendTopic({ ...UNKNOWN, topic: '寫信給老闆' }, 'out-of-scope', { fetchImpl: f, now: NOW }), true);
  assert.equal(await sendTopic(UNKNOWN, 'out-of-scope', { fetchImpl: f, now: NOW + 7 * 86_400_000 }), true, '過了 7 天可以再送');
  assert.equal(f.calls.length, 3);
  // 伺服器模型寫的主題：引擎 server、edge pack 版本 none；網頁版 app＝web
  assert.deepEqual(buildTopicReport({ intent: 'unknown', source: 'llm', topic: '寫信給老闆' }, 'escalated', { now: NOW, app: undefined }), { topic: '寫信給老闆', category: 'escalated', app: 'web', pack: 'none', engine: 'server', date: TODAY });
});

test('手機：第一次聽不懂時只問一次；那一輪已有其他提問就等下一個沒有提問的回答；最多等 3 輪', async () => {
  const run = () => {
    const sent = [], mounted = [];
    const flow = createTopicsFlow({ send: (j, c) => sent.push([j.topic, c]), mount: (ask, o) => { mounted.push({ ask, o }); return { el: { ask } }; } });
    return { flow, sent, mounted };
  };
  // 聽不懂的那一輪有「要不要改查這些」：先不問；下一輪沒有提問：問
  mem.clear();
  let { flow, sent, mounted } = run();
  assert.equal(flow.afterTurn({ judge: UNKNOWN, ask: { ask: { about: 'unknown' } } }), null);
  const el = flow.afterTurn({ judge: { intent: 'weather' }, ask: null });
  assert.equal(mounted.length, 1);
  assert.equal(el.ask.about, 'topics');
  assert.match(el.ask.question, /阿幫還不會「訂餐廳」.*不送您說的話/);
  assert.deepEqual(el.ask.options.map((o) => o.label), ['好，幫忙', '不用了']);
  assert.ok(topicsAsked(), '問過就記下（不論回答）');
  assert.equal(flow.afterTurn({ judge: UNKNOWN, ask: null }), null, '只問一次');
  assert.equal(sent.length, 0, '還沒同意：不送');
  // 按「好，幫忙」：打開開關、送剛才那一題
  assert.match(mounted[0].o.onAnswer({ kind: 'topics-on' }), /謝謝您/);
  assert.equal(mem.get(TOPICS_KEY), '1');
  assert.deepEqual(sent, [['訂餐廳', 'out-of-scope']]);
  // 按「不用了」：不打開、不送
  mem.clear();
  ({ flow, sent, mounted } = run());
  flow.afterTurn({ judge: UNKNOWN, ask: null });
  assert.match(mounted[0].o.onAnswer({ kind: 'dismiss' }), /不送/);
  assert.equal(topicsOn(), false);
  assert.equal(sent.length, 0);
  assert.ok(mem.has(TOPICS_ASKED_KEY));
  // 接下來 3 輪都有提問：不問了
  mem.clear();
  ({ flow, mounted } = run());
  const busy = { judge: { intent: 'trip' }, ask: { ask: { about: 'state' } } };
  flow.afterTurn({ judge: UNKNOWN, ask: { ask: { about: 'unknown' } } });
  for (let i = 0; i < 3; i++) flow.afterTurn(busy);
  assert.equal(flow.afterTurn({ judge: { intent: 'trip' }, ask: null }), null, '等太久就不提');
  assert.equal(mounted.length, 0);
  assert.equal(topicsAsked(), false, '沒問到：下次聽不懂再問');
});

test('手機：交給伺服器 AI 那一題：按了才算類別（escalated／declined）；交給後重送的那一輪不重複算', () => {
  mem.clear();
  setTopicsOn(true);
  const sent = [];
  const flow = createTopicsFlow({ send: (j, c) => sent.push(c), mount: () => assert.fail('開著時不問') });
  const offer = { q: '幫我訂餐廳', judge: UNKNOWN, ask: { ask: { about: 'escalate' } } };
  flow.afterTurn(offer);
  assert.deepEqual(sent, [], '提議那一輪先不算');
  flow.escalateAnswered(offer, 'escalate');
  flow.afterTurn({ q: '幫我訂餐廳', judge: UNKNOWN, ask: null }); // 重送同一句（伺服器 AI 也聽不懂）
  assert.deepEqual(sent, ['escalated']);
  const offer2 = { q: '幫我訂機票', judge: { ...UNKNOWN, topic: '訂機票' }, ask: { ask: { about: 'escalate' } } };
  flow.afterTurn(offer2);
  flow.escalateAnswered(offer2, 'dismiss');
  assert.deepEqual(sent, ['escalated', 'declined']);
  flow.afterTurn({ q: '寫信給老闆', judge: { ...UNKNOWN, topic: '寫信給老闆' }, ask: null });
  assert.deepEqual(sent, ['escalated', 'declined', 'out-of-scope']);
  // 回答途中就按了「交給伺服器 AI」：提議那一輪後答完，重送那一輪仍不重複算
  const offer3 = { q: '幫我訂房', judge: { ...UNKNOWN, topic: '訂房' }, ask: { ask: { about: 'escalate' } } };
  flow.escalateAnswered(offer3, 'escalate');
  flow.afterTurn(offer3);
  flow.afterTurn({ q: '幫我訂房', judge: { ...UNKNOWN, topic: '訂房' }, ask: null });
  assert.deepEqual(sent, ['escalated', 'declined', 'out-of-scope', 'escalated']);
  // 重送那一輪失敗（沒有 afterTurn）：下一句不同的話照常算
  const offer4 = { q: '幫我叫外送', judge: { ...UNKNOWN, topic: '叫外送' }, ask: { ask: { about: 'escalate' } } };
  flow.afterTurn(offer4);
  flow.escalateAnswered(offer4, 'escalate');
  flow.afterTurn({ q: '幫我寄信', judge: { ...UNKNOWN, topic: '寄信' }, ask: null });
  assert.deepEqual(sent.slice(-2), ['escalated', 'out-of-scope']);
});

test('手機：edge pack 版本跟判斷時選指示的同一個函式；伺服器模型寫的是 none；記的是那一輪的版本', async () => {
  const { BUILTIN_EDGE_PACK_VERSION } = await import('../public/js/edge-judge.js');
  assert.equal(packOf(UNKNOWN), BUILTIN_EDGE_PACK_VERSION);
  assert.equal(packOf({ intent: 'unknown', topic: '訂餐廳' }), 'none');
  mem.clear();
  setTopicsOn(true);
  const calls = [];
  const flow = createTopicsFlow({ send: (j, c, o) => calls.push(o?.pack) });
  flow.afterTurn({ q: 'x', judge: UNKNOWN, ask: null });
  assert.deepEqual(calls, [BUILTIN_EDGE_PACK_VERSION]);
});

test('HTTP：POST /api/v1/topics 不寫存取 log、不記 IP（含 X-Forwarded-For）；只收 JSON；存檔只有六個欄位', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abang-topics-'));
  const proc = spawn(process.execPath, ['server/http.js'], { env: { ...process.env, PORT: '0', DEMO_MODE: '1', JUDGE: 'off', TRUST_PROXY: '1', TOPICS_DIR: dir, TDX_PREWARM: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  proc.stdout.on('data', (d) => { out += String(d); });
  proc.stderr.on('data', (d) => { out += String(d); });
  try {
    const base = await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('server start timeout')), 8000);
      const tick = setInterval(() => { const m = /running → http:\/\/localhost:(\d+)/.exec(out); if (m) { clearTimeout(t); clearInterval(tick); res(`http://127.0.0.1:${m[1]}`); } }, 20);
      proc.on('exit', (c) => rej(new Error(`server exited ${c}`)));
    });
    const post = (body, headers = {}) => fetch(`${base}/api/v1/topics`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': IP, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    const good = { ...OK, date: today };
    assert.equal((await post(good)).status, 200);
    assert.equal((await post({ ...good, text: '幫我訂明天晚上的餐廳' })).status, 400);
    assert.equal((await post({ ...good, topic: '打給0912345678' })).status, 400);
    assert.equal((await post('{壞掉')).status, 400);
    assert.equal((await post(good, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await post(good, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await fetch(`${base}/api/v1/topics`, { headers: { 'x-forwarded-for': IP } })).status, 405);
    await fetch(`${base}/api/v1/status`, { headers: { 'x-forwarded-for': IP } }); // 對照：其他路由照樣有存取 log
    await new Promise((r) => setTimeout(r, 100));
    assert.match(out, /"route":"\/api\/v1\/status"/);
    assert.ok(!out.includes('/api/v1/topics'), '主題路由不寫存取 log');
    assert.ok(!out.includes(IP), 'log 裡沒有 IP');
    assert.ok(!out.includes('訂餐廳') && !out.includes('0912345678'), 'log 裡沒有主題與收到的內容');
    const files = await readdir(dir);
    assert.equal(files.length, 1);
    const lines = (await readFile(join(dir, files[0]), 'utf8')).trim().split('\n');
    assert.equal(lines.length, 1, '只有合格的那一筆');
    assert.deepEqual(Object.keys(JSON.parse(lines[0])).sort(), FIELDS);
    assert.ok(!lines[0].includes(IP));
  } finally {
    proc.kill();
    await rm(dir, { recursive: true, force: true });
  }
});
