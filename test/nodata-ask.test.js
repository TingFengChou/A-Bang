// 上線設定第四批走查（2026-12-05）：沒有資料的事照實說、不拿別的工具硬答
// 「附近有加油站嗎」原本回公車站牌、「附近哪裡有廁所」反問要去哪、「我的機車被拖吊了」回 119、「今天有沒有颱風」只回天氣、「發票什麼時候開獎」回上一期號碼
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent } from '../core/agent/demo-intent.js';
import { demoSummary } from '../core/agent/demo-summary.js';
import { nextInvoiceDraw } from '../core/services/life.js';

const NOW = Date.parse('2026-12-05T01:10:00+08:00');
const at = (t) => parseIntent(t, { history: [], now: NOW });
const say = (t) => demoSummary(at(t), {});

test('附近的店與設施：聽懂了、沒有資料，不查公車站牌、不反問要去哪；說了怎麼去照排行程', () => {
  for (const [q, w] of [['附近有加油站嗎', '加油站'], ['附近哪裡有廁所', '廁所'], ['附近有便利商店嗎', '便利商店'], ['台北車站附近有ATM嗎', 'ATM']]) {
    const it = at(q);
    assert.deepEqual([it.intent, it.topic], ['unknown', `找附近的${w}`], q);
    assert.match(say(q), new RegExp(`^聽懂了，您想「找附近的${w}」。這個阿幫還沒有資料`), q);
  }
  assert.equal(at('我要去全家怎麼去').intent, 'trip');
  assert.equal(at('附近藥局').intent, 'pharmacy');
});

test('車被拖吊、颱風：照實說沒有資料、去哪裡查（不回 119、不只回天氣）', () => {
  assert.match(say('我的機車被拖吊了'), /^車被拖吊：阿幫沒有拖吊資料。.*1999/);
  assert.doesNotMatch(say('我的機車被拖吊了'), /119/);
  assert.match(say('今天有沒有颱風'), /^颱風警報、停班停課阿幫目前還沒有資料/);
});

test('發票什麼時候開獎：下一次開獎日（單數月 25 日）；問號碼、對獎照舊', () => {
  assert.match(say('這個月發票什麼時候開獎'), /^下一次開獎是 1\/25（115年 11～12 月那一期）/);
  assert.equal(at('這期發票特別獎號碼').intent, 'invoice');
  assert.equal(at('發票 12345678 有中嗎').intent, 'invoice');
  const d = (iso) => nextInvoiceDraw(Date.parse(`${iso}T10:00:00+08:00`))?.date;
  assert.equal(d('2026-11-25'), '2026-11-25', '開獎當天');
  assert.equal(d('2026-11-26'), '2027-01-25');
  assert.equal(d('2027-01-26'), '2027-03-25');
});
