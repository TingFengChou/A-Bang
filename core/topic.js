// 範圍外的問題「聽懂了什麼」（2026-11-23 產品負責人：範圍內的照意圖採用，範圍外的至少了解意圖）。
// 判斷層（手機上的 Apple Intelligence／Gemini Nano、伺服器模型）用幾個字寫出使用者想做的事（topic，例「訂餐廳」「寫信給老闆」），
// 意圖是 unknown（阿幫沒有這項服務）時才採用。純函式：手機（public/js/edge-judge.js 經 /core/）與伺服器共用同一套檢查。

/** 主題最長幾個字（太長就不是短語，多半是模型把原句抄回來） */
export const TOPIC_MAX = 12;

/**
 * 整理模型寫的主題；不像短語或可能帶個資（網址、電話、email、長串數字）就回 null。
 * @param {unknown} s
 * @returns {string|null}
 */
export function cleanTopic(s) {
  if (typeof s !== 'string') return null;
  if (/https?:|www\.|\.(?:com|tw|net|org|io)\b|@|\d{4,}/i.test(s)) return null; // 網址、email、電話、帳號：不帶（整理標點之前先看，「a.com」才擋得到）
  const t = s.replace(/[「」『』"'“”‘’。．.！!？?，,、：:；;（）()[\]{}<>]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || [...t].length > TOPIC_MAX || [...t].length < 2) return null;
  if (/^(?:unknown|none|null|其他|無|沒有|不知道|不確定)$/i.test(t)) return null; // 模型沒寫出東西
  return t;
}

// ───── HY-12 聽不懂的主題（ADR-0025 第 4 點）：使用者打開「幫阿幫補功能」後才回報，只送下面這六個欄位 ─────
// 手機（public/js/topic-report.js）組請求、伺服器（core/topics.js 的 zod）再驗一次，用的是同一套檢查。

/** 類別：阿幫沒有這項服務／交給了伺服器 AI／使用者選了不交給 */
export const TOPIC_CATEGORIES = Object.freeze(['out-of-scope', 'escalated', 'declined']);
/** 主題是誰寫的：手機上的 Apple Intelligence、Gemini Nano，或伺服器模型 */
export const TOPIC_ENGINES = Object.freeze(['apple', 'gemini-nano', 'server']);
/** 回報的主題最長幾個字（ADR-0025：2～10 字；比畫面用的 TOPIC_MAX 嚴） */
export const TOPIC_REPORT_MAX = 10;
/** App 版本（網頁版是 web；格式同 scripts/build-app.js 的 ABANG_APP_VERSION） */
export const APP_VERSION_RE = /^(?:web|\d{1,6}(?:\.\d{1,6}){0,3})$/;
/** edge pack 版本（沒用手機判斷是 none） */
export const PACK_VERSION_RE = /^(?:none|\d{4}\.\d{2}\.\d{2}-\d{1,3})$/;
/** 像一句話（第一、二人稱、句尾語氣詞）：多半是模型把原句抄回來，不送（「酒吧」「請假」是主題，所以不擋「吧」「請」） */
const SENTENCE_LIKE = /[我你您妳嗎呢啊喔哦呀嘛啦]|\b(?:i|me|my|you|your|please)\b/i;
/** 中文數字連 3 個以上（電話、帳號用國字寫） */
const ZH_DIGITS = /[〇零一二三四五六七八九十百千萬壹貳參肆伍陸柒捌玖拾兩]{3,}/;

/**
 * 可以回報的主題：要已經是 cleanTopic 整理過的樣子，而且只有文字（沒有任何數字、符號）、不像一句話、2～10 個字。
 * @param {unknown} s
 * @returns {string|null}
 */
export function reportableTopic(s) {
  if (typeof s !== 'string' || cleanTopic(s) !== s) return null;
  const n = [...s].length;
  if (n < 2 || n > TOPIC_REPORT_MAX) return null;
  if (!/^[\p{L}\p{M} ]+$/u.test(s)) return null; // 只有文字：數字（含全形）、符號、表情都不收
  if (ZH_DIGITS.test(s) || SENTENCE_LIKE.test(s)) return null;
  return s;
}

/**
 * 組回報（手機端）：每個欄位都符合才回傳，回傳的物件只有這六個欄位；有一個不對就整筆不送（null）。
 * @param {{ topic?: unknown, category?: unknown, app?: unknown, pack?: unknown, engine?: unknown, date?: unknown }} x
 * @returns {{ topic: string, category: string, app: string, pack: string, engine: string, date: string } | null}
 */
export function topicReport({ topic, category, app, pack, engine, date } = {}) {
  const t = reportableTopic(topic);
  if (!t || !TOPIC_CATEGORIES.includes(category) || !TOPIC_ENGINES.includes(engine)) return null;
  if (typeof app !== 'string' || !APP_VERSION_RE.test(app) || typeof pack !== 'string' || !PACK_VERSION_RE.test(pack)) return null;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return { topic: t, category, app, pack, engine, date };
}
