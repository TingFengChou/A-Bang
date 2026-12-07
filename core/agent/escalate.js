// 分流訊號（ADR-0025 第 1 點，HY-08）：手機判斷不出、又像在阿幫範圍內的問題，經使用者同意才交給伺服器大模型（T2）。
// 「判斷不出」由伺服器的程式算，不採用手機模型自報的信心（小模型自評不可靠，ML Kit 也不給機率）。
// 純函式：所有輸入都明列（不靠隱含狀態）。判斷順序固定——先看「不提議」，再看「聽不懂」（U1～U4）與「像是範圍內」，兩者都符合才提議。
import { leftoverUnits, MAX_LEFTOVER } from '../suggest.js';
import { UNSURE_FLOOR } from './judge.js';

/** 提議的理由碼（log、請求的 escalate.reason 用；不含句子） */
export const OFFER_REASONS = ['U1', 'U2', 'U3', 'U4'];
/** 不提議的理由碼（依檢查順序） */
export const SKIP_REASONS = ['safety', 'scam', 'action', 'out-of-scope', 'offered', 'no-model', 'budget', 'understood', 'not-in-scope'];
/** 每 IP 每日升級上限的預設值（AGENT_ESCALATE_RPD，HY-10） */
export const ESCALATE_RPD = 20;
/** 升級那一輪最多幾輪工具（模型模式是 5 輪；ADR-0025 成本上限） */
export const ESCALATE_ROUNDS = 3;
/** 升級那一輪最久跑多久；超過就中止、改回規則版並照實說（ADR-0025） */
export const ESCALATE_TIMEOUT_MS = 20_000;
/**
 * U4「規則只抽得出一部分」：去掉意圖欄位（地名、路線…）後剩下的字超過這個數（沿用 leftoverUnits 的算法）。
 * 比手機出題的 MAX_LEFTOVER（16）寬：問路的長句本來就常帶狀況（「我阿嬤腳不好、想便宜」），只有夾了一長串規則接不起來的話才算。
 */
export const ESCALATE_LEFTOVER = 24;
/** U4「一句話裡有兩件以上規則接不起來的事」：有接續詞、規則卻沒拆出第二件（also 空），剩下的字又超過手機出題的上限 */
const CONJ = /然後|還有|順便|另外|以及|再來|而且|\band\b|\balso\b/i;

/** 行動類（ADR-0011：訂票、叫車、官方入口；ADR-0021：加行事曆、分享）：照原本先確認的流程，不交給大模型 */
const ACTION_INTENTS = new Set(['booking', 'ridehail', 'calendar', 'share']);
/** 道謝、道歉、重來、只回「好」、問能做什麼：不是聽不懂（規則的旗標） */
const META_FLAGS = ['help', 'thanks', 'sorry', 'ack', 'reset', 'greet', 'chat'];
/**
 * 明確在範圍外的事（阿幫沒有這項服務，例「幫我訂台北車站附近的餐廳」）：就算抽得到地名也不提議，照實說沒有這項服務。
 * 只放「做不到」的動作，不放查得到的（「餐廳怎麼去」是行程，不在這裡）。
 */
export const OUT_OF_SCOPE = /訂.{0,12}?(?:餐廳|位子|桌位|房間|飯店|旅館|民宿|機票|便當|披薩|電影票|演唱會)|訂位|訂房|(?:餐廳|飯店|旅館).{0,6}(?:訂位|預約|訂房)|外送|外賣|叫餐|點餐|快遞|包裹|寄件|物流|網購|網路購物|線上購物|幫我買|代買|寫(?:信|作業|報告|程式|詩|文章|履歷)|翻譯|算命|星座|運勢|塔羅|講(?:個)?笑話|唱(?:歌|首)|明牌|樂透.{0,4}號碼/;
/** 細一層的意圖比對時當作同一類（finer：指定搭客運／叫車仍是行程；散步運動是出門建議） */
const BASE = { intercity: 'trip', ridehail: 'trip', exercise: 'outing', scamAsk: 'scam' };
const base = (x) => (x ? BASE[x] || x : null);
/** 規則抽得到的槽位（地名、路線號碼、站名、股票、劇名）——「像是範圍內」的證據 */
const SLOT_KEYS = ['from', 'to', 'route', 'station', 'line', 'near', 'dramaQuery', 'stock', 'code', 'symbol'];

/** 問缺的欄位的題目（ADR-0016 的 pendingAsk.slot）：回答接不回就是 U3。關鍵因子（state）、問什麼（topic）、發票號碼不算 */
export const SLOT_ASKS = new Set(['route', 'od', 'to', 'from', 'railFrom', 'railTo', 'place', 'where', 'busStop']);
/**
 * U3 的輸入：請求帶了缺欄位的 pendingAsk、這句接不回（validateRequest 標 pendingFailed），規則仍缺欄位或聽不懂。
 * @param {{ pendingAsk?: { slot?: string }, pendingFailed?: boolean }} req
 */
export const pendingSlotFailed = (req, rules) => !!req?.pendingFailed && SLOT_ASKS.has(req.pendingAsk?.slot) && (!!rules?.needs || rules?.intent === 'unknown');
/** 規則已經把一句話拆成好幾件（also：另一個意圖；alsoWeather 等：順便查的） */
const splitByRules = (rules) => (rules.also || []).length > 0 || Object.keys(rules).some((k) => /^also[A-Z]/.test(k) && rules[k]);
/** 規則有沒有抽到槽位 */
export const hasSlots = (rules) => !!rules && ((rules.places || []).length > 0 || SLOT_KEYS.some((k) => typeof rules[k] === 'string' && rules[k].trim()));

/**
 * 要不要提議交給伺服器大模型。
 * @param {{
 *   text: string,                       // 使用者這一句（只拿來算 U4 剩下的字、範圍外的字眼；不記錄）
 *   judge?: { intent: string, topic?: string, signals?: { rules: string, strong: boolean, meta: boolean, device: string|null, embedTop: Array<{ intent: string, confidence: number }> } } | null,
 *   rules: object,                      // parseIntent 的結果（這一輪、含前文與常用地點）
 *   embedTop?: Array<{ intent: string, confidence: number }>, // A 嵌入分類器的前幾名（沒有 A 就空）
 *   pendingSlotFailed?: boolean,        // 問過缺的欄位（ADR-0016 的 ask），使用者的回答仍接不回
 *   offeredThisTurn?: boolean,          // 這一輪已經提議過（請求帶了 escalate：同意或拒絕後的重送）
 *   budgetLeft?: number,                // 今天還能升級幾次（這個 IP 的上限與全站預算取小的）
 *   model?: boolean,                    // 伺服器有設定模型（示範模式沒有）
 *   safety?: boolean,                   // 安全情境（自傷、緊急狀況：T0 直接給求助電話）
 * }} x
 * @returns {{ offer: boolean, reason: string }}
 */
export function escalation({ text = '', judge = null, rules = {}, embedTop = [], pendingSlotFailed = false, offeredThisTurn = false, budgetLeft = 0, model = false, safety = false } = {}) {
  const sig = judge?.signals || null;
  const final = base(judge?.intent ?? rules.intent ?? 'unknown');
  const ruleIntent = base(rules.intent);
  // ── 1. 不提議（任一就不提議）──
  if (safety || final === 'emergency' || rules.er) return no('safety');
  if (final === 'scam' || ruleIntent === 'scam' || sig?.device === 'scam') return no('scam');
  if (ACTION_INTENTS.has(judge?.intent) || ACTION_INTENTS.has(rules.intent) || rules.mode === 'ridehail' || rules.book) return no('action');
  const topic = typeof judge?.topic === 'string' ? judge.topic : '';
  if (rules.noData || OUT_OF_SCOPE.test(String(text)) || (topic && OUT_OF_SCOPE.test(topic))) return no('out-of-scope');
  if (offeredThisTurn) return no('offered');
  if (!model) return no('no-model');
  if (!(budgetLeft > 0)) return no('budget');
  // ── 2. 聽不懂（任一）──
  const meta = !!sig?.meta || META_FLAGS.some((k) => rules[k]);
  const strong = !!sig?.strong;
  const top = (embedTop?.length ? embedTop : sig?.embedTop || []).filter((t) => t && typeof t.intent === 'string' && Number.isFinite(t.confidence));
  const a = top[0] && top[0].confidence >= UNSURE_FLOOR ? base(top[0].intent) : top[0] ? 'unknown' : null; // A 沒把握當作 unknown（同 judge.js）
  const device = base(sig?.device ?? null);
  const votes = [device, a, ruleIntent || 'unknown'].filter((x) => x !== null); // 手機、A、規則各說什麼（沒有的不算一方）
  const agree = votes.some((x, i) => votes.indexOf(x) !== i); // 任兩方一樣（手機與 A 都說 unknown 也算一致，交給下一個條件看規則是不是硬選）
  const loose = !!ruleIntent && ruleIntent !== 'unknown' && !strong && !hasSlots(rules); // 規則沒抽到任何槽位、靠寬鬆比對選的
  let u = null;
  if (final === 'unknown' && !meta) u = 'U1';
  else if (!strong && !meta && ((votes.length >= 2 && !agree) || (device === 'unknown' && (a === null || a === 'unknown') && loose))) u = 'U2';
  else if (pendingSlotFailed) u = 'U3';
  else if (!meta && ruleIntent && ruleIntent !== 'unknown') {
    const left = leftoverUnits(text, rules);
    if (left > ESCALATE_LEFTOVER || (CONJ.test(String(text)) && !splitByRules(rules) && left > MAX_LEFTOVER)) u = 'U4';
  }
  if (!u) return no('understood');
  // ── 3. 像是範圍內（任一）：只是三方不一致不算（A 信心很低時也提議就太多了）──
  const inScope = hasSlots(rules)
    || top.slice(0, 2).some((t) => t.confidence >= UNSURE_FLOOR && !['unknown', 'chat', 'help'].includes(t.intent))
    || (!!device && device !== 'unknown' && top.slice(0, 2).some((t) => base(t.intent) === device));
  if (!inScope) return no('not-in-scope');
  return { offer: true, reason: u };
}

function no(reason) { return { offer: false, reason }; }

// ───── HY-09 同意與升級 ─────

/** 回答下方的同意按鈕（ADR-0016 的 ask，新動作 escalate）：文字依送到哪裡照實寫（AGENT.md §7）。上線前同意文案要 Austin／法務確認（ADR-0025 第 1 點、App Store 5.1.2(i)） */
const ASK_TEXT = {
  zh: {
    claude: '這題阿幫在手機上聽不太懂。要交給 Claude（Anthropic 的 AI）再看一次嗎？這句話和這段對話最近幾則文字會送過去處理。',
    local: '這題阿幫在手機上聽不太懂。要交給阿幫伺服器上的 AI 模型再看一次嗎？可能要十幾秒；這句話和這段對話最近幾則文字會送過去處理。',
    thread: '交給伺服器 AI', sentence: '只送這一句', no: '不用了',
  },
  en: {
    claude: "I couldn't follow this on your phone. Let Claude (Anthropic's AI) look again? This and recent messages will be sent.",
    local: "I couldn't follow this on your phone. Let the AI on Abang's server look (10+ s)? This and recent messages will be sent.",
    thread: 'Ask the server AI', sentence: 'Just this message', no: 'No thanks',
  },
};
/** 提議升級那一輪、阿幫自己聽不懂時的簡短回答（選項在上面） */
export const ESCALATE_SHORT = {
  zh: '這句阿幫在手機上還聽不太懂；可以交給伺服器的 AI 再看一次，或換個說法問。',
  en: "I couldn't quite follow that on your phone. You can let the server AI take another look, or try rephrasing.",
};
/** 升級那一輪回答上方的一句（ADR-0025 第 5 點「照實呈現」） */
export const escalatedNote = (model, lang = null) => (lang === 'en'
  ? (model === 'claude' ? 'Handed this one to the server AI (Claude)' : "Handed this one to the AI model on Abang's server")
  : (model === 'claude' ? '這題交給伺服器的 AI（Claude）再看一次' : '這題交給阿幫伺服器上的 AI 模型再看一次'));
/** 同意後伺服器核對沒過（這一句其實聽得懂、額度用完…）、或升級逾時改用規則時，回答上方照實說（agent_note 最多 60 字） */
export const ESCALATE_NOTES = {
  zh: { skip: '這題阿幫用內建規則就回答得了，沒有交給伺服器的 AI', budget: '今天交給伺服器 AI 的次數用完了，先用內建規則回答', timeout: '伺服器的 AI 太久沒回應，改用內建規則回答', error: '伺服器的 AI 暫時沒有回應，改用內建規則回答' },
  en: { skip: 'Built-in rules can answer this; not sent to the server AI', budget: 'Server-AI quota used up today; using built-in rules', timeout: 'The server AI took too long; using built-in rules', error: "The server AI isn't responding; using built-in rules" },
};

/**
 * 同意按鈕的 ask 內容（events.js ev.ask 驗證）。reason：伺服器這一輪的理由碼，按了之後手機帶回來核對。
 * @param {{ model: 'claude'|'local', lang?: 'en'|null, reason: string }} o
 */
export function escalateAsk({ model, lang = null, reason }) {
  const T = ASK_TEXT[lang === 'en' ? 'en' : 'zh'];
  return {
    about: 'escalate',
    question: model === 'claude' ? T.claude : T.local,
    options: [
      { label: T.thread, kind: 'escalate', scope: 'thread', reason },
      { label: T.sentence, kind: 'escalate', scope: 'sentence', reason },
      { label: T.no, kind: 'dismiss' },
    ],
  };
}

/**
 * 升級那一輪交給模型的請求：只留對話文字（thread＝最近 10 則、每則 500 字，與模型模式相同；sentence＝只有這一句）、
 * 定位結果（照現行 device_location 流程，需要位置時再問一次）與不含地點的偏好（交通方式、我有車）。
 * 手機組的情境（context）、常用地點座標、手機判斷、題目、健康資料都不送（ADR-0025 第 1 點）。
 */
export function escalationBody(req, scope = 'thread') {
  const messages = scope === 'sentence' ? [req.messages.at(-1)] : req.messages;
  const { picked, habit, habitMode, car, scooter, dramaHint } = req.userState || {};
  const userState = { ...(picked && { picked }), ...(habit && { habit }), ...(habitMode && { habitMode }), ...(car && { car }), ...(scooter && { scooter }), ...(dramaHint === false && { dramaHint }) };
  return {
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    ...(Object.keys(userState).length && { userState }),
    ...(req.turn && { turn: req.turn }),
    ...(req.clientTools && { clientTools: req.clientTools }),
    ...(req.clientToolResults && { clientToolResults: req.clientToolResults }),
    ...(req.escalate && { escalate: req.escalate }),
  };
}

/**
 * 候選意圖（工具白名單的來源，ADR-0025「T2 的界線」）：A 前三名、手機、規則、最後的判斷；抽得到地名時加上找地點與行程。
 * @returns {string[]}
 */
export function candidateIntents({ judge = null, rules = {}, embedTop = [] } = {}) {
  const out = new Set();
  const add = (x) => { if (x && !['unknown', 'chat', 'help', 'emergency', 'scam', 'scamAsk'].includes(x)) out.add(x); };
  for (const t of (embedTop?.length ? embedTop : judge?.signals?.embedTop || []).slice(0, 3)) add(t?.intent);
  add(judge?.signals?.device); add(judge?.intent); add(rules.intent);
  if ((rules.places || []).length || rules.to || rules.from) { add('place'); add('trip'); }
  if (rules.route) add('bus_route');
  return [...out];
}
