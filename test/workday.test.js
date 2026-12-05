// 那一天上不上班（2026-11-29 V 驗證 F13）：「下禮拜一放假嗎」模型沒查資料就回答 → 工具 workday_check 照辦公日曆；
// 問法先於常用地點（「明天要上班嗎」不是去公司），一定要是問句
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workdayAskOf, parseIntent } from '../core/agent/demo-intent.js';
import { workdaySay } from '../core/tools/gov.js';
import { callTool } from '../core/tools/index.js';
import { createServices } from '../core/index.js';
import { nextHoliday } from '../core/holidays.js';
import { runDemo } from '../core/agent/run.js';
import { prefetchCalls } from '../core/agent/model-loop.js';

const NOW = Date.UTC(2026, 10, 29, 6, 0); // 2026-11-29（日）14:00 台灣

test('問法：日子、日期、節日、連假；不是問句、颱風、戶政、去公司不算', () => {
  assert.deepEqual(workdayAskOf('下禮拜一放假嗎', NOW), { intent: 'workday', dayOffset: 8 });
  assert.deepEqual(workdayAskOf('明天要上班嗎', NOW), { intent: 'workday', dayOffset: 1 });
  assert.deepEqual(workdayAskOf('12月25日放假嗎', NOW), { intent: 'workday', date: '2026-12-25' });
  assert.equal(workdayAskOf('3月1日要上班嗎', NOW).date, '2027-03-01', '已經過了的日子算明年');
  assert.deepEqual(workdayAskOf('元旦放假嗎', NOW), { intent: 'workday', date: '2027-01-01', festival: '開國紀念日', span: true });
  assert.equal(workdayAskOf('春節連假幾天', NOW).festival, '春節');
  for (const q of ['我要上班了', '明天放假要去哪玩', '颱風會放假嗎', '戶政事務所禮拜六有開嗎', '公司明天放假嗎']) assert.equal(workdayAskOf(q, NOW), null, q);
  assert.equal(parseIntent('明天要上班嗎', { history: [], now: NOW }).intent, 'workday', '不是去公司');
  assert.notEqual(parseIntent('我要去上班', { history: [], now: NOW }).intent, 'workday');
  assert.equal(nextHoliday('中秋', '2026-11-29').date, '2027-09-15');
});

test('工具：照辦公日曆（國定假日、週末、上班日）；日曆沒有的年份照內建清單並標示；連假算幾天', async () => {
  const svc = createServices({ forceMock: true });
  const say = async (a) => (await callTool(svc, 'workday_check', a)).speak;
  assert.match(await say({ date: '2026-12-25' }), /^(?:今天 |明天 |後天 )?12\/25（五）放假（行憲紀念日）。$/);
  assert.match(await say({ date: '2026-12-07' }), /^(?:今天 |明天 |後天 )?12\/7（一）是上班日。$/);
  assert.match(await say({ date: '2026-12-05' }), /^(?:今天 |明天 |後天 )?12\/5（六）放假（週末）。$/);
  const y = await callTool(svc, 'workday_check', { date: '2027-02-06', span: true });
  assert.equal(y.data.builtin, true);
  assert.deepEqual(y.data.span, { from: '2/4（四）', to: '2/10（三）', days: 7 });
  assert.match(y.speak, /連假 2\/4（四）～2\/10（三） 共 7 天。（照內建的國定假日清單；補班要以人事行政總處公告為準）$/);
  assert.match(await say({ date: '2027-03-03' }), /那一年的辦公日曆還沒公布，照週末推的/);
});

test('一句話：今天、明天寫出來；不是今年的日子寫年份；日曆連不上照實說', () => {
  assert.equal(workdaySay({ date: '11/30（一）', dayOffset: 1, workday: true, known: true, ymd: '2026-11-30' }, 2026), '明天 11/30（一）是上班日。');
  assert.equal(workdaySay({ date: '1/1（五）', dayOffset: 33, workday: false, note: '開國紀念日', known: false, builtin: true, ymd: '2027-01-01' }, 2026), '2027 年 1/1（五）放假（開國紀念日）。（照內建的國定假日清單；補班要以人事行政總處公告為準）');
  assert.match(workdaySay({ date: '12/7（一）', dayOffset: 8, workday: true, known: false, calendarFailed: true, ymd: '2026-12-07' }, 2026), /辦公日曆這次連不上/);
});

test('示範模式查辦公日曆再回答；模型模式先查好', async () => {
  const out = [];
  await runDemo(createServices({ forceMock: true }), { messages: [{ role: 'user', content: '12月25日放假嗎' }] }, (e) => out.push(e));
  assert.ok(out.some((e) => e.type === 'tool_start' && e.name === 'workday_check'));
  assert.match(out.filter((e) => e.type === 'text').map((e) => e.delta).join(''), /12\/25（五）放假（行憲紀念日）/);
  assert.deepEqual(prefetchCalls({ intent: 'workday', dayOffset: 8 }, {}, null), [{ name: 'workday_check', args: { dayOffset: 8 } }]);
});
