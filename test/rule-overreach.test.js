// 審查 #302～#307（2026-12-05）：新加的規則不能搶走原本的問法。例句都是審查實測找到的回歸
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent } from '../core/agent/demo-intent.js';
import { lastFromTimetable } from '../core/services/metro.js';

const NOW = Date.parse('2026-12-05T10:00:00+08:00');
const p = (q, history = []) => parseIntent(q, { history, now: NOW });
const h = (...xs) => xs.map((c, i) => ({ role: i % 2 ? 'assistant' : 'user', content: c }));

test('附近的店：只認「找這個地方」的問法；句子裡還有別的事照原本的流程（全家＝一家人、郵局附近的 YouBike）', () => {
  for (const [q, intent] of [['全家出遊明天會下雨嗎', 'weather'], ['全家人去陽明山，空氣品質好嗎', 'aqi'], ['我們全家要去動物園，坐捷運好嗎', 'trip'], ['週末全家去九份，會塞車嗎', 'traffic'], ['帶全家去台北101，有停車位嗎', 'trip'], ['台北郵局附近有YouBike嗎', 'youbike'], ['7-11附近有YouBike嗎', 'youbike'], ['銀行附近的停車場', 'parking'], ['我現在在全家，附近有公車站嗎', 'nearby_bus'], ['在全家門口，307在哪', 'bus_route'], ['附近有沒有藥局或便利商店', 'pharmacy']]) {
    const it = p(q);
    assert.equal(it.intent, intent, q);
    assert.ok(!it.noData, `${q}：不是沒有資料`);
  }
  for (const q of ['附近有加油站嗎', '附近哪裡有廁所', '最近的派出所', '台北車站附近有ATM嗎', 'ATM在哪']) assert.ok(p(q).noData, q);
});

test('公車問方向之後：只有說阿幫列的方向、或明說「往 X 的」才是方向；「去台北車站」「去吃飯」「到家了」不是', () => {
  const bh = h('307到哪了', '307 有兩個方向（往 撫遠街、往 板橋）。沒拿到您的位置，告訴我您在哪一站等。');
  assert.deepEqual([p('到板橋', bh).intent, p('到板橋', bh).toward], ['bus_route', '板橋']);
  assert.deepEqual([p('往撫遠街', bh).intent, p('往撫遠街', bh).toward], ['bus_route', '撫遠街']);
  for (const q of ['去台北車站', '去吃飯', '去醫院', '到家了']) assert.notEqual(p(q, bh).intent, 'bus_route', q);
});

test('捷運「站名＋往 X ＋還要幾分鐘」照舊是捷運看板（「往」是方向）', () => {
  assert.deepEqual([p('捷運中山站往南港還要幾分鐘').intent, p('捷運中山站往南港還要幾分鐘').station], ['metro', '中山']);
  assert.deepEqual([p('高雄捷運美麗島往小港還要多久').intent, p('高雄捷運美麗島往小港還要多久').station], ['metro', '美麗島']);
});

test('機場捷運改寫只在「從機場坐到別的地方」：問末班、到站、到機場的照原本的流程', () => {
  const last = p('機捷到台北車站末班幾點');
  assert.deepEqual([last.intent, last.near, last.last], ['metro', '臺北車站', true]);
  for (const q of ['機場捷運到站時間', '機捷到了沒', '機場捷運去哪裡搭', '機場捷運到林口多少錢']) assert.notEqual(p(q).from, '臺灣桃園國際機場', q);
  assert.equal(p('桃園機場捷運到台北多久').from, '臺灣桃園國際機場');
  assert.notEqual(p('機捷去機場第二航廈要多久').intent, 'unknown', '到機場的照原本的捷運流程');
});

test('去 X 做什麼：「哪裡」「外面」「國外」「急診」不是目的地', () => {
  for (const q of ['我想去哪裡玩', '我要去哪裡吃', '想去外面走走', '我要去日本玩', '我想去一個地方玩', '我要去朋友家玩']) assert.notEqual(p(q).intent, 'trip', q);
  const er = p('我想去急診看病');
  assert.deepEqual([er.intent, er.er], ['unknown', true], '急診說明，不排去「急診」的行程');
});

test('開獎、颱風、幾點：不搶樂透、發票號碼、颱風天氣、追問的「幾點」', () => {
  for (const q of ['樂透什麼時候開獎', '威力彩幾號開獎']) assert.ok(!p(q).draw, q);
  assert.equal(p('發票開獎號碼是幾號').intent, 'invoice');
  assert.equal(p('明天颱風會下雨嗎').intent, 'weather');
  assert.ok(p('今天有沒有颱風').typhoon);
  assert.ok(!p('幾點', h('307還有車嗎', '307 現在還有車')).clock, '追問的「幾點」不是問現在時間');
  assert.ok(p('幾點了').clock);
});

test('急診：說了地方但在問附近有沒有，也說明急診；高鐵後問「費用多少」查票價', () => {
  assert.ok(p('台北車站附近有急診嗎').er);
  assert.equal(p('費用多少', h('板橋到台中高鐵', '今天還有 78 班')).fare, true);
});

test('末班車：區間車（比同方向最晚一班早 60 分鐘以上）不列；分支線（末班相近）兩個都留', () => {
  const all = [true, true, true, true, true, true, true];
  const table = [
    { lineId: 'BL', direction: 1, dest: '頂埔', days: all, times: ['23:55'] },
    { lineId: 'BL', direction: 1, dest: '昆陽', days: all, times: ['19:39'] },
    { lineId: 'R', direction: 0, dest: '淡水', days: all, times: ['00:12'] },
    { lineId: 'R', direction: 0, dest: '新北投', days: all, times: ['23:50'] },
  ];
  const d = lastFromTimetable(table, NOW).map((x) => x.destination).sort();
  assert.deepEqual(d, ['新北投', '淡水', '頂埔'].sort());
});
