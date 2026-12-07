// 回報這個回答（HY-11）：只收原因、意圖、回答來源、版本（zod strict）；存檔只有日期與這幾樣；限流不留 IP；前端送出的內容只有允許的欄位
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateReport, createReportStore, summarizeReports, toRow, fileOf, REPORT_REASONS, REPORT_SOURCES, REPORT_INTENTS, REPORT_KEEP_DAYS } from '../core/answer-report.js';
import { createReportHandler } from '../server/report.js';
import { reportBody, answerSource, REPORT_REASONS as UI_REASONS } from '../public/js/agent/report.js';

const OK = { reason: 'wrong', intent: 'trip', source: 'edge', version: { app: '1.0.0', pack: '2026.12.07-0', engine: 'gemini-nano' } };

test('驗證：允許的欄位照收；網頁版 app＝web、沒有 pack 與 engine 也可以', () => {
  assert.deepEqual(validateReport(OK), OK);
  assert.deepEqual(validateReport({ reason: 'other', intent: 'scam', source: 'server', version: { app: 'web' } }), { reason: 'other', intent: 'scam', source: 'server', version: { app: 'web' } });
});

test('驗證：原句、回答文字、座標、裝置識別碼等多出來的欄位整筆不收（zod strict）', () => {
  for (const extra of [{ text: '從西門町去台北101' }, { q: '台北到高雄' }, { answer: '建議坐捷運' }, { messages: [] }, { lat: 25.04, lon: 121.5 }, { deviceId: 'abc' }, { ip: '1.2.3.4' }]) {
    assert.throws(() => validateReport({ ...OK, ...extra }), (e) => e.name === 'UserError' && /不收這些欄位/.test(e.message), JSON.stringify(extra));
  }
  assert.throws(() => validateReport({ ...OK, version: { ...OK.version, lat: 25 } }), /不收這些欄位：lat/, '版本裡也不能夾帶');
});

test('驗證：原因、來源、意圖只收清單裡的；版本格式不對不收；錯誤訊息不回送來的值', () => {
  const bad = [
    { ...OK, reason: '答錯了，我在台北車站' }, { ...OK, source: 'human' }, { ...OK, intent: '從西門町去台北101' },
    { ...OK, version: { app: '1.0.0 我家在…' } }, { ...OK, version: { app: '1.0.0', pack: 'latest' } }, { ...OK, version: { app: '1.0.0', engine: 'gpt' } },
    { reason: 'wrong', intent: 'trip', source: 'edge' }, null, 'wrong',
  ];
  for (const b of bad) assert.throws(() => validateReport(b), (e) => e.name === 'UserError' && !/台北|西門町|我家/.test(e.message), JSON.stringify(b));
});

test('存檔：每天一個 NDJSON 檔，一行只有日期與允許的欄位；讀回、彙整；超過保存天數的檔案刪掉', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'abang-report-'));
  try {
    let now = Date.parse('2026-12-07T10:00:00+08:00');
    const store = createReportStore({ dir, now: () => now });
    const old = fileOf('2026-08-01'); // 超過 90 天
    await writeFile(join(dir, old), `${JSON.stringify({ date: '2026-08-01', reason: 'other', intent: 'chat', source: 'rule', app: 'web' })}\n`);
    await writeFile(join(dir, 'other.txt'), 'x'); // 不是回報檔：不動
    const row = await store.add(validateReport(OK));
    assert.deepEqual(row, { date: '2026-12-07', reason: 'wrong', intent: 'trip', source: 'edge', app: '1.0.0', pack: '2026.12.07-0', engine: 'gemini-nano' });
    await store.add(validateReport({ reason: 'inappropriate', intent: 'trip', source: 'server', version: { app: 'web' } }));
    now += 86_400_000;
    await store.add(validateReport({ reason: 'wrong', intent: 'weather', source: 'rule', version: { app: 'web' } }));
    const files = (await readdir(dir)).sort();
    assert.deepEqual(files, [fileOf('2026-12-07'), fileOf('2026-12-08'), 'other.txt'], '舊檔刪掉、非回報檔不動');
    const lines = (await readFile(join(dir, fileOf('2026-12-07')), 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(lines.length, 2);
    for (const l of lines) assert.ok(Object.keys(l).every((k) => ['date', 'reason', 'intent', 'source', 'app', 'pack', 'engine'].includes(k)), Object.keys(l).join());
    await writeFile(join(dir, fileOf('2026-12-08')), '{"broken\n', { flag: 'a' }); // 寫到一半的行跳過
    const rows = await store.rows();
    assert.equal(rows.length, 3);
    assert.equal((await store.rows({ since: '2026-12-08' })).length, 1);
    const s = summarizeReports(rows);
    assert.deepEqual([s.total, s.byReason, s.bySource, s.byPack], [3, { wrong: 2, inappropriate: 1 }, { edge: 1, server: 1, rule: 1 }, { '2026.12.07-0': 1 }]);
    assert.deepEqual(s.byIntent.trip, { total: 2, reasons: { wrong: 1, inappropriate: 1 }, sources: { edge: 1, server: 1 } });
    assert.equal(REPORT_KEEP_DAYS, 90);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('存檔：沒有目錄時只留在記憶體；日期用台灣時間', async () => {
  const store = createReportStore({ now: () => Date.parse('2026-12-07T17:30:00Z') }); // 台灣 12-08 01:30
  await store.add(validateReport(OK));
  assert.equal((await store.rows())[0].date, '2026-12-08');
  assert.equal(toRow(validateReport(OK), Date.parse('2026-12-07T15:59:00Z')).date, '2026-12-07');
});

test('handler：每個來源每小時上限、換 IP 各自計算；log 只有原因、意圖、來源（沒有 IP、版本）；全站每天上限', async () => {
  const logs = [];
  const store = createReportStore();
  const h = createReportHandler({ store, log: (m, o) => logs.push({ m, ...o }), perHour: 2, dailyMax: 3 });
  assert.deepEqual([h.limit('1.1.1.1').ok, h.limit('1.1.1.1').ok, h.limit('1.1.1.1').ok], [true, true, false]);
  assert.ok(h.limit('2.2.2.2').ok);
  assert.deepEqual(await h.handle(OK), { ok: true });
  assert.deepEqual(logs, [{ m: 'answer report', reason: 'wrong', intent: 'trip', source: 'edge' }]);
  assert.ok(!JSON.stringify(logs).includes('1.1.1.1'));
  await assert.rejects(h.handle({ ...OK, text: '原句' }), /不收這些欄位/);
  await h.handle(OK); await h.handle(OK);
  await assert.rejects(h.handle(OK), (e) => e.status === 429);
  assert.equal((await store.rows()).length, 3);
});

test('前端：送出的內容只有原因、意圖、來源、版本；回答來源的判斷；原因代碼與伺服器一致', () => {
  assert.deepEqual(UI_REASONS.map(([c]) => c), REPORT_REASONS);
  for (const it of ['unknown', 'scam']) assert.ok(REPORT_INTENTS.includes(it), `前端的預設意圖 ${it} 伺服器收得下`);
  const b = reportBody({ reason: 'wrong', intent: 'trip', source: 'edge', engine: 'gemini-nano' });
  assert.deepEqual(Object.keys(b).sort(), ['intent', 'reason', 'source', 'version']);
  assert.equal(b.version.app, 'web');
  assert.equal(b.version.engine, 'gemini-nano');
  assert.match(b.version.pack, /^\d{4}\.\d{2}\.\d{2}-\d+$/, '用到手機模型、edge pack 還沒載入：內建版');
  assert.deepEqual(validateReport(b), b, '伺服器收得下');
  assert.deepEqual(reportBody({ reason: 'other', intent: null, source: 'rule', engine: 'something' }), { reason: 'other', intent: 'unknown', source: 'rule', version: { app: 'web' } }, '不認得的引擎不送、沒有意圖＝unknown');
  assert.deepEqual(['edge', 'program', null, null, null, null].map((writer, i) => answerSource({ writer, mode: ['claude', 'claude', 'claude', 'local', 'demo', 'edge'][i] })), ['edge', 'rule', 'server', 'server', 'rule', 'rule']);
  assert.equal(answerSource({ mode: 'edge', escalated: true }), 'server', '經同意交給伺服器 AI');
  for (const s of ['edge', 'server', 'rule']) assert.ok(REPORT_SOURCES.includes(s));
});
