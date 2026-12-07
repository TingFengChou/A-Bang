// 手機判斷的指示產生器（ADR-0025 §2、PLAN HY-03）：由意圖 registry 產生各平台的手機指示與 edge pack。
// 取代以前手寫在 public/js/edge-judge.js 的 EDGE_INSTRUCTIONS 與 EDGE_JUDGE_INSTRUCTIONS_APPLE 的字串替換。
// npm run build:edge-pack 寫出 core/data/edge-pack.json（之後發布用，HY-06）與 public/js/edge-pack-builtin.js（App 內建版）；
// 測試（test/edge-pack-build.test.js）與 CI 檢查兩個檔案跟產生結果同步、指示沒有超過預算。
import { createHash } from 'node:crypto';
import { INTENTS, EDGE_INTENTS } from './index.js';
import { EDGE_ASK_GUIDE } from '../edge-ask.js';

/** edge pack 格式版本（core/edge-pack.js PACK_SCHEMA；格式 docs/EDGE_PACK.md） */
export const EDGE_PACK_SCHEMA = 1;
/** 內建版的版本號（YYYY.MM.DD-N）：指示或意圖清單有改就改；發布版一定要比它新（防降級，core/edge-pack.js） */
export const EDGE_PACK_VERSION = '2026.12.07-0';
/** 內建版要求的最低 App 版本 */
export const EDGE_PACK_MIN_APP = '1.0.0';
/** 引擎項目的 id（「阿幫的腦袋」顯示用哪一項） */
const ENGINE_IDS = { 'gemini-nano': 'nano-default', apple: 'apple-default' };
/** 引擎（同 public/js/edge-judge.js EDGE_ENGINES） */
export const EDGE_PACK_ENGINES = ['gemini-nano', 'apple'];

/**
 * 指示字數預算（暫定，HY-01 用平台的 token API 實測後定案）：兩個平台都是每個 session 約 4,096 tokens（中文約一字一 token），
 * 扣掉輸出（Android 上限 160）、情境（最多 400 字）、前文（兩則各 200 字）、使用者這一句（最多 500 字）與 iOS 的 @Generable schema（估 300），
 * 指示約剩 2,300 字。超過就 CI 失敗：先刪說明或例句，不要硬塞。
 */
export const EDGE_BUDGET_CHARS = { 'gemini-nano': 2300, apple: 2300 };

/** 指示開頭（角色） */
const HEAD = '你是交通與生活助理的「意圖與狀態判斷器」，只判斷，不回答問題。';
/** 使用者狀態（同 core/agent/judge.js JUDGE_STATES 的順序；手機只認這幾個） */
export const EDGE_STATE_GUIDE = [
  ['rush', '趕時間、快遲到'], ['luggage', '帶行李、大包小包'], ['budget', '要便宜、省錢'], ['lessWalk', '不想走路、腳不舒服'],
  ['rain', '正在下雨（問會不會下雨不算）'], ['badAir', '空氣很差'], ['elder', '帶長輩、老人家同行'], ['kids', '帶小孩、推嬰兒車'], ['mobility', '坐輪椅、行動不便'],
];
/** 範圍外要寫 topic（Apple：安全護欄看到「人名、電話」這類字會擋掉整個請求，拿掉後半句） */
const TOPIC_RULE = { default: 'intent 是 unknown 時一定要寫 topic：2～10 個字寫使用者想做的事（例：訂餐廳、寫信給老闆），不要放人名、電話、網址。', apple: 'intent 是 unknown 時一定要寫 topic：2～10 個字寫使用者想做的事（例：訂餐廳、寫信給老闆）。' };
const HISTORY_RULE = '前文只在這一句接著前面的事（改條件、補充）時參考；換了新話題就不沿用前文的意圖與狀態。';

/** 混淆對寫成指示裡的一段：有 hint 用 hint，否則「「句子」「句子」是 意圖，不是 not」 */
export const confuserText = (c, intent) => c.hint || `${c.texts.map((t) => `「${t}」`).join('')}是 ${intent}${c.not ? `，不是 ${c.not}` : ''}`;

/**
 * 某個平台的手機指示（判斷＋出題規則）。
 * @param {'gemini-nano'|'apple'} engine
 * @param {{ intents?: typeof INTENTS }} [o] intents：要用的意圖定義（離線提案比較前後時傳入改過的版本）
 */
export function edgeInstructions(engine, { intents = INTENTS } = {}) {
  if (!EDGE_PACK_ENGINES.includes(engine)) throw new Error(`不認得的引擎 ${engine}`);
  const judged = intents.filter((d) => d.judge);
  const list = judged.filter((d) => d.platforms?.[engine]?.describe !== false).map((d) => `${d.id} ${d.edge.describe}`).join('；');
  const states = EDGE_STATE_GUIDE.map(([k, v]) => `${k} ${v}`).join('；');
  // 混淆對：依 at 排序（整數部分是第幾句，同一句用「；」接）；沒有 at 的排在最後、各自一句
  const parts = judged.flatMap((d) => d.confusers.filter((c) => c.platforms?.[engine] !== false).map((c) => ({ at: c.at ?? Infinity, text: confuserText(c, d.id) })));
  parts.sort((a, b) => a.at - b.at);
  const lines = [];
  for (const p of parts) {
    const key = Number.isFinite(p.at) ? Math.floor(p.at) : `x${lines.length}`;
    const last = lines.at(-1);
    if (last && last.key === key) last.texts.push(p.text); else lines.push({ key, texts: [p.text] });
  }
  const confusers = lines.map((l) => `${l.texts.join('；')}。`).join('');
  const judge = [HEAD, `意圖（選一個）：${list}。`, `狀態（使用者明講才列，可為空）：${states}。`, `${confusers}${TOPIC_RULE[engine] || TOPIC_RULE.default}${HISTORY_RULE}`].join('\n');
  return `${judge}\n${EDGE_ASK_GUIDE}`;
}

/** 內容雜湊（sha256，hex）：指示、意圖清單、狀態清單 */
const digest = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex');

/**
 * 產生 edge pack（ADR-0025 §3；格式 docs/EDGE_PACK.md，與 HY-06 的 checkPack、packPayload 相同）。
 * source（docs/EDGE_PACK.md 的選用欄位）記產生器、字數、預算、內容雜湊，手機不讀；發布時照樣放進簽章的內容。
 * @param {{ intents?: typeof INTENTS, version?: string }} [o]
 */
export function buildEdgePack({ intents = INTENTS, version = EDGE_PACK_VERSION } = {}) {
  const engines = EDGE_PACK_ENGINES.map((e) => ({ engine: e, id: ENGINE_IDS[e], instructions: edgeInstructions(e, { intents }) }));
  const body = {
    schema: EDGE_PACK_SCHEMA,
    version,
    minApp: EDGE_PACK_MIN_APP,
    engines,
    intents: intents.filter((d) => d.judge).map((d) => d.id),
    states: EDGE_STATE_GUIDE.map(([k]) => k),
  };
  const chars = Object.fromEntries(engines.map((e) => [e.engine, [...e.instructions].length]));
  return { ...body, source: { generator: 'scripts/build-edge-pack.js', hash: `sha256-${digest(body)}`, chars, budgetChars: { ...EDGE_BUDGET_CHARS } } };
}

/** 某個引擎的指示 */
export const packInstructions = (pack, engine) => pack.engines.find((e) => e.engine === engine)?.instructions ?? null;

/** 超過預算的引擎（空陣列＝都在預算內） */
export const overBudget = (pack) => Object.entries(pack.source.chars).filter(([k, n]) => n > pack.source.budgetChars[k]).map(([k, n]) => `${k} ${n}／${pack.source.budgetChars[k]} 字`);

export { EDGE_INTENTS };

/** 寫成 App 內建的 ES module（public/ 免建置，不用 JSON import） */
export const builtinModule = (pack) => `// 由 npm run build:edge-pack 產生（core/intents/、scripts/build-edge-pack.js），不要手改。
// App 內建的 edge pack（ADR-0025；格式 docs/EDGE_PACK.md）：手機判斷的指示、意圖清單、狀態清單。下載的版本都不能用時用它（public/js/edge-pack.js）。
export const EDGE_PACK = ${JSON.stringify(pack, null, 2)};
`;
