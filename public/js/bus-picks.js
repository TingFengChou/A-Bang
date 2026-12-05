// 公車頁「您常坐的」與「您附近」（2026-11-29 Austin：公車頁要依常用公車與所在位置給更豐富的建議）。
// 只放純函式（node:test 可測），畫面在 pages/bus.js。資料都在這支手機：固定通勤方式、收藏、最近查過（含上車站與次數），不上傳。

/** 最近查過最多記幾條 */
export const RECENT_MAX = 8;
/** 「您常坐的」最多幾條、其中幾條查即時到站（每條一次 TDX 請求；附近站牌另外 2 次） */
export const PICKS_MAX = 4;
export const LIVE_MAX = 2;

const okCity = (c) => typeof c === 'string' && /^[A-Za-z]+$/.test(c);
const okRoute = (r) => typeof r === 'string' && r.trim().length > 0 && r.length <= 20;

/** 存在手機的最近查過（壞掉的資料當作沒有） */
export function recentList(v) {
  return Array.isArray(v) ? v.filter((r) => r && okCity(r.city) && okRoute(r.route)).map((r) => ({
    city: r.city, route: r.route,
    ...(typeof r.stop === 'string' && r.stop && { stop: r.stop }),
    ...(Number.isInteger(r.dir) && { dir: r.dir }),
    n: Number.isInteger(r.n) && r.n > 0 ? r.n : 1,
  })) : [];
}

/**
 * 記下查過的路線：最新的在前、次數加一；有上車站（時間軸點的站、問阿幫帶來的站）一起記，下次直接看那一站。
 * @param {Array<object>} saved 原本的清單
 * @param {{ city: string, route: string, stop?: string|null, dir?: number|null, visit?: boolean }} r visit：打開頁面（次數加一）；false＝只更新上車站
 */
export function nextRecent(saved, { city, route, stop = null, dir = null, visit = true }) {
  const list = recentList(saved);
  if (!okCity(city) || !okRoute(route)) return list; // 網址被改過就不記
  const old = list.find((x) => x.city === city && x.route === route);
  const item = {
    city, route,
    ...((stop || old?.stop) && { stop: stop || old.stop }),
    ...(stop ? (Number.isInteger(dir) && { dir }) : (old?.dir != null && { dir: old.dir })),
    n: (old?.n || 0) + (visit || !old ? 1 : 0),
  };
  return [item, ...list.filter((x) => x !== old)].slice(0, RECENT_MAX);
}

/**
 * 「您常坐的」：固定通勤方式的公車段 → 收藏的路線 → 查過兩次以上的（次數多的在前）→ 最近查過的；同一條只列一次。
 * @param {{ commute?: { legs?: Array<object> }|null, favs?: Array<object>, recent?: Array<object> }} o
 * @returns {Array<{ city: string, route: string, stop?: string, dir?: number, why: string }>}
 */
export function busPicks({ commute = null, favs = [], recent = [] } = {}, max = PICKS_MAX) {
  const out = [];
  const seen = new Set();
  const add = (p) => {
    if (!okCity(p.city) || !okRoute(p.route)) return;
    const k = `${p.city}|${p.route}`;
    if (seen.has(k)) { // 已經在清單：補上車站（收藏沒有站、最近查過有）
      const had = out.find((x) => `${x.city}|${x.route}` === k);
      if (had && !had.stop && p.stop) Object.assign(had, { stop: p.stop, ...(p.dir != null && { dir: p.dir }) });
      return;
    }
    seen.add(k);
    out.push(p);
  };
  const rec = recentList(recent);
  const stopOf = (city, route) => rec.find((r) => r.city === city && r.route === route);
  for (const leg of commute?.legs || []) {
    if (leg?.mode !== 'bus') continue;
    add({ city: leg.city, route: leg.route, ...(leg.stop && { stop: leg.stop }), ...(Number.isInteger(leg.direction) && { dir: leg.direction }), why: '固定通勤' });
  }
  for (const f of favs || []) {
    const m = f?.type === 'route' && /^route:([A-Za-z]+):(.+)$/.exec(String(f.id || ''));
    if (!m) continue;
    const r = stopOf(m[1], m[2]);
    add({ city: m[1], route: m[2], ...(r?.stop && { stop: r.stop }), ...(r?.dir != null && { dir: r.dir }), why: '收藏' });
  }
  for (const r of [...rec].filter((x) => x.n >= 2).sort((a, b) => b.n - a.n)) add({ city: r.city, route: r.route, ...(r.stop && { stop: r.stop }), ...(r.dir != null && { dir: r.dir }), why: `查過 ${r.n} 次` });
  for (const r of rec) add({ city: r.city, route: r.route, ...(r.stop && { stop: r.stop }), ...(r.dir != null && { dir: r.dir }), why: '最近查過' });
  return out.slice(0, max);
}

const rad = (d) => (d * Math.PI) / 180;
/** 兩點距離（公尺） */
export function distM(a, b) {
  const x = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(x));
}

/** 太遠的站牌不叫「離您最近」（走 1.5 公里以上就不是走過去等的那一站） */
export const NEAR_STOP_MAX_M = 1500;

/**
 * 這條路線要看哪一站：記得的上車站（同方向優先）→ 離您最近的站（兩個方向都有時挑車比較快到的）→ 都沒有就不說站。
 * @param {{ directions: Array<{ direction: number, label: string, stops: Array<object> }> }} data api.busEta 的結果
 * @param {{ stop?: string, dir?: number, pos?: { lat: number, lon: number }|null }} want
 * @returns {{ stopName: string, label: string, direction: number, etaSec: number|null, status: number, statusText: string, distM?: number, near?: true }|null}
 */
export function focusStop(data, { stop = null, dir = null, pos = null } = {}) {
  const dirs = Array.isArray(data?.directions) ? data.directions : [];
  const pack = (d, s, extra = {}) => ({ stopName: s.stopName, label: d.label, direction: d.direction, etaSec: s.etaSec ?? null, status: s.status ?? 1, statusText: s.statusText || '', ...extra });
  if (stop) {
    const order = [...dirs].sort((a, b) => (a.direction === dir ? -1 : 0) - (b.direction === dir ? -1 : 0));
    for (const d of order) {
      const s = (d.stops || []).find((x) => x.stopName === stop);
      if (s) return pack(d, s);
    }
  }
  if (pos && Number.isFinite(pos.lat)) {
    const near = dirs.map((d) => {
      let best = null;
      for (const s of d.stops || []) {
        if (!Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
        const m = distM(pos, s);
        if (!best || m < best.m) best = { s, m };
      }
      return best && best.m <= NEAR_STOP_MAX_M ? { d, ...best } : null;
    }).filter(Boolean);
    if (!near.length) return null;
    const closest = Math.min(...near.map((x) => x.m));
    // 同一個站牌附近（兩個方向的站差不到 150 公尺）：挑車比較快到的方向；否則挑近的
    const cand = near.filter((x) => x.m - closest <= 150);
    const soon = (x) => (x.s.status === 0 && Number.isFinite(x.s.etaSec) ? x.s.etaSec : Infinity);
    cand.sort((a, b) => soon(a) - soon(b) || a.m - b.m);
    const x = cand[0];
    return pack(x.d, x.s, { distM: Math.round(x.m), near: true });
  }
  return null;
}

/**
 * 附近站牌的路線裡，哪些是您常坐的（站牌列標出來：「307 您常坐」）。
 * @param {Array<{ routes?: string[] }>} stations
 * @param {Array<{ route: string }>} picks
 */
export function markMine(stations, picks) {
  const mine = new Set((picks || []).map((p) => p.route));
  return (stations || []).map((s) => ({ ...s, mine: (s.routes || []).filter((r) => mine.has(r)) }));
}

/** 附近站牌：最近的 3 個（同名的站牌只留最近的那一個，對面站牌另外列太擠） */
export function nearStations(rows, max = 3) {
  const seen = new Set();
  const out = [];
  for (const s of [...(rows || [])].sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))) {
    if (!s?.name || seen.has(s.name)) continue;
    seen.add(s.name);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

/** 站牌的下幾班：有預估時間的在前（已經排好），未發車、末班駛離的不列；最多 4 班 */
export function nextArrivals(rows, max = 4) {
  return (rows || []).filter((r) => r && r.status === 0 && Number.isFinite(r.etaSec)).slice(0, max);
}
