// 手機指示產生器（ADR-0025 §2、PLAN HY-03）：由意圖 registry 產生各平台的手機指示；檔案要同步、不能超過預算。
// edge pack 的簽章、發布、選版在 test/edge-pack.test.js（HY-06）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildEdgePack, edgeInstructions, builtinModule, overBudget, confuserText, packInstructions, EDGE_BUDGET_CHARS, EDGE_PACK_ENGINES, EDGE_STATE_GUIDE } from '../core/intents/edge-pack.js';
import { checkPack } from '../core/edge-pack.js';
import { INTENTS, EDGE_INTENTS } from '../core/intents/index.js';
import { defineIntent } from '../core/intents/define.js';
import { JUDGE_STATES } from '../core/agent/judge.js';
import { EDGE_ASK_GUIDE } from '../core/edge-ask.js';
import { EDGE_PACK } from '../public/js/edge-pack-builtin.js';
import * as web from '../public/js/edge-judge.js';

test('產生的檔案跟 registry 同步（改了 core/intents/ 或出題規則要跑 npm run build:edge-pack）', async () => {
  const pack = buildEdgePack();
  assert.equal(await readFile(new URL('../core/data/edge-pack.json', import.meta.url), 'utf8'), `${JSON.stringify(pack, null, 2)}\n`);
  assert.equal(await readFile(new URL('../public/js/edge-pack-builtin.js', import.meta.url), 'utf8'), builtinModule(pack));
  assert.deepEqual(EDGE_PACK, pack);
});

// 內建版的版本號與內容綁在一起：改了指示或意圖清單（雜湊變了）就要改 core/intents/edge-pack.js 的 EDGE_PACK_VERSION，再更新這裡
// （同一個版本號兩種內容，HY-06 的防降級、回滾會把不同的指示當成同一版）
const VERSION_HASH = { '2026.12.07-0': 'sha256-cc8bb1f1ce18e269c1facff9ce96fca5423805015385ee526b61128bc4e178a6' };
test('內建版改了內容就要改版本號', () => {
  const pack = buildEdgePack();
  assert.equal(VERSION_HASH[pack.version], pack.source.hash, `edge pack 內容變了：改 EDGE_PACK_VERSION（現在 ${pack.version}），並在 VERSION_HASH 加新版本的雜湊`);
});

test('指示沒有超過預算（HY-01 實測前的暫定值）', () => {
  const pack = buildEdgePack();
  assert.deepEqual(overBudget(pack), []);
  for (const e of EDGE_PACK_ENGINES) assert.ok(pack.source.chars[e] <= EDGE_BUDGET_CHARS[e], e);
  // 超過時會被抓到
  assert.deepEqual(overBudget({ source: { chars: { apple: 2400 }, budgetChars: { apple: 2300 } } }), ['apple 2400／2300 字']);
});

test('手機用的就是產生的指示；意圖、狀態清單跟伺服器相同', () => {
  assert.equal(web.EDGE_JUDGE_INSTRUCTIONS, packInstructions(EDGE_PACK, 'gemini-nano'));
  assert.equal(web.EDGE_JUDGE_INSTRUCTIONS_APPLE, packInstructions(EDGE_PACK, 'apple'));
  assert.equal(web.BUILTIN_EDGE_PACK, EDGE_PACK, '內建版就是產生的檔案');
  assert.equal(web.BUILTIN_EDGE_PACK_VERSION, EDGE_PACK.version);
  assert.equal(`${web.EDGE_INSTRUCTIONS}\n${EDGE_ASK_GUIDE}`, web.EDGE_JUDGE_INSTRUCTIONS);
  assert.deepEqual(web.EDGE_INTENTS, EDGE_INTENTS);
  assert.deepEqual(EDGE_PACK.states, JUDGE_STATES);
  assert.deepEqual(EDGE_STATE_GUIDE.map(([k]) => k), web.EDGE_STATES);
  assert.equal(web.judgeInstructions({ getPlatform: () => 'ios' }), packInstructions(EDGE_PACK, 'apple'));
  // HY-06 的格式檢查收得下（發布腳本 packPayload 也用它）
  assert.equal(checkPack(EDGE_PACK, { intents: web.EDGE_INTENTS, states: web.EDGE_STATES, appVersion: '1.0.0', version: EDGE_PACK.version }), EDGE_PACK);
});

test('每個意圖都在指示裡；Apple 版拿掉防詐、急症的說明（選項照留給 @Generable）', () => {
  const g = edgeInstructions('gemini-nano'), a = edgeInstructions('apple');
  for (const d of INTENTS.filter((x) => x.judge)) assert.ok(g.includes(`${d.id} ${d.edge.describe}`), d.id);
  assert.ok(!a.includes('scam 可疑簡訊') && !a.includes('emergency 受傷急病') && !a.includes('「有人叫我加 LINE」'));
  assert.ok(!a.includes('人名、電話') && g.includes('不要放人名、電話、網址'));
  assert.ok(a.includes('trip 從 A 到 B 怎麼去'));
  // 混淆對照 at 排序：同一句用「；」接
  assert.ok(g.includes('「下一班高鐵到台中」「幾點有自強號」是 rail，不是 trip；「從板橋到台北車站」「從桃園火車站去台北101」沒說坐高鐵台鐵是 trip。'));
  assert.ok(g.endsWith(`\n${EDGE_ASK_GUIDE}`));
  assert.throws(() => edgeInstructions('windows'), /引擎/);
});

test('新的混淆對（沒有 hint、沒有 at）照預設寫法排在最後', () => {
  assert.equal(confuserText({ texts: ['甲', '乙'], not: 'trip' }, 'metro'), '「甲」「乙」是 metro，不是 trip');
  const extra = defineIntent({ ...INTENTS.find((d) => d.id === 'metro'), confusers: [...INTENTS.find((d) => d.id === 'metro').confusers, { texts: ['捷運還有車嗎'] }] });
  const intents = INTENTS.map((d) => (d.id === 'metro' ? extra : d));
  const g = edgeInstructions('gemini-nano', { intents });
  assert.ok(g.includes('是 unknown。「捷運還有車嗎」是 metro。intent 是 unknown 時'), '排在寫死的混淆對後面、topic 規則前面');
  const pack = buildEdgePack({ intents });
  assert.notEqual(pack.source.hash, buildEdgePack().source.hash, '內容變了雜湊就變');
});
