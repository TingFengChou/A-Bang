// 意圖 registry（ADR-0025 §2，PLAN HY-02）：意圖只定義一次，判斷層、模型模式、出題、規則合併的表都由它產生。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { INTENTS, JUDGE_INTENTS, EDGE_INTENTS, KEYWORD_INTENTS, INTENT_TOOLS, INTENT_SLOTS, INTERNAL_TOOLS, intentById, defineIntent } from '../core/intents/index.js';
import { INTENT_PACKS } from '../core/intents/define.js';
import * as judge from '../core/agent/judge.js';
import * as modelLoop from '../core/agent/model-loop.js';
import * as trial from '../core/agent/trial.js';
import { listTools } from '../core/tools/index.js';
import { EDGE_INTENTS as WEB_EDGE_INTENTS } from '../public/js/edge-judge.js';

test('判斷層、模型模式、試判斷都用 registry 的同一份表', () => {
  assert.equal(judge.JUDGE_INTENTS, JUDGE_INTENTS);
  assert.equal(judge.KEYWORD_INTENTS, KEYWORD_INTENTS);
  assert.equal(modelLoop.INTENT_TOOLS, INTENT_TOOLS);
  assert.equal(trial.INTENT_SLOTS, INTENT_SLOTS);
  assert.deepEqual(WEB_EDGE_INTENTS, EDGE_INTENTS, '手機的意圖清單與 registry 同順序');
  assert.deepEqual(Object.keys(JUDGE_INTENTS), EDGE_INTENTS);
  assert.equal(EDGE_INTENTS.at(-1), 'unknown');
});

test('HY-02 搬家前後的表完全相同（行為不變）', () => {
  assert.equal(EDGE_INTENTS.length, 32);
  assert.deepEqual([...KEYWORD_INTENTS].sort(), ['aqi', 'calendar', 'drama', 'fuel', 'garbage', 'gov', 'invoice', 'metro', 'nearby_bus', 'pharmacy', 'quake', 'reminder', 'scam', 'settings', 'share', 'stock', 'weather', 'youbike']);
  // trip、unknown、scam 不縮減工具；只有規則才細分的停車、車站清單、上班日有縮減
  assert.deepEqual(Object.keys(INTENT_TOOLS).sort(), ['aqi', 'booking', 'bus_route', 'drama', 'exercise', 'fuel', 'garbage', 'gov', 'intercity', 'invoice', 'metro', 'nearby_bus', 'outing', 'parking', 'pharmacy', 'place', 'quake', 'rail', 'ridehail', 'stations', 'stock', 'traffic', 'weather', 'workday', 'youbike']);
  assert.deepEqual(INTENT_TOOLS.metro, ['metro_live_board', 'metro_route', 'metro_stations', 'find_place']);
  assert.deepEqual(Object.keys(INTENT_SLOTS).sort(), ['aqi', 'bus_route', 'drama', 'fuel', 'garbage', 'invoice', 'metro', 'nearby_bus', 'outing', 'pharmacy', 'quake', 'rail', 'savedMissing', 'stock', 'traffic', 'trip', 'weather', 'youbike']);
  assert.deepEqual(INTENT_SLOTS.trip, [['to', true], ['from', false, 'location'], ['when', false, 'now']]);
});

test('每個工具都屬於一個意圖或標 internal；意圖引用的工具都在 tool registry', () => {
  const tools = new Map(listTools().map((t) => [t.name, t]));
  const owned = new Set(INTENTS.flatMap((d) => d.tools));
  for (const name of tools.keys()) assert.ok(owned.has(name) || Object.hasOwn(INTERNAL_TOOLS, name), `${name} 沒有意圖（加到某個意圖的 tools，或列入 INTERNAL_TOOLS 並寫原因）`);
  for (const name of owned) assert.ok(tools.has(name), `意圖引用了不存在的工具 ${name}`);
  for (const name of Object.keys(INTERNAL_TOOLS)) { assert.ok(tools.has(name), name); assert.ok(!owned.has(name), `${name} 已經屬於意圖，不用標 internal`); }
  for (const t of tools.values()) assert.ok(INTENT_PACKS.includes(t.pack), `工具包 ${t.pack} 要列入 INTENT_PACKS`);
});

test('判斷層的意圖都有手機說明、規則入口；iOS edgeIntents 與字典跟著 registry', async () => {
  for (const d of INTENTS.filter((x) => x.judge)) {
    assert.ok(d.edge.describe.length <= 40, `${d.id} 的手機說明要短（手機模型上下文小）`);
    assert.equal(d.rules, 'parseIntent', `${d.id} 要指名規則入口`);
  }
  const swift = await readFile(new URL('../ios/App/App/AbangEdgeAIPlugin.swift', import.meta.url), 'utf8');
  const list = /let edgeIntents = \[([^\]]+)\]/.exec(swift)[1].match(/"([a-z_]+)"/g).map((s) => s.slice(1, -1));
  assert.deepEqual(list, EDGE_INTENTS, 'iOS edgeIntents（HY-04 改成動態清單前要手動同步）');
  assert.equal(intentById('trip').pack, 'transit');
  assert.equal(intentById('nope'), null);
});

// 例句與混淆對用規則（沒有嵌入分類器、沒有模型的 createJudge）跑一次：標的意圖要一致，不一致的列在這裡（規則聽不懂、靠判斷層的句子）。
// 規則改了讓這裡變一致（或變成別的意圖）時更新這張表；新加的例句規則判錯就要說明原因。
const RULE_DIFFS = {
  改坐公車: 'unknown', // 接著改條件要有前文
  那叫車呢: 'ridehail', // 沒有前文時規則當作叫車（有前文才是改行程）
  '307 快到時提醒我': 'unknown',
  這裡有公車站嗎: 'unknown',
  我旁邊有哪些公車站: 'unknown',
  廚餘回收車幾點: 'unknown',
  中油今天的牌價: 'unknown',
  這期頭獎號碼: 'unknown',
  我有沒有中: 'unknown', // 要有前文（剛剛在對發票）
  統聯去高雄的末班幾點: 'unknown',
  叫一台計程車: 'unknown',
  幫我訂明天到台中的高鐵票: 'trip',
  訂兩張台鐵票去花蓮: 'unknown',
  我要買高鐵票: 'unknown',
  故宮博物院的地址: 'unknown',
  國父紀念館在哪一區: 'unknown',
  華山文創園區在哪裡: 'unknown',
  台北101在哪: 'bus_route', // 規則把 101 當公車路線（已知問題，見 PR 說明）
  今天走路走太少: 'unknown',
  我今天都沒運動: 'unknown',
  接到自稱檢察官的電話: 'unknown',
  '怎麼用這個 App': 'unknown',
  有人昏倒了: 'unknown', // 緊急求助由 core/agent/safety.js 先攔（不經判斷層）
  發生車禍了: 'unknown',
  失火了怎麼辦: 'unknown',
};

test('例句與混淆對用規則跑一次：一致或列入已知差異', async () => {
  const j = judge.createJudge({});
  const got = {};
  for (const d of INTENTS.filter((x) => x.judge)) {
    for (const t of [...d.examples, ...d.confusers.flatMap((c) => c.texts)]) {
      const r = (await j(t)).intent;
      if (r !== d.id) got[t] = r;
    }
  }
  assert.deepEqual(got, RULE_DIFFS);
});

test('判斷層的意圖：每個都至少有兩句例句；例句不重複', () => {
  const seen = new Map();
  for (const d of INTENTS) {
    if (d.judge) assert.ok(d.examples.length >= 2, d.id);
    for (const t of [...d.examples, ...d.confusers.flatMap((c) => c.texts)]) {
      assert.ok(!seen.has(t), `「${t}」同時在 ${seen.get(t)} 與 ${d.id}`);
      seen.set(t, d.id);
    }
  }
});

test('defineIntent 擋掉不完整或格式錯的定義', () => {
  const ok = { id: 'x', pack: 'meta', rules: 'parseIntent', describe: '測試', edge: { describe: '測試' }, prompt: { describe: '測試' } };
  assert.equal(defineIntent(ok).narrow, true);
  assert.throws(() => defineIntent({ ...ok, rules: undefined }), /缺少 rules/);
  assert.throws(() => defineIntent({ ...ok, pack: 'food' }), /pack/);
  assert.throws(() => defineIntent({ ...ok, edge: undefined }), /edge\.describe/);
  assert.doesNotThrow(() => defineIntent({ ...ok, edge: undefined, judge: false }));
  assert.throws(() => defineIntent({ ...ok, edge: { describe: '換\n行' } }), /edge\.describe/);
  assert.throws(() => defineIntent({ ...ok, examples: ['a‮b'] }), /控制字元/);
  assert.throws(() => defineIntent({ ...ok, confusers: [{ texts: [] }] }), /hint/);
  assert.throws(() => defineIntent({ ...ok, confusers: [{ texts: ['甲'], hint: '「乙」是 x' }] }), /引用「甲」/);
  assert.throws(() => defineIntent({ ...ok, confusers: [{ texts: ['甲'], hint: '「甲」是 y' }] }), /是 x/);
  assert.throws(() => defineIntent({ ...ok, slots: [['to', 'yes']] }), /slots/);
  assert.throws(() => defineIntent({ ...ok, slots: [['to', false, 'moon']] }), /slots/);
  assert.throws(() => defineIntent({ ...ok, tools: ['Bad-Name'] }), /snake_case/);
  assert.throws(() => defineIntent({ ...ok, platforms: { windows: {} } }), /平台/);
});
