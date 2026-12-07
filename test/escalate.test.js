// 分流訊號（ADR-0025 第 1 點，HY-08）：escalation() 每一種「聽不懂」訊號與每一種「不提議」各至少一題。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escalation, hasSlots, OFFER_REASONS, SKIP_REASONS } from '../core/agent/escalate.js';
import { parseIntent } from '../core/agent/demo-intent.js';
import { createJudge } from '../core/agent/judge.js';

/** 假的 A（嵌入分類器）：固定回前幾名 */
const fakeEmbed = (top) => async () => ({ intent: top[0][0], confidence: top[0][1], top: top.map(([intent, confidence]) => ({ intent, confidence })), states: [] });
/**
 * 跑一句：規則照真的解析；手機（device）與 A（embed）用假的。其餘輸入照 opts。
 * @returns {Promise<{ offer: boolean, reason: string }>}
 */
async function esc(text, { device = null, embed = null, history = [], ...opts } = {}) {
  const J = createJudge({ ...(embed && { embed: fakeEmbed(embed) }) });
  const j = await J.quick(text, history, device ? { device: { intent: device, states: [], engine: 'gemini-nano' } } : {});
  const rules = parseIntent(text, { history: history.map((content) => ({ role: 'user', content })) });
  return escalation({ text, judge: j, rules, model: true, budgetLeft: 5, ...opts });
}

test('理由碼清單：提議 U1～U4、不提議依檢查順序', () => {
  assert.deepEqual(OFFER_REASONS, ['U1', 'U2', 'U3', 'U4']);
  assert.deepEqual(SKIP_REASONS.slice(0, 7), ['safety', 'scam', 'action', 'out-of-scope', 'offered', 'no-model', 'budget']);
});

// ── 聽不懂 × 像是範圍內 → 提議 ──
test('U1：最後意圖是 unknown（錯字「板僑」）、A 前兩名有行程 → 提議', async () => {
  const r = await esc('我想知道從板僑去北投要坐什麼比較不會累又便宜我阿嬤腳不好', { device: 'unknown', embed: [['trip', 0.55], ['rail', 0.21]] });
  assert.deepEqual(r, { offer: true, reason: 'U1' }, '手機說聽不懂、規則抽不到地名，A 前兩名有行程（0.55）');
  assert.deepEqual(await esc('我想知道從板僑去北投要坐什麼比較不會累又便宜我阿嬤腳不好', { device: 'unknown', embed: [['trip', 0.46], ['rail', 0.21]] }), { offer: false, reason: 'not-in-scope' }, 'A 也沒把握、手機也說 unknown：沒有範圍內的證據');
});
test('U1：規則聽不懂但抽得到地名（像是範圍內）→ 提議', async () => {
  assert.deepEqual(await esc('公車到板橋了嗎'), { offer: true, reason: 'U1' });
});
test('U1 不算：道謝、問能做什麼、只回好（meta）', async () => {
  for (const s of ['謝謝', '你會做什麼', '好']) assert.equal((await esc(s, { device: 'unknown', embed: [['trip', 0.9]] })).offer, false, s);
});
test('U2：規則不是十足把握、三方都不一樣 → 提議', async () => {
  const r = await esc('那個去機場的那個車', { device: 'rail', embed: [['bus_route', 0.55], ['trip', 0.3]] });
  assert.deepEqual(r, { offer: true, reason: 'U2' });
});
test('U2：手機與 A 都說 unknown、規則沒抽到槽位卻硬選了行程（最後照規則）→ 提議（A 前兩名有範圍內的）', () => {
  const rules = parseIntent('那個去機場的那個車');
  assert.equal(rules.intent, 'trip');
  const judge = { intent: 'trip', signals: { rules: 'trip', strong: false, meta: false, device: 'unknown', embedTop: [{ intent: 'unknown', confidence: 0.4 }, { intent: 'trip', confidence: 0.52 }] } };
  assert.deepEqual(escalation({ text: '那個去機場的那個車', judge, rules, model: true, budgetLeft: 2 }), { offer: true, reason: 'U2' });
  // 規則抽到了地名（不是硬選）：不算
  const r2 = parseIntent('去松山機場');
  assert.deepEqual(escalation({ text: '去松山機場', judge: { ...judge, signals: { ...judge.signals, rules: r2.intent } }, rules: r2, model: true, budgetLeft: 2 }).reason, 'understood');
});
test('U2 不算：規則有十足把握（關鍵字），手機說別的也照規則', async () => {
  assert.deepEqual(await esc('今天天氣如何', { device: 'trip', embed: [['aqi', 0.6]] }), { offer: false, reason: 'understood' });
});
test('U2 不算：兩方一致就聽懂了', async () => {
  assert.deepEqual(await esc('阮欲去台北車站按怎坐車', { device: 'trip', embed: [['rail', 0.6]] }), { offer: false, reason: 'understood' });
});
test('U3：問過缺的欄位、回答仍接不回 → 提議', async () => {
  const rules = parseIntent('去那個地方');
  const r = escalation({ text: '那個啊就是那裡', judge: null, rules: { ...rules, intent: 'trip', to: null, places: ['那裡'] }, pendingSlotFailed: true, model: true, budgetLeft: 3 });
  assert.deepEqual(r, { offer: true, reason: 'U3' });
});
test('U4：一句話兩件事、規則只接得起一件 → 提議；規則拆得開的不算', async () => {
  const r = await esc('從板橋到台北101，然後順便幫我找一間可以帶狗進去的咖啡廳', { device: 'trip', embed: [['trip', 0.7]] });
  assert.deepEqual(r, { offer: true, reason: 'U4' });
  assert.deepEqual(await esc('明天去高雄然後天氣如何還有發票', { device: 'trip', embed: [['trip', 0.7]] }), { offer: false, reason: 'understood' }, '規則拆得出行程＋發票（also）');
});
test('U4：規則只抽得出一部分（地名之外又接了一長串）→ 提議', async () => {
  const text = '從板橋到台北101，順便幫我想想今天中午要吃什麼還有晚上要不要去看夜景跟朋友見面聊天比較好';
  const r = await esc(text, { device: 'trip', embed: [['trip', 0.8]] });
  assert.deepEqual(r, { offer: true, reason: 'U4' });
});

// ── 聽不懂、但不像範圍內 → 不提議 ──
test('聽不懂、A 信心很低、規則沒抽到槽位：不提議（not-in-scope）', async () => {
  assert.deepEqual(await esc('人生的意義是什麼', { device: 'unknown', embed: [['weather', 0.2], ['chat', 0.18]] }), { offer: false, reason: 'not-in-scope' });
});
test('U1 但沒有任何範圍內的證據（沒槽位、A 沒把握、手機也說 unknown）：不提議', async () => {
  assert.deepEqual(await esc('幫我查快遞到哪了沒', { device: 'unknown', embed: [['unknown', 0.6], ['trip', 0.2]] }), { offer: false, reason: 'out-of-scope' }, '快遞是範圍外的字眼');
  assert.deepEqual(await esc('陽明山現在花開了沒', { device: 'unknown', embed: [['unknown', 0.7], ['weather', 0.3]] }), { offer: false, reason: 'not-in-scope' });
});

// ── 不提議（優先）──
test('不提議：安全情境（T0 直接給求助電話）', async () => {
  assert.deepEqual(await esc('我朋友昏倒了怎麼辦', { safety: true, device: 'unknown' }), { offer: false, reason: 'safety' });
  assert.deepEqual(await esc('有人受傷了', { device: 'emergency', embed: [['emergency', 0.9]] }), { offer: false, reason: 'safety' });
});
test('不提議：防詐交給防詐 agent', async () => {
  assert.deepEqual(await esc('有人叫我加LINE投資保證獲利', { device: 'scam', embed: [['trip', 0.3]] }), { offer: false, reason: 'scam' });
});
test('不提議：行動類（訂票、叫車：照 ADR-0011 先確認）', async () => {
  assert.deepEqual(await esc('幫我訂明天去台中的高鐵票', { device: 'booking', embed: [['rail', 0.5]] }), { offer: false, reason: 'action' });
  assert.deepEqual(await esc('幫我叫一台車去松山機場', { device: 'unknown', embed: [['unknown', 0.3]] }), { offer: false, reason: 'action' });
});
test('不提議：明確在範圍外——「幫我訂台北車站附近的餐廳」就算有地名也照實說沒有這項服務', async () => {
  assert.deepEqual(await esc('幫我訂台北車站附近的餐廳', { device: 'unknown', embed: [['trip', 0.62], ['place', 0.2]] }), { offer: false, reason: 'out-of-scope' });
  assert.deepEqual(await esc('訂板橋的飯店', { device: 'unknown', embed: [['trip', 0.7]] }), { offer: false, reason: 'out-of-scope' });
  // 手機寫的主題在範圍外也一樣
  const j = { intent: 'unknown', topic: '訂餐廳', signals: { rules: 'unknown', strong: false, meta: false, device: 'unknown', embedTop: [{ intent: 'trip', confidence: 0.7 }] } };
  assert.deepEqual(escalation({ text: '台北車站那邊那家', judge: j, rules: { intent: 'unknown', places: ['臺北車站'] }, model: true, budgetLeft: 1 }), { offer: false, reason: 'out-of-scope' });
});
test('不提議：這一輪已經提議過（同意或拒絕後的重送）', async () => {
  assert.deepEqual(await esc('公車到板橋了嗎', { offeredThisTurn: true }), { offer: false, reason: 'offered' });
});
test('不提議：伺服器沒有設定模型（示範模式）', async () => {
  assert.deepEqual(await esc('公車到板橋了嗎', { model: false }), { offer: false, reason: 'no-model' });
  assert.deepEqual(escalation({ text: '公車到板橋了嗎', rules: parseIntent('公車到板橋了嗎'), budgetLeft: 5 }), { offer: false, reason: 'no-model' }, '沒說有模型＝沒有');
});
test('不提議：今天的升級額度或全站預算用完', async () => {
  assert.deepEqual(await esc('公車到板橋了嗎', { budgetLeft: 0 }), { offer: false, reason: 'budget' });
});
test('不提議：聽懂了（規則、手機、A 一致）', async () => {
  assert.deepEqual(await esc('307 到哪了', { device: 'bus_route', embed: [['bus_route', 0.9]] }), { offer: false, reason: 'understood' });
});
test('順序：不提議優先於聽不懂（安全情境就算聽不懂、像範圍內也不提議）', async () => {
  assert.deepEqual(await esc('公車到板橋了嗎', { safety: true, budgetLeft: 0, model: false }), { offer: false, reason: 'safety' });
});
test('hasSlots：地名、路線號碼算；空字串不算', () => {
  assert.equal(hasSlots({ places: ['板橋'] }), true);
  assert.equal(hasSlots({ route: '307' }), true);
  assert.equal(hasSlots({ places: [], to: '' }), false);
  assert.equal(hasSlots(null), false);
});

test('範圍外的字眼不誤傷行程：購物中心、回程買東西不算範圍外', async () => {
  for (const t of ['我想從板僑去南港購物中心', '回程想順便去買東西']) assert.notEqual((await esc(t, { device: 'unknown', embed: [['trip', 0.7]] })).reason, 'out-of-scope', t);
  assert.equal((await esc('幫我網購一雙鞋', { device: 'unknown', embed: [['trip', 0.6]] })).reason, 'out-of-scope');
});
