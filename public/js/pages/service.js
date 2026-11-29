// 生活服務頁（首頁格子 → #/s/:id）：每個服務＝一個 tool＋一種卡片，畫面由同一份卡片程式渲染（CARDS.md、ADR-0003）。
// 資料一律經 /api/v1/tools/:name（金鑰只在伺服器）；需要位置的服務先定位（拒絕時用預設位置並說明）。
import { renderCard } from '../../ui/cards/index.js';
import { createWebHost } from '../../ui/cards/host-web.js';
import { loading, errorBox, locate, FALLBACK, prefs } from '../ui.js';
import { locationNotice } from '../location-help.js';
import { icons } from '../icons.js';
import { renderWallet } from '../invoice-wallet.js';

/** 捷運系統選單：要跟 core/services/metro.js 的 METRO_SYSTEMS 一致（test/metro.test.js 檢查；2026-11-23 漏了新北捷運，找不到三鶯線） */
export const METRO = [
  ['TRTC', '台北捷運'], ['NTMC', '新北捷運（三鶯線、環狀線）'], ['TYMC', '桃園機場捷運'], ['TMRT', '台中捷運'], ['KRTC', '高雄捷運'],
  ['NTDLRT', '淡海輕軌'], ['NTALRT', '安坑輕軌'], ['KLRT', '高雄輕軌'],
];

/** 「要去哪一站」選單另外列的系統（跟 core/tools/metro.js 的 REGION 一致：北部靠台北捷運互轉、高雄捷運與輕軌互轉） */
const METRO_LINKED = { TRTC: ['NTMC', 'TYMC', 'NTDLRT', 'NTALRT'], NTMC: ['TRTC'], TYMC: ['TRTC'], NTDLRT: ['TRTC'], NTALRT: ['TRTC', 'NTMC'], KRTC: ['KLRT'], KLRT: ['KRTC'] };

/**
 * 服務設定：title、tool、where（需要位置）、form（輸入欄位 HTML）、args(form, pos) → tool 參數、auto（進頁就查）、after(el, { callTool, toast })（卡片下方的區塊）
 * 新增服務＝這裡一筆＋registry.js 的格子＋core 的 tool 與卡片。
 */
export const SERVICES = {
  metro: {
    title: '捷運到站', auto: true,
    form: `<div class="row"><select class="field" name="system" aria-label="捷運系統">${METRO.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></div>
      <div class="row"><input class="field" name="station" list="metro-stations" value="台北車站" placeholder="站名，例如 台北車站" aria-label="車站" autocomplete="off"><datalist id="metro-stations"></datalist></div>
      <div class="row"><input class="field" name="to" list="metro-to" placeholder="要去哪一站（選填，告訴您怎麼轉乘）" aria-label="要去哪一站" autocomplete="off"><datalist id="metro-to"></datalist><button class="btn">查詢</button></div>`,
    // 有填要去哪一站：怎麼坐（轉乘，metro_route）；沒填：這一站的下一班
    tool: (f) => (f.to.value.trim() ? 'metro_route' : 'metro_live_board'),
    args: (f) => (f.to.value.trim() ? { from: f.station.value.trim(), to: f.to.value.trim(), system: f.system.value } : { system: f.system.value, station: f.station.value.trim() }),
    /** 站名選單：依系統載入 metro_stations；「要去哪一站」再加上同一個城市相通的系統（北部加台北捷運、高雄捷運與輕軌互轉） */
    async setup(f, callTool) {
      const opts = (list) => list.map((name) => Object.assign(document.createElement('option'), { value: name }));
      const fill = async () => {
        const sys = f.system.value;
        const also = METRO_LINKED[sys] || [];
        try {
          const lists = await Promise.all([sys, ...also].map((s) => callTool('metro_stations', { system: s }).then((r) => r.data.map((x) => x.name)).catch(() => [])));
          f.querySelector('#metro-stations').replaceChildren(...opts(lists[0]));
          f.querySelector('#metro-to').replaceChildren(...opts([...new Set(lists.flat())]));
        } catch { /* 選單只是輔助 */ }
      };
      f.system.addEventListener('change', () => { f.station.value = ''; f.to.value = ''; fill(); });
      await fill();
    },
  },
  weather: { title: '天氣', tool: 'weather_now', where: true, auto: true, args: (_f, p) => ({ lat: p.lat, lon: p.lon }) },
  aqi: { title: '空氣品質', tool: 'aqi_nearby', where: true, auto: true, args: (_f, p) => ({ lat: p.lat, lon: p.lon }) },
  quake: {
    title: '地震', tool: 'earthquake_recent', auto: true,
    form: `<div class="row"><input class="field" name="county" placeholder="看某縣市的震度（選填）" aria-label="縣市" maxlength="10"><button class="btn">查詢</button></div>`,
    args: (f) => ({ ...(f.county.value.trim() && { county: f.county.value.trim() }), limit: 5 }),
  },
  pharmacy: {
    title: '健保藥局', tool: 'pharmacy_search', auto: true,
    form: `<div class="row"><input class="field" name="area" placeholder="地區，例如 臺北市大安區" aria-label="地區" maxlength="20"></div>
      <div class="row"><input class="field" name="query" placeholder="藥局名稱或路名（選填）" aria-label="藥局名稱或路名" maxlength="20"><button class="btn">搜尋</button></div>`,
    setup(f) { f.area.value = prefs.get('pharmacy:area', '臺北市中正區'); },
    args: (f) => { prefs.set('pharmacy:area', f.area.value.trim()); return { ...(f.area.value.trim() && { area: f.area.value.trim() }), ...(f.query.value.trim() && { query: f.query.value.trim() }) }; },
  },
  garbage: { title: '垃圾車', tool: 'garbage_truck_nearby', where: true, auto: true, args: (_f, p) => ({ lat: p.lat, lon: p.lon }) },
  parking: {
    title: '停車場', tool: 'parking_nearby', where: true, auto: true,
    // 汽車／機車（2026-11-29「機車停車位也要有」）：記住上次選的
    form: `<div class="seg" role="group" aria-label="車種"><button type="button" data-v="car">汽車</button><button type="button" data-v="motor">機車</button></div><input type="hidden" name="vehicle" value="car">`,
    args: (f, p) => ({ lat: p.lat, lon: p.lon, vehicle: f.vehicle.value === 'motor' ? 'motor' : 'car' }),
    setup(f) {
      const paint = () => f.querySelectorAll('[data-v]').forEach((b) => { const on = b.dataset.v === f.vehicle.value; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      try { if (localStorage.getItem('abang.parkVehicle') === 'motor') f.vehicle.value = 'motor'; } catch { /* 無痕 */ }
      paint();
      f.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => {
        f.vehicle.value = b.dataset.v; paint();
        try { localStorage.setItem('abang.parkVehicle', b.dataset.v); } catch { /* 無痕 */ }
        f.requestSubmit();
      }));
    },
  },
  fuel: { title: '油價', tool: 'fuel_price', auto: true, args: () => ({}) },
  // 卡片下方是「我的發票」（本機保存，開獎後自動對獎）
  invoice: { title: '發票對獎', tool: 'invoice_lottery', auto: true, args: () => ({}), after: renderWallet },
  // 股市收盤行情（證交所、櫃買中心）：記住上次查的股票
  stock: {
    title: '股市行情', tool: 'stock_quote', auto: true,
    form: `<div class="row"><input class="field" name="query" placeholder="代號或名稱，多檔用「、」分隔" aria-label="股票代號或名稱" maxlength="60"><button class="btn">查詢</button></div>`,
    setup(f) { f.query.value = prefs.get('stock:query', '台積電、0050'); },
    args: (f) => { const q = f.query.value.trim(); prefs.set('stock:query', q); return q ? { query: q } : {}; },
  },
};

/**
 * 頁首依資料變色（設計審查）：天氣依氣溫（涼藍 → 暖橘）、空品依 AQI 等級（綠、黃、橘、紅）。
 * @returns {string|null} 顏色；不適用回 null
 */
export function heroTint(id, d) {
  if (id === 'weather' && Number.isFinite(d?.tempC)) { const c = d.tempC; return c <= 15 ? '#1d4ed8' : c <= 22 ? '#0284c7' : c <= 28 ? '#d97706' : '#ea580c'; }
  if (id === 'aqi' && Number.isFinite(d?.nearest?.aqi)) { const a = d.nearest.aqi; return a <= 50 ? '#15803d' : a <= 100 ? '#a16207' : a <= 150 ? '#ea580c' : '#b91c1c'; }
  return null;
}
function tintHero(id, d) {
  const c = heroTint(id, d);
  const box = c && document.querySelector('#pagehero .page-hero');
  if (!box) return;
  box.style.setProperty('--c', c);
  box.querySelector('.ph-token')?.style.setProperty('--c', c);
}

/** 浮動阿幫：在各服務頁可以問什麼（都是阿幫聽得懂的說法） */
const ASK = {
  weather: ['明天會下雨嗎？', '出門要帶什麼？'], aqi: ['現在空氣品質好嗎？'], quake: ['最近有地震嗎？'], pharmacy: ['附近的藥局有開嗎？'],
  garbage: ['垃圾車幾點來？'], parking: ['附近停車場還有空位嗎？', '附近哪裡可以停機車？'], fuel: ['這週油價多少？'], invoice: ['這期發票號碼是多少？'], stock: ['台積電收盤多少？'], metro: ['捷運台北車站下一班？'],
};

export default {
  title: '生活服務',
  askHint: ({ params: [id] }) => (ASK[id] ? { kind: id, context: `使用者正在看「${SERVICES[id]?.title || id}」頁`, chips: ASK[id] } : null),
  hero: ({ params: [id] }) => id, // 頁首（page-hero.js）
  async render({ main, params: [id], setTitle, setAction, onCleanup, toast }) {
    const cfg = SERVICES[id];
    if (!cfg) { main.innerHTML = errorBox('沒有這個服務'); return; }
    setTitle(cfg.title);
    if (globalThis.__DEMO_SERVICES__) { main.innerHTML = errorBox('這個服務需要連線到阿幫伺服器（npm start）。'); return; }
    const host = createWebHost({ ask: (q) => { location.hash = `#/agent?q=${encodeURIComponent(q)}`; } });
    const callTool = (name, args) => host.callTool(name, args);
    main.innerHTML = `${cfg.form ? `<form class="form" id="f">${cfg.form}</form>` : ''}<p class="updated" id="where" hidden></p><div id="res"></div>${cfg.after ? '<div id="after"></div>' : ''}`;
    const f = main.querySelector('#f');
    const res = main.querySelector('#res');
    let view = null;
    onCleanup(() => view?.destroy());

    async function run(fresh = false) {
      view?.destroy(); view = null;
      res.innerHTML = loading();
      try {
        let pos = null;
        if (cfg.where) {
          pos = await locate({ fresh });
          const w = main.querySelector('#where');
          w.hidden = false;
          w.textContent = pos === FALLBACK ? `位置：${FALLBACK.label}（沒有取得定位）` : '位置：目前位置附近';
          // 有頁首：位置寫在頁首的資料來源後面（不另起一行）
          const src = document.querySelector('#pagehero .ph-src');
          if (src) { src.dataset.base ??= src.textContent; src.textContent = `${src.dataset.base}・${pos === FALLBACK ? '台北車站附近（沒有取得定位）' : '目前位置附近'}`; w.hidden = true; }
          main.querySelector('.loc-help')?.remove();
          if (pos === FALLBACK) w.after(locationNotice({ retry: () => run(true), onCleanup })); // 說原因與下一步（S1c）
        }
        const payload = await callTool(typeof cfg.tool === 'function' ? cfg.tool(f) : cfg.tool, cfg.args(f, pos));
        res.replaceChildren();
        const slot = document.createElement('div');
        res.append(slot);
        view = renderCard(slot, { ...payload, tool: payload.name }, host);
        tintHero(id, payload.data);
      } catch (e) { res.innerHTML = errorBox(e); }
    }
    if (f) f.addEventListener('submit', (e) => { e.preventDefault(); run(); });
    if (cfg.where) setAction(icons.locate, () => run(true), '重新定位');
    if (cfg.setup) await cfg.setup(f, callTool);
    if (cfg.auto) run();
    if (cfg.after) cfg.after(main.querySelector('#after'), { callTool, toast });
  },
};

