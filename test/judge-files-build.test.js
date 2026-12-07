// 伺服器判斷層的提示詞與訓練例句由意圖 registry 產生（ADR-0025 §2、PLAN HY-03）：檔案要同步，第一版與手寫版逐字相同。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { judgePrompt, judgeTrainJson, judgeTrainItems, unknownRuleNames, PROMPT_STATES, PROMPT_RULES, TRAIN_ORDER } from '../core/intents/judge-files.js';
import { INTENTS, JUDGE_INTENTS } from '../core/intents/index.js';
import { defineIntent } from '../core/intents/define.js';
import { JUDGE_STATES } from '../core/agent/judge.js';
import { trainHash } from '../scripts/build-edge-classifier.js';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const swap = (id, patch) => INTENTS.map((d) => (d.id === id ? defineIntent({ ...d, ...patch(d) }) : d));

test('judge-prompt.txt、judge-train.json 跟 registry 同步（改了 core/intents/ 要跑 npm run build:edge-pack）', async () => {
  assert.equal(await read('core/agent/judge-prompt.txt'), judgePrompt());
  assert.equal(await read('core/data/judge-train.json'), judgeTrainJson());
});

test('第一版與手寫版逐字相同：分類器參數不必重算（judge-classifier.json 記的訓練範例指紋不變）', async () => {
  const p = JSON.parse(await read('core/data/judge-classifier.json'));
  assert.equal(p.train, trainHash(Buffer.from(judgeTrainJson())));
  assert.equal(judgeTrainItems().length, 418);
  assert.equal(Buffer.byteLength(judgePrompt()), 6624);
});

test('提示詞：每個判斷層的意圖一行、狀態與判斷原則對得上 registry', () => {
  const prompt = judgePrompt();
  for (const [id] of Object.entries(JUDGE_INTENTS)) assert.match(prompt, new RegExp(`^- ${id}：`, 'm'), id);
  assert.deepEqual(PROMPT_STATES.map(([k]) => k).sort(), [...JUDGE_STATES].sort());
  assert.deepEqual(unknownRuleNames(), []);
  assert.ok(prompt.endsWith(`${PROMPT_RULES.length}. ${PROMPT_RULES.at(-1)}\n`));
  // 改了意圖名稱，判斷原則還寫舊名字會被抓到
  const renamed = INTENTS.map((d) => (d.id === 'youbike' ? { ...d, id: 'bike' } : d));
  assert.deepEqual(unknownRuleNames({ intents: renamed }), ['youbike']);
  // 改一行說明，提示詞跟著變
  const intents = swap('quake', (d) => ({ prompt: { describe: '地震、震度' }, train: d.train }));
  assert.match(judgePrompt({ intents }), /^- quake：地震、震度$/m);
});

test('訓練例句：每個判斷層意圖都有（至少 8 句）、例句都在裡面、只有規則才細分的意圖沒有', () => {
  const items = judgeTrainItems();
  for (const d of INTENTS) {
    const mine = items.filter((x) => x.intent === d.id);
    if (!d.judge) { assert.equal(mine.length, 0, d.id); continue; }
    assert.ok(mine.length >= 8, d.id);
    const texts = new Set(mine.map((x) => x.text));
    for (const e of d.examples) assert.ok(texts.has(e), `${d.id} 的例句「${e}」要放進 train`);
  }
  assert.ok(items.some((x) => x.history && x.states.length), '前文與狀態都有的例句照原樣產生');
});

test('新加的例句排在最後；順序表對不上、重複、不認得的狀態都會擋', () => {
  const intents = swap('metro', (d) => ({ train: [...d.train, '捷運末班幾點', { text: '帶阿公搭捷運', states: ['elder'] }] }));
  const items = judgeTrainItems({ intents });
  assert.deepEqual(items.slice(-2), [{ text: '捷運末班幾點', intent: 'metro', states: [] }, { text: '帶阿公搭捷運', intent: 'metro', states: ['elder'] }]);
  assert.deepEqual(items.slice(0, -2), judgeTrainItems(), '原本的順序不變');
  // 刪了例句沒改順序表
  const fewer = swap('traffic', (d) => ({ train: d.train.slice(1) }));
  assert.throws(() => judgeTrainItems({ intents: fewer }), /traffic:10.*不夠/);
  assert.throws(() => judgeTrainItems({ order: `${TRAIN_ORDER} parking:1` }), /parking 不是判斷層的意圖/);
  const dup = swap('fuel', (d) => ({ train: [...d.train, d.train[0]] }));
  assert.throws(() => judgeTrainItems({ intents: dup }), /重複/);
  const badState = swap('fuel', (d) => ({ train: [...d.train, { text: '油價好貴', states: ['angry'] }] }));
  assert.throws(() => judgeTrainItems({ intents: badState }), /angry/);
});

test('defineIntent 檢查 prompt.describe 與 train 的格式', () => {
  const base = { id: 'x', pack: 'meta', rules: 'parseIntent', describe: '測試', edge: { describe: '測試' } };
  assert.throws(() => defineIntent(base), /prompt\.describe/);
  assert.throws(() => defineIntent({ ...base, prompt: { describe: '兩行\n說明' } }), /prompt\.describe/);
  assert.throws(() => defineIntent({ ...base, prompt: { describe: '測試' }, train: [{ text: '好', mood: 'x' }] }), /train/);
  assert.throws(() => defineIntent({ ...base, prompt: { describe: '測試' }, train: [{ text: '好', states: [] }] }), /train/, '沒有狀態就寫字串');
  assert.throws(() => defineIntent({ id: 'y', pack: 'meta', rules: 'parseIntent', describe: '只有規則', judge: false, train: ['好'] }), /訓練例句/);
  assert.equal(defineIntent({ ...base, prompt: { describe: '測試' }, train: ['好', { text: '那呢', history: ['前一句'] }] }).train.length, 2);
});
