// 離線提案（ADR-0025 §3、§7 L1；PLAN HY-13 原型，只在開發機跑）：大模型讀意圖 registry 與實機評測失敗題，提出 registry diff；
// 程式驗證（core/intents/proposal.js）後產生候選指示與「提案前後」比較報告。不改 repo 裡的 registry：人審後再手動改 core/intents/list.js。
// 開發用地端模型（Ollama qwen3:8b，.env 的 LOCAL_LLM_URL／LOCAL_LLM_MODEL；正式環境之後改 Claude，ADR-0025 待決事項 5）。
// 這一版不接真實使用者資料：輸入是評測失敗題（docs/research/edge-eval-*.json 的 failed、或 eval-edge.js --compare 的報告）與選填的主題檔。
//
// 用法：node scripts/edge-pack-propose.js [--failures <評測報告.json>] [--topics <主題.json>] [--out <資料夾>] [--report <報告.md>]
//                                        [--model-output <模型輸出.json>]（不呼叫模型，用存好的輸出；測試、重現用） [--proxy <題數>]
//   --proxy：用同一個地端模型當「代理手機模型」，拿基準與候選指示各判一次評估集（只是參考；門檻以 Pixel 實機為準）
// 下一步：node scripts/eval-edge.js 9334 --compare <out>/base-gemini-nano.txt --candidate <out>/candidate-gemini-nano.txt --scenarios
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnv } from '../core/index.js';
import { INTENTS } from '../core/intents/index.js';
import { buildEdgePack, overBudget, packInstructions, EDGE_PACK_VERSION } from '../core/intents/edge-pack.js';
import { validateProposals, applyProposals, fitBudget, proposalDiff, proposalPrompt, parseModelJson } from '../core/intents/proposal.js';
import { createJudge } from '../core/agent/judge.js';
import { loadItems, localChat, LOCAL_MODEL, isHoldout } from './eval/lib.js';

await loadEnv(); // 讀 .env（不印出）
const argv = process.argv.slice(2);
const flag = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : null; };
const out = flag('out') || join(tmpdir(), `abang-edge-propose-${Date.now()}`);
await mkdir(out, { recursive: true });

// ── 輸入：評測失敗題（對回評估集的句子）＋選填的主題 ──
const evalItems = await loadItems('decision-set.json');
const byId = new Map(evalItems.map((x) => [x.id, x]));
const failFile = flag('failures') || new URL('../docs/research/edge-eval-gemini-nano.json', import.meta.url);
const rep = JSON.parse(await readFile(failFile, 'utf8'));
const failRows = rep.failed || (rep.disagree || []).filter((x) => x.cand !== x.want).map((x) => ({ id: x.id, want: x.want, got: x.cand }));
const failures = failRows.map((x) => ({ text: byId.get(x.id)?.text, want: x.want, got: x.got })).filter((x) => x.text);
const topics = flag('topics') ? JSON.parse(await readFile(flag('topics'), 'utf8')) : [];
if (!Array.isArray(topics) || topics.some((t) => typeof t !== 'string')) throw new Error('--topics 要是字串陣列');

// ── 提案 ──
let raw, modelMs = null, modelName = null;
if (flag('model-output')) {
  raw = JSON.parse(await readFile(flag('model-output'), 'utf8'));
} else {
  const { system, user } = proposalPrompt({ intents: INTENTS, failures, topics });
  const t0 = Date.now();
  const r = await localChat([{ role: 'system', content: system }, { role: 'user', content: `${user}\n/no_think` }], { json: true, timeoutMs: 600_000 });
  modelMs = Date.now() - t0;
  modelName = LOCAL_MODEL();
  raw = parseModelJson(r.text) ?? { proposals: [] };
  await writeFile(join(out, 'model-output.json'), `${JSON.stringify(raw, null, 2)}\n`);
}
const rulesJudge = createJudge({});
const rulesCache = new Map();
for (const p of Array.isArray(raw?.proposals) ? raw.proposals : []) {
  for (const t of [p?.text, ...(Array.isArray(p?.texts) ? p.texts : [])].filter((x) => typeof x === 'string')) rulesCache.set(t, (await rulesJudge(t)).intent);
}
const checked = validateProposals(raw, { intents: INTENTS, evalTexts: evalItems.map((x) => x.text), rulesIntent: (t) => rulesCache.get(t) ?? 'unknown' });
const result = fitBudget(INTENTS, checked); // 超過手機指示預算的不收
await writeFile(join(out, 'proposals.json'), `${JSON.stringify(result, null, 2)}\n`);

// ── 前後 ──
const before = buildEdgePack();
const after = buildEdgePack({ intents: applyProposals(INTENTS, result.accepted), version: `${EDGE_PACK_VERSION}+proposal` });
for (const e of before.engines) await writeFile(join(out, `base-${e.engine}.txt`), e.instructions);
for (const e of after.engines) await writeFile(join(out, `candidate-${e.engine}.txt`), e.instructions);
await writeFile(join(out, 'candidate-edge-pack.json'), `${JSON.stringify(after, null, 2)}\n`);

// ── 代理評測（選填） ──
let proxy = null;
const proxyN = Number(flag('proxy')) || 0;
if (proxyN) {
  const items = [...failures.map((f) => evalItems.find((x) => x.text === f.text)).filter(Boolean), ...evalItems.filter(isHoldout)].slice(0, proxyN);
  const ask = async (instructions, it) => {
    const msgs = [{ role: 'system', content: `${instructions}\n只回 JSON：{"intent":"<意圖>","states":[]}` }, ...(it.history?.length ? [{ role: 'user', content: `前文：${it.history.join(' ／ ')}` }] : []), { role: 'user', content: `${it.text}\n/no_think` }];
    const o = parseModelJson((await localChat(msgs, { json: true })).text) || {};
    return typeof o.intent === 'string' ? o.intent : 'unknown';
  };
  const rows = [];
  for (const it of items) rows.push({ id: it.id, want: it.intent, base: await ask(packInstructions(before, 'gemini-nano'), it), cand: await ask(packInstructions(after, 'gemini-nano'), it) });
  const acc = (k) => rows.filter((r) => r[k] === r.want).length / rows.length;
  proxy = { n: rows.length, model: LOCAL_MODEL(), base: acc('base'), cand: acc('cand'), changed: rows.filter((r) => r.base !== r.cand) };
}

// ── 報告 ──
const f = (x) => `${(x * 100).toFixed(1)}%`;
const styles = {};
for (const a of result.accepted) styles[a.proposal.style || 'standard'] = (styles[a.proposal.style || 'standard'] || 0) + 1;
const md = `# 離線提案：提案前後比較（${new Date().toISOString().slice(0, 10)}）

> ADR-0025 §7 L1 原型（HY-13）。只在開發機跑；沒有接真實使用者資料。提案沒有寫進 registry：人審後才手動改 \`core/intents/list.js\`，再跑 \`npm run build:edge-pack\` 與實機評測。

## 輸入

- registry：edge pack ${before.version}（${before.source.hash.slice(0, 19)}…），判斷層 ${INTENTS.filter((d) => d.judge).length} 個意圖
- 評測失敗題：${failures.length} 題（${typeof failFile === 'string' ? failFile : 'docs/research/edge-eval-gemini-nano.json'}）
- 主題：${topics.length} 個${topics.length ? '（放在分隔區塊當資料）' : ''}
- 模型：${modelName ? `${modelName}（${(modelMs / 1000).toFixed(1)} 秒）` : `存好的輸出 ${flag('model-output')}`}

## 結果

模型提了 ${Array.isArray(raw?.proposals) ? raw.proposals.length : 0} 條：通過程式檢查 ${result.accepted.length}、只能人改 ${result.needsHuman.length}、擋下 ${result.rejected.length}。
通過的說法分布：${Object.entries(styles).map(([k, v]) => `${k} ${v}`).join('、') || '（無）'}

${proposalDiff(result)}

## 指示前後

| 引擎 | 前 | 後 | 預算 |
|---|---|---|---|
${Object.keys(before.source.chars).map((k) => `| ${k} | ${before.source.chars[k]} 字 | ${after.source.chars[k]} 字 | ${after.source.budgetChars[k]} 字 |`).join('\n')}

超過預算：${overBudget(after).join('、') || '沒有'}。候選 edge pack：${after.source.hash.slice(0, 19)}…（\`${join(out, 'candidate-edge-pack.json')}\`）
${proxy ? `
## 代理評測（地端 ${proxy.model}，只是參考）

${proxy.n} 題（失敗題＋驗收集）：基準 ${f(proxy.base)} → 候選 ${f(proxy.cand)}；判斷變了 ${proxy.changed.length} 題${proxy.changed.length ? `：${proxy.changed.slice(0, 10).map((r) => `#${r.id} ${r.want}：${r.base}→${r.cand}`).join('、')}` : ''}
` : ''}
## 下一步（人）

1. 逐條看「通過程式檢查」：句子像真的使用者會說、沒有個資、沒有把範圍外說成範圍內；⚠ 是規則判成別的意圖的句子，要特別看
2. 採用的改進 \`core/intents/list.js\` → \`npm run build:edge-pack\` → \`npm test\`
3. Pixel 實機比較：\`node scripts/eval-edge.js 9334 --compare ${join(out, 'base-gemini-nano.txt')} --candidate ${join(out, 'candidate-gemini-nano.txt')} --scenarios\`（門檻：整體 ≥ −1、每個意圖 ≥ −2 個百分點）
`;
const reportFile = flag('report') || join(out, 'report.md');
await writeFile(reportFile, md);
console.log(`提案 ${Array.isArray(raw?.proposals) ? raw.proposals.length : 0} 條：通過 ${result.accepted.length}、只能人改 ${result.needsHuman.length}、擋下 ${result.rejected.length}`);
console.log(`指示：${Object.keys(before.source.chars).map((k) => `${k} ${before.source.chars[k]}→${after.source.chars[k]} 字`).join('、')}${overBudget(after).length ? `（超過預算：${overBudget(after).join('、')}）` : ''}`);
if (proxy) console.log(`代理評測 ${proxy.n} 題：${f(proxy.base)} → ${f(proxy.cand)}`);
console.log(`報告：${reportFile}；檔案在 ${out}`);
