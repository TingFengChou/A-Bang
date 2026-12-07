// 意圖 registry（ADR-0025 §2）：從 list.js 的 defineIntent 產生判斷層、模型模式、出題、規則合併用的表。
// 以前這些表各自手寫在 judge.js、edge-judge.js、model-loop.js、edge-ask.js（加一個意圖要改十個地方）。
import { JUDGE_LIST, RULE_ONLY_LIST, INTERNAL_TOOLS } from './list.js';

export { defineIntent } from './define.js';
export { INTERNAL_TOOLS };

/** 全部意圖（判斷層的在前、順序固定） */
export const INTENTS = Object.freeze([...JUDGE_LIST, ...RULE_ONLY_LIST]);
{
  const seen = new Set();
  for (const d of INTENTS) { if (seen.has(d.id)) throw new Error(`意圖 ${d.id} 重複定義`); seen.add(d.id); }
  if (JUDGE_LIST.at(-1)?.id !== 'unknown') throw new Error('判斷層的意圖最後一個要是 unknown（範圍外）');
}

/** id → 定義 */
export const intentById = (id) => INTENTS.find((d) => d.id === id) || null;

/** 判斷層的意圖：id → 說明（伺服器判斷層、zod 列舉、評測） */
export const JUDGE_INTENTS = Object.freeze(Object.fromEntries(JUDGE_LIST.map((d) => [d.id, d.describe])));
/** 手機判斷的意圖清單（與 JUDGE_INTENTS 同順序；送給外掛、iOS edgeIntents 要相同） */
export const EDGE_INTENTS = Object.freeze(JUDGE_LIST.map((d) => d.id));
/** 規則靠明確關鍵字認出的意圖：判斷層（手機、模型、嵌入分類器）說是別的也照規則（腦袋審查 #3） */
export const KEYWORD_INTENTS = new Set(INTENTS.filter((d) => d.keyword).map((d) => d.id));
/**
 * 判斷層有把握時，地端模型只看這個意圖會用到的工具（實驗：30 個工具小模型容易選錯、提示詞也長）。
 * trip、unknown、防詐不縮減（narrow: false）。Claude 等大模型照常看全部工具。
 */
export const INTENT_TOOLS = Object.freeze(Object.fromEntries(INTENTS.filter((d) => d.narrow && d.tools.length).map((d) => [d.id, d.tools])));
/**
 * 各意圖需要的欄位：[欄位, 必要嗎, 沒說時怎麼補]（手機出題 core/edge-ask.js 的說明、試判斷 core/agent/trial.js）
 * 補法：location＝用你的位置（問阿幫會先請手機定位；試判斷不送定位）｜now＝現在｜today＝今天｜all＝全部列出｜index＝大盤｜hot＝熱門排行｜latest＝最新一期｜saved＝要先設定常用地點
 */
export const INTENT_SLOTS = Object.freeze(Object.fromEntries(INTENTS.filter((d) => Array.isArray(d.slots)).map((d) => [d.id, d.slots])));
