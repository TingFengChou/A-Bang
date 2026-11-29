// 回答一律繁體（2026-11-30 走查：地端模型回「建議您优先考虑这两处…需要导航链接」）；
// 小模型常漏查或亂算的一次性查詢（那一天上不上班、停靠站、問末班）由規則回答
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toHant, HANT_PAIRS } from '../core/zh-hant.js';
import { cleanRewrite } from '../core/edge-write.js';
import { guardedText } from '../core/agent/run.js';
import { ruleFirst } from '../core/agent/model-loop.js';
import { parseIntent } from '../core/agent/demo-intent.js';
import { getProfile } from '../core/agents/index.js';

test('簡體字換成繁體；繁體也會用的字（后里、里長、干擾、表面、范、着）不動；沒有簡體時原字串回傳', () => {
  assert.equal(toHant('建議您优先考虑这两处，计时150元/時；需要导航链接可以随时告诉我！'), '建議您優先考慮這兩處，計時150元/時；需要導航鏈接可以隨時告訴我！');
  const keep = '后里站到里長辦公處，干擾少，表面范圍，看着辦';
  assert.equal(toHant(keep), keep);
  for (const ch of '后里干表面范着只系台云几叶复冲准于制') assert.ok(!HANT_PAIRS.has(ch), `${ch} 繁體也會用，不能轉`);
  for (const [a, b] of HANT_PAIRS) assert.notEqual(a, b);
});

test('伺服器的回答與手機改寫的回答都經過簡轉繁', () => {
  const emits = [];
  assert.equal(guardedText(getProfile('life'), '这两处还有车位', (e) => emits.push(e)), '這兩處還有車位');
  assert.equal(cleanRewrite('「下一班车还要 3 分钟」'), '下一班車還要 3 分鐘');
});

test('地端模型模式由規則回答：那一天上不上班、停靠站、問末班（小模型會自己重算日期、把到站說成出發）', () => {
  const p = (q) => parseIntent(q, { history: [], now: Date.parse('2026-11-30T07:00:00+08:00') });
  for (const q of ['下禮拜五要上班嗎', '高鐵停哪些站', '台北到台中高鐵最晚一班幾點']) assert.equal(ruleFirst(p(q), q), true, q);
  assert.equal(ruleFirst(p('台北到台中高鐵下一班'), '台北到台中高鐵下一班'), false, '一般班次照常由模型');
});
