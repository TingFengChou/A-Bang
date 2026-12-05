// 您問過的問題（2026-11-29 Austin：首頁「有事問阿幫」總是猜不到我想問的）：只記短問句、常問的排前面；
// 首頁卡片列 4 個短選項（先您常問、最近問過的），主按鈕直接打字；「阿幫記得的東西」看得到、清得掉
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepable, nextAskLog, askPicks, askLogOf, ASK_LOG_MAX, askNorm } from '../core/ask-log.js';
import { homeSuggest, homeAsks } from '../core/home-suggest.js';
import { memoryRows } from '../public/js/memory-sheet.js';

const NOW = Date.UTC(2026, 10, 30, 6, 0); // 週一 14:00（台灣）

test('只記短問句：電話、發票號碼、網址、太長、接著上一句的短回話不記', () => {
  for (const q of ['307 還要多久', '捷運土城站到土城醫院多遠', '附近有看診的診所嗎？']) assert.ok(keepable(q), q);
  for (const q of ['好', '那明天呢', '謝謝', '0912345678 是詐騙嗎', '12345678 有中嗎', 'https://x.tw 安全嗎', '這是一段很長很長很長很長很長很長很長的貼上的簡訊內容喔', '接續上次：去台北101']) assert.ok(!keepable(q), q);
  assert.equal(askNorm('307 還要多久？'), '307 還要多久');
});

test('記一句：同一句次數加一、移到最前面；最多 20 句；壞資料丟掉', () => {
  let log = [];
  log = nextAskLog(log, '307 還要多久？', NOW - 3000);
  log = nextAskLog(log, '附近有藥局嗎', NOW - 2000);
  log = nextAskLog(log, '307 還要多久', NOW - 1000);
  assert.deepEqual(log.map((x) => [x.q, x.n]), [['307 還要多久', 2], ['附近有藥局嗎', 1]]);
  assert.deepEqual(nextAskLog(log, '0912345678', NOW), log, '不能記的不動');
  for (let i = 0; i < 30; i++) log = nextAskLog(log, `第${i}個問題呢`, NOW + i);
  assert.equal(log.length, ASK_LOG_MAX);
  assert.deepEqual(askLogOf([null, { q: 1 }, { q: '附近有藥局嗎', at: 'x' }, { q: '附近有藥局嗎', at: NOW, n: -3 }]), [{ q: '附近有藥局嗎', n: 1, at: NOW }]);
  assert.deepEqual(askLogOf('壞掉'), []);
});

test('短選項：問過兩次以上的（多的在前）→ 最近 14 天問過的（新的在前）；太久以前問一次的不列', () => {
  const log = [
    { q: '附近有藥局嗎', n: 1, at: NOW - 3600e3 },
    { q: '307 還要多久', n: 5, at: NOW - 86400e3 },
    { q: '板南線有哪些站', n: 2, at: NOW - 2 * 86400e3 },
    { q: '高鐵停哪些站', n: 1, at: NOW - 30 * 86400e3 },
  ];
  assert.deepEqual(askPicks(log, NOW).map((x) => [x.q, x.why]), [['307 還要多久', 'often'], ['板南線有哪些站', 'often'], ['附近有藥局嗎', 'recent']]);
});

test('首頁「有事問阿幫」：主按鈕直接打字；4 個短選項先您常問、最近問過的，不夠用時段補，同一句不重複；沒紀錄時說是照時段猜', () => {
  const base = { now: NOW, places: { 家: { lat: 25.033, lon: 121.565 } }, location: { auto: { lat: 25.033, lon: 121.565 } } };
  const asks = [{ q: '307 還要多久', why: 'often' }, { q: '附近有看診的診所嗎', why: 'recent' }];
  const d = homeSuggest({ ...base, user: { asks } });
  assert.equal(d.title, '有事問阿幫');
  assert.equal(d.cta.action, 'ask');
  assert.deepEqual(d.quick.slice(0, 2).map((a) => [a.q, a.mine, a.icon]), [['307 還要多久', 'often', 'star'], ['附近有看診的診所嗎', 'recent', 'clock']]);
  assert.equal(d.quick.length, 4);
  assert.ok(!d.quick.some((a) => a.q === '附近有看診的診所嗎？'), '時段猜的同一句（多個問號）不重複');
  assert.match(d.reasons[0], /依您常問、最近問過的問題排/);
  const none = homeSuggest(base);
  assert.equal(none.quick.length, 4);
  assert.ok(none.quick.every((a) => !a.mine));
  assert.match(none.reasons[0], /依現在的時段猜/);
  assert.equal(homeAsks({ ...base, user: { asks } })[0].q, '307 還要多久', '輸入列上方的「您可能想問」也先排您常問的');
});

test('阿幫記得的東西：列出記了幾句，可以清掉', () => {
  const row = memoryRows({ asks: 3 }).find((r) => r.id === 'asks');
  assert.deepEqual([row.group, row.title, row.forget], ['您問過的問題', '記了 3 句', '清掉']);
  assert.ok(!memoryRows({ asks: 0 }).some((r) => r.id === 'asks'));
});
