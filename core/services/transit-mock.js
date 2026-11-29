// 大眾運輸服務（示範資料版）：介面與 transit.js 完全相同。
// 沒有 TDX 金鑰時自動使用，方便開發、Demo、測試 MCP。資料為模擬，非真實營運資訊。
import { resolveCity } from '../cities.js';
import { distanceM, busStatusText, minutesBetween, todayTW, assertLatLon, UserError } from '../util.js';
import { findStation, sortEta } from './transit.js';

const STOP_POOL = ['捷運站(1號出口)', '市政府', '圖書館', '國小', '醫院', '公園', '市場', '派出所', '區公所', '高中', '活動中心', '郵局', '轉運站', '體育館', '文化中心', '新村', '二段', '大學', '商圈', '加油站'];
const ROAD_POOL = ['中山', '中正', '民生', '民權', '復興', '建國', '忠孝', '仁愛', '信義', '和平', '光復', '敦化'];
const ROUTES = ['307', '262', '藍15', '紅30', '棕9', '601', '212', '綠1', '235', '1503'];

// 以字串產生穩定亂數，讓同一站每次看到的資料一致
export function seeded(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}
// 隨時間遞減的 ETA，每 15 分鐘循環
function liveEta(key, status0Rate = 0.85) {
  const r = seeded(key);
  if (r() > status0Rate) return { etaSec: null, status: r() > 0.5 ? 1 : 3 };
  const period = 900;
  const t = (Date.now() / 1000 + r() * period) % period;
  return { etaSec: Math.round(period - t), status: 0 };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

// 示範路線的起點：各縣市市中心附近（其他縣市用台北）
const CENTER = { Taipei: [25.0478, 121.517], NewTaipei: [25.0120, 121.4637], Taoyuan: [24.9937, 121.3010], Taichung: [24.1477, 120.6736], Tainan: [22.9971, 120.2127], Kaohsiung: [22.6273, 120.3014] };
const r6 = (n) => Number(n.toFixed(6));
// 沿著略微彎曲的方向，每站約 350 公尺，產生 n 個站點座標
function mockPath(r, city, n) {
  const [lat0, lon0] = CENTER[city] || CENTER.Taipei;
  let lat = lat0 + (r() - 0.5) * 0.02, lon = lon0 + (r() - 0.5) * 0.02;
  let heading = r() * 2 * Math.PI;
  return Array.from({ length: n }, (_, i) => {
    if (i) {
      heading += (r() - 0.5) * 0.6;
      lat += (350 * Math.cos(heading)) / 111000;
      lon += (350 * Math.sin(heading)) / (111000 * Math.cos((lat * Math.PI) / 180));
    }
    return [r6(lat), r6(lon)];
  });
}
// 站與站之間插入中點，讓形狀比站點密
const densify = (pts) => pts.flatMap((p, i) => (i ? [[r6((pts[i - 1][0] + p[0]) / 2), r6((pts[i - 1][1] + p[1]) / 2)], p] : [p]));

// [代碼, 站名, lat, lon]（座標為近似值，示範用）
const THSR = [['0990', '南港', 25.0533, 121.6070], ['1000', '台北', 25.0478, 121.5170], ['1010', '板橋', 25.0141, 121.4637], ['1020', '桃園', 25.0130, 121.2149], ['1030', '新竹', 24.8079, 121.0402], ['1035', '苗栗', 24.6055, 120.8255], ['1040', '台中', 24.1121, 120.6158], ['1043', '彰化', 23.8740, 120.5745], ['1047', '雲林', 23.7363, 120.4163], ['1050', '嘉義', 23.4593, 120.3232], ['1060', '台南', 22.9250, 120.2857], ['1070', '左營', 22.6871, 120.3076]].map(([id, name, lat, lon]) => ({ id, name, lat, lon }));
const TRA = [['0900', '基隆', 25.1319, 121.7386], ['1000', '臺北', 25.0478, 121.5170], ['1020', '板橋', 25.0141, 121.4637], ['1080', '桃園', 24.9892, 121.3134], ['1100', '中壢', 24.9536, 121.2256], ['1210', '新竹', 24.8016, 120.9716], ['3160', '苗栗', 24.5700, 120.8224], ['3300', '臺中', 24.1371, 120.6869], ['3360', '彰化', 24.0817, 120.5385], ['4080', '嘉義', 23.4791, 120.4410], ['4220', '臺南', 22.9971, 120.2128], ['4400', '高雄', 22.6397, 120.3027], ['7190', '宜蘭', 24.7546, 121.7584], ['7000', '花蓮', 23.9932, 121.6012], ['6000', '臺東', 22.7932, 121.1233],
  // 地標沒收的中小站（2026-11-23 交通健檢：台中車站→高鐵台中站要能坐到新烏日、三峽要從鶯歌上車）：排在最後，站距用 RAIL_POS 的位置算，不改原有各站之間的示範時間與票價
  ['1040', '樹林', 24.9913, 121.4243], ['1070', '鶯歌', 24.9543, 121.3553], ['3350', '新烏日', 24.1092, 120.6145], ['4340', '新左營', 22.6874, 120.3077],
  // 支線（換車示範：平溪線、集集線、內灣線；2026-11-23「查火車都只給直達」）與轉乘站
  ['7360', '瑞芳', 25.1088, 121.8058], ['7332', '十分', 25.0412, 121.7752], ['7335', '平溪', 25.0257, 121.7385], ['7336', '菁桐', 25.0239, 121.7238],
  ['3430', '二水', 23.8131, 120.6180], ['3434', '集集', 23.8263, 120.7848], ['3436', '車埕', 23.8326, 120.8659],
  ['1193', '竹中', 24.7811, 121.0319], ['1208', '內灣', 24.7054, 121.1825]].map(([id, name, lat, lon]) => ({ id, name, lat, lon }));
/** 示範班次與票價的站距：清單位置（中小站給兩站之間的小數位置；支線站照轉乘站往外加） */
const RAIL_POS = { 1040: 2.3, 1070: 2.6, 3350: 7.5, 4340: 10.8, 7360: 0.5, 7332: 0.9, 7335: 1.1, 7336: 1.2, 3430: 8.5, 3434: 8.9, 3436: 9.1, 1193: 5.2, 1208: 5.8 };
/** 示範支線：支線上的站（不含轉乘站）→ 支線名；不同支線、或支線站與幹線站之間沒有直達車（要在轉乘站換車） */
const BRANCH = { 7332: 'pingxi', 7335: 'pingxi', 7336: 'pingxi', 3434: 'jiji', 3436: 'jiji', 1193: 'neiwan', 1208: 'neiwan' };
const JUNCTION = { pingxi: '7360', jiji: '3430', neiwan: '1210' };
const directOk = (o, d) => { const a = BRANCH[o.id], b = BRANCH[d.id]; return a === b || (a && JUNCTION[a] === d.id) || (b && JUNCTION[b] === o.id) || (!a && !b); };
/**
 * 示範的台鐵定期時刻表（rail.traGeneral，形狀同 core/rail-journeys.js normGeneralTimetable）：幹線（臺北—瑞芳、臺北—高雄）每 30 分一班，支線接駁。
 * 幹線每班停站一樣、速度一樣：幹線兩站之間不會冒出換車比直達快的示範走法；支線站要在瑞芳、二水、新竹換車
 */
const MOCK_LINES = [
  { first: 330, last: 1380, every: 30, type: '區間', stops: [['1000', 0], ['7360', 42]] },
  { first: 330, last: 1380, every: 30, type: '區間快', stops: [['1000', 0], ['1020', 7], ['1080', 30], ['1100', 40], ['1210', 75], ['3160', 115], ['3300', 165], ['3360', 180], ['3430', 200], ['4080', 240], ['4220', 300], ['4400', 345]] },
  { first: 380, last: 1320, every: 60, type: '區間', stops: [['7360', 0], ['7332', 35], ['7335', 50], ['7336', 55]] },
  { first: 400, last: 1260, every: 90, type: '區間', stops: [['3430', 0], ['3434', 30], ['3436', 45]] },
  { first: 390, last: 1320, every: 60, type: '區間', stops: [['1210', 0], ['1193', 15], ['1208', 60]] },
];
function mockTraGeneral() {
  const out = [];
  MOCK_LINES.forEach((ln, li) => {
    const span = ln.stops.at(-1)[1];
    const back = ln.stops.map(([id, m]) => [id, span - m]).reverse();
    [ln.stops, back].forEach((stops, dir) => {
      for (let k = 0, t = ln.first; t <= ln.last; k++, t += ln.every) {
        out.push({ no: String(1000 + li * 400 + k * 2 + dir), type: ln.type, days: [1, 1, 1, 1, 1, 1, 1], stops: stops.map(([id, m]) => [id, t + m, t + m + (m && m !== span ? 1 : 0)]) });
      }
    });
  });
  return out;
}
const hopsOf = (list, o, d) => Math.abs((RAIL_POS[o.id] ?? list.indexOf(o)) - (RAIL_POS[d.id] ?? list.indexOf(d)));
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;

/**
 * @param {{ bus?: 'off'|'offLive' }} [opts] 示範情境（docs/TESTING.md §4、DEMO_BUS）：直達公車有兩條，比較快的那條上車站「今日未營運」
 *   off＝行程規劃與到站查詢都看得到（規劃時就排除）；offLive＝規劃時看起來正常、盯到站時才發現（run.js 盯到後重排的保底）
 */
export function createMockTransitServices({ bus: busScenario } = {}) {
  // 今日未營運的示範路線：由路線本身固定決定（ROUTES 裡排奇數位的；不共用可變狀態，每個請求、每個服務看到的都一樣）
  const offRoute = (name) => (busScenario === 'off' || busScenario === 'offLive') && ROUTES.indexOf(name) % 2 === 1;
  const bus = {
    async searchRoutes({ city, keyword }) {
      const c = resolveCity(city) || resolveCity('Taipei');
      return ROUTES.filter((r) => r.includes(keyword)).map((routeName) => {
        const r = seeded(routeName);
        return { city: c.city, routeName, departure: pick(r, ROAD_POOL) + pick(r, STOP_POOL), destination: pick(r, ROAD_POOL) + pick(r, STOP_POOL) };
      });
    },
    async routeEta({ city, routeName }) {
      const c = resolveCity(city) || resolveCity('Taipei');
      const r = seeded(routeName);
      const n = 14 + Math.floor(r() * 10);
      const names = Array.from({ length: n }, () => pick(r, ROAD_POOL) + pick(r, STOP_POOL));
      const coords = mockPath(r, c.city, n);
      const offAll = offRoute(routeName);
      const mk = (dir, list, pts) => {
        // 模擬 2~3 台車在路線上，各站 ETA 由最近車輛推算
        const buses = [0.15, 0.5, 0.85].map((p) => p * list.length + ((Date.now() / 90000) % list.length));
        return list.map((stopName, i) => {
          const ahead = buses.map((b) => (i - (b % list.length) + list.length) % list.length);
          const k = Math.min(...ahead);
          const etaSec = offAll ? null : Math.round(k * 95 + 20);
          const status = offAll ? 4 : 0;
          return { seq: i + 1, stopName, lat: pts[i][0], lon: pts[i][1], etaSec, status, statusText: busStatusText(status, etaSec ?? undefined), plate: !offAll && k < 0.5 ? `${pad(Math.floor(r() * 90 + 10))}0-FT` : null };
        });
      };
      return {
        city: c.city, routeName, demo: true, updatedAt: new Date().toISOString(),
        directions: [
          { direction: 0, label: `往 ${names.at(-1)}`, stops: mk(0, names, coords) },
          { direction: 1, label: `往 ${names[0]}`, stops: mk(1, [...names].reverse(), [...coords].reverse()) },
        ],
        shape: densify(coords),
      };
    },
    /** 這條示範路線在哪些縣市（介面同 transit.js：只回預熱過的台北、新北、桃園；示範路線都當成臺北市的，藍15 是新北市的） */
    async routeCities(routeName) {
      if (!ROUTES.includes(routeName)) return [];
      return routeName.startsWith('藍') ? ['NewTaipei'] : ['Taipei'];
    },
    /** 同名的公車站牌（介面與真實相同）：示範站牌名稱是隨機組的，沒有真實地名 → 空 */
    async stationsNamed() { return []; },
    async nearbyStations({ lat, lon, radius = 400 }) {
      [lat, lon] = assertLatLon(lat, lon);
      radius = Math.min(Number(radius) || 400, 1000); // 上限與真實服務相同
      const r = seeded(`${lat.toFixed(3)},${lon.toFixed(3)}`);
      return Array.from({ length: 8 }, (_, i) => {
        const la = lat + (r() - 0.5) * radius / 55000, lo = lon + (r() - 0.5) * radius / 50000;
        return {
          stationId: `M${1000 + i}`, stationUid: `TPEM${1000 + i}`, city: 'Taipei',
          name: pick(r, ROAD_POOL) + pick(r, STOP_POOL), lat: la, lon: lo,
          distance: distanceM(lat, lon, la, lo),
          routes: [...new Set(Array.from({ length: 2 + Math.floor(r() * 4) }, () => pick(r, ROUTES)))],
        };
      }).sort((a, b) => a.distance - b.distance);
    },
    /** 直達公車（示範）：0.8～20 公里給一條示範路線，等車時間依座標產生 */
    async directTrips({ from, to }) {
      const d = distanceM(from.lat, from.lon, to.lat, to.lon);
      if (d < 800 || d > 20000) return [];
      const r = seeded(`direct${from.lat.toFixed(3)},${from.lon.toFixed(3)}>${to.lat.toFixed(3)},${to.lon.toFixed(3)}`);
      const routeName = pick(r, ROUTES);
      const etaSec = Math.round(60 + r() * 600); // 規劃用的到站時間固定（測試可重現）；盯到站時再查即時
      const rides = Math.max(2, Math.round((d * 1.3) / 450));
      const trip = async (name, n, eta, off) => {
        // 上車站用這條示範路線真的有的站名（選公車後盯到站對得上），座標放在起點旁
        const dir0 = (await bus.routeEta({ city: 'Taipei', routeName: name })).directions[0];
        const b = dir0.stops[2];
        const a = dir0.stops[Math.min(dir0.stops.length - 1, 2 + n)];
        return {
          routeName: name, city: 'Taipei', label: dir0.label, direction: 0,
          board: { name: b.stopName, seq: b.seq, lat: from.lat + 0.001, lon: from.lon, ...(off ? { etaSec: null, status: 4 } : { etaSec: eta, status: 0 }) },
          alight: { name: a.stopName, lat: to.lat - 0.001, lon: to.lon },
          stops: n, walkFromM: 120, walkToM: 150,
        };
      };
      if (busScenario !== 'off' && busScenario !== 'offLive') return [await trip(routeName, rides, etaSec, false)];
      // 示範「今日未營運」：比較快的這條今天不會來（off 規劃時就看得到；offLive 規劃時看起來正常、盯到站才發現），另一條慢一點但照常
      const i = ROUTES.indexOf(routeName);
      const off = ROUTES[i % 2 === 1 ? i : i + 1], other = ROUTES[(ROUTES.indexOf(off) + 1) % ROUTES.length]; // off 一定是奇數位、other 一定是偶數位（ROUTES 長度是偶數）
      return [await trip(off, rides, etaSec, busScenario === 'off'), await trip(other, rides + 3, etaSec + 120, false)];
    },
    async stationEta({ stationId }) {
      const r = seeded(stationId);
      const routes = [...new Set(Array.from({ length: 3 + Math.floor(r() * 4) }, () => pick(r, ROUTES)))];
      return routes.map((routeName, i) => {
        const e = liveEta(`${stationId}-${routeName}`);
        return { routeName, direction: i % 2, ...e, statusText: busStatusText(e.status, e.etaSec) };
      }).sort(sortEta);
    },
  };

  const bike = {
    async nearby({ lat, lon, radius = 500 }) {
      [lat, lon] = assertLatLon(lat, lon);
      radius = Math.min(Number(radius) || 500, 1000); // 上限與真實服務相同
      const r = seeded(`bike${lat.toFixed(3)},${lon.toFixed(3)}`);
      const tick = Math.floor(Date.now() / 60000);
      return Array.from({ length: 10 }, (_, i) => {
        const la = lat + (r() - 0.5) * radius / 55000, lo = lon + (r() - 0.5) * radius / 50000;
        const cap = 10 + Math.floor(r() * 40);
        const rent = Math.max(0, Math.min(cap, Math.floor(r() * cap + Math.sin(tick / 7 + i) * 3)));
        const electric = Math.floor(rent * r() * 0.4);
        return {
          uid: `MOCK${i}`, name: pick(r, ROAD_POOL) + '路' + pick(r, STOP_POOL), type: 'YouBike 2.0',
          address: '', lat: la, lon: lo, distance: distanceM(lat, lon, la, lo),
          capacity: cap, rent, general: rent - electric, electric, returnSlots: cap - rent,
          inService: true, updatedAt: new Date().toISOString(),
        };
      }).sort((a, b) => a.distance - b.distance);
    },
  };

  const timetable = (list, from, to, date, label, kind) => {
    const o = findStation(list, from, label), d = findStation(list, to, label);
    if (o.id === d.id) throw new UserError('起訖站不可相同');
    const hops = list === TRA ? hopsOf(list, o, d) : Math.abs(list.indexOf(o) - list.indexOf(d));
    const trains = [];
    if (list === TRA && !directOk(o, d)) return { from: o.name, to: d.name, date, demo: true, trains }; // 支線站與幹線站沒有直達車（換車走法由 traGeneral 算）
    const types = ['自強', '莒光', '區間快', '區間'];
    for (let m = 6 * 60; m < 23 * 60; m += kind === 'thsr' ? 30 : 25) {
      const r = seeded(`${kind}${o.id}${d.id}${m}`);
      const type = kind === 'thsr' ? null : pick(r, types);
      const per = kind === 'thsr' ? 11 : type === '自強' ? 18 : type === '莒光' ? 22 : 28;
      const dep = m + Math.floor(r() * 10);
      const minutes = Math.round(hops * per * (0.9 + r() * 0.2));
      trains.push({ trainNo: String(kind === 'thsr' ? 100 + trains.length * 2 : 100 + Math.floor(r() * 3000)), ...(type && { type }), depart: hhmm(dep), arrive: hhmm(dep + minutes), minutes: minutesBetween(hhmm(dep), hhmm(dep + minutes)), ...(type && { terminal: d.name }) });
    }
    return { from: o.name, to: d.name, date, demo: true, trains };
  };

  // 示範票價：依站距估算（非真實票價），欄位與 transit.js normFares 相同
  const fare = (list, from, to, label, system) => {
    const o = findStation(list, from, label), d = findStation(list, to, label);
    if (o.id === d.id) throw new UserError('起訖站不可相同');
    const hops = list === TRA ? hopsOf(list, o, d) : Math.abs(list.indexOf(o) - list.indexOf(d));
    const row = (ticketType, fareClass, price, extra = {}) => ({ ticketType, fareClass, ...extra, price: Math.round(price / 5) * 5, adultOneWay: ticketType === '單程票' && fareClass === '成人' });
    let fares;
    if (system === 'THSR') {
      const std = 40 + hops * 125;
      fares = [
        row('單程票', '成人', std, { cabin: '標準車廂' }), row('單程票', '成人', std * 1.6, { cabin: '商務車廂' }), row('單程票', '成人', std * 0.96, { cabin: '自由座' }),
        row('單程票', '孩童', std / 2, { cabin: '標準車廂' }), row('單程票', '敬老', std / 2, { cabin: '標準車廂' }),
      ];
    } else {
      // 台鐵只列成人單程各車種（與 transit.js normTraFares 相同）
      fares = [['自強', 52], ['莒光', 40], ['區間', 34]].map(([trainType, per]) => row('單程票', '成人', Math.max(15, hops * per), { trainType }));
    }
    return { system, from: o.name, to: d.name, demo: true, fares: fares.sort((a, b) => b.adultOneWay - a.adultOneWay || a.price - b.price) };
  };

  const rail = {
    async thsrStations() { return THSR; },
    async thsrFare({ from, to }) { return fare(THSR, from, to, '高鐵', 'THSR'); },
    async traFare({ from, to }) { return fare(TRA, from, to, '台鐵', 'TRA'); },
    async thsrTimetable({ from, to, date = todayTW() }) { return timetable(THSR, from, to, date, '高鐵', 'thsr'); },
    async traStations() { return TRA; },
    async traTimetable({ from, to, date = todayTW() }) { return timetable(TRA, from, to, date, '台鐵', 'tra'); },
    async traGeneral() { return mockTraGeneral(); },
  };

  return { bus, bike, rail };
}
