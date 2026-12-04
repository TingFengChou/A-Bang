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

test('誤點：台鐵、高鐵照實說沒有即時誤點資料（不回捷運看板）；捷運問誤點補一句；派出所沒有資料', () => {
  assert.match(say('台鐵有誤點嗎'), /^阿幫目前沒有台鐵的即時誤點資料/);
  assert.match(say('高鐵今天有誤點嗎'), /^阿幫目前沒有高鐵的即時誤點資料/);
  assert.equal(at('捷運板南線有沒有誤點').delayAsk, true);
  assert.match(say('最近的派出所'), /^聽懂了，您想「找附近的派出所」/);
  assert.equal(parseIntent('nearest MRT station', { history: [] }).intent, 'metro');
});

test('半夜問捷運（下一班都在 90 分鐘以後、時刻表）：說收班了、首班幾點；問誤點照實說', () => {
  const r = { metro_live_board: [{ speak: '台北車站：板南線依時刻表約 263 分鐘後有往頂埔的車。', data: { station: '台北車站', updatedAt: '2026-12-04T17:37:00Z', trains: [{ lineId: 'BL', destination: '頂埔', etaMin: 263, scheduled: true }, { lineId: 'BL', destination: '南港展覽館', etaMin: 265, scheduled: true }] } }] };
  const out = demoSummary({ intent: 'metro', places: [], states: [], fromPoint: { lat: 25.05, lon: 121.52 }, delayAsk: true }, r);
  assert.match(out, /^台北車站現在收班了，首班約 06:00（往頂埔，依時刻表）；現在要出門可以叫車。 捷運沒有公開的即時誤點資料/);
  const day = { metro_live_board: [{ speak: '台北車站：板南線約 3 分鐘後有往頂埔的車。', data: { station: '台北車站', updatedAt: '2026-12-05T02:00:00Z', trains: [{ lineId: 'BL', destination: '頂埔', etaMin: 3 }] } }] };
  assert.match(demoSummary({ intent: 'metro', places: [], states: [], fromPoint: { lat: 25.05, lon: 121.52 } }, day), /^台北車站：板南線約 3 分鐘後有往頂埔的車。$/);
});

test('英文：半夜問捷運也說收班了、首班幾點', () => {
  const r = { metro_live_board: [{ speak: '', data: { station: '台北車站', updatedAt: '2026-12-04T17:37:00Z', trains: [{ lineId: 'BL', destination: '頂埔', etaMin: 263, scheduled: true }] } }] };
  assert.match(demoSummary({ intent: 'metro', places: [], states: [], lang: 'en', fromPoint: { lat: 25.05, lon: 121.52 } }, r), /^MRT 台北車站: the MRT has stopped for the night; first train around 06:00/);
});
