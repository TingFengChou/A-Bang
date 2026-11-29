// 地標不認得的地名（2026-11-29 Austin 實機「捷運土城站到土城醫院多遠」答錯）：
// 找地點多查捷運站與同名公車站牌（概略位置）；「A到B多遠」原字交給 plan_trip；問多遠先說直線距離
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlaceServices, resolvePoint, metroStationName } from '../core/services/places.js';
import { createServices } from '../core/index.js';
import { parseIntent, rawODOf } from '../core/agent/demo-intent.js';
import { withDistance, withApproxNote } from '../core/agent/run.js';

const stopsNamed = (rows) => ({ stationsNamed: async ({ name }) => rows.filter((r) => r.name === name) });
const TUCHENG = { name: '土城醫院', city: 'NewTaipei', lat: 24.9765, lon: 121.448, stops: 2 };

test('捷運站：「X站」「捷運X站」「X捷運站」查捷運站資料；火車站（台北車站、板橋車站）照地標', async () => {
  assert.equal(metroStationName('土城站'), '土城');
  assert.equal(metroStationName('捷運土城站'), '土城');
  assert.equal(metroStationName('土城捷運站'), '土城');
  assert.equal(metroStationName('捷運土城'), '土城');
  assert.equal(metroStationName('台北車站'), null, '「車站」是火車站');
  assert.equal(metroStationName('土城醫院'), null);
  const svc = createServices({ forceMock: true });
  for (const q of ['頂埔站', '捷運頂埔站', '頂埔捷運站']) {
    const r = await svc.places.find({ query: q });
    assert.equal(r[0].name, '捷運頂埔站', q);
    assert.equal(r[0].kind, 'station');
    assert.equal(r.filter((x) => x.name === '捷運頂埔站').length, 1, '同一站只列一次');
  }
  assert.equal((await svc.places.find({ query: '台北車站' }))[0].name, '臺北車站');
});

test('同名公車站牌：地標、捷運站都沒有時當概略位置；地標只對到一部分時站牌優先；說的是一個區就用區', async () => {
  const places = createPlaceServices({ bus: stopsNamed([TUCHENG, { name: '板橋高中', city: 'NewTaipei', lat: 25.02, lon: 121.46, stops: 2 }]) });
  const [h] = await places.find({ query: '土城醫院' });
  assert.deepEqual([h.name, h.kind, h.approx], ['土城醫院', 'busstop', true]);
  assert.equal((await places.find({ query: '板橋高中' }))[0].kind, 'busstop', '「板橋高中」不是板橋車站');
  assert.equal((await places.find({ query: '新莊' }))[0].kind, 'district');
  assert.equal((await places.find({ query: '台北101' }))[0].kind, 'landmark');
  assert.deepEqual(await createPlaceServices({ bus: stopsNamed([]) }).find({ query: '不存在的醫院' }), []);
  assert.equal((await resolvePoint(places, '土城醫院')).name, '土城醫院（站牌位置）');
});

test('問法：「A到B多遠／要多久／怎麼去」地標不認得的原字當起訖；「X怎麼去」不再被當成去那一區', () => {
  const p = (q) => parseIntent(q, { history: [] });
  const a = p('捷運土城站到土城醫院多遠');
  assert.deepEqual([a.intent, a.from, a.to, a.distAsk], ['trip', '捷運土城站', '土城醫院', true]);
  assert.deepEqual([p('捷運頂埔站到台北101要多久').intent, p('捷運頂埔站到台北101要多久').to], ['trip', '台北101'], '不是查捷運到站');
  assert.equal(p('土城醫院怎麼去').to, '土城醫院', '不是去土城區');
  assert.equal(p('新莊怎麼去').to, '新北市新莊區', '說的就是那一區');
  assert.equal(p('台北車站到台北101怎麼去').from, '臺北車站', '認得的地標照舊');
  assert.equal(rawODOf('我家到公司多遠'), null, '常用地點不是地名');
  assert.equal(rawODOf('現在到101要多久'), null);
  assert.equal(p('到機場怎麼走').to, null, '沒說哪個機場：照舊先問');
});

test('問多遠：回答沒說距離時第一句補直線距離；站牌估的位置照實說', () => {
  const trip = { from: { name: '捷運土城站', lat: 24.97313, lon: 121.44432 }, to: { name: '土城醫院（站牌位置）', lat: 24.976507, lon: 121.448071 } };
  assert.match(withDistance('建議騎 YouBike，約 5 分鐘。', trip, '捷運土城站到土城醫院多遠'), /^直線距離約 550 公尺。建議騎 YouBike/);
  assert.equal(withDistance('建議騎 YouBike。', trip, '捷運土城站到土城醫院怎麼去'), '建議騎 YouBike。', '沒問多遠不補');
  assert.equal(withDistance('走路約 600 公尺。', trip, '多遠'), '走路約 600 公尺。', '已經說了距離不重複');
  assert.match(withApproxNote('建議騎 YouBike。', trip), /（土城醫院的位置是用同名公車站牌估的，入口可能差幾十公尺。）$/);
});
