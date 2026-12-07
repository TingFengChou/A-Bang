// 伺服器判斷層的兩個檔案由意圖 registry 產生（ADR-0025 §2、PLAN HY-03）：
//   core/agent/judge-prompt.txt  B 模型判斷（地端模型）的提示詞：意圖一行說明來自每個意圖的 prompt.describe
//   core/data/judge-train.json   A 嵌入分類器的訓練例句：來自每個意圖的 train（再由 npm run build:edge-classifier 算參數）
// npm run build:edge-pack 寫出（scripts/build-edge-pack.js），--check 與測試檢查檔案跟產生結果同步。
// 第一版產生的檔案與手寫版逐字相同（行為不變、分類器參數不必重算）。
import { CLASSIFY_STATES } from '../judge-classify.js';
import { INTENTS } from './index.js';

/** 提示詞開頭（角色與輸出格式） */
const PROMPT_HEAD = '你是交通與生活助理的「意圖與狀態判斷器」。只回 JSON：{"intent": "<意圖>", "states": ["<狀態>", ...], "topic": "<使用者想做的事，2～10 字>"}。';

/** 使用者狀態的說明（順序照原本的提示詞；與 CLASSIFY_STATES 同一組，測試檢查） */
export const PROMPT_STATES = [
  ['rush', '使用者強調時間緊迫（如「快遲到」「要趕時間」）'],
  ['luggage', '使用者明確提及攜帶行李、大包小包'],
  ['budget', '使用者強調預算考量（如「要便宜」「省錢」）'],
  ['lessWalk', '使用者明確表達不想多走路（如「不想走太多」「腳不舒服」）'],
  ['rain', '使用者明確提及正在下雨（如「雨很大」「淋濕了」）或需應對雨天'],
  ['elder', '帶長輩、老人家同行（如「帶阿嬤」「爸媽年紀大」）'],
  ['kids', '帶小孩、推嬰兒車（如「帶小朋友」「推娃娃車」）'],
  ['mobility', '行動不便、坐輪椅、拄拐杖、腳受傷'],
  ['badAir', '使用者明確提及空氣差（如「霧霾嚴重」「空汙很糟」）或需應對惡劣空氣'],
];

/**
 * 判斷原則（由 scripts/eval-optimize-prompt.js 自動優化，再人工補 20～23 條）。
 * 多半是兩三個意圖或狀態之間的區分，不屬於單一意圖，所以放在這裡；裡面提到的意圖與狀態名稱，測試檢查都還在 registry。
 */
export const PROMPT_RULES = [
  '意圖判斷以核心動作為主，如「去哪」「怎麼走」「什麼時間」等，忽略附加描述',
  '狀態需符合明確語境，如「下雨」需搭配「正在下雨」而非「會不會下雨」',
  '當狀態重複出現時，僅保留最直接相關的狀態（如「帶長輩又不想走」只保留 elder）',
  '前文狀態在同一件事裡持續有效，除非新語境明確改變（如前文提過雨天，後文提及晴天則需重新判斷）；換了新話題（例如剛剛在排行程，現在問「你會做什麼」）就不沿用前文的意圖與狀態',
  '問阿幫能做什麼、是誰、怎麼用（「你會做什麼」「What can you do?」）是 help；打招呼、道謝是 chat；只有阿幫沒有提供的服務才是 unknown',
  '類似「捷運到站時間」與「公車末班車」需區分為 metro 與 bus_route，避免混淆',
  '購物/醫療/氣象類需求不屬 trip，除非明確與交通規劃相關',
  '狀態僅在具體情境下添加，如「空氣差」需搭配「需戴口罩」或「影響行動」等明確描述',
  '類似「附近公車站」與「前往某地」需區分為 nearby_bus 與 trip，避免混淆',
  '「詢問某地是否有相關設施」（如YouBike站點）需歸為 youbike，而非 trip',
  '「時間考量」僅在明確提及「趕時間」「要準時」時才添加 rush',
  '「行動不便、輪椅」判為 mobility；「帶長輩」判為 elder；「帶小孩、嬰兒車」判為 kids；只說「不想走路」才是 lessWalk',
  '「空氣差」需搭配「需戴口罩」或「影響行動」等明確描述，才添加 badAir',
  '「下雨」需搭配「正在下雨」「淋濕了」等明確描述，才添加 rain',
  '「捷運/公車/YouBike」相關資訊需根據具體問題歸類，避免混淆',
  '「行程規劃」需明確提及「去哪」「怎麼走」等，才歸為 trip',
  '「詢問某地設施」（如藥局、垃圾清運）需歸為對應意圖，而非 trip',
  '「時間考量」與「預算考量」需區分，僅在明確提及「要便宜」「省錢」時才添加 budget',
  '「狀態」僅在具體情境下添加，如「需戴口罩」或「影響行動」等明確描述',
  '「某地在哪」「地址」沒問怎麼去是 place；問怎麼去才是 trip。指定搭客運是 intercity、叫車是 ridehail、要訂票是 booking',
  '有人要你加 LINE、投資、自稱檢警、可疑連結或簡訊是 scam；受傷急病、有人昏倒、車禍、危險是 emergency',
  'topic 用 2～10 個字寫使用者想做的事（例：訂餐廳、寫信給老闆、查快遞），intent 是 unknown 時一定要寫；不要放人名、電話、網址',
  '「提醒我出門」「公車快到時提醒我」要設提醒是 reminder；說了公車號碼（「307 快到時提醒我」）是 bus_route。只有打招呼、道謝、閒聊才是 chat；請阿幫做它沒有的事（寫信、翻譯、訂餐廳）是 unknown',
];

/**
 * 伺服器模型判斷的提示詞（core/agent/judge-prompt.txt 的內容，含結尾換行）。
 * @param {{ intents?: typeof INTENTS }} [o]
 */
export function judgePrompt({ intents = INTENTS } = {}) {
  const lines = [
    PROMPT_HEAD,
    '意圖（只能選一個）：',
    ...intents.filter((d) => d.judge).map((d) => `- ${d.id}：${d.prompt.describe}`),
    '',
    '狀態（僅當使用者明確提及或前文已確認才列，可為空陣列）：',
    ...PROMPT_STATES.map(([k, v]) => `- ${k}：${v}`),
    '',
    '判斷原則：',
    ...PROMPT_RULES.map((r, i) => `${i + 1}. ${r}`),
  ];
  return `${lines.join('\n')}\n`;
}

/** 判斷原則提到、但 registry 裡沒有的意圖或狀態名稱（引號裡的使用者說法不算；空陣列＝都對得上） */
export function unknownRuleNames({ intents = INTENTS } = {}) {
  const known = new Set([...intents.filter((d) => d.judge).map((d) => d.id), ...CLASSIFY_STATES, 'topic', 'intent']);
  const names = PROMPT_RULES.flatMap((r) => r.replace(/「[^」]*」/g, '').match(/\b[a-z][a-zA-Z_]*\b/g) || []);
  return [...new Set(names.filter((n) => !known.has(n)))];
}

const TRAIN_NOTE = '嵌入分類器的訓練範例；與評估集分開撰寫，不重複。';

/**
 * judge-train.json 原本的順序（照加入的先後）：「意圖:句數」一段一段，每段依序取那個意圖 train 的下一批句子。
 * 保留它，產生的檔案才與手寫版逐字相同、分類器參數（judge-classifier.json，順序會影響浮點數加總）不必重算。
 * 之後新加的例句不用改這張表：排在這些之後，依意圖順序。刪掉或搬走某個意圖的例句時，把對應段落的句數改小。
 */
export const TRAIN_ORDER = `trip:8 bus_route:8 youbike:8 nearby_bus:8 metro:8 rail:8 weather:8 aqi:8 quake:8 pharmacy:8 garbage:8 fuel:8 invoice:8 stock:8
chat:1 help:1 unknown:5 chat:1 trip:48 rail:1 stock:1 bus_route:1 weather:1 pharmacy:1 fuel:1 chat:1 trip:25
traffic:10 metro:3 intercity:10 ridehail:10 booking:10 place:10 outing:10 drama:10 exercise:10 scam:10 reminder:10 settings:10 help:9 chat:7 emergency:10
exercise:2 aqi:2 trip:1 unknown:6 invoice:3 unknown:3 calendar:12 share:12 gov:12 pharmacy:12 gov:6 trip:2 place:2 trip:4`;

/** 一筆訓練例句 → judge-train.json 的格式（欄位順序 text、intent、states、history） */
const trainItem = (t, intent) => {
  const it = typeof t === 'string' ? { text: t } : t;
  return { text: it.text, intent, states: [...(it.states || [])], ...(it.history && { history: [...it.history] }) };
};

/**
 * 嵌入分類器的訓練例句（judge-train.json 的 items）。
 * @param {{ intents?: typeof INTENTS, order?: string }} [o]
 */
export function judgeTrainItems({ intents = INTENTS, order = TRAIN_ORDER } = {}) {
  const judged = intents.filter((d) => d.judge);
  const queue = new Map(judged.map((d) => [d.id, d.train.map((t) => trainItem(t, d.id))]));
  const items = [];
  for (const seg of order.split(/\s+/).filter(Boolean)) {
    const [id, n] = seg.split(':');
    const q = queue.get(id);
    if (!q) throw new Error(`TRAIN_ORDER 的 ${id} 不是判斷層的意圖`);
    if (q.length < Number(n)) throw new Error(`TRAIN_ORDER 的 ${seg}：${id} 的 train 不夠（剩 ${q.length} 句）；刪了例句就把句數改小`);
    items.push(...q.splice(0, Number(n)));
  }
  for (const d of judged) items.push(...queue.get(d.id));
  const states = new Set(CLASSIFY_STATES);
  const seen = new Set();
  for (const it of items) {
    for (const s of it.states) if (!states.has(s)) throw new Error(`訓練例句「${it.text}」的狀態 ${s} 不在 CLASSIFY_STATES`);
    const key = `${it.history?.join('／') ?? ''}｜${it.text}`;
    if (seen.has(key)) throw new Error(`訓練例句「${it.text}」重複`);
    seen.add(key);
  }
  return items;
}

/**
 * judge-train.json 的檔案內容：JSON 縮排後去掉行首空白（原本的寫法，檔案小一點），結尾換行。
 * @param {{ intents?: typeof INTENTS, order?: string }} [o]
 */
export function judgeTrainJson(o = {}) {
  const data = { version: 1, note: TRAIN_NOTE, items: judgeTrainItems(o) };
  return `${JSON.stringify(data, null, 2).split('\n').map((l) => l.trimStart()).join('\n')}\n`;
}
