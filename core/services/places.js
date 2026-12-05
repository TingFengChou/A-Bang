// 地點查詢（find_place，docs/MCP_TOOLS.md §7）：把「台北101」「北車」這類說法轉成座標。
// 順序：內建地標 core/data/landmarks.json（車站類標 source=station）→ 外部地理編碼（⚠️ 待 M1 驗證，尚未串接）。
// 不呼叫外部 API，live 與示範模式共用同一份資料。
import landmarks from '../data/landmarks.json' with { type: 'json' };
import towns from '../data/towns.json' with { type: 'json' };
import { resolveCity } from '../cities.js';
import { UserError, distanceM } from '../util.js';

export const MAX_RESULTS = 5;

/** 比對用：臺→台、去空白與常見標點、英文小寫（不去「站」，避免「西門站」對到「西門」） */
export const normPlace = (s = '') => String(s).replace(/臺/g, '台').replace(/[\s·・()（）「」]/g, '').toLowerCase();

const ITEMS = landmarks.items.map((x) => ({ ...x, keys: [x.name, ...x.aliases].map(normPlace) }));

/**
 * 行政區（2026-11-28 Claude 與 Antigravity 第十一輪）：「去新莊」「汐止會下雨嗎」以前查不到（內建地標沒有區）。
 * core/data/towns.json：365 區，代表點是那一區的戶政事務所（不是區的中心，名稱標「概略位置」）。認得的寫法：
 *   「新北市新莊區」「新北新莊區」「新北新莊」都認；「新莊區」「新莊」只在全台只有一個時認（中正區、中山區、東區要說縣市）；
 *   跟路名、日常用語撞的雙字短名（中山、信義、和平、成功…）只認有「區、鄉、鎮」的（Antigravity：「和平」「成功」不該變成區）。
 */
export const COMMON_SHORT = new Set(['中山', '中正', '信義', '仁愛', '和平', '成功', '大同', '光復', '復興', '民生', '三民', '新興', '中西', '太平', '清水', '新市', '長治', '永安']); // 也是常見路名或日常用語：要說「區、鄉、鎮」
const townShort = (t) => t.replace(/[區鄉鎮市]$/, '');
const countyShort = (c) => c.replace(/[市縣]$/, '');
const townCount = new Map();
for (const t of towns.items) townCount.set(t.town, (townCount.get(t.town) || 0) + 1);
export const TOWN_ITEMS = towns.items.map((t) => {
  const only = townCount.get(t.town) === 1, short = townShort(t.town), suffix = short !== t.town;
  // 沒寫詞尾的鄉鎮（資料是「臺東縣成功」）：名字本身就是短名，一樣要過護欄（「成功嶺」不是成功鎮）
  const keys = [`${t.county}${t.town}`, `${countyShort(t.county)}${t.town}`, ...(short.length >= 2 ? [`${countyShort(t.county)}${short}`] : []), ...(only && suffix ? [t.town] : []), ...(only && short.length >= 2 && !COMMON_SHORT.has(short) ? [short] : []), ...(!suffix && only ? ['鄉', '鎮', '市'].map((x) => `${t.town}${x}`) : [])]; // 沒寫詞尾的：「成功鎮」「卑南鄉」也認
  return { name: `${t.county}${t.town}`, county: t.county, town: t.town, city: t.city, lat: t.lat, lon: t.lon, kind: 'district', keys: [...new Set(keys.map(normPlace))] };
});
/** 座標所在的區（推估）：最近的戶政事務所代表點（全台 365 區，`towns.json`）；20 公里內都沒有回 null（外海）。
 *  沒有氣象署授權碼、測站查不到時的備援（2026-11-30 V 驗證 F1：台北以外的附近藥局、診所查不到） */
export const TOWN_NEAR_MAX_M = 20_000;
export function townNear({ lat, lon }) {
  let best = null, bestD = TOWN_NEAR_MAX_M;
  for (const t of TOWN_ITEMS) {
    const d = distanceM(lat, lon, t.lat, t.lon);
    if (d < bestD) { bestD = d; best = t; }
  }
  return best && { county: best.county, town: best.town, area: best.name, station: `${best.name}戶政事務所附近`, distanceM: Math.round(bestD), demo: false, byTown: true };
}
/** 查詢字完全對得上的區（「新莊」「新北新莊」「新莊區」）；全台不只一個的（「中正區」「大安區」）回全部，讓同名流程出題 */
export const townHits = (q) => { const hit = TOWN_ITEMS.filter((x) => x.keys.includes(q)); return hit.length ? hit : /[區鄉鎮]$/.test(q) ? TOWN_ITEMS.filter((x) => normPlace(x.town) === q) : []; };
const asTown = (x) => ({ name: x.name, lat: x.lat, lon: x.lon, city: x.city, source: 'district', kind: 'district', approx: true });

/**
 * 比對分數：3 名稱或別名完全相同、2 以查詢字開頭、1 互相包含（「我要去台北101」也能找到）；0 不相符。
 * @param {string} q 已正規化的查詢
 */
function score(item, q) {
  let best = 0;
  for (const k of item.keys) {
    if (k === q) return 3;
    if (k.startsWith(q)) best = Math.max(best, 2);
    else if (k.includes(q) || (k.length >= 2 && q.includes(k))) best = Math.max(best, 1);
  }
  return best;
}

/** 「土城站」「捷運土城站」「土城捷運站」「捷運土城」→ 站名「土城」；不是這種說法回 null */
const STATION_Q = /^(?:捷運|mrt)(.{1,12}?)(?:捷運)?站?$|^(.{1,12}?)(?:捷運)?站$/;
export const metroStationName = (q) => { const m = STATION_Q.exec(q); const n = m && (m[1] || m[2]); return n && !/車$/.test(n) ? n : null; }; // 「台北車站」「板橋車站」是火車站（地標）
/** 捷運站當地點（2026-11-29 實機「捷運土城站到土城醫院多遠」：內建地標沒有捷運站，find_place、plan_trip 都找不到） */
async function metroHits(metro, q, systems) {
  const n = metroStationName(q);
  if (!metro || !n) return [];
  const hits = [];
  for (const system of systems) {
    let list;
    try { list = await metro.stations({ system }); } catch { continue; } // 這個系統查不到就略過（TDX 額度、示範資料）
    for (const st of list) {
      if (normPlace(st.name) !== n || !Number.isFinite(st.lat)) continue;
      const name = /站$/.test(st.name) ? `捷運${st.name}` : `捷運${st.name}站`;
      if (hits.some((h) => h.name === name && distanceM(h.lat, h.lon, st.lat, st.lon) < 500)) continue; // 同一站在兩個系統（環狀線與北捷）只留一筆
      hits.push({ name: /站$/.test(st.name) ? `捷運${st.name}` : `捷運${st.name}站`, lat: st.lat, lon: st.lon, city: cityNear(st), source: 'station', kind: 'station' });
    }
  }
  return hits;
}

/**
 * @param {{ metro?: { stations: Function }, metroSystems?: string[], bus?: { stationsNamed: Function } }} [deps] 有捷運服務時，地標找不到的「X站」「捷運X站」改查捷運站；再找不到用同名公車站牌（概略位置）
 */
export function createPlaceServices({ metro = null, metroSystems = [], bus = null, geocode = null } = {}) {
  return {
    /**
     * @param {{ query: string, city?: string, limit?: number }} p
     * @returns {Promise<Array<{ name: string, lat: number, lon: number, city: string, source: 'landmark'|'station'|'busstop'|'geocode'|'district', kind: string, approx?: boolean }>>}
     */
    async find({ query, city, limit = MAX_RESULTS }) {
      const q = normPlace(query);
      if (!q) throw new UserError('請提供要找的地點名稱，例如「台北101」或「高雄車站」');
      let c = null;
      if (city) {
        c = resolveCity(city);
        if (!c) throw new UserError(`無法辨識縣市「${city}」，可用 Taipei、台北市、臺北 等寫法`);
      }
      // 有「區、鄉、鎮」詞尾（「大安區」）：區名優先，不被大安站搶走（Antigravity 第十一輪）
      const towns0 = townHits(q).filter((x) => !c || x.city === c.city);
      if (towns0.length && /[區鄉鎮]$/.test(q)) return towns0.slice(0, Math.min(limit, MAX_RESULTS)).map(asTown);
      const scored = ITEMS
        .filter((x) => !c || x.city === c.city)
        .map((x) => ({ x, s: score(x, q) }))
        .filter((r) => r.s > 0);
      const weak = scored.length > 0 && scored.every((r) => r.s === 1); // 只有部分相符（「板橋高中」只對到「板橋」）
      const marks = scored
        // 分數高優先；同分時車站優先（行程起訖最常用），再取名稱短的（較精準）
        .sort((a, b) => b.s - a.s || (b.x.kind === 'station') - (a.x.kind === 'station') || a.x.name.length - b.x.name.length)
        .slice(0, Math.min(limit, MAX_RESULTS))
        .map(({ x }) => ({
          name: x.name, lat: x.lat, lon: x.lon, city: x.city,
          source: x.kind === 'station' ? 'station' : 'landmark', kind: x.kind,
        }));
      const n = Math.min(limit, MAX_RESULTS);
      const saidMetro = /捷運|mrt/.test(q);
      if (!marks.length || saidMetro) { // 地標找不到、或明講捷運：查捷運站（明講捷運時排在地標前面）
        const st = (await metroHits(metro, q, metroSystems)).filter((x) => !c || x.city === c.city);
        if (st.length) return [...st, ...marks.filter((m) => !st.some((x) => x.name === m.name))].slice(0, n);
      }
      if ((!marks.length || weak) && q.length >= 3 && !towns0.length) {
        // 地標、捷運站都沒有（或地標只對到一部分）：完全同名的公車站牌當概略位置（「土城醫院」）
        const g = bus?.stationsNamed ? await bus.stationsNamed({ name: query.trim(), city: c?.city }).catch(() => []) : [];
        if (g.length) return [...g.map((x) => ({ name: x.name, lat: x.lat, lon: x.lon, city: x.city, source: 'busstop', kind: 'busstop', approx: true })), ...marks].slice(0, n);
        // 站牌也沒有：TDX 地標名稱轉座標（「板橋高中」→ 板橋高中地下停車場；只收名稱包含查詢字的，用 1 次額度、快取 7 天）
        const m = geocode?.markname ? await geocode.markname(query.trim()).catch(() => null) : null;
        if (m && (!c || cityNear(m) === c.city)) return [{ name: query.trim(), lat: m.lat, lon: m.lon, city: cityNear(m), source: 'geocode', kind: 'geocode', ...(m.address && { address: m.address }), markName: m.name }, ...marks].slice(0, n);
      }
      return marks.length ? marks : towns0.slice(0, n).map(asTown); // 地標找不到才用區（「去新莊」）
    },
  };
}

/**
 * 把「座標或地名」轉成 { name, lat, lon }（traffic_status、plan_trip 共用）。
 * @param {{ find: Function }} places createPlaceServices() 的結果
 * @param {{ lat: number, lon: number, name?: string } | string} x
 */
export async function resolvePoint(places, x) {
  if (typeof x === 'string') {
    const [p] = await places.find({ query: x });
    if (!p) throw new UserError(`找不到「${x}」，請改用座標或更完整的地名（例如「台中車站」）`);
    return { name: p.kind === 'busstop' ? `${p.name}（站牌位置）` : p.approx ? `${p.name}（概略位置）` : p.name, lat: p.lat, lon: p.lon }; // 同名公車站牌估的位置標「站牌位置」（2026-11-29） // 區的代表點是戶政事務所：照實說是概略位置（Antigravity 第十一輪）
  }
  return { name: x.name || `${x.lat.toFixed(4)}, ${x.lon.toFixed(4)}`, lat: x.lat, lon: x.lon };
}

/**
 * 座標所在的縣市（用最近的內建地標推估；40 公里內都沒有地標回 null）。給只有裝置定位、沒說縣市的查詢用（例：「307 到哪了？」）。
 * @returns {string|null} 縣市代碼（例 Taipei）
 */
export function cityNear({ lat, lon }) {
  let best = null, bestD = 40_000;
  for (const x of ITEMS) {
    const d = distanceM(lat, lon, x.lat, x.lon);
    if (d < bestD) { bestD = d; best = x; }
  }
  return best?.city ?? null;
}

/** 測試與資料檢查用 */
export const LANDMARKS = landmarks;
