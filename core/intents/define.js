// 意圖定義（ADR-0025 §2：意圖只定義一次，比照 ADR-0002 的 defineTool）。
// 判斷層的意圖清單（JUDGE_INTENTS、EDGE_INTENTS）、模型模式的工具縮減（INTENT_TOOLS）、各意圖要的欄位（INTENT_SLOTS）、
// 規則靠關鍵字認出的意圖（KEYWORD_INTENTS）、手機指示、伺服器模型判斷的提示詞（core/agent/judge-prompt.txt）與
// 嵌入分類器的訓練例句（core/data/judge-train.json）都由這裡產生（scripts/build-edge-pack.js）。
// 規則（core/agent/demo-intent.js）與步驟（core/agent/demo-steps.js）仍手寫：它們是程式邏輯，要逐條有測試。
// 純資料、不 import 任何東西（之後可以原樣給手機用）。

/** 意圖所屬的工具包：tool registry 的 pack，另外 app（設定、提醒、行事曆、分享）、meta（問能做什麼、閒聊、範圍外）、safety（緊急求助） */
export const INTENT_PACKS = ['transit', 'weather', 'ridehail', 'antifraud', 'life', 'finance', 'drama', 'gov', 'app', 'meta', 'safety'];
/** 欄位沒說時怎麼補（同 core/edge-ask.js 的說明） */
export const SLOT_FILLS = ['location', 'now', 'today', 'all', 'index', 'hot', 'latest', 'saved'];
/** 規則入口：parseIntent＝core/agent/demo-intent.js 認得；model-only＝只靠模型判斷（目前沒有） */
export const RULE_ENTRIES = ['parseIntent', 'model-only'];
/** 會分平台的欄位（ADR-0025：取代 EDGE_JUDGE_INSTRUCTIONS_APPLE 的字串替換） */
export const PLATFORMS = ['apple', 'gemini-nano'];

const ID = /^[a-z][a-zA-Z_]*$/;
/** 給模型看的文字不能有換行與控制字元（指示是一整段） */
const CLEAN = /^[^\p{Cc}\p{Cf}]+$/u;

/**
 * @typedef {object} Confuser 容易判錯的句子（混淆對）：取代寫死在手機指示裡的句子
 * @property {string[]} texts      使用者會說的話（可為空：只有一句說明，例「只有打招呼、道謝、閒聊才是 chat」）
 * @property {string} [not]        容易被判成的意圖（說明用；有 hint 時寫在 hint 裡）
 * @property {string} [hint]       寫進手機指示的那一句（沒有就用「「句子」…是 意圖，不是 not」）
 * @property {number} [at]         在指示裡的位置：整數部分是第幾句、小數是同一句的第幾段（同一句用「；」接）；沒有就排在最後
 * @property {{ apple?: false, 'gemini-nano'?: false }} [platforms]  這個平台不放（例：Apple 安全護欄看到詐騙描述會擋掉整個請求）
 */

/**
 * @typedef {string | { text: string, states?: string[], history?: string[] }} TrainItem
 *   訓練例句：只有句子就寫字串；有使用者狀態（rush、elder…）或前文時寫物件
 */

/**
 * @typedef {object} IntentDef
 * @property {string} id
 * @property {string} pack          工具包（INTENT_PACKS）
 * @property {string} describe      伺服器判斷層的說明（JUDGE_INTENTS 的值）
 * @property {{ describe: string }} [edge]  手機指示裡的一行說明（判斷層的意圖一定要有）
 * @property {{ describe: string }} [prompt] 伺服器模型判斷提示詞（core/agent/judge-prompt.txt）裡的一行說明（判斷層的意圖一定要有）
 * @property {string[]} [examples]  例句（交叉檢查：用規則跑一次，標的意圖要一致或列入已知差異；判斷層的意圖要同時在 train 裡）
 * @property {TrainItem[]} [train]  嵌入分類器的訓練例句（core/data/judge-train.json 由它產生；判斷層的意圖才有）
 * @property {Confuser[]} [confusers]
 * @property {Array<[string, boolean, string?]>} [slots]  [欄位, 必要嗎, 沒說時怎麼補]（INTENT_SLOTS）；沒有就不在 INTENT_SLOTS
 * @property {string[]} [tools]     這個意圖會用到的工具（必須在 tool registry）
 * @property {boolean} [narrow]     模型模式（地端）判斷有把握時只給 tools（INTENT_TOOLS）；trip、unknown、防詐不縮減，預設 true
 * @property {boolean} [keyword]    規則靠明確關鍵字認出（KEYWORD_INTENTS）：判斷層說是別的也照規則
 * @property {boolean} [judge]      判斷層（手機、模型、嵌入分類器）會選的意圖，預設 true；false＝只有規則會細分出來（停車、車站清單、上班日…）
 * @property {{ apple?: { describe?: false }, 'gemini-nano'?: { describe?: false } }} [platforms]  手機指示裡這個平台不放說明（選項照留）
 * @property {string} rules         規則入口（RULE_ENTRIES）
 */

/**
 * @param {IntentDef} def
 * @returns {Readonly<IntentDef & { judge: boolean, narrow: boolean, keyword: boolean, examples: string[], train: TrainItem[], confusers: Confuser[], tools: string[] }>}
 */
export function defineIntent(def) {
  const at = `defineIntent(${def?.id})`;
  for (const k of ['id', 'pack', 'describe', 'rules']) if (def?.[k] == null) throw new Error(`${at}：缺少 ${k}`);
  if (!ID.test(def.id)) throw new Error(`${at}：id 要是英文小寫開頭`);
  if (!INTENT_PACKS.includes(def.pack)) throw new Error(`${at}：pack 要是 ${INTENT_PACKS.join('／')}`);
  if (!RULE_ENTRIES.includes(def.rules)) throw new Error(`${at}：rules 要是 ${RULE_ENTRIES.join('／')}`);
  const judge = def.judge !== false;
  if (judge && !(typeof def.edge?.describe === 'string' && CLEAN.test(def.edge.describe))) throw new Error(`${at}：判斷層的意圖要有 edge.describe（一行、沒有換行）`);
  if (judge && !(typeof def.prompt?.describe === 'string' && CLEAN.test(def.prompt.describe))) throw new Error(`${at}：判斷層的意圖要有 prompt.describe（一行、沒有換行）`);
  if (!judge && def.train?.length) throw new Error(`${at}：只有規則會細分的意圖不放訓練例句（嵌入分類器不選它）`);
  for (const t of def.train || []) {
    const it = typeof t === 'string' ? { text: t } : t;
    const ok = it && typeof it.text === 'string' && CLEAN.test(it.text)
      && Object.keys(it).every((k) => ['text', 'states', 'history'].includes(k))
      && (it.states == null || (Array.isArray(it.states) && it.states.length && it.states.every((s) => typeof s === 'string' && ID.test(s))))
      && (it.history == null || (Array.isArray(it.history) && it.history.length && it.history.every((s) => typeof s === 'string' && CLEAN.test(s))));
    if (!ok) throw new Error(`${at}：train 要是句子，或 { text, states?, history? }（${JSON.stringify(t)}）`);
  }
  for (const t of [def.describe, ...(def.examples || [])]) if (typeof t !== 'string' || !CLEAN.test(t)) throw new Error(`${at}：文字不能空白或有換行、控制字元`);
  for (const c of def.confusers || []) {
    if (!Array.isArray(c.texts) || c.texts.some((t) => typeof t !== 'string' || !CLEAN.test(t))) throw new Error(`${at}：confusers.texts 要是字串陣列`);
    if (!c.texts.length && !c.hint) throw new Error(`${at}：沒有句子的混淆對要寫 hint`);
    if (c.hint != null && !(typeof c.hint === 'string' && CLEAN.test(c.hint) && c.hint.includes(`是 ${def.id}`))) throw new Error(`${at}：hint 要說「是 ${def.id}」`);
    if (c.hint) for (const t of c.texts) if (!c.hint.includes(`「${t}」`)) throw new Error(`${at}：hint 要引用「${t}」`);
    if (c.at != null && !(Number.isFinite(c.at) && c.at > 0)) throw new Error(`${at}：confusers.at 要是正數`);
    for (const p of Object.keys(c.platforms || {})) if (!PLATFORMS.includes(p)) throw new Error(`${at}：不認得的平台 ${p}`);
  }
  for (const s of def.slots || []) {
    if (!Array.isArray(s) || typeof s[0] !== 'string' || typeof s[1] !== 'boolean' || (s[2] != null && !SLOT_FILLS.includes(s[2]))) throw new Error(`${at}：slots 要是 [欄位, 必要嗎, 補法]`);
  }
  for (const n of def.tools || []) if (!/^[a-z][a-z0-9_]*$/.test(n)) throw new Error(`${at}：工具名稱 ${n} 要是 snake_case`);
  for (const p of Object.keys(def.platforms || {})) if (!PLATFORMS.includes(p)) throw new Error(`${at}：不認得的平台 ${p}`);
  return Object.freeze({ ...def, judge, narrow: def.narrow !== false, keyword: !!def.keyword, examples: def.examples || [], train: def.train || [], confusers: def.confusers || [], tools: def.tools || [] });
}
