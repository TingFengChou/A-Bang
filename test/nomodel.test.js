// 雲端先不接 AI 模型（2026-11-30 上線準備）：資料是真的、由內建規則回答時，不說成「示範模式」（使用者會以為資料是假的）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgentHandler } from '../server/agent.js';
import { createServices } from '../core/index.js';

const run = async (svc) => {
  const h = createAgentHandler({ svc, env: {}, provider: null });
  const chunks = [];
  const res = { writeHead() {}, write: (c) => chunks.push(c), end() { this.writableEnded = true; }, writableEnded: false };
  await h.handle(res, { messages: [{ role: 'user', content: '92 汽油多少錢' }] });
  const status = chunks.join('').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((e) => e.type === 'status');
  return { mode: h.mode.mode, status: status.mode };
};

test('沒接模型＋真實資料：狀態是 nomodel；示範資料：照舊 demo', async () => {
  const mock = createServices({ forceMock: true });
  assert.deepEqual(await run({ ...mock, mode: 'live' }), { mode: 'nomodel', status: 'nomodel' });
  assert.deepEqual(await run(mock), { mode: 'demo', status: 'demo' });
});
