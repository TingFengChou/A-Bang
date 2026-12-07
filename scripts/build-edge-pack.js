// 產生 edge pack（ADR-0025、PLAN HY-03）：由意圖 registry（core/intents/）產生各平台的手機指示。
//   npm run build:edge-pack            寫出 core/data/edge-pack.json 與 public/js/edge-pack-builtin.js
//   npm run build:edge-pack -- --check 只檢查（CI）：檔案跟產生結果不同步、或指示超過預算就失敗
// 改了 core/intents/list.js 的手機說明、混淆對，或 core/edge-ask.js 的出題規則，都要重跑；改了指示要在 Pixel 上評測（scripts/eval-edge.js --compare）。
import { readFile, writeFile } from 'node:fs/promises';
import { buildEdgePack, builtinModule, overBudget } from '../core/intents/edge-pack.js';

const check = process.argv.includes('--check');
const root = (p) => new URL(`../${p}`, import.meta.url);
const pack = buildEdgePack();
const files = [
  ['core/data/edge-pack.json', `${JSON.stringify(pack, null, 2)}\n`],
  ['public/js/edge-pack-builtin.js', builtinModule(pack)],
];

let bad = 0;
const over = overBudget(pack);
if (over.length) { console.error(`✗ 手機指示超過預算：${over.join('、')}（先刪說明或例句；預算見 core/intents/edge-pack.js EDGE_BUDGET_CHARS）`); bad++; }
for (const [path, text] of files) {
  if (check) {
    const cur = await readFile(root(path), 'utf8').catch(() => null);
    if (cur !== text) { console.error(`✗ ${path} 跟 registry 不同步：跑 npm run build:edge-pack`); bad++; }
  } else {
    await writeFile(root(path), text);
  }
}
for (const [k, n] of Object.entries(pack.source.chars)) console.log(`${k}：${n}／${pack.source.budgetChars[k]} 字`);
console.log(`edge pack ${pack.version}（${pack.source.hash.slice(0, 19)}…）${check ? (bad ? '' : '：同步') : '：已寫出'}`);
if (bad) process.exit(1);
