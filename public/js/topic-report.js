// 幫阿幫補功能（HY-12，ADR-0025 第 4 點）：阿幫聽不懂、但看得出您想做什麼（判斷層寫的主題，例「訂餐廳」）時，
// 經您同意（設定頁開關，預設關閉）才把「主題＋類別＋版本＋引擎＋日期」送到阿幫伺服器 POST /api/v1/topics。
// 不送原句、前文、位置、號碼、裝置識別碼。開關、問過沒有、7 天內送過哪些（只存雜湊與日期）都只存在這支手機。
// 第一次聽不懂時問一次要不要打開：只在那一輪沒有其他提問時問（回答下方一次只放一個提問，HY-09）；
// 聽不懂的那一輪通常已有「要不要改查這些」，就等接下來 3 輪內第一個沒有提問的回答再問。
import { API_BASE } from './base.js';
import { topicReport, TOPIC_ENGINES } from '../../core/topic.js';
import { judgeSelection } from './edge-judge.js';
import { mountAsk } from '../ui/agent/ask.js';

export const TOPICS_KEY = 'abang.topics';
export const TOPICS_ASKED_KEY = 'abang.topicsAsked';
export const TOPICS_SENT_KEY = 'abang.topicsSent';
/** 一支手機一天最多送幾筆（伺服器另有每天換鹽的限流） */
export const TOPICS_DAILY_MAX = 20;
/** 聽不懂之後，最多再等幾輪找沒有提問的回答來問（太久就不提了：問的時候要說得出「剛才」那件事） */
export const ASK_WAIT_TURNS = 3;

const ls = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const get = (k) => { try { return ls()?.getItem(k) ?? null; } catch { return null; } };
const put = (k, v) => { try { if (v == null) ls()?.removeItem(k); else ls()?.setItem(k, v); } catch { /* 無痕模式 */ } };
/** 台灣日期 */
const twDate = (now = Date.now()) => new Date(now + 8 * 3600e3).toISOString().slice(0, 10);

/** 開關（預設關閉） */
export const topicsOn = () => get(TOPICS_KEY) === '1';
export function setTopicsOn(on) { put(TOPICS_KEY, on ? '1' : null); if (on) put(TOPICS_ASKED_KEY, twDate()); }
/** 問過了沒（問過就不再問，不論回答什麼） */
export const topicsAsked = () => !!get(TOPICS_ASKED_KEY);

/** 這一輪聽不懂、而且判斷層寫得出主題：{ topic, engine }；手機判斷的用手機的引擎，其他是伺服器模型寫的 */
export function topicOf(judge) {
  if (judge?.intent !== 'unknown' || typeof judge.topic !== 'string') return null;
  const engine = TOPIC_ENGINES.includes(judge.engine) && judge.engine !== 'server' ? judge.engine : 'server';
  return { topic: judge.topic, engine };
}

/**
 * 這一輪手機判斷用的是哪一版 edge pack（答完那一刻記下，晚幾輪才送也不會變；伺服器模型寫的主題是 none）。
 * 用 edge-judge.js 的 judgeSelection（判斷時選指示的同一個函式：現在用的版本裡有符合這支手機模型的指示就是它，沒有就是內建版）。
 */
export function packOf(judge) {
  const t = topicOf(judge);
  if (!t || t.engine === 'server') return 'none';
  try { return judgeSelection().version || 'none'; } catch { return 'none'; }
}

/** 組請求（只有六個欄位；不合格回 null） */
export function buildTopicReport(judge, category, { now = Date.now(), app = globalThis.__ABANG_APP_VERSION__, pack = null } = {}) {
  const t = topicOf(judge);
  if (!t) return null;
  const packVer = t.engine === 'server' ? 'none' : pack ?? packOf(judge);
  return topicReport({ topic: t.topic, category, app: typeof app === 'string' && app ? app : 'web', pack: packVer || 'none', engine: t.engine, date: twDate(now) });
}

/** 送過的（雜湊 → 日期）：同一個主題同一類別 7 天內只送一次——每週彙整的「5 次」才比較接近 5 個人，不是同一個人問 5 天 */
const hash = (s) => { let h = 0x811c9dc5; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
export const RESEND_DAYS = 7;
function sentLog(now) {
  const since = twDate(now - (RESEND_DAYS - 1) * 86_400_000);
  try { const o = JSON.parse(get(TOPICS_SENT_KEY) || 'null'); return o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).filter(([, d]) => typeof d === 'string' && d >= since)) : {}; } catch { return {}; }
}

/**
 * 送一筆。沒打開開關、主題不合格、7 天內送過、超過每天上限：都不送（回 false）。送成功才記下（離線、伺服器忙下次還會送）。
 * @param {object} judge 這一輪 status 的 judge（intent、topic、engine）
 * @param {'out-of-scope'|'escalated'|'declined'} category
 */
export async function sendTopic(judge, category, { fetchImpl = globalThis.fetch, now = Date.now(), app, pack } = {}) {
  if (!topicsOn()) return false;
  const body = buildTopicReport(judge, category, { now, ...(app !== undefined && { app }), ...(pack !== undefined && { pack }) });
  if (!body) return false;
  const sent = sentLog(now), h = hash(`${body.topic}|${body.category}`);
  if (sent[h] || Object.values(sent).filter((d) => d === body.date).length >= TOPICS_DAILY_MAX) return false;
  try {
    const r = await fetchImpl(`${API_BASE}/api/v1/topics`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true });
    if (!r?.ok) return false;
    put(TOPICS_SENT_KEY, JSON.stringify({ ...sentLog(now), [h]: body.date }));
    return true;
  } catch { return false; }
}

const T = {
  zh: {
    q: (t) => `阿幫還不會「${t}」。要不要幫阿幫補功能？打開後，阿幫聽不懂時只送幾個字的主題（像「${t}」）給阿幫，不送您說的話、位置或號碼。`,
    why: '可以隨時在「設定與隱私」關掉。',
    yes: '好，幫忙', no: '不用了',
    on: '謝謝您！之後聽不懂的主題會送給阿幫，可以在「設定與隱私」關掉。',
    off: '好，不送。想幫忙時可以在「設定與隱私」打開「幫阿幫補功能」。',
  },
  en: {
    q: (t) => `I can't do "${t}" yet. Help Abang decide what to add? When I don't understand, only a few-word topic (like "${t}") is sent — not your message, location or numbers.`,
    why: 'You can turn this off anytime in Settings.',
    yes: 'Sure, help', no: 'No thanks',
    on: 'Thanks! Topics I miss will be sent to Abang. Turn it off anytime in Settings.',
    off: "OK, nothing will be sent. You can turn on \"Help Abang add features\" in Settings.",
  },
};

/**
 * 一段對話的流程（問阿幫頁一個）：每一輪答完呼叫 afterTurn(view)，回傳要接在回答下方的提問（或 null）；
 * 「交給伺服器 AI」那一題按了之後呼叫 escalateAnswered(view, kind)。
 * @param {{ send?: typeof sendTopic, mount?: typeof mountAsk }} [deps]
 */
export function createTopicsFlow({ send = sendTopic, mount = mountAsk } = {}) {
  let pending = null; // { judge, category, pack, left, view }：等一個沒有提問的回答來問
  const answered = new WeakMap(); // 提議那一輪 → 使用者選的類別（還沒答完就按了）
  let escalatedQ = null; // 按了「交給伺服器 AI」的那一句：重送同一句的那一輪已經算過一次（escalated），不再算 out-of-scope（那一輪失敗也不影響下一句）
  return {
    /** @param {{ q?: string, judge?: object|null, ask?: { ask?: { about?: string } }|null, lang?: 'en'|null }} view */
    afterTurn(view) {
      const t = topicOf(view?.judge);
      const offered = view?.ask?.ask?.about === 'escalate'; // 這一輪提議交給伺服器 AI：等使用者選了再決定類別
      const again = !offered && escalatedQ != null && view?.q === escalatedQ;
      if (!offered) escalatedQ = null; // 回答途中就按了「交給伺服器 AI」：提議那一輪後答完，記號留給重送的那一輪
      if (t && topicsOn()) { if (!offered && !again) send(view.judge, 'out-of-scope', { pack: packOf(view.judge) }); pending = null; return null; }
      if (topicsOn() || topicsAsked()) { pending = null; return null; }
      if (t && !again) pending = { judge: view.judge, category: offered ? answered.get(view) ?? null : 'out-of-scope', pack: packOf(view.judge), left: ASK_WAIT_TURNS, view, fresh: true };
      if (!pending) return null;
      if (pending.fresh) pending.fresh = false; // 聽不懂的那一輪不算等待的輪數
      else if (--pending.left < 0) { pending = null; return null; } // 之後最多再等 ASK_WAIT_TURNS 輪
      if (view?.ask) return null; // 這一輪已經有其他提問：不疊第二個
      const p = pending;
      pending = null;
      put(TOPICS_ASKED_KEY, twDate()); // 只問這一次（不論回答什麼）
      const L = T[view?.lang === 'en' ? 'en' : 'zh'];
      const ctl = mount({ about: 'topics', question: L.q(p.judge.topic), why: L.why, options: [{ label: L.yes, kind: 'topics-on' }, { label: L.no, kind: 'dismiss' }] }, {
        lang: view?.lang === 'en' ? 'en' : null,
        onAnswer: (o) => {
          if (o.kind !== 'topics-on') return L.off;
          setTopicsOn(true);
          if (p.category) send(p.judge, p.category, { pack: p.pack }); // 剛才那一題（同意之後才送；版本是那一輪的）
          return L.on;
        },
      });
      return ctl.el;
    },
    /** 「交給伺服器 AI」那一題的回答：escalate＝交給了、dismiss＝選了不交給 */
    escalateAnswered(view, kind) {
      const category = kind === 'escalate' ? 'escalated' : kind === 'dismiss' ? 'declined' : null;
      if (kind === 'escalate') escalatedQ = view?.q ?? null;
      if (!category || !topicOf(view?.judge)) return;
      if (topicsOn()) send(view.judge, category, { pack: packOf(view.judge) });
      else if (pending?.view === view) pending.category = category;
      else answered.set(view, category); // 回答途中就按了：提議那一輪答完時才建 pending
    },
    /** 測試用：等著問的那一題 */
    pending: () => pending,
  };
}
