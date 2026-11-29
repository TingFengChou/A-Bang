// 卡片入口（M4-02，CARDS.md）：依 payload.card 分派到各卡片；外框、示範標示、刷新與錯誤狀態在這裡共用。
// 卡片不直接 fetch，只透過 host（CARDS.md §3）。網頁、MCP Apps、App 共用同一份程式。
import { snapshot, slide } from './slide.js';
import { h, hhmm } from './dom.js';
import { tFor, withLocale, localeOf } from './i18n/index.js';
import { startCountdown } from './countdown.js';
import busRoute from './cards/bus-route.js';
import busStation from './cards/bus-station.js';
import nearby from './cards/nearby.js';
import youbike from './cards/youbike.js';
import metro from './cards/metro.js';
import metroRoute from './cards/metro-route.js';
import timetable from './cards/timetable.js';
import trip from './cards/trip.js';
import scamRisk from './cards/scam-risk.js';
import weather from './cards/weather.js';
import aqi from './cards/aqi.js';
import quake from './cards/quake.js';
import pharmacy from './cards/pharmacy.js';
import clinic from './cards/clinic.js';
import parking from './cards/parking.js';
import garbage from './cards/garbage.js';
import fuel from './cards/fuel.js';
import invoice from './cards/invoice.js';
import stock from './cards/stock.js';
import outing from './cards/outing.js';
import drama from './cards/drama.js';
import govService from './cards/gov-service.js';
import govOffice from './cards/gov-office.js';
import passportWait from './cards/passport-wait.js';
import govLinks from './cards/gov-links.js';

/** card → { title(data), body(data, ctx), refreshSec?, announce?(data, { t, state }) → 刷新後要念的一句話 } */
export const CARDS = {
  'bus-route': busRoute, 'bus-station': busStation, nearby, youbike, parking, metro, 'metro-route': metroRoute, timetable, trip, 'scam-risk': scamRisk, weather, aqi, quake, pharmacy, clinic, garbage, fuel, invoice, stock, outing, drama, 'gov-service': govService, 'gov-office': govOffice, 'passport-wait': passportWait, 'gov-links': govLinks,
};

/**
 * 在 el 內渲染卡片。
 * @param {HTMLElement} el
 * @param {{ card: string, v?: number, mode: 'live'|'demo', speak?: string, data: any, tool?: string, args?: object, lang?: 'en' }} payload  lang：卡片文字的語言（觀光客用英文問時 'en'；地名等資料維持原文）
 * @param {import('./host.js').Host} host
 * @returns {{ update: (p: object) => void, refresh: () => Promise<void>, destroy: () => void }}
 */
export function renderCard(el, payload, host) {
  const def = CARDS[payload?.card];
  if (!def) throw new Error(`沒有這種卡片：${payload?.card}`);
  const locale = localeOf(payload?.lang);
  const t = tFor(locale); // 刷新後的資料沒有 lang：語言在第一次就決定
  const state = {}; // 卡片內的使用者選擇（方向、排序…），刷新時保留
  let current = payload;
  let timer = null;
  let status = null;
  // 播報到站（M6-04）：live region 要一直在畫面上，內容變了才會被念出；卡片重畫只換 slot
  const slot = h('div');
  const live = h('p', { class: 'ab-sr', 'aria-live': 'polite', 'aria-atomic': 'true' });
  el.replaceChildren(slot, live);
  let said = null;
  const announce = (speak) => {
    const text = def.announce?.(current.data, { t, state, locale }) || null;
    if (speak && text && text !== said) live.textContent = text;
    said = text;
  };

  const draw = (opts) => withLocale(locale, () => drawNow(opts)); // 共用按鈕與字典用同一個語言
  const drawNow = ({ fresh = false } = {}) => {
    const say = (text) => { live.textContent = ''; setTimeout(() => { live.textContent = text; }, 30); };
    const ctx = { host, t, state, payload: current, rerender: draw, say, locale };
    const updated = current.data?.updatedAt ? t('common.updatedAt', { time: hhmm(current.data.updatedAt) }) : null;
    status = h('span', { class: 'ab-status', role: 'status', 'aria-live': 'polite' });
    const card = h('section', { class: 'ab-card', 'data-card': current.card, 'aria-label': def.title(current.data, ctx), ...(locale !== 'zh-TW' && { lang: locale }) },
      h('header', { class: 'ab-head' },
        h('h3', { class: 'ab-title' }, def.title(current.data, ctx)),
        // 資料來源標示：示範（灰）或真實（品牌色）；兩種都標，使用者不必從「沒有標籤」反推
        current.mode === 'demo' ? h('span', { class: 'ab-badge ab-demo', title: t('common.demoHint') }, t('common.demo'))
          : current.mode === 'live' && h('span', { class: 'ab-badge ab-live', title: t('common.liveHint') }, t('common.live')),
        updated && h('span', { class: 'ab-updated' }, updated),
        status),
      def.body(current.data, ctx));
    card.dataset.drawnAt = String(Date.now()); // 倒數的基準時間（每次重畫＝收到新資料）
    const before = fresh ? snapshot(slot) : null; // 刷新：公車從舊位置滑到新位置
    slot.replaceChildren(card);
    if (before) slide(slot, before);
  };

  // REST 回傳 name 而不是 tool；刷新結果缺 tool／args 時沿用原本的，避免只刷新一次就停
  const merge = (next) => ({ ...next, tool: next.tool ?? next.name ?? current.tool, args: next.args ?? current.args });
  const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

  const refresh = async () => {
    if (!current.tool || !host?.callTool || hidden() || !el.isConnected) return; // 分頁在背景、或卡片不在畫面上（收起的阿幫對話）時不刷新
    status?.replaceChildren(t('common.loading'));
    try {
      const next = await host.callTool(current.tool, current.args || {});
      if (next?.card === current.card) { current = merge(next); draw({ fresh: true }); announce(true); }
    } catch {
      const at = hhmm(current.data?.updatedAt || new Date().toISOString());
      status?.replaceChildren(h('span', { class: 'ab-fail' }, t('common.refreshFailed', { time: at })));
    }
  };

  draw();
  announce(false); // 第一次不念（內容本身就會被讀到），之後刷新有變化才念
  const stopCountdown = startCountdown(el, undefined, locale);
  const canRefresh = () => def.refreshSec && current.tool && host?.callTool;
  if (canRefresh()) { timer = setInterval(refresh, def.refreshSec * 1000); el.dataset.live = '1'; }
  return {
    update(p) { current = merge(p); draw({ fresh: true }); announce(true); },
    refresh,
    /** 停止自動刷新（卡片留著）：阿幫對話裡較舊的卡片 */
    stop() { clearInterval(timer); timer = null; if (el.dataset.live) el.dataset.live = '0'; },
    /** 恢復自動刷新（長對話：收起的那一輪展開時，還在「最近兩輪」才恢復；agent.js 判斷） */
    resume() { if (timer || !canRefresh()) return; timer = setInterval(refresh, def.refreshSec * 1000); el.dataset.live = '1'; },
    destroy() { clearInterval(timer); stopCountdown(); el.replaceChildren(); },
  };
}

export { t } from './i18n/index.js';
