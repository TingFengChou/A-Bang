// 聽不懂時（ADR-0025 第 1 點）：手機上的 AI 判斷不出、問題又像在阿幫範圍內時，要不要交給伺服器的大模型。只存在這支手機。
//   ask＝每次問我（預設）：回答下方出現「交給伺服器 AI／只送這一句／不用了」，按了才重送這一句
//   auto＝不用問，直接交給：送出時就帶同意，伺服器照樣先算分流訊號，符合才交給模型（同意只是允許，不是一定送）
//   never＝不要交給伺服器：不帶欄位、也不顯示提問
// 只在「回答也在手機上寫」的那一輪有效；網頁版與不支援的手機維持現狀（ADR-0025 待決事項 2：Austin 2026-12-07 決定維持）。

export const ESCALATE_KEY = 'abang.escalate';
export const ESCALATE_PREFS = ['ask', 'auto', 'never'];
export const ESCALATE_LABEL = { ask: '每次問我', auto: '直接交給', never: '不要交給' }; // 設定頁三格按鈕（手機寬度放得下）；說明在下面的小字

/** 目前的選擇（沒設定過、或存的值不認得＝每次問我） */
export function escalatePref() {
  try { const v = localStorage.getItem(ESCALATE_KEY); return ESCALATE_PREFS.includes(v) ? v : 'ask'; } catch { return 'ask'; }
}
export function setEscalatePref(v) {
  try { if (v === 'ask' || !ESCALATE_PREFS.includes(v)) localStorage.removeItem(ESCALATE_KEY); else localStorage.setItem(ESCALATE_KEY, v); } catch { /* 無痕模式 */ }
}

/**
 * 這一輪請求要加的欄位（只有手機寫回答的那一輪，clientCaps.edgeWrite）：
 * 每次問我 → clientCaps.escalate（看得懂同意按鈕）；直接交給 → escalate（mode auto）；不要交給 → 都不帶。
 * @param {{ edgeWrite?: boolean }|null} clientCaps
 * @returns {{ clientCaps: object|null, escalate?: object }}
 */
export function escalateFields(clientCaps, pref = escalatePref()) {
  if (!clientCaps?.edgeWrite) return { clientCaps };
  if (pref === 'ask') return { clientCaps: { ...clientCaps, escalate: true } };
  if (pref === 'auto') return { clientCaps, escalate: { consent: true, mode: 'auto', scope: 'thread' } };
  return { clientCaps };
}
