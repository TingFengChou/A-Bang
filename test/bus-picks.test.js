// 公車頁「您常坐的」「您附近的站牌」（2026-11-29）：常坐的排序、記上車站與次數、看哪一站、附近站牌
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recentList, nextRecent, busPicks, focusStop, markMine, nearStations, nextArrivals, RECENT_MAX, NEAR_STOP_MAX_M } from '../public/js/bus-picks.js';

test('最近查過：最新的在前、次數加一、記上車站；只更新上車站時不加次數；壞資料不收', () => {
  let l = nextRecent([], { city: 'Taipei', route: '307' });
  l = nextRecent(l, { city: 'Taipei', route: '604' });
  l = nextRecent(l, { city: 'Taipei', route: '307', stop: '敦化市場', dir: 0 });
  assert.deepEqual(l.map((x) => [x.route, x.n]), [['307', 2], ['604', 1]]);
  assert.equal(l[0].stop, '敦化市場');
  assert.equal(l[0].dir, 0);
  l = nextRecent(l, { city: 'Taipei', route: '307', stop: '民生社區', dir: 1, visit: false });
  assert.deepEqual([l[0].stop, l[0].dir, l[0].n], ['民生社區', 1, 2], '點上車站：換站不加次數');
  l = nextRecent(l, { city: 'Taipei', route: '307' });
  assert.equal(l[0].stop, '民生社區', '沒帶站：沿用記得的上車站');
  assert.deepEqual(nextRecent(l, { city: 'Tai pei', route: '1' }), l, '網址被改過就不記');
  for (let i = 0; i < 12; i++) l = nextRecent(l, { city: 'Taipei', route: String(i) });
  assert.equal(l.length, RECENT_MAX);
  assert.deepEqual(recentList([null, { city: 'Taipei' }, { city: 'Taipei', route: '307', n: -2 }]), [{ city: 'Taipei', route: '307', n: 1 }]);
  assert.deepEqual(recentList('x'), []);
});

test('您常坐的：固定通勤 → 收藏 → 查過兩次以上（多的在前）→ 最近查過；同一條只列一次，收藏補上記得的上車站', () => {
  const commute = { legs: [{ mode: 'bus', city: 'Taipei', route: '307', stop: '敦化市場', direction: 0 }, { mode: 'metro', line: 'BL' }] };
  const favs = [{ id: 'route:Taipei:604', type: 'route' }, { id: 'station:Taipei:123', type: 'station' }, { id: 'route:Taipei:307', type: 'route' }];
  const recent = [{ city: 'Taipei', route: '紅30', n: 1 }, { city: 'Taipei', route: '604', stop: '松山車站', dir: 1, n: 1 }, { city: 'NewTaipei', route: '綠1', n: 3 }, { city: 'Taipei', route: '212', n: 5 }];
  const p = busPicks({ commute, favs, recent }, 6);
  assert.deepEqual(p.map((x) => [x.route, x.why]), [['307', '固定通勤'], ['604', '收藏'], ['212', '查過 5 次'], ['綠1', '查過 3 次'], ['紅30', '最近查過']]);
  assert.equal(p[1].stop, '松山車站', '收藏沒有站：用最近查過記得的上車站');
  assert.equal(p[1].dir, 1);
  assert.equal(busPicks({ commute, favs, recent }).length, 4, '預設最多 4 條');
  assert.deepEqual(busPicks(), []);
});

const data = {
  directions: [
    { direction: 0, label: '往板橋', stops: [{ stopName: 'A', lat: 25.04, lon: 121.55, etaSec: 600, status: 0, statusText: '10 分' }, { stopName: '敦化市場', lat: 25.05, lon: 121.55, etaSec: 240, status: 0, statusText: '4 分' }] },
    { direction: 1, label: '往松山', stops: [{ stopName: '敦化市場', lat: 25.0502, lon: 121.5501, etaSec: 60, status: 0, statusText: '1 分' }, { stopName: 'A', lat: 25.0401, lon: 121.5501, etaSec: null, status: 1, statusText: '尚未發車' }] },
  ],
};

test('看哪一站：記得的上車站（同方向優先）→ 離您最近的站（同一站牌挑車快到的方向）→ 太遠或沒資料不說', () => {
  const a = focusStop(data, { stop: '敦化市場', dir: 0 });
  assert.deepEqual([a.label, a.statusText, a.near], ['往板橋', '4 分', undefined]);
  assert.equal(focusStop(data, { stop: '敦化市場', dir: 1 }).label, '往松山');
  const n = focusStop(data, { pos: { lat: 25.0501, lon: 121.5501 } });
  assert.equal(n.stopName, '敦化市場');
  assert.equal(n.label, '往松山', '兩個方向同一站牌：挑 1 分就到的');
  assert.equal(n.near, true);
  assert.ok(n.distM < 50);
  assert.equal(focusStop(data, { pos: { lat: 25.2, lon: 121.55 } }), null, `超過 ${NEAR_STOP_MAX_M} 公尺不叫離您最近`);
  assert.equal(focusStop(data, { stop: '不存在' }), null);
  assert.equal(focusStop(null, { pos: { lat: 25, lon: 121 } }), null);
});

test('附近站牌：同名只留最近的、最多 3 個；標出您常坐的路線；下幾班只列有預估時間的', () => {
  const rows = [{ name: '乙', distance: 200, routes: ['604'] }, { name: '甲', distance: 80, routes: ['307', '1'] }, { name: '甲', distance: 95, routes: ['307'] }, { name: '丙', distance: 300, routes: [] }, { name: '丁', distance: 350, routes: [] }];
  const s = nearStations(rows);
  assert.deepEqual(s.map((x) => [x.name, x.distance]), [['甲', 80], ['乙', 200], ['丙', 300]]);
  assert.deepEqual(markMine(s, [{ route: '307' }, { route: '604' }]).map((x) => x.mine), [['307'], ['604'], []]);
  const arr = [{ routeName: '1', status: 0, etaSec: 30 }, { routeName: '2', status: 1, etaSec: null }, { routeName: '3', status: 0, etaSec: null }, { routeName: '4', status: 0, etaSec: 300 }];
  assert.deepEqual(nextArrivals(arr).map((x) => x.routeName), ['1', '4']);
  assert.deepEqual(nextArrivals(null), []);
});
