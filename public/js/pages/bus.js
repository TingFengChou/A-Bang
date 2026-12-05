import { api, state as apiState } from '../api.js';
import { icons } from '../icons.js';
import { esc, loading, errorBox, empty, etaBadge, fmtTime, fmtDist, favs, prefs, chev, staleNote, savedWhen, locate } from '../ui.js';
import { recentList, nextRecent, busPicks, focusStop, markMine, nearStations, nextArrivals, LIVE_MAX } from '../bus-picks.js';
import { loadCommute } from '../home-data.js';
import { locationGranted } from '../agent/client.js';
import { createWebHost } from '../../ui/cards/host-web.js';
import { modeSvg } from '../../ui/cards/mode-icons.js';
import { tFor, withLocale } from '../../ui/cards/i18n/index.js';
import { snapshot, slide } from '../../ui/cards/slide.js';
import { busScene } from '../../ui/cards/bus-scene.js';
import { railOf, etaText } from '../../ui/cards/cards/bus-route.js';
import { busT, pageLang } from './bus-i18n.js';
import { watchAlight, stopAlight, alightWatch, rideEstimate, rideLeftSec, busToDest, notBoarded } from '../alight.js';

/** 街景左上角放得下的短說法（站名已在站牌上） */
const rideLeftShort = (w, T = busT(null)) => { const s = rideLeftSec(w); return s == null ? T('rideShort') : s < 60 ? T('rideShortSoon') : T('rideShortMin', { n: Math.round(s / 60) }); };
/** 「約 6 分到「市府」」／英文「6 min to 市府」（行程中模式的大字） */
const rideLeftLine = (w, T = busT(null)) => { const s = rideLeftSec(w); return s == null ? T('rideLeftTo', { stop: w.dest }) : s < 60 ? T('rideLeftSoon', { stop: w.dest }) : T('rideLeftMin', { n: Math.round(s / 60), stop: w.dest }); };

const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const CITY_CHIPS = [['Taipei', '臺北'], ['NewTaipei', '新北'], ['Taoyuan', '桃園'], ['Taichung', '臺中'], ['Tainan', '臺南'], ['Kaohsiung', '高雄'], ['Keelung', '基隆'], ['Hsinchu', '新竹']];
const REFRESH = 20000;
const cityName = (c) => CITY_CHIPS.find(([v]) => v === c)?.[1] || '';
/** 記下查過的路線（最多 8 條，最新的在前、次數加一、有上車站一起記；偏好 pref:bus:recent，只在這支手機） */
export function rememberRoute(city, route, { stop = null, dir = null, visit = true } = {}, saved = prefs.get('bus:recent', [])) {
  const next = nextRecent(saved, { city, route, stop, dir, visit });
  prefs.set('bus:recent', next);
  return next;
}

function starAction(setAction, toast, item, T = busT(null)) {
  const draw = () => setAction(favs.has(item.id) ? icons.starFill : icons.star, () => {
    toast(favs.toggle(item) ? T('saved') : T('unsaved')); draw();
  }, T('save'), favs.has(item.id));
  draw();
}

/**
 * 英文公車頁的到站文字與方向（S12g）：中文照資料的 statusText；英文依狀態與秒數自己說（跟英文卡片同一套），方向「往 X」→「To X」。
 * @param {'en'|null} lang
 */
export function busLabels(lang) {
  const en = lang === 'en';
  return {
    eta: (s) => (en ? withLocale('en', () => etaText(s, tFor('en'), 'en')) || s.statusText : s.statusText),
    dir: (label) => (en ? String(label || '').replace(/^往\s*/, 'To ') : label),
  };
}

/** 路線搜尋＋「您常坐的」「您附近」（2026-11-29：依常用公車與所在位置建議；bus-picks.js） */
export const busSearch = {
  title: '公車',
  hero: () => 'bus',
  render({ main, query, onCleanup }) {
    let city = prefs.get('city', 'Taipei');
    let pos = null, near = null, cityAuto = true; // cityAuto：還沒自己選縣市＝搜尋縣市跟著您所在的地方（只換一次）
    main.innerHTML = `
      <form class="form" id="f">
        <div class="chips" id="cities">${CITY_CHIPS.map(([v, n]) => `<button type="button" class="chip" data-c="${v}">${n}</button>`).join('')}</div>
        <div class="row"><input class="field" name="q" placeholder="輸入路線，例如 307、紅30" value="${esc(query.q || '')}" enterkeyhint="search" autocomplete="off"><button class="btn">搜尋</button></div>
      </form>
      <div id="res"></div>
      <div id="picks"></div>
      <div id="near"></div>
      <div id="recent"></div>
      <div class="updated" id="upd"></div>`;
    const $ = (sel) => main.querySelector(sel);
    const res = $('#res');
    const chips = main.querySelectorAll('#cities .chip');
    const paint = () => chips.forEach((c) => c.classList.toggle('on', c.dataset.c === city));
    chips.forEach((c) => c.addEventListener('click', () => { city = c.dataset.c; cityAuto = false; prefs.set('city', city); paint(); search(); }));
    paint();
    const typed = () => $('[name=q]').value.trim();
    const showHome = (on) => { for (const id of ['#picks', '#near', '#recent', '#upd']) $(id).hidden = !on; };

    async function search() {
      const q = typed();
      showHome(!q);
      if (!q) { res.innerHTML = ''; return; }
      res.innerHTML = loading();
      try {
        const rows = await api.busRoutes(city, q);
        res.innerHTML = rows.length
          ? `<div class="card list">${rows.map((r) => `
              <a href="#/bus/${r.city}/${encodeURIComponent(r.routeName)}">
                <div class="grow"><div class="title">${esc(r.routeName)}</div><div class="sub">${esc(r.departure)} ⇄ ${esc(r.destination)}</div></div>${chev}
              </a>`).join('')}</div>`
          : empty('找不到符合的路線');
      } catch (e) { res.innerHTML = errorBox(e); }
    }
    main.querySelector('#f').addEventListener('submit', (e) => { e.preventDefault(); search(); });
    $('[name=q]').addEventListener('input', () => { if (!typed()) search(); });

    const picks = busPicks({ commute: loadCommute(), favs: favs.list(), recent: prefs.get('bus:recent', []) });
    const routeHref = (p) => {
      const qs = new URLSearchParams({ ...(p.stop && { stop: p.stop }), ...(p.dir != null && { dir: String(p.dir) }) });
      return `#/bus/${encodeURIComponent(p.city)}/${encodeURIComponent(p.route)}${qs.size ? `?${qs}` : ''}`;
    };
    const live = new Map(); // 「city|route」→ 這次查到的站與到站（查不到就不放：不寫成 0）
    const checked = new Set(); // 用您的位置查過的（查到或沒有停靠站都算；不再寫「查詢中」）

    function paintPicks() {
      const box = $('#picks');
      if (!picks.length) {
        box.innerHTML = `<div class="section-title"><h2>您常坐的</h2></div><p class="note bus-pick-empty">查過、收藏或設成固定通勤方式的公車會列在這裡，並直接顯示離您最近那一站的到站時間。</p>`;
        return;
      }
      box.innerHTML = `<div class="section-title"><h2>您常坐的</h2></div><div class="card list bus-picks">${picks.map((p, i) => {
        const f = live.get(`${p.city}|${p.route}`);
        const by = !f && near?.all ? near.all.find((s) => (s.routes || []).includes(p.route)) : null; // 沒查即時的：附近哪個站牌有停（不另外查）
        const where = f ? `${f.near ? `離您最近：${f.stopName}（${fmtDist(f.distM)}）` : f.stopName}・${f.label}`
          : by ? `附近的「${by.name}」有停（${fmtDist(by.distance)}）` : p.stop ? `${p.stop}・點進去看到站`
            : i < LIVE_MAX && pos ? (checked.has(`${p.city}|${p.route}`) ? '您附近沒有停靠站・點進去看各站' : '查詢中…') : '點進去看各站到站';
        return `<a href="${routeHref(f ? { ...p, stop: f.stopName, dir: f.direction } : p)}">
          <div class="grow"><div class="title">${esc(p.route)} <small class="bus-why">${esc(p.why)}・${esc(cityName(p.city))}</small></div><div class="sub">${esc(where)}</div></div>
          ${f ? etaBadge(f) : chev}
        </a>`;
      }).join('')}</div>`;
    }

    function paintNear() {
      const box = $('#near');
      if (!near) return;
      if (near.need) {
        box.innerHTML = `<div class="section-title"><h2>您附近的站牌</h2></div><button type="button" class="btn ghost bus-near-btn" id="near-go">${icons.pin.replace('<svg', '<svg aria-hidden="true" style="width:16px;height:16px;vertical-align:-3px"')} 用目前位置找附近站牌</button>`;
        $('#near-go').addEventListener('click', () => loadNear(true).then(loadPicks));
        return;
      }
      if (near.loading) { box.innerHTML = `<div class="section-title"><h2>您附近的站牌</h2></div>${loading('取得位置中…')}`; return; }
      if (near.error) { box.innerHTML = `<div class="section-title"><h2>您附近的站牌</h2></div>${errorBox(near.error)}`; return; }
      if (!near.stations.length) { box.innerHTML = `<div class="section-title"><h2>您附近的站牌</h2></div>${empty('附近 400 公尺內沒有公車站')}`; return; }
      const [first, ...rest] = near.stations;
      const arr = near.arrivals;
      const stHref = (s) => `#/bus-station/${s.city}/${encodeURIComponent(s.stationId)}?name=${encodeURIComponent(s.name)}`;
      const mineLine = (s) => (s.mine.length ? `<span class="bus-mine">${s.mine.map(esc).join('、')} 您常坐</span>` : '');
      box.innerHTML = `<div class="section-title"><h2>您附近的站牌</h2><span class="sub">${esc(pos?.label || '')}</span></div>
        <a class="card bus-near-top" href="${stHref(first)}">
          <div class="bus-near-head"><div class="grow"><div class="title">${esc(first.name)}</div><div class="sub">走路約 ${Math.max(1, Math.round(first.distance / 70))} 分・${fmtDist(first.distance)}</div></div>${chev}</div>
          ${arr == null ? `<p class="note">查詢這一站的公車…</p>` : arr.length
            ? `<ul class="bus-next" aria-label="最快來的公車">${arr.map((r) => `<li><b>${esc(r.routeName)}</b>${etaBadge(r)}</li>`).join('')}</ul>`
            : `<p class="note">這一站現在沒有即將到站的公車</p>`}
          ${mineLine(first)}
        </a>
        ${rest.length ? `<div class="card list">${rest.map((s) => `<a href="${stHref(s)}"><div class="grow"><div class="title">${esc(s.name)}</div><div class="sub">${s.routes.slice(0, 8).map(esc).join('・')}${s.routes.length > 8 ? '…' : ''}</div>${mineLine(s)}</div><span class="dist">${fmtDist(s.distance)}</span>${chev}</a>`).join('')}</div>` : ''}
        <a class="more-link" href="#/nearby">看更多附近站牌與 YouBike ›</a>`;
    }

    function paintRecent() {
      const shown = new Set(picks.map((p) => `${p.city}|${p.route}`));
      const recent = recentList(prefs.get('bus:recent', [])).filter((r) => !shown.has(`${r.city}|${r.route}`));
      $('#recent').innerHTML = recent.length
        ? `<div class="section-title"><h2>最近查過</h2></div><div class="chips recent">${recent.map((r) => `<a class="chip" href="${routeHref(r)}">${esc(r.route)}<small>${esc(cityName(r.city))}</small></a>`).join('')}</div>`
        : '';
    }

    /** 常坐的前兩條：記得的上車站，或離您最近的那一站的到站（每條一次查詢） */
    async function loadPicks() {
      await Promise.all(picks.slice(0, LIVE_MAX).map(async (p) => {
        if (!p.stop && !pos) return;
        try {
          const f = focusStop(await api.busEta(p.city, p.route), { stop: p.stop, dir: p.dir, pos });
          if (pos) checked.add(`${p.city}|${p.route}`);
          if (f && !apiState.staleAt) live.set(`${p.city}|${p.route}`, f); else live.delete(`${p.city}|${p.route}`);
        } catch { live.delete(`${p.city}|${p.route}`); }
      }));
      paintPicks();
    }

    /** 附近站牌：已經允許定位才自動找（不在這頁跳權限框）；按「用目前位置」才問 */
    async function loadNear(ask = false) {
      if (!ask && !pos) {
        let ok;
        try { ok = await locationGranted(); } catch { ok = false; }
        if (!ok) { near = { need: true }; paintNear(); return; }
      }
      if (!pos) { near = { loading: true }; paintNear(); }
      try {
        const p = await locate({ fresh: ask });
        if (!p || !Number.isFinite(p.lat) || p.label?.includes('預設')) { near = { need: true }; paintNear(); return; }
        pos = p;
        const all = await api.busNearby(p.lat, p.lon);
        const stations = markMine(nearStations(all), picks);
        if (cityAuto && stations[0]?.city) { cityAuto = false; if (stations[0].city !== city && CITY_CHIPS.some(([v]) => v === stations[0].city)) { city = stations[0].city; paint(); } } // 搜尋預設用您所在的縣市
        near = { stations, all: [...all].sort((a, b) => a.distance - b.distance), arrivals: near?.stations?.[0]?.stationId === stations[0]?.stationId ? near.arrivals : null };
        paintNear();
        if (stations[0]) {
          try { near.arrivals = nextArrivals(await api.busStationEta(stations[0].city, stations[0].stationId)); } catch { near.arrivals = []; }
          paintNear();
        }
        $('#upd').textContent = `更新於 ${fmtTime()}・每 30 秒自動更新`;
      } catch (e) { near = { error: e }; paintNear(); }
    }

    paintPicks();
    paintRecent();
    search();
    const refresh = async () => { await loadNear(); await loadPicks(); };
    refresh();
    const t = setInterval(() => document.visibilityState === 'visible' && !typed() && refresh(), 30_000);
    onCleanup?.(() => clearInterval(t));
  },
};

/**
 * 螢幕閱讀器播報（M6-04）：第一次載入不念（內容本身會被讀到）；之後每 20 秒刷新，文字有變才更新 live region。
 * @param {HTMLElement} el aria-live 區塊（常駐，不隨列表重畫）
 */
export function announcer(el) {
  let first = true, last = '';
  return (text) => {
    if (!first && text && text !== last) el.textContent = text;
    first = false; last = text;
  };
}

/** 路線即時到站 */
export const busRoute = {
  title: '路線',
  /** 浮動阿幫：你在看這條路線（有上車站時問到站） */
  askHint: ({ params: [, route], query }) => {
    const T = busT(pageLang(query)); // 英文公車頁：建議問題也用英文（阿幫聽得懂英文問法）
    return {
      kind: 'bus', route, stop: query.stop || null, lang: pageLang(query), // 動態建議（agent/suggest.js）：哪條路線、哪一站、英文頁（不含座標）
      context: (query.stop ? T('askContextStop', { route, stop: query.stop }) : T('askContext', { route })).slice(0, 200),
      chips: [query.stop ? T('askChipStop', { route, stop: query.stop }) : T('askChip', { route })],
    };
  },
  render({ main, params: [city, route], query = {}, setTitle, setAction, toast, onCleanup }) {
    route = decodeURIComponent(route);
    // ?lang=en：觀光客從英文對話來（S12g）。阿幫自己寫的字用英文；站名、路線名是資料，照原文
    const lang = pageLang(query), en = lang === 'en';
    const T = busT(lang), cardT = tFor(lang), L = busLabels(lang);
    setTitle(T('title', { route }));
    rememberRoute(city, route, { stop: query.stop || null, dir: query.dir != null ? Number(query.dir) : null });
    starAction(setAction, toast, { id: `route:${city}:${route}`, type: 'route', title: `${route} 公車`, sub: '路線', href: location.hash.split('?')[0] }, T); // 收藏頁是中文：存的標題照舊
    // ?stop=&dir=：問阿幫選公車後「開公車頁看動態」帶來的上車站（L-14）；也可以在時間軸點站名設定（到站提醒、下車提醒都從這裡開始）
    let myStop = query.stop || null;
    const host = createWebHost();
    let dir = Number(query.dir) === 1 ? 1 : 0, data = null, stale = null, dirFromUrl = query.dir != null;
    main.innerHTML = `<div id="focus"></div><div id="scene"></div><div class="seg" id="dirs"></div><p class="note pick-hint" id="pick-hint">${esc(T('pickHint'))}</p><div id="stops">${loading(T('loading'))}</div><div class="updated" id="upd"></div><p class="sr-only" aria-live="polite" aria-atomic="true" id="sr"></p>`;
    const say = announcer(main.querySelector('#sr'));
    let sceneState = {}; // 公車在街景裡上一次的位置（刷新時從那裡開過來）
    let alightAsked = false;
    let loadedAt = 0;

    async function load() {
      try {
        data = await api.busEta(city, route);
        loadedAt = stale ? 0 : Date.now(); // 街景：這筆資料查到的時間（舊資料不開車）
        if (dirFromUrl) { // 網址的 dir 是方向值（TDX Direction）：找對應的那一個（環狀線可能是 2）
          dirFromUrl = false;
          const i = data.directions.findIndex((x) => x.direction === Number(query.dir));
          if (i >= 0) dir = i;
        }
        stale = apiState.staleAt; // 連不上時拿到的是上次存下的資料：不當成即時
        paint({ fresh: true });
        if (query.alight && !alightAsked) { // 問阿幫「上車後提醒我下車」帶來：直接到選下車站
          alightAsked = true;
          const sel = main.querySelector('#alight-dest');
          sel?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
          sel?.focus({ preventScroll: true });
        }
        const d = data.directions[dir] || data.directions[0];
        const soon = stale ? [] : (d?.stops || []).filter((s) => s.status === 0 && s.etaSec != null && s.etaSec < 180).slice(0, 3).map((s) => s.stopName);
        say(soon.length ? T('announceSoon', { route, stops: soon.join(en ? ', ' : '、') }) : '');
        main.querySelector('#upd').textContent = stale ? (en ? T('stale', { time: savedWhen(stale, Date.now(), (hm) => T('yesterday', { time: hm })) }) : staleNote(stale)) : T('updated', { time: fmtTime() });
      } catch (e) { main.querySelector('#stops').innerHTML = en ? `<div class="error">${esc(/^(TypeError|AbortError|TimeoutError)$/.test(e?.name) ? T('netError') : T('loadFail', { route }))}</div>` : errorBox(e); } // 英文：伺服器的錯誤訊息是中文，改說英文
    }
    const setUrl = () => { const qs = new URLSearchParams({ ...(myStop && { stop: myStop }), dir: String(data?.directions[dir]?.direction ?? dir), ...(en && { lang: 'en' }) }); history.replaceState(null, '', `${location.hash.split('?')[0]}?${qs}`); if (myStop) rememberRoute(city, route, { stop: myStop, dir: data?.directions[dir]?.direction ?? null, visit: false }); }; // 點了上車站：下次在「您常坐的」直接看這一站
    function paint({ fresh = false } = {}) {
      // 每 20 秒重畫：記下焦點在哪個站名或方向按鈕，畫完放回去（鍵盤與讀屏不會掉到頁首）
      const act = document.activeElement;
      const keep = keepSel(act);
      const dirs = main.querySelector('#dirs');
      dirs.innerHTML = data.directions.map((d, i) => `<button data-i="${i}" class="${i === dir ? 'on' : ''}" aria-pressed="${i === dir}">${esc(L.dir(d.label))}</button>`).join('');
      dirs.querySelectorAll('button').forEach((b) => (b.onclick = () => { dir = +b.dataset.i; sceneState = {}; setUrl(); paint(); }));
      const d = data.directions[dir] || data.directions[0];
      // 公車街景：有上車站才畫；公車依真實「還有幾站」停在路上（怎麼走到站牌交給導航）
      // 坐車中（行程中模式）：站牌換成下車站，公車往下車站開
      const me = myStop && d.stops.find((x) => x.stopName === myStop);
      const ride = riding(d);
      lastRiding = !!ride;
      paintScene(d);
      const stopsEl = main.querySelector('#stops');
      const before = fresh ? snapshot(stopsEl) : null; // 刷新：車從上一站滑到這一站
      stopsEl.innerHTML = `<div class="card list timeline">${d.stops.map((s) => `
        <div class="${s.plate ? 'here' : ''}${s.stopName === myStop ? ' me' : ''}">
          ${s.plate ? `<span class="ab-token sm go bus-pos" data-plate="${esc(s.plate)}" style="--c:#0f766e" role="img" aria-label="${esc(T('busHere'))}">${modeSvg('bus')}</span>` : ''}
          <div class="grow"><div class="title"><button type="button" class="stop-pick" data-stop="${esc(s.stopName)}" aria-label="${esc(T('stopPick', { stop: s.stopName }))}" aria-pressed="${s.stopName === myStop}">${esc(s.stopName)}</button>${s.stopName === myStop ? `<span class="me-tag">${esc(T('boardHere'))}</span>` : ''}${ride && (s.seq === ride.destSeq || (ride.destSeq == null && s.stopName === ride.dest)) ? `<span class="me-tag off">${esc(T('offHere'))}</span>` : ''}</div>${s.plate ? `<div class="plate">${esc(T('plateSoon', { plate: s.plate }))}</div>` : ''}</div>
          ${etaBadge(en ? { ...s, statusText: L.eta(s) } : s)}
        </div>`).join('')}</div>`;
      if (before) slide(stopsEl, before);
      // 點站名＝設成上車站（網址一起改，重新整理或分享都一樣；不觸發換頁）
      stopsEl.querySelectorAll('.stop-pick').forEach((b) => (b.onclick = () => {
        const had = otherWatches().length; // 換上車站前已經有提醒：提醒照舊，在上車站卡片上看得到、可以取消
        myStop = b.dataset.stop;
        setUrl();
        sceneState = {};
        paint();
        const card = main.querySelector('#focus .bus-focus');
        card?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
        card?.focus({ preventScroll: true }); // 焦點移到上車站卡片（按的站名按鈕已重畫）
        toast(T(had ? 'pickedKeep' : 'picked', { stop: myStop }));
      }));
      const hint = main.querySelector('#pick-hint');
      hint.textContent = T(me ? 'pickHintChange' : 'pickHint');
      paintFocus(d);
      if (keep) main.querySelector(keep)?.focus({ preventScroll: true });
    }
    /** 公車街景：有上車站才畫；坐車中站牌換成下車站 */
    function paintScene(d) {
      const me = myStop && d.stops.find((x) => x.stopName === myStop);
      const ride = riding(d);
      const at = ride ? d.stops.find((x) => x.seq === ride.destSeq) || d.stops.find((x) => x.stopName === ride.dest) : me;
      // 坐車中：下車站的「下一班」不一定是我這台（前面可能還有一台）；看得出是我這台才畫公車與站數，否則只寫剩多久。還沒上車也不畫（上車站之後第一台是前一班）
      const mine = !ride || (!notBoarded(ride) && at && busToDest(d.stops, d.stops.findIndex((x) => (ride.boardSeq != null ? x.seq === ride.boardSeq : x.stopName === myStop)), d.stops.indexOf(at)).where === 'ahead');
      const rail = at && mine && railOf(d, { seq: at.seq, etaSec: at.etaSec, status: at.status });
      const host = main.querySelector('#scene');
      if (!at) { host.replaceChildren(); return; }
      // 同一個街景跨更新沿用（sceneState.box）：已經放好就不再搬動（搬動會讓動畫重來）
      const el = busScene({ routeName: route, stopName: at.stopName, away: rail ? rail.away : null, etaSec: at.status === 0 ? at.etaSec : null, etaText: ride ? rideLeftShort(ride, T) : L.eta(at), state: sceneState, riding: !!ride, dataAt: loadedAt, lang });
      if (host.firstElementChild !== el || host.childElementCount !== 1) host.replaceChildren(el);
    }
    /** 重畫前記下焦點（站名、方向、上車站卡片裡的按鈕與選單），畫完放回去 */
    function keepSel(act) {
      if (!act || !main.contains(act)) return null;
      if (act.dataset?.stop != null) return `.stop-pick[data-stop="${CSS.escape(act.dataset.stop)}"]`;
      if (act.dataset?.i != null && act.closest?.('#dirs')) return `#dirs button[data-i="${act.dataset.i}"]`;
      if (act.id && act.closest?.('#focus')) return `#${CSS.escape(act.id)}`;
      if (act.dataset?.min != null) return `#focus [data-min="${act.dataset.min}"]`;
      if (act.dataset?.k && act.closest?.('#focus')) return `#focus [data-k="${act.dataset.k}"]`;
      return null;
    }
    /** 目前方向的方向值（TDX Direction；提醒存的是這個，不是陣列位置） */
    const curDir = () => data?.directions[dir]?.direction ?? dir;
    /** 坐車中：這條路線、這個方向、從目前上車站設的下車提醒（行程中模式） */
    function riding(d) {
      const a = alightWatch();
      return a && a.routeName === route && a.direction === (d.direction ?? dir) && a.board === myStop ? a : null;
    }
    /** 這條路線、但不是目前上車站（或方向）的提醒：換上車站後還看得到、可以取消 */
    function otherWatches() {
      const out = [];
      const w = host.arrivalWatch();
      if (w && w.routeName === route && (w.stop !== myStop || (w.direction != null && w.direction !== curDir()))) out.push({ kind: 'arrival', text: T('otherArrival', { stop: w.stop, n: w.minutes }), cancel: () => host.unwatchArrival() });
      const a = alightWatch();
      if (a && a.routeName === route && (a.board !== myStop || a.direction !== curDir())) out.push({ text: T('otherAlight', { stop: a.dest }), cancel: () => stopAlight() });
      return out;
    }
    /** 上車站：大字到站時間＋到站提醒（與問阿幫卡片共用同一個提醒） */
    function paintFocus(d) {
      const box = main.querySelector('#focus');
      const s = myStop && d.stops.find((x) => x.stopName === myStop);
      if (!s) { box.innerHTML = ''; return; }
      const w = host.arrivalWatch();
      const watching = w && w.routeName === route && w.stop === myStop && (w.direction == null || w.direction === (d.direction ?? dir));
      const live = !stale && s.status === 0 && s.etaSec != null; // 舊資料不給到站提醒（時間不準）
      const when = cardT(`busRoute.${host.arrivalNote?.() || 'whenOpenPage'}`);
      const others = otherWatches();
      const ride = riding(d);
      if (ride) { // 坐車中：大字是到下車站還要多久；不再顯示到站提醒按鈕（已經上車了）
        const pre = notBoarded(ride);
        box.innerHTML = `<div class="card bus-focus riding" tabindex="-1" aria-labelledby="focus-at"><span class="ab-token lg go" style="--c:#0f766e" aria-hidden="true">${modeSvg('bus')}</span><div class="sub" id="focus-at">${esc(T(pre ? 'ridingPre' : 'riding', { stop: myStop }))}</div><div class="big">${esc(rideLeftLine(ride, T))}</div></div>`;
        // 還有這條路線的到站提醒（例如恢復時兩個都在）：一樣看得到、可以取消
        const aw = host.arrivalWatch();
        const extra = [...others, ...(aw && aw.routeName === route && !others.some((x) => x.kind === 'arrival') ? [{ kind: 'arrival', text: T('otherArrivalRiding', { stop: aw.stop, n: aw.minutes }), cancel: () => host.unwatchArrival() }] : [])];
        if (extra.length) box.querySelector('.bus-focus').append(othersBlock(extra, d));
        box.querySelector('.bus-focus').append(alightBlock(d, s));
        return;
      }
      box.innerHTML = `<div class="card bus-focus" tabindex="-1" aria-labelledby="focus-at"><span class="ab-token lg${live ? ' go' : ''}" style="--c:#0f766e" aria-hidden="true">${modeSvg('bus')}</span><div class="sub" id="focus-at">${esc(T('focusAt', { stop: myStop }))}</div><div class="big">${esc(L.eta(s))}</div>
        ${watching && w.stuck ? `<div class="stuck"><p>${esc(cardT(`busRoute.stuck.${w.stuck}`, { route }))}</p><a class="btn" href="#/agent?q=${encodeURIComponent(w.trip?.to ? cardT('busRoute.stuckAskTo', { to: w.trip.to }) : cardT('busRoute.stuckAsk'))}">${esc(cardT('busRoute.stuckBtn'))}</a></div>` : ''}
        ${watching ? `<p class="ok" role="status">${esc(T(w.skip ? 'alertNext' : 'alertSet', { n: w.minutes, when }))}<button class="btn ghost" id="unwatch" type="button">${esc(T('alertCancel'))}</button></p>`
          : live ? `<div class="row">${[3, 5].map((n) => `<button class="btn" type="button" data-min="${n}">${esc(T('alertBtn', { n }))}</button>`).join('')}</div>` : ''}</div>`;
      if (others.length) box.querySelector('.bus-focus').append(othersBlock(others, d)); // 這條路線還有別站（或別方向）的提醒：寫出來、可以取消
      box.querySelector('.bus-focus').append(alightBlock(d, s));
      box.querySelectorAll('[data-min]').forEach((b) => (b.onclick = async () => {
        await host.watchArrival({ city, routeName: route, stop: myStop, direction: dir, minutes: Number(b.dataset.min), ...(en && { lang: 'en' }) }); // 英文頁：通知也用英文
        toast(T('alertToast', { route, stop: myStop, n: b.dataset.min }));
        paintFocus(data.directions[dir] || data.directions[0]);
      }));
      box.querySelector('#unwatch')?.addEventListener('click', () => { host.unwatchArrival(); toast(cardT('busRoute.alertCanceled')); paintFocus(d); });
    }
    /** 其他提醒：一行一個、可以取消 */
    function othersBlock(list, d) {
      const o = document.createElement('div');
      o.className = 'other-watch';
      list.forEach((x, i) => {
        const p2 = Object.assign(document.createElement('p'), { textContent: x.text });
        const c = Object.assign(document.createElement('button'), { type: 'button', className: 'btn ghost', textContent: T('cancel') });
        c.dataset.k = `other-${i}`;
        c.setAttribute('aria-label', T('cancelWhat', { text: x.text }));
        c.addEventListener('click', () => { x.cancel(); toast(T('canceled')); paintFocus(d); });
        p2.append(c);
        o.append(p2);
      });
      return o;
    }
    let pickedDest = null;
    /** 下車提醒：上車後（或車快到時）選下車站，快到時提醒（App 關著也會響）；進行中顯示剩多久與取消 */
    function alightBlock(d, me) {
      const wrap = document.createElement('div');
      wrap.className = 'alight';
      const a = alightWatch();
      const dirOf = d.direction ?? dir;
      if (a && a.routeName === route && a.direction === dirOf && a.board === myStop) {
        // 剩多久在上方大字（行程中模式），這裡只說會提醒；不加 live role（設定時的 toast 已念過）
        wrap.innerHTML = `<p class="ok">${esc(T('alightOn', { stop: a.dest }))}</p>${a.nativeFailed ? `<p class="note">${esc(T('alightNoPerm'))}</p>` : ''}`;
        const cancel = Object.assign(document.createElement('button'), { type: 'button', className: 'btn ghost', textContent: T('alightCancel') });
        cancel.dataset.k = 'alight-cancel';
        cancel.addEventListener('click', () => { stopAlight(); toast(T('alightCanceled')); paintFocus(d); });
        wrap.append(cancel);
        return wrap;
      }
      const after = d.stops.filter((x) => x.seq > me.seq);
      if (!after.length || stale) return wrap;
      wrap.innerHTML = `<label class="alight-pick"><span>${esc(T('alightPick'))}</span><select id="alight-dest">${after.map((x) => `<option value="${x.seq}"${x.seq === pickedDest ? ' selected' : ''}>${esc(x.stopName)}</option>`).join('')}</select></label>`;
      wrap.querySelector('select').addEventListener('change', (e) => { pickedDest = Number(e.target.value); }); // 每 20 秒重畫：選好的站保留
      const go = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: T('alightGo') });
      go.dataset.k = 'alight-go';
      go.addEventListener('click', async () => {
        const destSeq = Number(wrap.querySelector('#alight-dest').value);
        const dest = d.stops.find((x) => x.seq === destSeq)?.stopName;
        const est = rideEstimate(d.stops, me.seq, destSeq);
        if (!est || !dest) { toast(T('alightFail')); return; }
        const watching = await watchAlight({ city, routeName: route, direction: dirOf, board: myStop, boardSeq: me.seq, dest, destSeq, ...est, ...(en && { lang: 'en' }) }, (n, a2) => host.callTool(n, a2)); // 英文頁：下車通知也用英文
        // 已經上車：這條路線的到站提醒用不到了（不取消會在車上響「快到站」）
        const aw = host.arrivalWatch();
        const dropped = watching && aw && aw.routeName === route;
        if (dropped) host.unwatchArrival();
        if (watching) toast(T(dropped ? 'alightToastDropped' : 'alightToast', { stop: dest })); // 太近：設定當下已經提醒過，不再說「好」
        paintFocus(data.directions[dir] || data.directions[0]);
      });
      wrap.append(go);
      return wrap;
    }
    // 提醒開始、更新、結束：坐車中 ⇄ 等車中切換時全部重畫（時間軸標下車站）；平常只換上車站卡片與街景
    let lastRiding = false;
    const onWatch = () => {
      if (!data) return;
      const d = data.directions[dir] || data.directions[0];
      if (!!riding(d) !== lastRiding) { paint(); return; }
      const keep = keepSel(document.activeElement);
      paintScene(d);
      paintFocus(d);
      if (keep) main.querySelector(keep)?.focus({ preventScroll: true });
    };
    window.addEventListener('abang:alight-watch', onWatch);
    onCleanup(() => window.removeEventListener('abang:alight-watch', onWatch));
    window.addEventListener('abang:arrival-watch', onWatch);
    onCleanup(() => window.removeEventListener('abang:arrival-watch', onWatch));
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH);
    onCleanup(() => clearInterval(t));
  },
};

/** 站位即時到站 */
export const busStation = {
  title: '公車站',
  render({ main, params: [city, stationId], query, setTitle, setAction, toast, onCleanup }) {
    stationId = decodeURIComponent(stationId);
    const name = query.name || '公車站';
    setTitle(name);
    starAction(setAction, toast, { id: `station:${city}:${stationId}`, type: 'station', city, stationId, title: name, sub: '公車站', href: location.hash });
    main.innerHTML = `<div id="list">${loading()}</div><div class="updated" id="upd"></div><p class="sr-only" aria-live="polite" aria-atomic="true" id="sr"></p>`;
    const say = announcer(main.querySelector('#sr'));
    async function load() {
      try {
        const rows = await api.busStationEta(city, stationId);
        const stale = apiState.staleAt;
        say(stale ? '' : rows.slice(0, 3).map((r) => `${r.routeName} ${r.statusText}`).join('；'));
        main.querySelector('#list').innerHTML = rows.length
          ? `<div class="card list">${rows.map((r) => `
              <a href="#/bus/${city}/${encodeURIComponent(r.routeName)}">
                <div class="grow"><div class="title">${esc(r.routeName)}</div><div class="sub">${r.direction ? '返程' : '去程'}</div></div>${etaBadge(r)}
              </a>`).join('')}</div>`
          : empty('目前沒有到站資訊');
        main.querySelector('#upd').textContent = stale ? staleNote(stale) : `更新於 ${fmtTime()}・每 20 秒自動更新`;
      } catch (e) { main.querySelector('#list').innerHTML = errorBox(e); }
    }
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH);
    onCleanup(() => clearInterval(t));
  },
};

/** 收藏 */
export const favPage = {
  title: '收藏',
  render({ main }) {
    const l = favs.list();
    main.innerHTML = l.length
      ? `<div class="card list">${l.map((f) => `<a href="${esc(f.href)}"><div class="grow"><div class="title">${esc(f.title)}</div><div class="sub">${esc(f.sub)}</div></div>${chev}</a>`).join('')}</div>`
      : empty('還沒有收藏。在公車路線或站牌頁點右上角星號即可加入。');
  },
};
