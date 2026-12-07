// 權重敏感度報表（scripts/decision-sensitivity.js）：不是 CI 必過的數字，只確保腳本能跑、報表格式完整。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sensitivity, toMarkdown, batches, FACTORS } from '../scripts/decision-sensitivity.js';
import { CRITERIA } from '../core/decide.js';

test('起訖批次：市區 1122 組（台北市 34 個地標兩兩）、跨城只配不同縣市的車站', () => {
  const [city, inter] = batches();
  assert.equal(city.pairs.length, 1122);
  assert.ok(inter.pairs.length > 0 && inter.pairs.every(([a, b]) => a.city !== b.city && a.kind === 'station' && b.kind === 'station'));
});

test('少量起訖跑得完，報表有每個權重、狀況與 Pareto 前後', async () => {
  const rep = await sensitivity({ limit: 4 });
  assert.equal(rep.batches.length, 2);
  for (const bt of rep.batches) {
    assert.ok(bt.n > 0);
    for (const c of CRITERIA) for (const f of FACTORS) assert.ok(Number.isInteger(bt.flips[c.key][f]));
    assert.ok(bt.pareto.rr.before.all >= 0 && bt.pareto.rr.after.all >= 0);
  }
  const md = toMarkdown(rep);
  assert.match(md, /^# 權重敏感度報表/);
  for (const c of CRITERIA) assert.ok(md.includes(c.label), c.label);
  assert.match(md, /Pareto 排除前後/);
  assert.match(md, /最敏感的權重/);
});
