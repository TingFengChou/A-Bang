// 停車場（示範資料版）：介面與 parking.js 相同。目的地旁邊兩個「示範停車場」，名稱標示範、不是真的空位。
import { assertLatLon } from '../util.js';
import { rankLots, motorView } from './parking.js';

export function createMockParkingServices() {
  return {
    parking: {
      async nearby({ lat, lon, vehicle = 'car' }) {
        [lat, lon] = assertLatLon(lat, lon);
        const lots = [
          { id: 'DEMO1', name: '示範停車場 A', lat: lat + 0.0015, lon: lon + 0.001, fare: '30 元／小時（示範）', live: true, available: 42, total: 120, full: false, motorTotal: 200, motorFare: '機車 20 元／次（示範）', motor: { available: 65, total: 200 } },
          { id: 'DEMO2', name: '示範停車場 B', lat: lat - 0.002, lon: lon - 0.0015, fare: '40 元／小時（示範）', live: true, available: 0, total: 80, full: true },
          { id: 'DEMO3', name: '示範機車停車場 C', lat: lat + 0.001, lon: lon - 0.001, live: true, total: 0, motorTotal: 300, motorFare: '機車 10 元／次（示範）', motor: { available: 0, total: 300 } },
        ];
        const list = vehicle === 'motor' ? lots.filter((l) => l.motorTotal > 0).map(motorView) : lots.filter((l) => l.total !== 0);
        return { city: null, lots: rankLots(list, { lat, lon }), demo: true, vehicle };
      },
    },
  };
}
