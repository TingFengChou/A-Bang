// 重算後名次變了就說原因（2026-11-29 三峽→國父紀念館：先推台鐵，改成公車後公車分數比台鐵高）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankChange } from '../public/js/agent/rank-change.js';

const tra = (o = {}) => ({ id: 'tra', role: 'tra', name: '台鐵區間快', waitMin: 6, train: { no: '1234' }, ...o });
const bus = (o = {}) => ({ id: 'bus-939', role: 'bus', name: '公車 939', waitMin: 10, etaUnknown: true, ...o });
const metro = (o = {}) => ({ id: 'metro', role: 'metro', name: '捷運', waitMin: 9, ...o });
const dec = (options, order, extra = {}) => ({ to: '國父紀念館', states: [], options, ranked: order.map((id, i) => ({ id, score: 60 - i })), excluded: [], ...extra });

test('公車到站時間從不明變成查到：說查到了、等幾分，所以公車排到台鐵前面', () => {
  const prev = dec([tra(), bus(), metro()], ['tra', 'bus-939', 'metro']);
  const cur = dec([tra(), bus({ etaUnknown: false, waitMin: 8 }), metro()], ['bus-939', 'tra', 'metro'], { mode: 'bus' });
  assert.equal(rankChange(prev, cur), '重新查了一次：公車 939 剛剛還不知道車什麼時候來，現在查到了（等約 8 分），所以「公車 939」排到「台鐵區間快」前面。');
  assert.match(rankChange(prev, cur, 'en'), /^I checked again: 公車 939 had no arrival time a moment ago; now it does \(about 8 min wait\), so 公車 939 now ranks above 台鐵區間快\.$/);
});

test('台鐵那班開走了（車次換了、等更久）；沒有班次的方式說等車時間變長；對方車快到了', () => {
  const prev = dec([tra(), bus({ etaUnknown: false }), metro()], ['tra', 'bus-939', 'metro']);
  const left = dec([tra({ waitMin: 31, train: { no: '1240' } }), bus({ etaUnknown: false }), metro()], ['bus-939', 'tra', 'metro']);
  assert.match(rankChange(prev, left), /台鐵區間快 剛剛那班開走了，下一班要等約 31 分/);
  const longer = dec([tra({ waitMin: 20 }), bus({ etaUnknown: false }), metro()], ['metro', 'tra', 'bus-939']);
  assert.match(rankChange(prev, longer), /要等的時間從約 6 分變成 20 分，所以「捷運」排到「台鐵區間快」前面/);
  const soon = dec([tra(), bus({ etaUnknown: false, waitMin: 2 }), metro()], ['bus-939', 'tra', 'metro']);
  assert.match(rankChange(prev, soon), /公車 939 的車快到了（等約 2 分）/);
});

test('上一輪第一名這次被排除：說原因；狀況變了就說狀況；找不到資料差異就說即時資料更新了', () => {
  const prev = dec([tra(), bus({ etaUnknown: false }), metro()], ['tra', 'bus-939', 'metro']);
  const out = dec([bus({ etaUnknown: false }), metro()], ['metro', 'bus-939'], { excluded: [{ id: 'tra', name: '台鐵區間快', why: '09:40 才到，超過 09:30' }] });
  assert.match(rankChange(prev, out), /台鐵區間快 這次不列入（09:40 才到，超過 09:30），所以「捷運」排到「台鐵區間快」前面/);
  const said = dec([tra(), bus({ etaUnknown: false }), metro()], ['metro', 'tra', 'bus-939'], { states: ['hurry'] });
  assert.match(rankChange(prev, said), /您說的狀況不一樣了/);
  const same = dec([tra(), bus({ etaUnknown: false }), metro()], ['metro', 'tra', 'bus-939']);
  assert.match(rankChange(prev, same), /即時資料更新了/);
});

test('不說的情況：第一名沒換、不是同一段行程、第一次、可比的方案不到兩個', () => {
  const prev = dec([tra(), bus()], ['tra', 'bus-939']);
  assert.equal(rankChange(prev, dec([tra(), bus()], ['tra', 'bus-939'])), null);
  assert.equal(rankChange(prev, { ...dec([tra(), bus({ etaUnknown: false })], ['bus-939', 'tra']), to: '台北101' }), null);
  assert.equal(rankChange(null, prev), null);
  assert.equal(rankChange({ ...prev, to: null }, prev), null);
  assert.equal(rankChange(prev, dec([tra(), metro()], ['metro', 'tra']).ranked.length && dec([metro()], ['metro'])), null);
});
