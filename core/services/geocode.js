// 地標名稱轉座標（2026-11-30，F12 的後續）：內建地標、捷運站、同名公車站牌都沒有時，問 TDX 地理編碼。
// 端點與實測見 DATA_SOURCES.md §5：/advanced/V3/Map/GeoCode/Coordinate/Markname/{名稱}，回多筆 { Name, Address, Geometry: 'POINT (經度 緯度)' }，
// 第一筆不一定是本體（「台北101」第一筆是中華電信台北101服務中心）→ 只收名稱包含查詢字的、取名稱最短的；都不包含就當查不到（不亂猜）。
// 每次查詢算 1 次 TDX 額度：結果（含查不到）快取 7 天。
import { cacheOf } from './tdx-cache.js';
import { normName } from '../util.js';

export const GEOCODE_TTL = 7 * 86400;
const POINT = /POINT\s*\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)/i;

/** TDX 回應 → 最符合的一筆 { name, address, lat, lon }；沒有名稱包含查詢字的回 null */
export function pickMark(rows, query) {
  const q = normName(query);
  const list = (Array.isArray(rows) ? rows : [])
    .map((r) => { const m = POINT.exec(String(r?.Geometry || '')); return m && r?.Name ? { name: String(r.Name).trim(), address: String(r.Address || '').trim(), lat: +m[2], lon: +m[1] } : null; })
    .filter((r) => r && Number.isFinite(r.lat) && Number.isFinite(r.lon) && r.lat > 21 && r.lat < 27 && r.lon > 117 && r.lon < 123 && normName(r.name).includes(q));
  return list.sort((a, b) => a.name.length - b.name.length)[0] || null;
}

export function createGeocodeServices(tdx) {
  const { cached } = cacheOf(tdx);
  return {
    /** @returns {Promise<{ name, address, lat, lon } | null>} */
    async markname(query) {
      const q = String(query || '').trim();
      if (q.length < 3) return null;
      const hit = await cached(`geocode-mark-${normName(q)}`, GEOCODE_TTL, async () => ({ hit: pickMark(await tdx.get(`/advanced/V3/Map/GeoCode/Coordinate/Markname/${encodeURIComponent(q)}`, {}, 60), q) }));
      return hit?.hit || null;
    },
  };
}

/** 示範（介面相同）：沒有 TDX，查不到 */
export function createMockGeocodeServices() {
  return { async markname() { return null; } };
}
