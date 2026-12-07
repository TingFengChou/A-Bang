// POST /api/v1/agent（M5-06）：NDJSON 串流、請求驗證 400、方法 405、限流 429（agent id＋IP）、計量
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createAgentHandler } from '../server/agent.js';
import { createServices } from '../core/index.js';

let http, BASE;

before(async () => {
  // PORT=0 讓伺服器自己挑，從啟動訊息讀實際的 port（先找空 port 再關掉，中間會被同時跑的其他測試搶走，打到別人的伺服器回 404）
  http = spawn(process.execPath, ['server/http.js'], { env: { ...process.env, PORT: '0', DEMO_MODE: '1', AGENT_RPM: '10', JUDGE: 'off', ANSWER_REPORT_DIR: 'off' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    let out = '';
    http.stdout.on('data', (d) => {
      out += String(d);
      const m = /running → http:\/\/localhost:(\d+)/.exec(out);
      if (m) { BASE = `http://127.0.0.1:${m[1]}`; resolve(); }
    });
    http.on('exit', (c) => reject(new Error(`server exited ${c}`)));
    setTimeout(() => reject(new Error('server start timeout')), 8000);
  });
});
after(() => http?.kill());

const post = (body) => fetch(`${BASE}/api/v1/agent`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('NDJSON 串流：示範模式完整事件，不帶 CORS', async () => {
  const r = await post({ messages: [{ role: 'user', content: '從西門町到台北 101 怎麼去？' }] });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/x-ndjson/);
  assert.equal(r.headers.get('access-control-allow-origin'), null);
  const events = (await r.text()).trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual([events[0].type, events[0].mode, events.at(-1).type], ['status', 'demo', 'done']);
  assert.ok(events.some((e) => e.type === 'decision'));
});

test('client_tool_call：沒起點時請客戶端定位；拿到座標後用「您的位置」規劃；拒絕時用預設起點', async () => {
  const { runAgent } = await import('../public/js/agent/client.js');
  const msg = { messages: [{ role: 'user', content: '我想去台北101' }] };
  const collect = async (locate) => { const es = []; await runAgent(msg, (e) => es.push(e), { base: BASE, locate }); return es; };
  // 拿到定位
  const ok = await collect(async () => ({ lat: 25.0478, lon: 121.517 }));
  const call = ok.find((e) => e.type === 'client_tool_call');
  assert.deepEqual([call.name, call.id], ['device_location', 'loc1']);
  assert.deepEqual(ok.find((e) => e.type === 'client_tool_result'), { type: 'client_tool_result', id: 'loc1', name: 'device_location', ok: true }, '畫面用：定位完成（不含座標）');
  const trip = ok.find((e) => e.type === 'tool_result' && e.tool === 'plan_trip');
  assert.equal(trip.data.from.name, '您的位置');
  assert.ok(!ok.find((e) => e.type === 'text').delta.includes('沒說從哪出發'));
  // 拒絕定位：照示範預設起點，總結說明
  const no = await collect(async () => null);
  assert.equal(no.find((e) => e.type === 'client_tool_result').ok, false);
  assert.match(no.find((e) => e.type === 'text').delta, /沒拿到[你您]的位置，先從「臺北車站」算；告訴我從哪出發就重算/, '拒絕定位不是「您沒說」');
});


test('驗證 400、方法 405、超過每分鐘上限 429', async () => {
  assert.equal((await post({ messages: [] })).status, 400);
  assert.equal((await fetch(`${BASE}/api/v1/agent`)).status, 405);
  let last;
  for (let i = 0; i < 12; i++) { last = await post({ messages: [{ role: 'user', content: '今天天氣如何' }] }); if (last.status === 429) break; }
  assert.equal(last.status, 429);
  assert.ok(Number(last.headers.get('retry-after')) > 0);
  assert.match((await last.json()).error, /問太快了/);
});

test('手機 App 來源（ADR-0013）：預檢與回應帶 CORS；其他網站不帶', async () => {
  const pre = (origin) => fetch(`${BASE}/api/v1/agent`, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
  for (const o of ['capacitor://localhost', 'https://localhost']) {
    const r = await pre(o);
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('access-control-allow-origin'), o);
  }
  assert.equal((await pre('https://evil.example')).headers.get('access-control-allow-origin'), null);
  const r = await fetch(`${BASE}/api/v1/agent`, { method: 'POST', headers: { origin: 'capacitor://localhost', 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: '今天天氣如何' }] }) });
  assert.equal(r.headers.get('access-control-allow-origin'), 'capacitor://localhost', '就算被限流（429）也要讓 App 讀得到訊息');
  await r.body?.cancel();
  const rest = (origin) => fetch(`${BASE}/api/v1/status`, { headers: { origin } }).then((x) => x.headers.get('access-control-allow-origin'));
  assert.equal(await rest('https://localhost'), 'https://localhost', 'REST 讀取路由（公車、天氣…）也給 App');
  assert.equal(await rest('https://evil.example'), null);
});

test('別的網站送不需要預檢的跨站請求擋下（V8-1：會用到模型額度）；本站與 App 照常', async () => {
  const body = JSON.stringify({ messages: [{ role: 'user', content: '台北到高雄' }] });
  const REPORT = JSON.stringify({ reason: 'wrong', intent: 'trip', source: 'rule', version: { app: 'web' } });
  const send = (path, headers) => fetch(`${BASE}${path}`, { method: 'POST', headers, body: path.includes('suggest') ? JSON.stringify({ asks: ['307 到哪了'] }) : path.includes('report') ? REPORT : body });
  for (const path of ['/api/v1/agent', '/api/v1/suggest/check', '/api/v1/report']) {
    const plain = await send(path, { 'content-type': 'text/plain' }); // no-cors 的 fetch、表單都只能送這種
    assert.equal(plain.status, 415, `${path} text/plain`);
    const evil = await send(path, { origin: 'https://evil.example', 'content-type': 'application/json' });
    assert.equal(evil.status, 403, `${path} 別的網站`);
    assert.equal(evil.headers.get('access-control-allow-origin'), null, '錯誤也不帶 *');
    for (const origin of [new URL(BASE).origin, 'capacitor://localhost']) {
      const ok = await send(path, { origin, 'content-type': 'application/json' });
      assert.ok(![403, 415].includes(ok.status), `${path} ${origin} → ${ok.status}`); // 本站、App（可能被前面的測試限流 429，但不是擋來源）
      await ok.body?.cancel();
    }
  }
  const bad = await fetch(`${BASE}/api/v1/agent`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
  assert.equal(bad.headers.get('access-control-allow-origin'), null, 'agent 出錯的回應不帶 *');
});

test('回報這個回答（HY-11）：只收允許的欄位（多了原句、座標就 400）、只收 POST、App 來源有 CORS', async () => {
  const report = (body, headers = {}) => fetch(`${BASE}/api/v1/report`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const ok = { reason: 'inappropriate', intent: 'weather', source: 'server', version: { app: '1.0.0', pack: '2026.12.07-0', engine: 'apple' } };
  const r = await report(ok, { origin: 'capacitor://localhost' });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { data: { ok: true } });
  assert.equal(r.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  for (const extra of [{ text: '明天會下雨嗎' }, { lat: 25.04, lon: 121.5 }, { answer: '會下雨' }]) {
    const bad = await report({ ...ok, ...extra });
    assert.equal(bad.status, 400, JSON.stringify(extra));
    assert.match((await bad.json()).error, /不收這些欄位/);
    assert.equal(bad.headers.get('access-control-allow-origin'), null, '錯誤也不帶 *');
  }
  const get = await fetch(`${BASE}/api/v1/report`);
  assert.equal(get.status, 405);
  await get.body?.cancel();
});

test('handler：計量以 agent id 為單位、上游錯誤以 error 事件結束', async () => {
  const svc = createServices({ forceMock: true });
  const h = createAgentHandler({ svc, env: { AGENT_RPM: '2', AGENT_RPD: '100' } });
  assert.deepEqual([h.limit('life', '1.1.1.1').ok, h.limit('life', '1.1.1.1').ok, h.limit('life', '1.1.1.1').ok], [true, true, false]);
  assert.ok(h.limit('life', '2.2.2.2').ok, '不同 IP 各自計算');
  const chunks = [];
  const res = { writableEnded: false, writeHead() {}, write: (c) => chunks.push(c), end() { this.writableEnded = true; } };
  await h.handle(res, { messages: [{ role: 'user', content: '307 到哪了？我在臺北車站' }] });
  const u = h.usage('life');
  assert.deepEqual([u.requests, u.toolCalls >= 1, u.budget], [1, true, 5000]);
  assert.equal(JSON.parse(chunks.at(-1)).type, 'done');
});

test('手機上的小模型（E3）：白名單檔案、App 來源的 CORS、其他路徑 404', async () => {
  const wasm = await fetch(`${BASE}/edge-model/ort-wasm-simd-threaded.asyncify.wasm`, { method: 'HEAD', headers: { origin: 'capacitor://localhost' } });
  assert.equal(wasm.status, 200);
  assert.equal(wasm.headers.get('content-type'), 'application/wasm');
  assert.equal(wasm.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  assert.ok(Number(wasm.headers.get('content-length')) > 1_000_000);
  const other = await fetch(`${BASE}/edge-model/ort-wasm-simd-threaded.asyncify.wasm`, { method: 'HEAD', headers: { origin: 'https://evil.example' } });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
  for (const bad of ['/edge-model/../package.json', '/edge-model/Xenova/multilingual-e5-small/../../../package.json', '/edge-model/package.json', '/edge-model/Xenova/multilingual-e5-small/onnx/model.onnx']) {
    const r = await fetch(`${BASE}${bad}`, { method: 'HEAD' });
    assert.notEqual(r.headers.get('content-type'), 'application/octet-stream', bad);
    assert.ok(r.status === 404 || r.headers.get('content-type')?.startsWith('text/html'), `${bad} → ${r.status}`); // fetch 會把 .. 正規化掉，落到 SPA index.html
  }
  assert.equal((await fetch(`${BASE}/edge-model/x`, { method: 'POST' })).status, 405);
  const js = await fetch(`${BASE}/vendor/transformers.min.js`, { method: 'HEAD' });
  assert.equal(js.status, 200);
  const cls = await fetch(`${BASE}/core/judge-classifier.json`);
  assert.equal(cls.status, 200);
  assert.ok((await cls.json()).intents.trip);
});

test('短劇封面（伺服器代抓）：示範海報、沙箱 CSP、nosniff；不合格或沒有的 404', async () => {
  const r = await fetch(`${BASE}/api/v1/drama/cover/demo-last-train`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/svg+xml');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.match(r.headers.get('content-security-policy'), /sandbox/);
  assert.match(r.headers.get('cache-control'), /max-age=86400/);
  assert.match(await r.text(), /<svg/);
  assert.equal((await fetch(`${BASE}/api/v1/drama/cover/no-such-drama`)).status, 404);
  assert.equal((await fetch(`${BASE}/api/v1/drama/cover/..%2F..%2Fpackage.json`)).status, 404);
  assert.equal((await fetch(`${BASE}/api/v1/drama/cover/demo-last-train`, { method: 'POST' })).status, 405);
});
