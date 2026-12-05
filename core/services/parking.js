// 停車場（2026-11-22 產品負責人「要搭配停車場資訊更好」）：自己開車時，目的地附近的路外停車場與剩餘車位。
// TDX：/basic/v1/Parking/OffStreet/CarPark/City/{City}（$spatialFilter 附近；靜態，1 天）＋ ParkingAvailability（$filter 站 ID；即時 60 秒）。
// ⚠️ 2026-11-23 實測：台北市、新北市的 CarPark 清單是空的（只有空位、沒有座標）→ 這兩市改用市府開放資料（parking-open.js）；
// 台北市空位仍走 TDX（ID 相同），新北市空位用新北開放資料。其他縣市（桃園、台中、高雄、台南…）照舊用 TDX。查不到就回空清單，畫面照實說沒有資料。
import { assertLatLon, distanceM, zh, arr } from '../util.js';
import { cacheOf, rawOpts, STATIC_TTL } from './tdx-cache.js';
import { cityNear } from './places.js';
import { createOpenParkingSource, OPEN_PARKING_CITIES, motorFareOf } from './parking-open.js';

/** 找多遠內的停車場（公尺） */
export const PARKING_RADIUS_M = 600;
/** 最多列幾個 */
export const PARKING_MAX = 5;
/** 空位即時資料快取（秒） */
export const AVAIL_TTL = 60;

const pos = (p) => (Number.isFinite(p?.PositionLat) && Number.isFinite(p?.PositionLon) ? { lat: p.PositionLat, lon: p.PositionLon } : null);
/** TDX CarPark → 正規化（防禦性解析：欄位缺就省略） */
export function normCarPark(x) {
  const p = pos(x?.CarParkPosition);
  if (!x?.CarParkID || !p) return null;
  const motorFare = motorFareOf(x.FareDescription); // 收費說明有機車價格＝有機車格（TDX 其他縣市的即時資料多半只有汽車，2026-11-29 桃園實測）
  return { id: String(x.CarParkID), name: zh(x.CarParkName) || String(x.CarParkID), ...p, ...(x.Address && { address: String(x.Address) }), ...(x.FareDescription && { fare: String(x.FareDescription).slice(0, 80) }), ...(motorFare && { motorFare }), live: x.LiveOccuppancyAvailable === 1 };
}
/** 空位：AvailableSpaces（< 0 或缺＝不知道）；Availabilities 裡 SpaceType 2 是機車（2026-11-29 實測：台北峨眉立體 機車 1653 格剩 559） */
export function normAvail(list) {
  const out = new Map();
  const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
  for (const a of arr(list)) {
    if (!a?.CarParkID) continue;
    const m = arr(a.Availabilities).find((x) => Number(x?.SpaceType) === 2);
    const motor = m && { available: num(m.AvailableSpaces), ...(num(m.NumberOfSpaces) != null && { total: num(m.NumberOfSpaces) }) };
    out.set(String(a.CarParkID), { available: num(a.AvailableSpaces), ...(num(a.TotalSpaces) != null && { total: num(a.TotalSpaces) }), full: a.FullStatus === 1, ...(motor && { motor }) });
  }
  return out;
}
/** 汽車查詢：小型車 0 格的（只收機車）不列 */
const forCar = (l) => l.total !== 0;
/** 機車查詢：有機車格的（清單的格數或即時資料有機車）；改成機車的空位、格數、收費 */
const hasMotor = (l) => l.motorTotal > 0 || l.motor?.total > 0 || l.motor?.available != null || !!l.motorFare;
export function motorView(l) {
  const total = l.motor?.total ?? l.motorTotal;
  const available = l.motor?.available ?? null;
  return { ...l, available, ...(total != null ? { total } : { total: undefined }), full: available === 0, fare: l.motorFare || undefined };
}
/**
 * 收費說明裡的每小時價格（小型車；有平日／假日時取第一個）：「計時：小型車週一至週五100元/時」→ 100、「每小時30元」→ 30；讀不出來回 null。
 * 開車方案的停車費用它（2026-11-29：原本一律估 40 元，101 實際 90～100 元）。
 */
export function hourlyFare(fare) {
  const s = String(fare || '').replace(/\s+/g, '');
  const m = /(\d{2,4})元[/／]?(?:每)?(?:小)?時/.exec(s) || /每(?:小)?時(\d{2,4})元/.exec(s) || /(\d{2,4})元[/／]1?小?時/.exec(s);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 && n <= 1000 ? n : null;
}
const noRoom = (l) => (l.available === 0 || l.full === true ? 1 : 0);
/** 依距離排序、有空位的優先（知道沒空位的放後面） */
export function rankLots(lots, to, max = PARKING_MAX) {
  return lots.map((l) => ({ ...l, distanceM: Math.round(distanceM(to.lat, to.lon, l.lat, l.lon)) }))
    .filter((l) => l.distanceM <= PARKING_RADIUS_M)
    .sort((a, b) => noRoom(a) - noRoom(b) || a.distanceM - b.distanceM)
    .slice(0, max);
}
/** 查 TDX 即時資料前先多看幾個（機車要看了空位才知道有沒有機車格） */
const PRE_MAX = 15;

/**
 * @param {object} tdx
 * @param {{ od?: { get: Function } | null }} [opts] od：免金鑰開放資料 client；有才用台北市、新北市的市府資料
 */
export function createParkingServices(tdx, { od = null } = {}) {
  const { cached } = cacheOf(tdx);
  const open = od ? createOpenParkingSource(od) : null;
  const tdxAvail = async (c, near) => {
    const ids = near.filter((l) => l.live && /^[\w-]+$/.test(l.id)).map((l) => `'${l.id}'`); // ID 會放進 OData 篩選：只收英數字
    if (!ids.length) return new Map();
    const v = await tdx.get(`/basic/v1/Parking/OffStreet/ParkingAvailability/City/${c}`, { $filter: `CarParkID in (${ids.join(',')})` }, AVAIL_TTL).catch(() => null);
    return normAvail(v?.ParkingAvailabilities ?? v);
  };
  return {
    parking: {
      /** 伺服器啟動後先下載台北市、新北市的停車場清單（台北約 2.9 MB：第一次查才下載會超過 2.5 秒的等待，那一次就沒有停車場） */
      warm: open ? () => Promise.allSettled(OPEN_PARKING_CITIES.map((c) => open.lots(c))) : null,
      /**
       * 附近的停車場（含剩餘車位，查得到才有）；vehicle 'motor'＝機車格（2026-11-29：空位、格數、收費都換成機車的）
       * @returns {Promise<{ city: string|null, lots: Array<object>, noData?: boolean, vehicle: 'car'|'motor' }>}
       */
      async nearby({ lat, lon, city, vehicle = 'car' }) {
        [lat, lon] = assertLatLon(lat, lon);
        const motor = vehicle === 'motor';
        const c = city || cityNear({ lat, lon });
        if (!c) return { city: null, lots: [], noData: true, vehicle };
        const view = (list) => (motor ? list.filter(hasMotor).map(motorView) : list.filter(forCar));
        if (open && OPEN_PARKING_CITIES.includes(c)) {
          // 台北市、新北市：整市清單（1 天）裡挑 600 公尺內的；空位台北走 TDX、新北走開放資料（查不到空位照列停車場，只是不知道剩幾位；新北機車沒有即時空位）
          const all = await open.lots(c);
          const near = rankLots(motor ? all.filter(hasMotor) : all.filter(forCar), { lat, lon });
          if (!near.length) return { city: c, lots: [], noData: !rankLots(all, { lat, lon }, 1).length, vehicle };
          const avail = c === 'Taipei' ? await tdxAvail(c, near) : motor ? new Map() : await open.availability(c).catch(() => new Map());
          return { city: c, lots: rankLots(view(near.map((l) => ({ ...l, ...(avail.get(l.id) || {}) }))), { lat, lon }), vehicle };
        }
        const key = `parking-${c}-${lat.toFixed(3)}-${lon.toFixed(3)}`; // 約 100 公尺一格
        const lots = await cached(key, STATIC_TTL, async (o) => {
          const r = await tdx.get(`/basic/v1/Parking/OffStreet/CarPark/City/${c}`, { $spatialFilter: `nearby(${lat},${lon},${PARKING_RADIUS_M})` }, 60, rawOpts(o));
          return arr(r?.CarParks ?? r).map(normCarPark).filter(Boolean);
        });
        if (!lots.length) return { city: c, lots: [], noData: true, vehicle };
        const near = rankLots(lots, { lat, lon }, motor ? PRE_MAX : PARKING_MAX);
        const avail = await tdxAvail(c, near);
        return { city: c, lots: rankLots(view(near.map((l) => ({ ...l, ...(avail.get(l.id) || {}) }))), { lat, lon }), vehicle };
      },
    },
  };
}
