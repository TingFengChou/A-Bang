// edge pack（ADR-0025 第 3 點、HY-06／HY-07）：簽章、雜湊、清單期限與重放、minApp、撤銷（含連鎖）、防降級、分批、
// 下載中斷、離線、本機自動退回、依模型版本選指示；伺服器端點；發布腳本的清單規則。測試用的金鑰只在這裡產生。
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  cmpVersion, cmpNumeric, appOk, verifyEnvelope, checkPack, checkManifest, bucketOf, sha256Hex, pickActive, planUpdate, recordJudge,
  globMatch, rangeMatch, whenMatches, selectEngine, PackError,
} from '../core/edge-pack.js';
import { createEdgePack, _setEdgePack, EDGE_PACK_KEY, EDGE_PACK_SEED_KEY } from '../public/js/edge-pack.js';
import { BUILTIN_EDGE_PACK, BUILTIN_EDGE_PACK_VERSION, EDGE_INTENTS, EDGE_STATES, EDGE_JUDGE_INSTRUCTIONS, EDGE_JUDGE_INSTRUCTIONS_APPLE, judgeInstructions, judgeSelection, edgeJudge, edgeJudgeReady, edgeStatus, _resetEdge } from '../public/js/edge-judge.js';
import { signEnvelope, spkiOf, packPayload, nextManifest } from '../scripts/edge-pack-publish.js';
import { createEdgePackStore } from '../core/services/edge-pack.js';
import { restRoutes, runRoute } from '../server/rest.js';
import { createServices } from '../core/index.js';

const { privateKey: KEY } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const { privateKey: OTHER } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const KEYS = [{ id: 'test-1', spki: spkiOf(KEY) }];
const DAY = 86400_000;
const T0 = Date.parse('2026-12-20T00:00:00Z');
const V1 = '2026.12.20-1', V2 = '2026.12.21-1', V3 = '2026.12.22-1';
const NANO = '你是阿幫的意圖判斷器（測試版指示），只判斷，不回答。';

const packOf = (version, extra = {}) => ({ engines: [{ engine: 'gemini-nano', id: `nano-${version}`, instructions: `${NANO}${version}` }, { engine: 'apple', instructions: `${NANO}apple ${version}` }], intents: EDGE_INTENTS, ...extra, version });
const lists = { intents: EDGE_INTENTS, states: EDGE_STATES };

/** 假伺服器：發布者簽好的檔案（manifest＋各版），可以模擬離線、下載中斷、竄改 */
function publisher({ key = KEY, keyId = 'test-1' } = {}) {
  const files = new Map();
  let prev = null;
  const pub = {
    files, offline: false, breakPack: false, calls: [],
    async publish(version, { minApp = '1.0.0', rollout = 100, extra = {} } = {}) {
      const payload = packPayload(packOf(version, extra), { version, minApp, ...lists });
      files.set(version, signEnvelope(payload, key, keyId));
      return pub.manifest({ add: { version, sha256: await sha256Hex(payload), minApp, bytes: payload.length }, rollout });
    },
    manifest(o = {}) {
      prev = nextManifest(prev, { now: pub.now ?? T0, builtinVersion: BUILTIN_EDGE_PACK_VERSION, ...o });
      files.set('manifest', signEnvelope(JSON.stringify(prev), key, keyId));
      return prev;
    },
    async fetchJson(path) {
      pub.calls.push(path);
      if (pub.offline) throw new TypeError('Failed to fetch');
      if (path === '/api/v1/edge-pack/manifest') return files.get('manifest') ?? null;
      const v = new URL(path, 'http://x').searchParams.get('version');
      if (pub.breakPack) throw new TypeError('network connection was lost'); // 下載中斷
      return files.get(v) ?? null;
    },
  };
  return pub;
}
function memStorage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; }
/** 手機：同一個 storage 可以「重開 App」 */
function phone(pub, { storage = memStorage(), appVersion = '1.0.0', clock = { t: T0 + 1000 } } = {}) {
  const mk = () => createEdgePack({ builtin: BUILTIN_EDGE_PACK, ...lists, appVersion, keys: KEYS, storage, fetchJson: pub.fetchJson, now: () => clock.t });
  return { storage, clock, mk, async boot() { const c = mk(); await c.init(); return c; } };
}

afterEach(() => { delete globalThis.Capacitor; _resetEdge(); _setEdgePack(null); });

// ───── 純函式 ─────

test('版本：YYYY.MM.DD-N 依日期與序號比大小；App／系統版本依數字比', () => {
  assert.ok(cmpVersion('2026.12.20-2', '2026.12.20-10') < 0);
  assert.ok(cmpVersion('2027.01.01-0', '2026.12.31-99') > 0);
  assert.equal(cmpVersion(V1, V1), 0);
  assert.throws(() => cmpVersion('2026-12-20', V1), PackError);
  assert.ok(cmpNumeric('1.10.0', '1.9') > 0);
  assert.equal(cmpNumeric('abc', '1'), null);
  assert.ok(appOk('1.0.0', '1.0.0') && appOk('1.0', '1.2.3') && !appOk('1.4.0', '1.3.9'));
  assert.equal(appOk('1.0.0', null), false, '不知道 App 版本：不收');
});

test('簽章：對的通過；payload 被改、簽章被改、別把金鑰、不認得的 key id、格式不對都不收', async () => {
  const env = signEnvelope('{"a":1}', KEY, 'test-1');
  assert.deepEqual((await verifyEnvelope(env, KEYS)).data, { a: 1 });
  const code = async (e, k = KEYS) => { try { await verifyEnvelope(e, k); return 'ok'; } catch (x) { return x.code; } };
  assert.equal(await code({ ...env, payload: '{"a":2}' }), 'bad-signature');
  const sig = Buffer.from(env.sig, 'base64'); sig[5] ^= 1;
  assert.equal(await code({ ...env, sig: sig.toString('base64') }), 'bad-signature');
  assert.equal(await code(signEnvelope('{"a":1}', OTHER, 'test-1')), 'bad-signature', '別把私鑰簽的');
  assert.equal(await code({ ...env, keyId: 'nope' }), 'unknown-key');
  assert.equal(await code(env, []), 'unknown-key', 'App 裡還沒有公鑰：一律不收');
  assert.equal(await code({ ...env, alg: 'none' }), 'bad-envelope');
  assert.equal(await code({ ...env, sig: 'AAAA' }), 'bad-signature');
  assert.equal(await code(signEnvelope('[1]', KEY, 'test-1')), 'bad-json');
});

test('資料檔格式：只收 App 認得的意圖與引擎；指示長度、when 條件、minApp 都檢查', () => {
  const ok = { schema: 1, version: V1, minApp: '1.0.0', ...packOf(V1) };
  assert.equal(checkPack(ok, { ...lists, appVersion: '1.0.0', version: V1 }), ok);
  const code = (p, o = {}) => { try { checkPack(p, { ...lists, ...o }); return 'ok'; } catch (e) { return e.code; } };
  assert.equal(code({ ...ok, intents: [...EDGE_INTENTS, 'order_pizza'] }), 'bad-intents', '新功能要新版 App');
  assert.equal(code({ ...ok, intents: ['trip'] }), 'bad-intents', '一定要有 unknown');
  assert.equal(code({ ...ok, engines: [{ engine: 'gpt', instructions: NANO }] }), 'bad-engines');
  assert.equal(code({ ...ok, engines: [{ engine: 'apple', instructions: 'x'.repeat(7000) }] }), 'bad-instructions');
  assert.equal(code({ ...ok, engines: [{ engine: 'apple', instructions: NANO, when: { cpu: 'arm' } }] }), 'bad-when');
  assert.equal(code({ ...ok, engines: [{ engine: 'apple', instructions: NANO, when: { os: '>=26; rm -rf' } }] }), 'bad-when');
  assert.equal(code({ ...ok, minApp: '1.4.0' }, { appVersion: '1.3.0' }), 'min-app');
  assert.equal(code(ok, { appVersion: null }), 'min-app');
  assert.equal(code(ok, { version: V2 }), 'version-mismatch');
  assert.equal(code({ ...ok, schema: 2 }), 'bad-schema');
});

test('清單：過期不收、比上次舊的不收（重放）；rollout、撤銷清單格式', () => {
  const m = nextManifest(null, { now: T0, add: { version: V1, sha256: 'a'.repeat(64), minApp: '1.0.0', bytes: 10 }, rollout: 100 });
  assert.equal(checkManifest(m, { now: T0 + 1 }), m);
  const code = (x, o) => { try { checkManifest(x, o); return 'ok'; } catch (e) { return e.code; } };
  assert.equal(code(m, { now: T0 + 31 * DAY }), 'expired');
  assert.equal(code(m, { now: T0, lastIssuedAt: '2026-12-21T00:00:00Z' }), 'replay');
  assert.equal(code({ ...m, current: { version: V1, rollout: 101 } }, { now: T0 }), 'bad-rollout');
  assert.equal(code({ ...m, revoked: ['../etc'] }, { now: T0 }), 'bad-revoked');
  assert.equal(code({ ...m, versions: { [V1]: { sha256: 'xyz', minApp: '1' } } }, { now: T0 }), 'bad-versions');
});

test('分批：桶號 0～99、同一個種子同一版固定、不同版是不同的一群人', async () => {
  const b = await bucketOf('seed-a', V1);
  assert.ok(Number.isInteger(b) && b >= 0 && b < 100);
  assert.equal(await bucketOf('seed-a', V1), b);
  const seeds = Array.from({ length: 200 }, (_, i) => `s${i}`);
  const first = await Promise.all(seeds.map((s) => bucketOf(s, V1)));
  const second = await Promise.all(seeds.map((s) => bucketOf(s, V2)));
  const early1 = new Set(seeds.filter((_, i) => first[i] < 10)), early2 = seeds.filter((_, i) => second[i] < 10);
  assert.ok(early1.size > 5 && early1.size < 40, `約 10%：${early1.size}`);
  assert.ok(early2.filter((s) => early1.has(s)).length < early1.size / 2, '下一版先拿到的不是同一批人');
});

test('選版（pickActive）：撤銷優先、連鎖退到內建版、內建版也撤銷就停用；本機退回、比內建版舊的跳過', () => {
  const B = BUILTIN_EDGE_PACK;
  const p = (v) => ({ version: v, pack: { minApp: '1.0.0', version: v } });
  assert.equal(pickActive({ builtin: B, current: p(V2), previous: p(V1), appVersion: '1.0.0' }).version, V2);
  assert.equal(pickActive({ builtin: B, current: p(V2), previous: p(V1), revoked: [V2], appVersion: '1.0.0' }).version, V1);
  assert.equal(pickActive({ builtin: B, current: p(V2), previous: p(V1), revoked: [V2, V1], appVersion: '1.0.0' }).slot, 'builtin');
  assert.deepEqual(pickActive({ builtin: B, current: p(V2), previous: p(V1), revoked: [V2, V1, B.version], appVersion: '1.0.0' }), { disabled: true, reason: 'revoked' });
  assert.equal(pickActive({ builtin: B, current: p(V2), previous: p(V1), localBad: [V2], appVersion: '1.0.0' }).version, V1);
  assert.equal(pickActive({ builtin: B, current: { version: V2, pack: { minApp: '9.0.0' } }, appVersion: '1.0.0' }).slot, 'builtin', '存著的版本 minApp 照樣檢查');
  assert.equal(pickActive({ builtin: { ...B, version: '2027.01.01-0' }, current: p(V2), appVersion: '1.0.0' }).slot, 'builtin', 'App 更新後內建版比較新');
});

test('planUpdate：撤銷、不在分批、防降級（除非清單標回滾）、回滾到內建版或上一版不必下載', () => {
  const B = BUILTIN_EDGE_PACK;
  const m = (current, extra = {}) => ({ current, versions: { [V1]: { sha256: 'a'.repeat(64), minApp: '1.0.0' }, [V2]: { sha256: 'b'.repeat(64), minApp: '1.0.0' } }, revoked: [], ...extra });
  const plan = (man, s = {}) => planUpdate({ manifest: man, builtin: B, bucket: 50, appVersion: '1.0.0', ...s });
  assert.equal(plan(m({ version: V2, rollout: 100 })).action, 'download');
  assert.equal(plan(m({ version: V2, rollout: 50 })).reason, 'not-in-rollout', 'rollout 要大於桶號');
  assert.equal(plan(m({ version: V2, rollout: 51 })).action, 'download');
  assert.equal(plan(m({ version: V2, rollout: 100 }, { revoked: [V2] })).reason, 'revoked');
  assert.equal(plan(m({ version: V1, rollout: 100 }), { current: { version: V2 } }).reason, 'downgrade');
  assert.equal(plan(m({ version: V1, rollout: 100, rollback: true }), { current: { version: V2 }, previous: { version: V1 } }).action, 'use-previous');
  assert.equal(plan(m({ version: B.version, rollout: 100, rollback: true }), { current: { version: V2 } }).action, 'use-builtin');
  assert.equal(plan(m({ version: V2, rollout: 100 }), { localBad: [V2] }).reason, 'local-bad', '本機退回過的不再裝');
  assert.equal(plan(m({ version: V2, rollout: 100 }, { versions: { [V2]: { sha256: 'b'.repeat(64), minApp: '2.0.0' } } })).reason, 'min-app');
  assert.equal(plan(m({ version: V2, rollout: 100 }), { current: { version: V2 } }).reason, 'same');
});

test('本機自動退回（recordJudge）：前 20 次失敗 ≥ 4 且高於上一版 3 倍；上一版是 0 只看絕對門檻', () => {
  const run = (seq, stats = {}, o = { prevVersion: V1 }) => { let s = stats, rb = false, at = null; seq.forEach((ok, i) => { const r = recordJudge(s, V2, ok, o); s = r.stats; if (r.rollback && !rb) { rb = true; at = i + 1; } }); return { rb, at, s }; };
  assert.equal(run([false, true, false, true, false, true, false]).at, 7, '第 4 次失敗就退回（上一版 0 失敗）');
  assert.equal(run([false, false, false, true, true]).rb, false, '3 次不退');
  const prev = { [V1]: { n: 20, fail: 2 } }; // 上一版 10%
  assert.equal(run([false, false, false, false, ...Array(6).fill(true)], prev).rb, true, '4/4＝100% > 30%');
  assert.equal(run([...Array(12).fill(true), false, false, false, false], prev).rb, false, '4/16＝25% 不到 30%');
  assert.equal(run([...Array(20).fill(true), false, false, false, false, false]).rb, false, '只看前 20 次');
  assert.equal(run([false, false, false, false], {}, { prevVersion: V1, slot: 'previous' }).rb, false, '只有目前版會退');
  assert.equal(run([false, false, false, false], {}, { prevVersion: null }).rb, false, '沒有可以退的');
});

test('依模型版本選指示（HY-07）：modelName 萬用字元、AICore／系統版本範圍；同引擎第一個成立的；都不成立回 null', () => {
  assert.ok(globMatch('nano-v4*', 'nano-v4-fast') && !globMatch('nano-v4*', 'nano-v3') && globMatch('*', undefined) && !globMatch('nano*', undefined));
  assert.ok(globMatch('NANO-V2', 'nano-v2'), '不分大小寫');
  assert.ok(!globMatch('a.c', 'abc'), '. 不是萬用字元');
  assert.ok(rangeMatch('>=26', '26.1') && rangeMatch('>=26 <27', '26.4.1') && !rangeMatch('>=26 <27', '27.0') && rangeMatch('16', '16'));
  assert.ok(!rangeMatch('>=26', undefined) && !rangeMatch('>=26', 'beta') && !rangeMatch('~26', '26'));
  assert.ok(rangeMatch('>=1.0', '1.0.123-prod'), 'AICore 版本只看前面的數字');
  assert.ok(whenMatches(undefined, {}) && whenMatches({}, {}) && whenMatches({ modelName: '*' }, {}));
  assert.ok(!whenMatches({ modelName: 'nano-v4*' }, {}), 'iOS 沒有 modelName：只有 * 成立');
  const pack = { engines: [
    { engine: 'gemini-nano', id: 'v4', instructions: 'A', when: { modelName: 'nano-v4*' } },
    { engine: 'gemini-nano', id: 'old-aicore', instructions: 'B', when: { aicore: '<1.0' } },
    { engine: 'gemini-nano', id: 'nano', instructions: 'C' },
    { engine: 'apple', id: 'ios27', instructions: 'D', when: { os: '>=27' } },
    { engine: 'apple', id: 'ios26', instructions: 'E', when: { os: '>=26 <27' } },
  ] };
  assert.equal(selectEngine(pack, 'gemini-nano', { modelName: 'nano-v4-fast', aicoreVersion: '0.9' }).id, 'v4', '依序第一個');
  assert.equal(selectEngine(pack, 'gemini-nano', { modelName: 'nano-v3', aicoreVersion: '0.9' }).id, 'old-aicore');
  assert.equal(selectEngine(pack, 'gemini-nano', {}).id, 'nano', '沒有回報：用沒有 when 的預設');
  assert.equal(selectEngine(pack, 'apple', { osVersion: '27.0' }).id, 'ios27');
  assert.equal(selectEngine(pack, 'apple', { osVersion: '26.2' }).id, 'ios26');
  assert.equal(selectEngine(pack, 'apple', { osVersion: '18.5' }), null, '都不成立：呼叫端用內建版');
});

// ───── 手機上的流程（createEdgePack） ─────

test('沒有發布過：用內建版；App 裡沒有公鑰時根本不下載', async () => {
  const pub = publisher();
  const ph = phone(pub);
  const c = await ph.boot();
  assert.equal(c.active().slot, 'builtin');
  assert.deepEqual(await c.check(), { ok: true, action: 'none', reason: 'no-manifest' });
  const noKey = createEdgePack({ builtin: BUILTIN_EDGE_PACK, ...lists, appVersion: '1.0.0', keys: [], storage: memStorage(), fetchJson: pub.fetchJson });
  pub.calls.length = 0;
  assert.equal((await noKey.check()).reason, 'no-key');
  assert.equal(pub.calls.length, 0);
});

test('新版生效不必重新安裝 App：下載驗證後馬上用，重開 App 從手機上的存檔載入（重新驗章）', async () => {
  const pub = publisher();
  await pub.publish(V1);
  const ph = phone(pub);
  const c = await ph.boot();
  assert.deepEqual(await c.check(), { ok: true, action: 'download', version: V1 });
  assert.equal(c.active().version, V1);
  assert.match(c.active().pack.engines[0].instructions, /測試版指示/);
  pub.offline = true;
  const again = await ph.boot();
  assert.equal(again.active().version, V1, '離線重開也用 V1');
  assert.ok(ph.storage.getItem(EDGE_PACK_SEED_KEY).match(/^[0-9a-f]{32}$/), '種子只存在手機');
  assert.ok(!pub.calls.some((p) => /seed|[0-9a-f]{32}/.test(p)), '種子不送伺服器');
  // 存檔被改：重開時驗章不過 → 丟掉、用內建版
  const st = JSON.parse(ph.storage.getItem(EDGE_PACK_KEY));
  st.current.env.payload = st.current.env.payload.replace('測試版指示', '被改過的指示');
  ph.storage.setItem(EDGE_PACK_KEY, JSON.stringify(st));
  assert.equal((await ph.boot()).active().slot, 'builtin');
});

test('清單或資料檔簽章錯、雜湊錯、清單過期、拿舊清單重放：都照用現在這一版', async () => {
  const pub = publisher();
  await pub.publish(V1);
  const ph = phone(pub);
  const c = await ph.boot();
  await c.check();
  // 新版 V2 的資料檔被換掉（雜湊對不上）
  await pub.publish(V2);
  const realV2 = pub.files.get(V2);
  pub.files.set(V2, signEnvelope(realV2.payload.replace('測試版', '假冒版'), KEY, 'test-1'));
  assert.deepEqual(await c.check({ force: true }), { ok: false, reason: 'bad-pack', version: V2, error: 'bad-hash' });
  assert.equal(c.active().version, V1);
  // 資料檔簽章錯（內容對、簽章是別把私鑰）
  pub.files.set(V2, signEnvelope(realV2.payload, OTHER, 'test-1'));
  assert.equal((await c.check({ force: true })).error, 'bad-signature');
  assert.equal(c.active().version, V1);
  // 清單被別把私鑰簽
  const goodManifest = pub.files.get('manifest');
  pub.files.set('manifest', signEnvelope(goodManifest.payload, OTHER, 'test-1'));
  assert.deepEqual(await c.check({ force: true }), { ok: false, reason: 'bad-manifest', error: 'bad-signature' });
  // 清單過期
  pub.files.set('manifest', goodManifest);
  pub.files.set(V2, realV2);
  ph.clock.t = T0 + 40 * DAY;
  assert.deepEqual(await c.check({ force: true }), { ok: false, reason: 'bad-manifest', error: 'expired' });
  assert.equal(c.active().version, V1);
  ph.clock.t = T0 + 1000;
  assert.equal((await c.check({ force: true })).version, V2, '正常的 V2 才收');
  // 重放：發布者撤銷 V2 後，攻擊者送回撤銷前那份（還沒過期）清單
  const beforeRevoke = pub.files.get('manifest');
  pub.now = T0 + 2000;
  pub.manifest({ target: V1, rollback: true, revoke: [V2] });
  await c.check({ force: true });
  assert.equal(c.active().version, V1);
  pub.files.set('manifest', beforeRevoke);
  assert.deepEqual(await c.check({ force: true }), { ok: false, reason: 'bad-manifest', error: 'replay' });
  assert.equal(c.active().version, V1, '撤銷不會被拿掉');
});

test('minApp 不符：不下載；App 更新後才收', async () => {
  const pub = publisher();
  await pub.publish(V1, { minApp: '1.4.0' });
  const old = await phone(pub, { appVersion: '1.3.0' }).boot();
  assert.deepEqual(await old.check(), { ok: true, action: 'none', reason: 'min-app', version: V1 });
  assert.ok(!pub.calls.some((p) => p.includes('/pack')), '不浪費流量下載');
  const fresh = await phone(pub, { appVersion: '1.4.0' }).boot();
  assert.equal((await fresh.check()).action, 'download');
});

test('撤銷優先（含連鎖）：目前版撤銷 → 上一版；上一版也撤銷 → 內建版；內建版也撤銷 → 停用手機判斷改伺服器判斷', async () => {
  const pub = publisher();
  const ph = phone(pub);
  const c = await ph.boot();
  await pub.publish(V1); await c.check({ force: true });
  pub.now = T0 + 10; await pub.publish(V2); await c.check({ force: true });
  assert.deepEqual([c.active().version, c.active().slot], [V2, 'current']);
  pub.now = T0 + 20; await pub.publish(V3);
  pub.breakPack = true; // V3 一直下載不下來
  pub.now = T0 + 30; pub.manifest({ revoke: [V2] });
  await c.check({ force: true });
  assert.equal(c.active().version, V1, 'V2 撤銷 → 上一版 V1');
  pub.now = T0 + 40; pub.manifest({ revoke: [V1] });
  await c.check({ force: true });
  assert.equal(c.active().slot, 'builtin', 'V1 也撤銷 → 內建版');
  pub.now = T0 + 50; pub.manifest({ revoke: [BUILTIN_EDGE_PACK_VERSION] });
  await c.check({ force: true });
  assert.deepEqual(c.active(), { disabled: true, reason: 'revoked' }, '內建版也撤銷 → 停用手機判斷');
  pub.offline = true;
  assert.deepEqual((await ph.boot()).active(), { disabled: true, reason: 'revoked' }, '離線重開也記得撤銷清單');
  pub.offline = false; pub.breakPack = false;
  await c.check({ force: true });
  assert.equal(c.active().version, V3, '下得到 V3 就恢復');
});

test('內建版也被撤銷：手機判斷停用（edgeJudgeReady false、不呼叫外掛），改走伺服器判斷', async () => {
  const state = { active: () => ({ disabled: true, reason: 'revoked' }), noteJudge: () => false };
  _setEdgePack(state);
  const calls = [];
  globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', nativePromise: (p, m) => { calls.push(m); return Promise.resolve({ engine: 'gemini-nano', result: '{"intent":"trip","states":[]}' }); } };
  assert.equal(edgeJudgeReady(), false);
  assert.equal(await edgeJudge('去台北101'), null);
  assert.ok(!calls.includes('judge'), '不呼叫手機模型');
});

test('防降級：清單指回舊版但沒標回滾 → 不換；標回滾 → 換回上一版（不必重新下載）', async () => {
  const pub = publisher();
  const c = await phone(pub).boot();
  await pub.publish(V1); await c.check({ force: true });
  pub.now = T0 + 10; await pub.publish(V2); await c.check({ force: true });
  // 竄改清單指回 V1（沒有回滾旗標）只有發布者的私鑰簽得出來；這裡模擬發布者誤發
  const forged = JSON.parse(pub.files.get('manifest').payload);
  forged.current = { version: V1, rollout: 100 }; forged.issuedAt = new Date(Date.parse(forged.issuedAt) + 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  pub.files.set('manifest', signEnvelope(JSON.stringify(forged), KEY, 'test-1'));
  assert.equal((await c.check({ force: true })).reason, 'downgrade');
  assert.equal(c.active().version, V2);
  pub.now = T0 + 30_000; pub.manifest({ target: V1, rollback: true });
  pub.calls.length = 0;
  assert.equal((await c.check({ force: true })).action, 'use-previous');
  assert.equal(c.active().version, V1);
  assert.ok(!pub.calls.some((p) => p.includes('/pack')), '上一版就在手機上');
});

test('下載中斷、離線：照用現在這一版，下次開 App 再試；最多一天檢查一次', async () => {
  const pub = publisher();
  await pub.publish(V1);
  const ph = phone(pub);
  const c = await ph.boot();
  pub.offline = true;
  assert.deepEqual(await c.check(), { ok: false, reason: 'offline' });
  pub.offline = false; pub.breakPack = true;
  assert.equal((await c.check()).error, 'download', '清單拿到、資料檔下載中斷');
  assert.equal(c.active().slot, 'builtin');
  pub.breakPack = false;
  assert.equal((await c.check()).action, 'download', '中斷後不必等一天');
  pub.calls.length = 0;
  assert.equal((await c.check()).reason, 'checked-today');
  assert.equal(pub.calls.length, 0);
  ph.clock.t += 25 * 3600_000;
  await c.check();
  assert.equal(pub.calls.length, 1, '隔天再檢查');
});

test('分批：rollout 0 的版本不會被拿到；rollout 100 都拿到', async () => {
  const pub = publisher();
  await pub.publish(V1, { rollout: 0 });
  const c = await phone(pub).boot();
  assert.equal((await c.check()).reason, 'not-in-rollout');
  pub.now = T0 + 10; pub.manifest({ rollout: 100 });
  assert.equal((await c.check({ force: true })).action, 'download');
});

test('本機自動退回：新版連續解析失敗與逾時 → 退回上一版、只記本機、之後不再裝這一版', async () => {
  const pub = publisher();
  const ph = phone(pub);
  const c = await ph.boot();
  await pub.publish(V1); await c.check({ force: true });
  for (let i = 0; i < 20; i++) c.noteJudge(true); // V1 前 20 次都好
  pub.now = T0 + 10; await pub.publish(V2); await c.check({ force: true });
  assert.equal(c.active().version, V2);
  let rolled = false;
  for (const ok of [true, false, false, true, false]) rolled = c.noteJudge(ok) || rolled;
  assert.equal(rolled, false, '3 次失敗還不退');
  assert.equal(c.noteJudge(false), true, '第 4 次失敗退回');
  assert.equal(c.active().version, V1);
  assert.equal(c.info().rollbacks, 1);
  assert.equal((await c.check({ force: true })).reason, 'local-bad', '清單還是 V2 也不再裝');
  assert.equal((await ph.boot()).active().version, V1, '重開 App 仍是 V1');
  pub.now = T0 + 20; await pub.publish(V3); await c.check({ force: true });
  assert.equal(c.active().version, V3);
  const st = JSON.parse(ph.storage.getItem(EDGE_PACK_KEY));
  assert.equal(st.previous.version, V1, '新版的退路是正在用的 V1，不是退回過的 V2');
});

test('edge-judge：用現在這一版 edge pack 的指示（prewarm 與 judge 同一份）；逾時與解析失敗記為失敗', async () => {
  const pub = publisher();
  await pub.publish(V1, { extra: { engines: [
    { engine: 'gemini-nano', id: 'nano-v4', instructions: `${NANO}給 nano-v4`, when: { modelName: 'nano-v4*' } },
    { engine: 'gemini-nano', id: 'nano', instructions: `${NANO}給其他 nano` },
  ] } });
  const c = await phone(pub).boot();
  await c.check();
  const notes = [];
  _setEdgePack({ active: () => c.active(), noteJudge: (ok) => { notes.push(ok); return false; } });
  const calls = [];
  let reply = { engine: 'gemini-nano', result: '{"intent":"trip","states":[]}' };
  globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', nativePromise: (p, m, a) => { calls.push({ m, a }); return m === 'status' ? Promise.resolve({ available: true, engine: 'gemini-nano', modelName: 'nano-v4-fast', aicoreVersion: '1.0.2', osVersion: '16' }) : typeof reply === 'function' ? reply() : Promise.resolve(reply); } };
  assert.equal(judgeInstructions(), `${NANO}給其他 nano`, '還不知道 modelName：用預設項');
  await edgeStatus(); // 查到 modelName
  assert.deepEqual(judgeSelection(), { instructions: `${NANO}給 nano-v4`, version: V1, id: 'nano-v4', engine: 'gemini-nano', builtin: false });
  await edgeJudge('去台北101');
  assert.equal(calls.find((x) => x.m === 'judge').a.instructions, `${NANO}給 nano-v4`);
  reply = { engine: 'gemini-nano', result: '看不懂的輸出' };
  await edgeJudge('去台北101');
  reply = () => new Promise(() => {});
  await edgeJudge('去台北101', [], { timeout: 30 });
  assert.deepEqual(notes, [false, false], '開 App 後第一次（冷啟動）不記；之後的解析失敗與逾時記為失敗');
});

test('內建版：照現在的判斷指示組成，iOS 用 Apple 精簡版；沒有 edge pack 時 judgeInstructions 跟以前一樣', () => {
  assert.equal(checkPack(BUILTIN_EDGE_PACK, { ...lists, appVersion: '1.0.0', version: BUILTIN_EDGE_PACK_VERSION }), BUILTIN_EDGE_PACK);
  globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', nativePromise: () => Promise.resolve({}) };
  assert.equal(judgeInstructions(), EDGE_JUDGE_INSTRUCTIONS_APPLE);
  globalThis.Capacitor.getPlatform = () => 'android';
  assert.equal(judgeInstructions(), EDGE_JUDGE_INSTRUCTIONS);
  assert.equal(judgeSelection().builtin, true);
});

// ───── 伺服器 ─────

test('伺服器：/api/v1/edge-pack/manifest 與 /pack（路由表、快取秒數、版本格式擋路徑、沒有的版本 404、沒發布過是 null）', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'edge-pack-'));
  try {
    const svc = { ...createServices({ forceMock: true }), edgePack: createEdgePackStore({ dir }) };
    const routes = restRoutes(svc);
    const man = routes['/api/v1/edge-pack/manifest'], pk = routes['/api/v1/edge-pack/pack'];
    assert.ok(man.cache > 0 && pk.cache >= man.cache);
    assert.equal((await runRoute(svc, man, {})).data, null, '還沒發布過');
    await assert.rejects(runRoute(svc, pk, { version: '../../.env' }), /YYYY\.MM\.DD-N/);
    await assert.rejects(runRoute(svc, pk, {}), /缺少參數 version/);
    await assert.rejects(runRoute(svc, pk, { version: V1 }), (e) => e.status === 404);
    const env = signEnvelope('{"x":1}', KEY, 'test-1');
    await writeFile(join(dir, `${V1}.json`), JSON.stringify({ ...env, extra: 'dropped' }));
    await writeFile(join(dir, 'manifest.json'), 'not json');
    assert.deepEqual((await runRoute(svc, pk, { version: V1 })).data, env, '只回信封的四個欄位');
    assert.equal((await runRoute(svc, man, {})).data, null, '壞掉的清單不提供');
    const store2 = createEdgePackStore({ dir, now: () => T0 });
    await writeFile(join(dir, 'manifest.json'), JSON.stringify(env));
    assert.deepEqual(await store2.manifest(), env);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('OpenAPI 列出 edge pack 端點（路由表自動產生）', async () => {
  const { buildOpenApi } = await import('../server/openapi.js');
  const doc = buildOpenApi(createServices({ forceMock: true }));
  assert.ok(doc.paths['/api/v1/edge-pack/manifest']?.get);
  assert.equal(doc.paths['/api/v1/edge-pack/pack'].get.parameters[0].name, 'version');
});

// ───── 發布腳本 ─────

test('發布腳本：清單一定比上一份新、同版號不同內容拒絕、撤銷目前版要指定回滾、退回舊版要 --rollback-to', () => {
  const add = (v, sha = 'a') => ({ version: v, sha256: sha.repeat(64), minApp: '1.0.0', bytes: 1 });
  const m1 = nextManifest(null, { now: T0, add: add(V1) });
  assert.deepEqual(m1.current, { version: V1, rollout: 10 }, '新版預設先給 10%');
  const m2 = nextManifest(m1, { now: T0 - 5000, add: add(V2, 'b'), rollout: 100 });
  assert.ok(Date.parse(m2.issuedAt) > Date.parse(m1.issuedAt), '時鐘倒退也比上一份新');
  assert.throws(() => nextManifest(m2, { now: T0, add: add(V2, 'c') }), /內容不同/);
  assert.throws(() => nextManifest(m2, { now: T0, add: add(V1, 'a') }), /要比目前發布的/);
  assert.throws(() => nextManifest(m2, { now: T0, revoke: [V2] }), /--rollback-to/);
  assert.throws(() => nextManifest(m2, { now: T0, target: V1 }), /--rollback-to/);
  const m3 = nextManifest(m2, { now: T0, target: V1, rollback: true, revoke: [V2] });
  assert.deepEqual([m3.current, m3.revoked], [{ version: V1, rollout: 100, rollback: true }, [V2]]);
  const m4 = nextManifest(m3, { now: T0, target: BUILTIN_EDGE_PACK_VERSION, rollback: true, builtinVersion: BUILTIN_EDGE_PACK_VERSION });
  assert.equal(m4.current.version, BUILTIN_EDGE_PACK_VERSION, '可以退回 App 內建版');
  assert.throws(() => nextManifest(m1, { now: T0, expiresDays: 365 }), /1～90/);
  assert.throws(() => packPayload({ engines: [{ engine: 'apple', instructions: NANO }], intents: ['order_pizza', 'unknown'] }, { version: V1, minApp: '1.0.0', ...lists }), PackError, '產生器的輸出照樣檢查');
});

test('私鑰不在 repo（測試金鑰只在記憶體裡產生）', async () => {
  const { execFileSync } = await import('node:child_process');
  let hits = '';
  try { hits = execFileSync('git', ['grep', '-l', '-I', '-e', ['BEGIN', 'EC', 'PRIVATE KEY'].join(' '), '-e', ['BEGIN', 'PRIVATE KEY'].join(' '), '--', '.'], { encoding: 'utf8', cwd: new URL('..', import.meta.url).pathname }).trim(); } catch (e) { if (e.status !== 1) throw e; } // 1：沒有找到
  assert.equal(hits, '');
});
