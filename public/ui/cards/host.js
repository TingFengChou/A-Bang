// host 介面（CARDS.md §3）：卡片只透過它取資料或互動。實作：host-web.js（網頁）、host-mcp-app.js（M4-04，MCP Apps）。

/** @typedef {Object} Host
 * @property {(name: string, args: object) => Promise<object>} callTool  刷新或延伸查詢，回傳 CardPayload
 * @property {(text: string) => void} ask           代使用者提問
 * @property {(text: string) => void} setContext    更新模型脈絡
 * @property {(url: string, opts?: { confirm?: string }) => void} openLink  confirm 有值時先顯示確認視窗（L2）
 * @property {(at: string, text: string) => Promise<string|boolean>} [remind]  回傳提醒 id（或 true）；失敗 false
 * @property {(id: string) => boolean} [cancelRemind]  取消出門提醒（已響過或已取消回 false）
 * @property {(key: string) => { id: string, at: number, opt?: string }|null} [reminderFor]  這段路線目前的出門提醒
 * @property {boolean} [canNotify]  這個裝置能不能發通知（false 時不顯示提醒按鈕）
 * @property {() => Promise<'granted'|'denied'|'prompt'|'unsupported'>} [notifyState]  通知權限現況（不跳對話框）
 * @property {(w: { city: string, routeName: string, stop: string, direction?: number, minutes: number }) => Promise<boolean>} [watchArrival]  公車到站前 N 分提醒（L-14）
 * @property {() => void} [unwatchArrival]
 * @property {() => ({ city: string, routeName: string, stop: string, minutes: number } | null)} [arrivalWatch]
 * @property {boolean} [background]  提醒在 App 關著時也會響（手機 App 有通知權限才是 true；沒有這個屬性＝只有開著時）
 * @property {() => 'whenAlways'|'whenOpenPage'|'whenNoPermission'} [arrivalNote]  設定提醒後的說明文字鍵（i18n busRoute.*）；沒有時用 whenOpenPage
 * @property {(event: { title: string, start: number, end: number, location?: string, notes?: string }) => Promise<'saved'|'cancelled'|'downloaded'|'denied'|'outdated'|'failed'>} [addCalendar]  加到行事曆（ADR-0021：系統畫面確認；網頁下載 .ics）
 * @property {(p: { title?: string, text: string, url?: string }) => Promise<'shared'|'cancelled'|'copied'|'outdated'|'failed'>} [share]  分享（ADR-0021：系統分享面板；網頁 Web Share 或複製）
 * @property {(hash: string) => void} [navigate]  開 App 內頁面（網頁 host 才有）
 * @property {(path: string) => string|null} [assetUrl]  阿幫伺服器上的圖的完整網址（短劇封面；網頁與 App 才有，MCP Apps 沒有）
 * @property {{ get: (id: string) => Set<number>, set: (id: string, done: Set<number>) => void }} [checklist]  出門前檢核表（T-CHECKLIST）：去政府辦事的應備文件勾了哪幾項，只存在手機；MCP Apps 不提供（照舊列清單）
 * @property {'light'} theme
 * @property {'web'|'mcp-app'|'app'} kind
 */
export {};
