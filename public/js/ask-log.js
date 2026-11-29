// 您問過的問題：手機上的儲存（規則在 core/ask-log.js）。只在這支手機，「阿幫記得的東西」可以清掉。
import { askLogOf, nextAskLog, askPicks, keepable } from '../../core/ask-log.js';

export const ASK_LOG_KEY = 'abang.askLog';

export function loadAskLog() {
  try { return askLogOf(JSON.parse(localStorage.getItem(ASK_LOG_KEY) || '[]')); } catch { return []; }
}
/** 問阿幫送出一句時記下（不能記的直接略過） */
export function recordAsk(q, now = Date.now()) {
  if (!keepable(q)) return;
  try { localStorage.setItem(ASK_LOG_KEY, JSON.stringify(nextAskLog(loadAskLog(), q, now))); } catch { /* 私密瀏覽、容量滿：不記也能用 */ }
}
export function clearAskLog() {
  try { localStorage.removeItem(ASK_LOG_KEY); } catch { /* 略過 */ }
}
/** 首頁短選項用 */
export const myAskPicks = (now = Date.now()) => askPicks(loadAskLog(), now);
