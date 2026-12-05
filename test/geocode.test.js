// 地標名稱轉座標（2026-11-30，F12 後續）：內建地標、捷運站、同名公車站牌都沒有時問 TDX 地理編碼；
// 只收名稱包含查詢字的（第一筆不一定是本體），名稱最短的優先；查不到不亂猜
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickMark, createGeocodeServices, createMockGeocodeServices } from '../core/services/geocode.js';
import { createPlaceServices, resolvePoint } from '../core/services/places.js';

const ROW = (Name, lon, lat, Address = '') => ({ Name, Address, Geometry: `POINT (${lon} ${lat})` });

test('挑名稱包含查詢字、最短的那筆；都不包含、座標壞掉或在台灣外的不收', () => {
  assert.deepEqual(pickMark([ROW('中華電信台北101服務中心', 121.56, 25.03), ROW('台北101觀景台', 121.5645, 25.0336)], '台北101'), { name: '台北101觀景台', address: '', lat: 25.0336, lon: 121.5645 });
  assert.equal(pickMark([ROW('板橋高中地下停車場', 121.459, 25.0121, '新北市板橋區文化路1段25號B1')], '板橋高中').address, '新北市板橋區文化路1段25號B1');
  assert.equal(pickMark([ROW('某某停車場', 121.5, 25.0)], '中山女高'), null, '名稱不包含：不猜');
  assert.equal(pickMark([{ Name: '中山女高', Geometry: 'oops' }, ROW('中山女高', 140, 35)], '中山女高'), null);
  assert.equal(pickMark(null, 'x'), null);
});

test('服務：用 TDX Markname 端點、查詢字編碼；太短不查；示範版查不到', async () => {
  const urls = [];
  const tdx = { get: async (path) => { urls.push(path); return [ROW('新北市立土城醫院', 121.449, 24.976)]; } };
  const g = createGeocodeServices(tdx);
  assert.equal((await g.markname('土城醫院')).name, '新北市立土城醫院');
  assert.match(urls[0], /^\/advanced\/V3\/Map\/GeoCode\/Coordinate\/Markname\/%E5%9C%9F/);
  assert.equal(await g.markname('土城'), null);
  assert.equal(urls.length, 1, '兩個字不查（太廣）');
  assert.equal(await createMockGeocodeServices().markname('土城醫院'), null);
});

test('找地點：地標只對到一部分、也沒有同名站牌時用地理編碼（「板橋高中」不是板橋車站）；有站牌就不查；指定縣市不符不收', async () => {
  let calls = 0;
  const geocode = { markname: async (q) => { calls++; return q === '板橋高中' ? { name: '板橋高中地下停車場', address: '新北市板橋區文化路1段25號B1', lat: 25.0121, lon: 121.459 } : null; } };
  const places = createPlaceServices({ bus: { stationsNamed: async ({ name }) => (name === '中山女高' ? [{ name, city: 'Taipei', lat: 25.0488, lon: 121.537, stops: 2 }] : []) }, geocode });
  const r = await places.find({ query: '板橋高中' });
  assert.deepEqual([r[0].name, r[0].kind, r[0].city], ['板橋高中', 'geocode', 'NewTaipei']);
  assert.equal((await resolvePoint(places, '板橋高中')).name, '板橋高中', '地理編碼是本體位置，不標概略');
  assert.equal((await places.find({ query: '中山女高' }))[0].kind, 'busstop');
  const before = calls;
  await places.find({ query: '台北101' });
  assert.equal(calls, before, '地標完全對得上：不用額度');
  assert.ok(!(await places.find({ query: '板橋高中', city: 'Taichung' })).some((x) => x.kind === 'geocode'), '指定台中：新北的結果不收');
});
