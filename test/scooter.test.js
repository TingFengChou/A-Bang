// 騎機車（2026-11-29，「機車停車位也要有」的延伸）：說「騎機車去 X」或設定「我有機車」時，行程比較多一個騎機車方案，
// 目的地附近的機車格一起列；帶長輩、小孩、行動不便不建議；太遠（不能上國道）不列
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { scooterMinutes, scooterFare } from '../core/services/trip.js';
import { callTool } from '../core/tools/index.js';
import { createServices } from '../core/index.js';
import { parseIntent, modeOf } from '../core/agent/demo-intent.js';
import { runDemo, withHabit } from '../core/agent/run.js';
import { validate } from '../public/ui/cards/schema/validate.js';

test('騎機車的時間與停車費：市區約 25 km/h、之後約 40 km/h；收費說明讀計次或每小時，免費＝0', () => {
  assert.equal(scooterMinutes(5), 12);
  assert.equal(scooterMinutes(15), 36);
  assert.equal(scooterMinutes(55), 96, '出了市區也只有約 40 km/h（不能上國道）');
  assert.equal(scooterFare('機車收費20元/次'), 20);
  assert.equal(scooterFare('30元/時'), 30);
  assert.equal(scooterFare('機車免費'), 0);
  assert.equal(scooterFare(''), null);
});

test('問法：騎機車去、騎摩托車到＝指定騎機車；其他交通方式不受影響', () => {
  for (const q of ['騎機車去台北101', '我騎摩托車到101要多久', '騎我的機車去西門町']) {
    const it = parseIntent(q, { history: [] });
    assert.equal(it.intent, 'trip', q);
    assert.equal(it.mode, 'scooter', q);
  }
  // 2026-11-29 驗證：「單車去」「機車去」開頭也是行程
  for (const [q, m] of [['機車去台北101', 'scooter'], ['單車去台北101', 'bike'], ['ubike去台北101', 'bike']]) {
    const it = parseIntent(q, { history: [] });
    assert.deepEqual([it.intent, it.mode], ['trip', m], q);
  }
  assert.equal(modeOf('開車去台北101'), 'drive');
  assert.equal(modeOf('騎 YouBike 去'), 'bike');
  assert.equal(parseIntent('附近哪裡可以停機車', { history: [] }).intent, 'parking', '停機車是找停車場');
});

test('只有說騎機車或設定我有機車才列；騎機車方案列目的地附近的機車格（騎到有空位的那一個），資料符合卡片契約', async () => {
  const svc = createServices({ forceMock: true });
  const base = { from: '臺北車站', to: '台北101', departAt: '09:00' };
  const plain = await callTool(svc, 'plan_trip', base);
  assert.ok(!plain.data.options.some((o) => o.role === 'scooter'), '沒說、沒設定：不列');
  const r = await callTool(svc, 'plan_trip', { ...base, prefs: { mode: 'scooter' } });
  const o = r.data.options.find((x) => x.role === 'scooter');
  assert.ok(o);
  assert.equal(r.data.best, 'scooter', '指定騎機車就推騎機車');
  assert.match(o.legs[0].detail, /^騎機車到「示範停車場 A」約 \d+ 分（估算）$/);
  assert.match(o.notes[0], /停車約 20 元（「示範停車場 A」機車 20 元／次（示範））/);
  assert.deepEqual(o.parking.map((l) => [l.name, l.available ?? null, !!l.full, !!l.picked]), [['示範停車場 A', 65, false, true], ['示範機車停車場 C', 0, true, false]]);
  const schema = JSON.parse(await readFile(new URL('../public/ui/cards/schema/trip.v1.json', import.meta.url), 'utf8'));
  assert.deepEqual(validate(schema, r.data), []);
  const set = await callTool(svc, 'plan_trip', { ...base, prefs: { scooter: true } });
  assert.ok(set.data.options.some((x) => x.role === 'scooter'), '設定我有機車：列入比較');
  const elder = await callTool(svc, 'plan_trip', { ...base, prefs: { scooter: true, states: ['elder'] } });
  assert.ok(elder.data.ranking.excluded.some((x) => x.id === 'scooter' && /帶長輩不建議騎機車/.test(x.why)), '帶長輩不建議騎機車');
});

test('太遠（不能上國道、騎 2 小時以上）不列騎機車', async () => {
  const r = await callTool(createServices({ forceMock: true }), 'plan_trip', { from: '臺北車站', to: '高雄車站', departAt: '09:00', prefs: { scooter: true } });
  assert.ok(!r.data.options.some((o) => o.role === 'scooter'));
});

test('我有機車只採用手機設定（模型帶的拿掉）；示範模式說騎機車去', async () => {
  assert.deepEqual(withHabit({ to: 'x', prefs: { scooter: true } }, null, false, false), { to: 'x' }, '模型自己帶的拿掉');
  assert.deepEqual(withHabit({ to: 'x' }, null, false, true), { to: 'x', prefs: { scooter: true } });
  const out = [];
  await runDemo(createServices({ forceMock: true }), { messages: [{ role: 'user', content: '騎機車去台北101' }] }, (e) => out.push(e));
  assert.match(out.filter((e) => e.type === 'text').map((e) => e.delta).join(''), /騎機車/);
  const out2 = [];
  await runDemo(createServices({ forceMock: true }), { messages: [{ role: 'user', content: '去台北101' }], userState: { scooter: true } }, (e) => out2.push(e));
  assert.ok(out2.find((e) => e.type === 'decision')?.options.some((o) => o.role === 'scooter'), '設定我有機車：手機送 userState.scooter');
});
