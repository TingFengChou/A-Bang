// 由意圖 registry（core/intents/）產生判斷層的指示與例句（ADR-0025、PLAN HY-03）：
//   npm run build:edge-pack            寫出 core/data/edge-pack.json、public/js/edge-pack-builtin.js（手機指示）、
//                                      core/agent/judge-prompt.txt（伺服器模型判斷的提示詞）、core/data/judge-train.json（嵌入分類器的訓練例句）
//   npm run build:edge-pack -- --check 只檢查（CI）：檔案跟產生結果不同步、指示超過預算、判斷原則提到不存在的意圖就失敗
// 改了 core/intents/list.js 的說明、混淆對、例句，或 core/edge-ask.js 的出題規則，都要重跑；改了手機指示要在 Pixel 上評測（scripts/eval-edge.js --compare）。
// judge-train.json 變了還要跑 npm run build:edge-classifier 重算分類器參數（需要嵌入模型；test/judge-classify.test.js 會提醒）。
import { readFile, writeFile } from 'node:fs/promises';
import { buildEdgePack, builtinModule, overBudget } from '../core/intents/edge-pack.js';
import { judgePrompt, judgeTrainJson, unknownRuleNames } from '../core/intents/judge-files.js';

const check = process.argv.includes('--check');
const root = (p) => new URL(`../${p}`, import.meta.url);
const pack = buildEdgePack();
const TRAIN = 'core/data/judge-train.json';
const files = [
  ['core/data/edge-pack.json', `${JSON.stringify(pack, null, 2)}\n`],
  ['public/js/edge-pack-builtin.js', builtinModule(pack)],
  ['core/agent/judge-prompt.txt', judgePrompt()],
  [TRAIN, judgeTrainJson()],
];

let bad = 0;
const over = overBudget(pack);
if (over.length) { console.error(`✗ 手機指示超過預算：${over.join('、')}（先刪說明或例句；預算見 core/intents/edge-pack.js EDGE_BUDGET_CHARS）`); bad++; }
const names = unknownRuleNames();
if (names.length) { console.error(`✗ 判斷原則提到 registry 沒有的意圖或狀態：${names.join('、')}（core/intents/judge-files.js PROMPT_RULES）`); bad++; }
for (const [path, text] of files) {
  const cur = await readFile(root(path), 'utf8').catch(() => null);
  if (check) {
    if (cur !== text) { console.error(`✗ ${path} 跟 registry 不同步：跑 npm run build:edge-pack`); bad++; }
  } else if (cur !== text) {
    await writeFile(root(path), text);
    console.log(`已寫出 ${path}`);
    if (path === TRAIN) console.log('  訓練例句變了：再跑 npm run build:edge-classifier 重算 core/data/judge-classifier.json');
  }
}
for (const [k, n] of Object.entries(pack.source.chars)) console.log(`${k}：${n}／${pack.source.budgetChars[k]} 字`);
console.log(`edge pack ${pack.version}（${pack.source.hash.slice(0, 19)}…）${check ? (bad ? '' : '：同步') : ''}`);
if (bad) process.exit(1);
