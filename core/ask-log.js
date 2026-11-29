// 您問過的問題（2026-11-29 Austin：首頁「有事問阿幫」總是猜不到我想問的）：
// 只存在手機；首頁的短選項先排您常問的、再排最近問過的，不夠才用時段猜（core/home-suggest.js homeAsks）。
// 只記短的問句：電話、發票號碼、網址、貼上的長訊息、接著上一句的短回話（「那明天呢」「好」）都不記。純函式，前端以 /core/ask-log.js 共用。
export const ASK_LOG_MAX = 20;
export const ASK_RECENT_DAYS = 14;
const DAY = 864e5;

/** 去掉句尾標點、多餘空白（「307 還要多久？」與「307 還要多久」算同一句） */
export const askNorm = (q) => String(q ?? '').replace(/\s+/g, ' ').trim().replace(/[\s？?。！!～~，,…]+$/u, '');

/** 這句可以記嗎（只記短問句，不記可能有個資的內容） */
export function keepable(q) {
  const t = askNorm(q);
  if (t.length < 4 || t.length > 24) return false;
  if (/https?:|www\.|@/i.test(t)) return false; // 網址、信箱
  if (/\d{6,}/.test(t.replace(/[\s-]/g, ''))) return false; // 電話、發票號碼、身分證末幾碼…
  if (/^(?:那|那麼|好|謝|對|不|嗯|改|換|是|可以|ok|okay|接續上次)/i.test(t)) return false; // 接著上一句的短回話
  return true;
}

/** 讀回來的資料整理：壞的丟掉 */
export function askLogOf(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x) => x && typeof x.q === 'string' && keepable(x.q) && Number.isFinite(Number(x.at)))
    .map((x) => ({ q: askNorm(x.q), n: Math.max(1, Math.floor(Number(x.n)) || 1), at: Number(x.at) }))
    .slice(0, ASK_LOG_MAX);
}

/** 記一句：同一句次數加一、移到最前面；最多 ASK_LOG_MAX 句（最久沒問的先丟） */
export function nextAskLog(log, q, now = Date.now()) {
  const list = askLogOf(log);
  if (!keepable(q)) return list;
  const t = askNorm(q);
  const old = list.find((x) => x.q === t);
  return [{ q: t, n: (old?.n || 0) + 1, at: now }, ...list.filter((x) => x.q !== t)].slice(0, ASK_LOG_MAX);
}

/**
 * 首頁短選項：問過兩次以上的（多的在前，同次數新的在前）→ 最近 14 天問過一次的（新的在前）。
 * @returns {Array<{ q: string, why: 'often'|'recent', n: number }>}
 */
export function askPicks(log, now = Date.now(), max = 4) {
  const list = askLogOf(log);
  const often = list.filter((x) => x.n >= 2).sort((a, b) => b.n - a.n || b.at - a.at).map((x) => ({ q: x.q, why: 'often', n: x.n }));
  const recent = list.filter((x) => x.n < 2 && now - x.at <= ASK_RECENT_DAYS * DAY).sort((a, b) => b.at - a.at).map((x) => ({ q: x.q, why: 'recent', n: x.n }));
  return [...often, ...recent].slice(0, max);
}
