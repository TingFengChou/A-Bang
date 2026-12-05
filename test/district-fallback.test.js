// V 驗證 F1（2026-11-30 修）：附近藥局、診所在台北以外查不到——座標轉行政區靠氣象署測站，沒有授權碼時只有 17 個示範區。
// 測站查不到時改用最近的戶政事務所代表點（全台 365 區）推估。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { townNear } from '../core/services/places.js';
import { callTool } from '../core/tools/index.js';
import { createServices } from '../core/index.js';

test('最近的戶政事務所推估所在的區；外海（20 公里內沒有）回 null', () => {
  for (const [lat, lon, want] of [[24.1477, 120.6736, /^臺中市/], [22.6273, 120.3014, /^高雄市/], [24.9936, 121.301, /^桃園市/], [23.9769, 121.6044, /^花蓮縣/]]) {
    const d = townNear({ lat, lon });
    assert.match(d.area, want, `${lat},${lon} → ${d?.area}`);
    assert.equal(d.byTown, true);
    assert.ok(d.distanceM < 20000);
  }
  assert.equal(townNear({ lat: 23.5, lon: 122.6 }), null, '外海');
});

test('沒有氣象署授權碼（示範）：台中的附近藥局、診所不再回「沒辦法從位置判斷在哪一區」', async () => {
  const svc = createServices({ forceMock: true });
  const ph = await callTool(svc, 'pharmacy_search', { lat: 24.1477, lon: 120.6736 });
  assert.match(ph.data.area, /^臺中市/);
  assert.equal(ph.data.areaFrom.by, 'location');
  const cl = await callTool(svc, 'clinic_search', { lat: 22.6273, lon: 120.3014 });
  assert.match(cl.data.area, /^高雄市/);
});
