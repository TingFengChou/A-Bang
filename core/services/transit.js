// 大眾運輸服務（真實 TDX 版）：把 TDX 原始資料正規化成 App / MCP 共用的格式
// TDX 基本會員每分鐘 5 次（docs/DATA_SOURCES.md §1.1）：靜態資料（站牌、站序、車站）存檔共用，即時資料整個縣市一次取、30 秒共用。
import { resolveCity, cityFromUID } from '../cities.js';
import { distanceM, busStatusText, minutesBetween, normName, todayTW, isDate, assertLatLon, UserError, zh, enField, odataStr as q } from '../util.js';
import { pathFromWkt, thinPath } from '../geo.js';
import { normGeneralTimetable } from '../rail-journeys.js';
import { matchDirect, commonRoutes, DIRECT_RADIUS_M, DIRECT_STATIONS } from './bus-direct.js';
import { cacheOf, rawOpts, nonEmpty, STATIC_TTL } from './tdx-cache.js';
import { INDEX_CITIES, ETA_TTL, BIKE_TTL, STALE_SEC, transitKey as key, transitLoaders, normRouteStops, stopOfRoutePath, normBikeStation, etaIndex, bikeIndex } from './transit-data.js';

const COVER_M = 1500; // 本機站牌資料離這個點最近的站超過這個距離，視為沒涵蓋（改問 TDX NearBy）

/** 高鐵、台鐵車站（存檔，預熱） */
export const railLoaders = {
  thsrStations: (tdx) => async (o) => nonEmpty((await tdx.get('/basic/v2/Rail/THSR/Station', { $select: 'StationID,StationName,StationPosition' }, 60, rawOpts(o)))
    .map((s) => ({ id: s.StationID, name: zh(s.StationName), ...enField('nameEn', s.StationName), ...stationPos(s) })), '高鐵車站'),
  traStations: (tdx) => async (o) => {
    const j = await tdx.get('/basic/v3/Rail/TRA/Station', { $select: 'StationID,StationName,StationPosition' }, 60, rawOpts(o));
    return nonEmpty((j.Stations || j).map((s) => ({ id: s.StationID, name: zh(s.StationName), ...enField('nameEn', s.StationName), ...stationPos(s) })), '台鐵車站');
  },
  // 台鐵定期時刻表（約 950 班、原始約 4 MB；只留站代碼與時間）：算要換車的走法（core/services/rail-trips.js）。
  // 2026-11-23 實測：DailyTrainTimetable/TrainDate、Today 都回空陣列（來源停在 11-20），定期時刻表有資料
  traGeneral: (tdx) => async (o) => nonEmpty(normGeneralTimetable(await tdx.get('/basic/v3/Rail/TRA/GeneralTrainTimetable', {}, 60, rawOpts(o)), traTypeName), '台鐵定期時刻表'),
};
/** 台鐵車站清單裡環島行程用的虛擬站（「臺北-環島」） */
export const ROUND_ISLAND = /-環島$/;
/** 台鐵車種名稱：「自強(3000)(EMU3000 型電車)」→「自強」 */
const traTypeName = (n) => zh(n).replace(/\(.*\)/, '');
export function railWarmSteps(tdx) {
  const { cached } = cacheOf(tdx);
  return [['thsr-stations', 'thsrStations'], ['tra-stations', 'traStations'], ['tra-general', 'traGeneral']].map(([k, kind]) => ({ key: k, ttl: STATIC_TTL, run: (o) => cached(k, STATIC_TTL, railLoaders[kind](tdx), { ...o, force: true }) }));
}

/**
 * @param {object} tdx core/tdx-client.js（測試可給只有 get() 的假物件）
 * @param {{ cities?: string[] }} [opts] cities：預熱過、可在本機查附近站牌的縣市
 */
export function createTransitServices(tdx, { cities = INDEX_CITIES } = {}) {
  const { cached, stored, meta } = cacheOf(tdx);
  const storedOf = (kind, city) => stored(key[kind](city), STATIC_TTL, transitLoaders[kind](tdx, city)).catch(() => undefined);
  const unlistedGate = createUnlistedGate({ now: () => tdx.now?.() ?? Date.now() });

  /**
   * 這個點有沒有預熱過的公車站牌資料涵蓋：最近的站在 1.5 公里內，且站位實際所在的縣市（LocationCityCode）也預熱過
   * （例：基隆市區有新北路線的站，但基隆自己的路線沒預熱 → 不算涵蓋，改問 TDX）。
   * @returns {Promise<{ lists: Array<Array<object>>, loc: string|null } | null>}
   */
  async function coveredBy(lat, lon) {
    const loaded = (await Promise.all(cities.map(async (city) => ({ city, list: await storedOf('busStations', city) })))).filter((x) => Array.isArray(x.list) && x.list.length);
    if (!loaded.length) return null;
    let best = null;
    for (const { list } of loaded) for (const s of list) {
      const m = distanceM(lat, lon, s.lat, s.lon);
      if (!best || m < best.m) best = { m, s };
    }
    if (!best || best.m > COVER_M) return null;
    const codes = new Set(loaded.map((x) => resolveCity(x.city)?.code));
    if (best.s.loc && !codes.has(best.s.loc)) return null;
    return { lists: loaded.map((x) => x.list), loc: best.s.loc };
  }

  // ───────── 公車 ─────────
  /** 路線站序：預熱過的整個縣市資料優先，沒有就逐條查（存檔） */
  async function routeStops(city, routeName) {
    const all = await storedOf('busRoutes', city);
    const hit = Array.isArray(all) ? all.filter((d) => d.name === routeName) : [];
    if (hit.length) return hit;
    // 預熱的清單裡沒有（新路線、清單比較舊）或沒預熱：逐條查（空結果不存檔）
    return cached(key.busRoute(city, routeName), STATIC_TTL, async (o) => normRouteStops(await tdx.get(
      `${stopOfRoutePath(city)}/${encodeURIComponent(routeName)}`, { $filter: `RouteName/Zh_tw eq '${q(routeName)}'` }, 60, rawOpts(o))));
  }
  /** 路線形狀（存檔）；端點失敗回 null，不影響到站資料 */
  const routeShapeOf = (city, routeName) => cached(key.busShape(city, routeName), STATIC_TTL, async (o) => routeShape(await tdx.get(
    `/basic/v2/Bus/Shape/City/${city}/${encodeURIComponent(routeName)}`, { $filter: `RouteName/Zh_tw eq '${q(routeName)}'` }, 60, rawOpts(o)))).catch(() => null);
  /** 整個縣市的公車預估到站（30 秒，所有路線、所有人共用；額度快用完時用 60 秒內的舊資料） */
  const cityEta = (city) => meta(`/basic/v2/Bus/EstimatedTimeOfArrival/City/${city}`, { $select: 'RouteUID,Direction,StopUID,EstimateTime,StopStatus,PlateNumb,NextBusTime' }, ETA_TTL, { staleSec: STALE_SEC });

  const bus = {
    /** 依關鍵字搜尋路線 */
    async searchRoutes({ city, keyword }) {
      const c = mustCity(city);
      // 預熱過的路線清單（每天更新）：在本機篩，不打 TDX——每個不同的關鍵字都打一次會把每分鐘 5 次額度用光（V8-1 安全審查）
      const meta = await storedOf('busMeta', c.city);
      if (Array.isArray(meta) && meta.length) {
        const k = String(keyword || '').trim();
        return meta.filter((r) => r.name && (!k || r.name.includes(k))).slice(0, 30).map((r) => ({ city: c.city, routeName: r.name, departure: r.dep, destination: r.dest }));
      }
      const rows = await tdx.get(`/basic/v2/Bus/Route/City/${c.city}`, {
        $select: 'RouteName,DepartureStopNameZh,DestinationStopNameZh',
        $filter: `contains(RouteName/Zh_tw,'${q(keyword)}')`,
        $top: 30,
      }, 3600);
      return rows.map((r) => ({
        city: c.city, routeName: zh(r.RouteName), ...enField('routeNameEn', r.RouteName),
        departure: r.DepartureStopNameZh, destination: r.DestinationStopNameZh,
      }));
    },

    /**
     * 單一路線各站到站時間（含去返程）。
     * 站序：預熱的縣市資料或逐條查（存檔）；到站：整個縣市一份（30 秒共用）；shape: false 時不查形狀（plan_trip 用不到）。
     * updatedAt：到站資料實際取得的時間（額度快用完時可能是不到一分鐘前的舊資料，stale: true）
     */
    async routeEta({ city, routeName, shape = true }) {
      const c = mustCity(city);
      // 預熱的路線清單（每天更新）裡沒有這個名稱：新路線、清單比較舊時仍逐條查（審查建議 7），但亂填的名稱不能把每分鐘 5 次額度用光（架構第三輪 #1）——
      // 清單外的名稱全站每分鐘最多查 1 次、查不到的記 10 分鐘，形狀等找到站序才查
      const notFound = () => new UserError(`${c.name}找不到路線「${routeName}」`);
      const all = await storedOf('busRoutes', c.city);
      const unlisted = Array.isArray(all) && all.length > 0 && !all.some((d) => d.name === routeName);
      if (unlisted && !unlistedGate.allow(`${c.city}|${routeName}`)) throw notFound();
      let [dirs, eta, path, info] = await Promise.all([
        routeStops(c.city, routeName),
        cityEta(c.city),
        shape && !unlisted ? routeShapeOf(c.city, routeName) : null,
        storedOf('busMeta', c.city),
      ]);
      if (!dirs.length) { if (unlisted) unlistedGate.missed(`${c.city}|${routeName}`); throw notFound(); }
      if (unlisted && shape) path = await routeShapeOf(c.city, routeName);
      const etaMap = etaIndex(eta.data);
      // 資料取得後過了幾秒（快取最多 30 秒、額度快用完時的舊資料最多 60 秒）：倒數扣掉，行程判斷與提醒用修正後的值
      const age = Math.max(0, Math.floor(((tdx.now?.() ?? Date.now()) - eta.at) / 1000));
      const route = Array.isArray(info) ? info.find((r) => (dirs[0].uid && r.uid ? r.uid === dirs[0].uid : r.name === routeName)) : null;
      const directions = dirs.map((d) => ({
        direction: d.direction,
        // 往哪裡：路線的起訖站名（預熱過才有），沒有就用這個方向的最後一站
        label: `往 ${(d.direction === 0 ? route?.dest : route?.dep) || d.stops.at(-1)?.name || (d.direction === 0 ? '終點' : '起點')}`,
        stops: d.stops.map((s) => {
          const e = (d.uid && etaMap.get(`${d.uid}|${d.direction}|${s.uid}`)) || etaMap.get(`${d.direction}|${s.uid}`) || {};
          return {
            seq: s.seq, stopName: s.name, ...(s.nameEn && { stopNameEn: s.nameEn }),
            ...(Number.isFinite(s.lat) && Number.isFinite(s.lon) && { lat: s.lat, lon: s.lon }),
            ...etaOf(e, age, tdx.now?.() ?? Date.now()),
            plate: e.PlateNumb && e.PlateNumb !== '-1' ? e.PlateNumb : null,
          };
        }),
      }));
      return { city: c.city, routeName, directions, ...(path && { shape: path }), updatedAt: new Date(eta.at).toISOString(), ...(eta.stale && { stale: true }) };
    },

    /**
     * 這條路線在哪些預熱過的縣市（只看已經存檔的路線清單，不打 TDX）：在使用者所在縣市找不到時，工具改查相鄰縣市用
     * （板橋問 307 是臺北市的路線、台北車站問藍15 是新北市的，真實資料健檢 S4）。沒預熱的縣市不列（不知道）。
     * @returns {Promise<string[]>} 縣市代碼（例 ['Taipei']）
     */
    async routeCities(routeName) {
      const name = String(routeName || '').trim();
      if (!name) return [];
      const lists = await Promise.all(cities.map(async (city) => ({ city, list: (await storedOf('busMeta', city)) || (await storedOf('busRoutes', city)) })));
      return lists.filter((x) => Array.isArray(x.list) && x.list.some((r) => r.name === name)).map((x) => x.city);
    },

    /**
     * 座標附近的公車站位：預熱過的縣市在本機算（不打 TDX），其他地方問 TDX NearBy（不存檔：座標是使用者位置）。
     * limit：最多幾個（近的優先）；直達公車要整個範圍的站牌（台北車站 500 公尺內超過 30 個，只取 30 個會漏掉遠一點站牌的路線）
     */
    /**
     * 同名的公車站牌（地標找不到時當概略位置：醫院、學校、區公所多半有同名站牌，2026-11-29 實機「土城醫院」）。
     * 只查預熱過的縣市站牌清單（存檔，不為這個多打 TDX）；同一個地方的兩側站牌合成一筆（取中心），站牌多的在前。
     * @returns {Promise<Array<{ name, city, lat, lon, stops }>>}
     */
    async stationsNamed({ name, city = null }) {
      const n = normName(name);
      if (!n || n.length < 3) return [];
      const groups = [];
      for (const c of cities) {
        if (city && c !== city) continue;
        const list = await storedOf('busStations', c);
        if (!Array.isArray(list)) continue;
        for (const s of list) {
          if (normName(s.name) !== n || !Number.isFinite(s.lat)) continue;
          const sc = cityFromUID(s.uid)?.city || c;
          const g = groups.find((x) => x.city === sc && distanceM(x.lat, x.lon, s.lat, s.lon) < 400);
          if (!g) { groups.push({ name: s.name, city: sc, lat: s.lat, lon: s.lon, stops: 1 }); continue; }
          g.stops += 1; g.lat += (s.lat - g.lat) / g.stops; g.lon += (s.lon - g.lon) / g.stops;
        }
      }
      return groups.sort((a, b) => b.stops - a.stops).map((g) => ({ ...g, lat: +g.lat.toFixed(6), lon: +g.lon.toFixed(6) }));
    },

    async nearbyStations({ lat, lon, radius = 400, limit = 30 }) {
      [lat, lon] = assertLatLon(lat, lon);
      const r = Math.min(radius, 1000);
      const cov = await coveredBy(lat, lon);
      if (cov) {
        const out = [];
        for (const list of cov.lists) for (const s of list) {
          const d = distanceM(lat, lon, s.lat, s.lon);
          if (d <= r) out.push({ stationId: s.id, stationUid: s.uid, city: cityFromUID(s.uid)?.city || null, name: s.name, ...(s.nameEn && { nameEn: s.nameEn }), lat: s.lat, lon: s.lon, distance: d, routes: s.routes });
        }
        return out.sort((a, b) => a.distance - b.distance).slice(0, limit);
      }
      const rows = await tdx.get('/advanced/v2/Bus/Station/NearBy', {
        $spatialFilter: `nearby(${lat},${lon},${r})`, $top: limit,
      }, 3600);
      return rows.map((s) => {
        const p = s.StationPosition;
        return {
          stationId: s.StationID, stationUid: s.StationUID,
          city: cityFromUID(s.StationUID)?.city || null,
          name: zh(s.StationName), ...enField('nameEn', s.StationName), lat: p.PositionLat, lon: p.PositionLon,
          distance: distanceM(lat, lon, p.PositionLat, p.PositionLon),
          routes: [...new Set((s.Stops || []).map((x) => zh(x.RouteName)))],
        };
      }).sort((a, b) => a.distance - b.distance);
    },

    /**
     * 某站位所有路線的到站時間。
     * 2026-11-22 實測：站位（PassThrough/Station）在 /advanced/ 底下；/basic/ 同路徑回 404「Resouce Not Found」。
     */
    async stationEta({ city, stationId }) {
      const c = mustCity(city);
      // 預熱的站牌清單外的站位 ID：跟路線名稱同一個關卡（全站每分鐘 1 次、查不到的記 10 分鐘；V8-1 安全審查）
      const stations = await storedOf('busStations', c.city);
      const unlisted = Array.isArray(stations) && stations.length > 0 && !stations.some((s) => s.id === stationId || s.uid === stationId);
      if (unlisted && !unlistedGate.allow(`station|${c.city}|${stationId}`)) throw new UserError(`${c.name}找不到站位「${stationId}」`);
      const rows = await tdx.get(`/advanced/v2/Bus/EstimatedTimeOfArrival/City/${c.city}/PassThrough/Station/${encodeURIComponent(stationId)}`, {}, 20);
      if (unlisted && !rows.length) unlistedGate.missed(`station|${c.city}|${stationId}`);
      return rows.map((e) => ({
        routeName: zh(e.RouteName), ...enField('routeNameEn', e.RouteName), direction: e.Direction,
        etaSec: e.EstimateTime ?? null, status: e.StopStatus ?? 0,
        statusText: busStatusText(e.StopStatus ?? 0, e.EstimateTime),
      })).sort(sortEta);
    },
  };

  // ───────── 公共自行車 YouBike ─────────
  /** 預熱過的 YouBike 站點（本機算附近）；這個點不在預熱的縣市回 null（改問 TDX NearBy） */
  async function localBikeStations(lat, lon, r) {
    const cov = await coveredBy(lat, lon);
    if (!cov) return null;
    const lists = await Promise.all(cities.map((city) => storedOf('bikeStations', city)));
    const codes = new Set(cities.filter((_, i) => Array.isArray(lists[i]) && lists[i].length).map((c) => resolveCity(c)?.code));
    if (!codes.size || (cov.loc && !codes.has(cov.loc))) return null;
    const out = [];
    for (const list of lists) for (const s of list || []) { const d = distanceM(lat, lon, s.lat, s.lon); if (d <= r) out.push({ ...s, distance: d }); }
    return out.sort((a, b) => a.distance - b.distance).slice(0, 30);
  }

  const bike = {
    /** 附近 YouBike：站點（預熱過在本機算）＋車數（依站點代碼的縣市，整個縣市一次取、30 秒共用） */
    async nearby({ lat, lon, radius = 500 }) {
      [lat, lon] = assertLatLon(lat, lon);
      const r = Math.min(radius, 1000);
      const sf = { $spatialFilter: `nearby(${lat},${lon},${r})`, $top: 30 };
      const stations = (await localBikeStations(lat, lon, r))
        || (await tdx.get('/advanced/v2/Bike/Station/NearBy', sf, 3600)).map((s) => ({ ...normBikeStation(s), distance: distanceM(lat, lon, s.StationPosition?.PositionLat, s.StationPosition?.PositionLon) }));
      // 看不出縣市（站點代碼不是縣市開頭）的才用 NearBy 查車數
      const citiesHere = [...new Set(stations.map((s) => cityFromUID(s.uid)?.city).filter(Boolean))];
      const unknown = stations.some((s) => !cityFromUID(s.uid));
      const avails = await Promise.all([
        ...citiesHere.map((c) => meta(`/basic/v2/Bike/Availability/City/${c}`, {}, BIKE_TTL, { staleSec: STALE_SEC }).then((x) => x.data)),
        ...(unknown ? [tdx.get('/advanced/v2/Bike/Availability/NearBy', sf, BIKE_TTL)] : []),
      ]);
      const idx = avails.map(bikeIndex);
      const availOf = (uid) => { for (const m of idx) { const v = m.get(uid); if (v) return v; } return {}; };
      return stations.map((s) => {
        const v = availOf(s.uid);
        return {
          uid: s.uid, name: s.name, ...(s.nameEn && { nameEn: s.nameEn }), type: s.type,
          address: s.address, lat: s.lat, lon: s.lon,
          distance: s.distance,
          capacity: s.capacity ?? null,
          rent: v.AvailableRentBikes ?? null,
          general: v.AvailableRentBikesDetail?.GeneralBikes ?? null,
          electric: v.AvailableRentBikesDetail?.ElectricBikes ?? null,
          returnSlots: v.AvailableReturnBikes ?? null,
          inService: v.ServiceStatus !== 0,
          updatedAt: v.UpdateTime || null,
        };
      }).sort((x, y) => x.distance - y.distance);
    },
  };

  // ───────── 軌道：高鐵 / 台鐵 ─────────
  const rail = {
    thsrStations: () => cached('thsr-stations', STATIC_TTL, railLoaders.thsrStations(tdx)),
    async thsrTimetable({ from, to, date = todayTW() }) {
      const st = await rail.thsrStations();
      const o = findStation(st, from, '高鐵'), d = findStation(st, to, '高鐵');
      const rows = await tdx.get(`/basic/v2/Rail/THSR/DailyTimetable/OD/${seg(o.id)}/to/${seg(d.id)}/${seg(railDate(date))}`, {}, 600);
      return {
        from: o.name, to: d.name, date,
        trains: rows.map((r) => ({
          trainNo: r.DailyTrainInfo.TrainNo,
          depart: r.OriginStopTime.DepartureTime, arrive: r.DestinationStopTime.ArrivalTime,
          minutes: minutesBetween(r.OriginStopTime.DepartureTime, r.DestinationStopTime.ArrivalTime),
        })).sort((x, y) => x.depart.localeCompare(y.depart)),
      };
    },
    /** 高鐵票價（OD；票價很少變，存檔一天） */
    async thsrFare({ from, to }) {
      const st = await rail.thsrStations();
      const o = findStation(st, from, '高鐵'), d = findStation(st, to, '高鐵');
      if (o.id === d.id) throw new UserError('起訖站不可相同');
      const fares = await cached(`thsr-fare-${o.id}-${d.id}`, STATIC_TTL, async (opt) => {
        const rows = await tdx.get(`/basic/v2/Rail/THSR/ODFare/${seg(o.id)}/to/${seg(d.id)}`, {}, 60, rawOpts(opt));
        const od = (Array.isArray(rows) ? rows : rows?.ODFares || [])[0];
        return normFares(od?.Fares, 'THSR');
      });
      return { system: 'THSR', from: o.name, to: d.name, fares };
    },
    traStations: async () => (await cached('tra-stations', STATIC_TTL, railLoaders.traStations(tdx))).filter((x) => !ROUND_ISLAND.test(x.name)), // 「臺北-環島」是環島之星的虛擬站，沒有一般班次：當成最近的車站會查到 0 班（2026-12-05 走查：西門去九份說台鐵沒有車）
    /** 台鐵定期時刻表（一天一次）；查不到回 null（不改用示範班表：假的換車走法比沒有更糟） */
    traGeneral: () => cached('tra-general', STATIC_TTL, railLoaders.traGeneral(tdx)).catch(() => null),
    async traTimetable({ from, to, date = todayTW() }) {
      const st = await rail.traStations();
      const o = findStation(st, from, '台鐵'), d = findStation(st, to, '台鐵');
      const j = await tdx.get(`/basic/v3/Rail/TRA/DailyTrainTimetable/OD/${seg(o.id)}/to/${seg(d.id)}/${seg(railDate(date))}`, {}, 600);
      return {
        from: o.name, to: d.name, date,
        trains: (j.TrainTimetables || []).map((t) => {
          const so = t.StopTimes.find((x) => x.StationID === o.id) || t.StopTimes[0];
          const sd = t.StopTimes.find((x) => x.StationID === d.id) || t.StopTimes.at(-1);
          return {
            trainNo: t.TrainInfo.TrainNo,
            type: traTypeName(t.TrainInfo.TrainTypeName),
            depart: so.DepartureTime, arrive: sd.ArrivalTime,
            minutes: minutesBetween(so.DepartureTime, sd.ArrivalTime),
            terminal: zh(t.TrainInfo.EndingStationName),
          };
        }).sort((x, y) => x.depart.localeCompare(y.depart)),
      };
    },
  };

  rail.traFare = async ({ from, to }) => {
    const st = await rail.traStations();
    const o = findStation(st, from, '台鐵'), d = findStation(st, to, '台鐵');
    if (o.id === d.id) throw new UserError('起訖站不可相同');
    // 快取鍵 v2：舊鍵存的是「車種代碼 N」與繞島另一方向的票價（2026-11-22 修正），不沿用
    const fares = await cached(`tra-fare-v2-${o.id}-${d.id}`, STATIC_TTL, async (opt) => {
      const j = await tdx.get(`/basic/v3/Rail/TRA/ODFare/${seg(o.id)}/to/${seg(d.id)}`, {}, 60, rawOpts(opt));
      return normTraFares(Array.isArray(j) ? j : j?.ODFares || []);
    });
    return { system: 'TRA', from: o.name, to: d.name, fares };
  };

  /**
   * 起訖附近都有站牌的直達公車（plan_trip 用）：共同路線 → 以站點座標驗證方向；單一路線失敗只略過。
   * 只查一個縣市的路線（站牌代碼前三碼＝路線的主管縣市；共同路線最多的那個），到站資料整個縣市一次取：一趟最多打 1 次 TDX。
   */
  bus.directTrips = async ({ from, to, radius = DIRECT_RADIUS_M }) => {
    const [a, b] = await Promise.all([bus.nearbyStations({ ...from, radius, limit: DIRECT_STATIONS }), bus.nearbyStations({ ...to, radius, limit: DIRECT_STATIONS })]);
    const city = pickRouteCity(a, b);
    if (!city) return [];
    const inCity = (list) => list.filter((s) => s.city === city);
    let limited = false, failed = false;
    const out = await Promise.all(commonRoutes(inCity(a), inCity(b)).map(async (routeName) => {
      // 429 → limited；上游壞掉（不是使用者輸入錯誤）→ failed：都不能說成「沒有直達公車」（P0-2 B 降級盤點）
      const eta = await bus.routeEta({ city, routeName, shape: false }).catch((e) => { if (e?.status === 429) limited = true; else if (!(e instanceof UserError)) failed = true; return null; });
      const m = eta && matchDirect(eta.directions, from, to, radius);
      return m && { routeName, city, ...m };
    }));
    // 額度用完（routeEta 429）略過的路線：在結果陣列上標 limited（不可列舉，不改資料形狀；core 共用，不依賴 node 的 metrics），plan_trip 照實說，不說成查不到直達公車
    const list = out.filter(Boolean);
    if (limited) Object.defineProperty(list, 'limited', { value: true });
    if (failed) Object.defineProperty(list, 'failed', { value: true });
    return list;
  };

  return { bus, bike, rail };
}

/**
 * 到站秒數扣掉資料的年紀（不小於 0），狀態文字跟著修正後的秒數。
 * 尚未發車（1）但有下一班時間（NextBusTime）：換算成等車秒數（台灣時間；沒寫時區當 +08:00），不算「到站時間不明」，狀態文字「尚未發車（下一班約 13:05）」。
 * ⚠️ M1 待驗證：新北 939 實測（2026-11-22 13:25）狀態 1 的站都沒有 NextBusTime；有才用，沒有照舊算時間不明。
 */
export function etaOf(e, ageSec = 0, nowMs = Date.now()) {
  let etaSec = Number.isFinite(e.EstimateTime) ? Math.max(0, e.EstimateTime - ageSec) : null;
  const status = e.StopStatus ?? 0;
  const next = etaSec == null && status === 1 ? nextBusAt(e.NextBusTime, nowMs) : null;
  if (next) etaSec = next.sec;
  return { etaSec, status, statusText: next ? `尚未發車（下一班約 ${next.hhmm}）` : busStatusText(status, etaSec ?? undefined), ...(next && { nextBusTime: next.hhmm }) };
}
/** NextBusTime（ISO）→ { sec 距現在幾秒, hhmm 台灣時間 }；解析不出來、已過 1 分鐘以上或超過 12 小時後回 null */
export function nextBusAt(iso, nowMs = Date.now()) {
  if (typeof iso !== 'string' || !iso.trim()) return null;
  const s = iso.trim();
  const t = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/.test(s) ? s : `${s}+08:00`);
  if (!Number.isFinite(t) || t < nowMs - 60e3 || t - nowMs > 12 * 3600e3) return null;
  return { sec: Math.max(0, Math.round((t - nowMs) / 1000)), hhmm: new Date(t + 8 * 3600e3).toISOString().slice(11, 16) };
}

/** 直達公車要查哪個縣市的路線：起訖共同路線最多的縣市；都沒有共同路線時用起點最近站牌的縣市 */
export function pickRouteCity(fromStations, toStations) {
  const cities = [...new Set(fromStations.map((s) => s.city).filter(Boolean))];
  let best = null;
  for (const c of cities) {
    const n = commonRoutes(fromStations.filter((s) => s.city === c), toStations.filter((s) => s.city === c), Infinity).length;
    if (n && (!best || n > best.n)) best = { c, n };
  }
  return best?.c || fromStations[0]?.city || null;
}

// ───────── helpers ─────────
/** Bus Shape 回應 → 去程路徑 [[lat, lon]]（沒有去程取第一筆）；解析不出兩點以上回傳 null */
export function routeShape(rows) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const row = rows.find((r) => r.Direction === 0) || rows[0];
  const path = thinPath(pathFromWkt(row.Geometry ?? row.Wkt ?? ''));
  return path.length >= 2 ? path : null;
}

// ── 票價代碼（依 TDX Swagger；2026-11-22 高鐵、台鐵實測符合；高鐵未知代碼顯示「代碼 N」） ──
export const TICKET_TYPE = { 1: '單程票', 2: '來回票', 3: '電子票證', 4: '回數票', 5: '定期票（30 天）', 6: '定期票（60 天）', 7: '早鳥票', 8: '團體票' };
export const FARE_CLASS = { 1: '成人', 2: '學生', 3: '孩童', 4: '敬老', 5: '愛心', 6: '愛心孩童', 7: '愛心陪伴', 8: '軍警', 9: '法優' };
export const CABIN_CLASS = { 1: '標準車廂', 2: '商務車廂', 3: '自由座' };
const label = (table, code) => table[code] || (code == null ? null : `代碼 ${code}`);
/**
 * 台鐵 v3 ODFare 的 TrainType（＝TDX `/basic/v3/Rail/TRA/TrainType` 的 TrainTypeCode，2026-11-22 實測對照）。
 * 名稱跟時刻表的車種（TrainTypeName 去掉括號）一致，plan_trip 才對得到同車種的票價。
 * 7 普快不列：一般路段沒有普快車（只剩南迴觀光專開），列進來會讓「X 元起」偏低。不認得的代碼也不列（不把原始代碼給使用者看）。
 */
export const TRA_TRAIN_TYPE = { 1: '太魯閣', 2: '普悠瑪', 3: '自強', 4: '莒光', 5: '復興', 6: '區間', 10: '區間快', 11: '自強3000' };

const TRA_ORDER = [6, 10, 5, 4, 3, 11, 2, 1]; // 同價時的列法：區間、區間快、復興、莒光、自強、自強3000、普悠瑪、太魯閣

/**
 * 台鐵 v3 ODFares（每個車種、每個方向一筆）→ 成人單程的各車種票價（2026-11-22 實測修正）。
 * - 同一組起訖有兩個方向（例：臺北→新竹 Direction 1 是 78.1 公里，Direction 0 是繞島另一邊 797.8 公里）：只取里程最短的方向；沒有 TravelDistance 時全部保留。
 *   以前沒分方向，臺北→新竹說成「83 元起（最高 1,932 元）」。
 * - 只留成人單程（孩童、敬老、愛心等身分一律半價，列出來一次 40 行）；車種代碼轉中文，不認得的代碼不列。
 */
export function normTraFares(ods) {
  const list = (Array.isArray(ods) ? ods : []).filter((od) => TRA_TRAIN_TYPE[od?.TrainType]);
  const dists = list.map((od) => Number(od.TravelDistance)).filter((n) => Number.isFinite(n) && n > 0);
  const min = dists.length ? Math.min(...dists) : null;
  const near = min == null ? list : list.filter((od) => !(Number(od.TravelDistance) > min + 0.5));
  const rank = (od) => { const i = TRA_ORDER.indexOf(Number(od.TrainType)); return i < 0 ? TRA_ORDER.length : i; };
  const rows = [...near].sort((a, b) => rank(a) - rank(b)).flatMap((od) => normFares(od.Fares, 'TRA', TRA_TRAIN_TYPE[od.TrainType]).filter((f) => f.adultOneWay));
  return sortFares(rows);
}

/** TDX Fares → [{ ticketType, fareClass, cabin?, trainType?, price, adultOneWay }]；價格無效的略過 */
export function normFares(fares, system, trainType = null) {
  return sortFares((fares || []).filter((f) => Number.isFinite(f.Price)).map((f) => ({
    ticketType: label(TICKET_TYPE, f.TicketType),
    fareClass: label(FARE_CLASS, f.FareClass),
    ...(system === 'THSR' && { cabin: label(CABIN_CLASS, f.CabinClass) }),
    ...(trainType && { trainType }),
    price: f.Price,
    adultOneWay: f.TicketType === 1 && f.FareClass === 1,
  })));
}
/** 成人單程在前，其次價格由低到高 */
export const sortFares = (list) => list.sort((a, b) => b.adultOneWay - a.adultOneWay || a.price - b.price);

function mustCity(city) {
  const c = resolveCity(city);
  if (!c) throw new UserError(`無法辨識縣市「${city}」，可用 Taipei / 台北市 / TPE 等寫法`);
  return c;
}

/** 車站座標（StationPosition.PositionLat／Lon；⚠️ 待 M1 驗證，沒有就不帶） */
function stationPos(s) {
  const p = s.StationPosition || {};
  const lat = Number(p.PositionLat), lon = Number(p.PositionLon);
  return Number.isFinite(lat) && Number.isFinite(lon) && lat ? { lat, lon } : {};
}

/** TDX 網址的路徑段：一律編碼（日期、站代碼不能帶出 ../ 或 ? 改到別的端點） */
const seg = (v) => encodeURIComponent(String(v));
/** 乘車日期：一定要是真的 YYYY-MM-DD（tool 與 REST 已驗證；這裡再擋一次，不把任意字串放進 TDX 網址） */
export function railDate(date) {
  if (!isDate(date)) throw new UserError('日期要是 YYYY-MM-DD，例如 2026-11-23');
  return date;
}

/** 車站別名：查不到時再試（高鐵的高雄站是左營） */
const STATION_ALIAS = { [normName('高雄')]: '左營', [normName('新左營')]: '左營' };
export function findStation(list, input, label) {
  const s = String(input ?? '').trim();
  const n = normName(s);
  if (!n) throw new UserError(`請說${label}的站名，例如「台北」`); // 空字串（或只有「站」）會被 includes('') 配到第一站
  const byId = list.find((x) => x.id === s);
  if (byId) return byId;
  const hit = list.find((x) => normName(x.name) === n) || list.find((x) => normName(x.name).includes(n))
    || (STATION_ALIAS[n] && list.find((x) => normName(x.name).includes(normName(STATION_ALIAS[n])))); // 高鐵沒有「高雄」站：高雄＝左營（台鐵有高雄站，上面就找到了）
  if (!hit) throw new UserError(`找不到${label}車站「${input}」`);
  return hit;
}

export function sortEta(a, b) {
  const k = (x) => (x.etaSec != null ? x.etaSec : 1e6 + x.status);
  return k(a) - k(b);
}

/**
 * 預熱清單外的路線名稱（架構第三輪 #1）：全站每分鐘最多逐條查 perMin 次；查不到的名稱記 missMs（最多 maxMissed 筆），期間不再查。
 * @param {{ now?: () => number, perMin?: number, missMs?: number, maxMissed?: number }} [o]
 */
export function createUnlistedGate({ now = Date.now, perMin = 1, missMs = 600_000, maxMissed = 500 } = {}) {
  const recent = [];
  const miss = new Map(); // key → 記到什麼時候
  return {
    allow(k) {
      const t = now();
      if ((miss.get(k) ?? 0) > t) return false;
      miss.delete(k);
      while (recent.length && recent[0] <= t - 60_000) recent.shift();
      if (recent.length >= perMin) return false;
      recent.push(t);
      return true;
    },
    missed(k) {
      if (miss.size >= maxMissed) miss.delete(miss.keys().next().value); // 最早記的先刪
      miss.set(k, now() + missMs);
    },
  };
}
