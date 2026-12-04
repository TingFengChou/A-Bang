// 多輪對話走查（2026-12-05，上線設定）：接著問要接得上
// 「307到哪了」→「往板橋的」原本當成去板橋的行程；「板橋到台中高鐵」→「票價多少」原本回功能清單
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent } from '../core/agent/demo-intent.js';

const h = (...xs) => xs.map((c, i) => ({ role: i % 2 ? 'assistant' : 'user', content: c }));
const p = (q, hist) => parseIntent(q, { history: hist, now: Date.parse('2026-12-05T10:00:00+08:00') });

test('公車問方向之後說「往板橋的」：查那一路往那個方向', () => {
  const it = p('往板橋的', h('307到哪了', '307 有兩個方向（往 撫遠街、往 板橋）。沒拿到您的位置，告訴我您在哪一站等。'));
  assert.deepEqual([it.intent, it.route, it.toward, it.followUp], ['bus_route', '307', '板橋', true]);
  assert.equal(p('往板橋的', h('今天天氣', '晴')).intent, 'trip', '前面不是公車：照舊是去板橋');
  assert.notEqual(p('去火車站怎麼坐', h('307到哪了', '307 有兩個方向')).intent, 'bus_route', '問路不是公車方向');
});

test('查完高鐵班次接著問票價、要多久：同一段起訖；再說「那台鐵呢」換台鐵', () => {
  const hist = h('板橋到台中高鐵', '今天還有 78 班，下一班 06:34 出發。');
  const fare = p('票價多少', hist);
  assert.deepEqual([fare.intent, fare.system, fare.from, fare.to, fare.fare], ['rail', 'THSR', '板橋', '台中', true]);
  assert.deepEqual([p('要多久', hist).intent, p('要多久', hist).fare], ['rail', undefined]);
  const sw = p('那台鐵呢', h('板橋到台中高鐵', '…', '票價多少', '…'));
  assert.deepEqual([sw.intent, sw.system, sw.to], ['rail', 'TRA', '台中']);
  assert.equal(p('票價多少', h('台北車站到台北101', '選捷運')).askWhat, 'cost', '前面是行程：照舊問行程的票價');
});

test('公車沒有站在 3 分鐘內有車：收班了照實說，不說「目前有 0 個站即將有車」', async () => {
  const { getTool } = await import('../core/tools/index.js');
  const speak = getTool('bus_route_eta').speak;
  const dir = (status, etaSec = null) => ({ direction: 0, label: '往板橋', stops: [{ stopName: 'A', status, etaSec }, { stopName: 'B', status, etaSec }] });
  assert.match(speak({ routeName: '307', directions: [dir(3)], toward: { found: true, direction: 0, label: '往 板橋' } }), /^307 往 板橋 今天收班了/);
  assert.match(speak({ routeName: '307', directions: [dir(0, 900)] }), /^307 現在沒有站在 3 分鐘內有車；告訴我您在哪一站等/);
  assert.match(speak({ routeName: '307', directions: [dir(0, 60)] }), /^307 目前有 2 個站即將有車（例如A、B）。$/);
});
