#!/usr/bin/env node
// edge pack 發布腳本（ADR-0025 第 3 點；完整步驟見 docs/EDGE_PACK.md）：在發布者自己的 Mac 上簽章，私鑰從 macOS Keychain 讀。
// 私鑰不進 repo、不進伺服器、不印出、不寫檔；簽好的檔案（公開資料）寫到 core/data/edge-pack-published/，再照一般流程 commit、部署。
//
//   node scripts/edge-pack-publish.js keygen  --key-id abang-2026-12           # 只做一次（由發布者自己跑）：產生私鑰存進 Keychain、印出公鑰
//   node scripts/edge-pack-publish.js pubkey  --key-id abang-2026-12           # 印出公鑰（貼進 public/js/edge-pack-keys.js）
//   node scripts/edge-pack-publish.js publish --key-id abang-2026-12 --version 2026.12.20-1 [--pack core/data/edge-pack.json | --builtin] [--min-app 1.0.0] [--rollout 10]
//   node scripts/edge-pack-publish.js manifest --key-id abang-2026-12 [--rollout 50] [--rollback-to 2026.12.07-0] [--revoke 2026.12.20-1] # 不帶選項＝只延長期限
//   node scripts/edge-pack-publish.js verify                                   # 用 App 裡的公鑰檢查已發布的檔案
// 共同選項：--dir <目錄>（預設 core/data/edge-pack-published）、--expires-days <天>（清單幾天後過期，預設 30）
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { checkManifest, checkPack, cmpVersion, isVersion, sha256Hex, verifyEnvelope, PACK_SCHEMA, SIG_ALG, MAX_MANIFEST_BYTES } from '../core/edge-pack.js';
import { DEFAULT_EDGE_PACK_DIR } from '../core/services/edge-pack.js';

/** Keychain 的服務名稱（帳號＝key id） */
export const KEYCHAIN_SERVICE = 'abang-edge-pack';
export const DEFAULT_EXPIRES_DAYS = 30;
const KEY_ID_RE = /^[a-z0-9][a-z0-9-]{2,39}$/;

// ───── 簽章（測試也用；金鑰由呼叫端給） ─────

/** 私鑰物件 → 公鑰的 SPKI DER base64（App 裡的 EDGE_PACK_KEYS 用） */
export const spkiOf = (key) => createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64');

/** 檢查是 P-256 的私鑰 */
export function assertP256(key) {
  if (key.type !== 'private' || key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new Error('金鑰要是 ECDSA P-256（prime256v1）的私鑰');
  return key;
}

/**
 * 簽一個 payload 字串 → 簽章信封（ES256，簽章是 IEEE P1363 的 r||s，WebCrypto 直接驗）
 * @param {string} payload
 * @param {import('node:crypto').KeyObject} key
 * @param {string} keyId
 */
export function signEnvelope(payload, key, keyId) {
  const sig = sign('sha256', Buffer.from(payload, 'utf8'), { key: assertP256(key), dsaEncoding: 'ieee-p1363' }).toString('base64');
  return { alg: SIG_ALG, keyId, payload, sig };
}

/**
 * 組資料檔的 payload（JSON 字串）：補上 schema、version、minApp，並用 App 的意圖清單檢查。
 * @param {object} pack 產生器的輸出（HY-03 的 core/data/edge-pack.json）或內建版
 * @param {{ version: string, minApp: string, intents: string[], states?: string[] }} o
 */
export function packPayload(pack, { version, minApp, intents, states }) {
  const { schema: _s, version: _v, minApp: _m, ...rest } = pack || {};
  const out = { schema: PACK_SCHEMA, version, minApp, ...rest };
  checkPack(out, { intents, states, version });
  return JSON.stringify(out);
}

/**
 * 下一份清單的內容。
 * @param {object|null} prev 目前的清單內容（驗章過的；第一次是 null）
 * @param {{ now?: number, expiresDays?: number, add?: { version: string, sha256: string, minApp: string, bytes: number }, rollout?: number,
 *   target?: string, rollback?: boolean, revoke?: string[], builtinVersion?: string }} o
 */
export function nextManifest(prev, { now = Date.now(), expiresDays = DEFAULT_EXPIRES_DAYS, add = null, rollout, target, rollback = false, revoke = [], builtinVersion = null } = {}) {
  if (!(expiresDays > 0 && expiresDays <= 90)) throw new Error('--expires-days 要是 1～90 天');
  const versions = { ...(prev?.versions || {}) };
  if (add) {
    if (prev?.current && add.version !== prev.current.version && cmpVersion(add.version, prev.current.version) < 0) throw new Error(`新版本 ${add.version} 要比目前發布的 ${prev.current.version} 新`);
    if (versions[add.version] && versions[add.version].sha256 !== add.sha256) throw new Error(`版本 ${add.version} 已經發布過而且內容不同：請換新的版本號`);
    versions[add.version] = { sha256: add.sha256, minApp: add.minApp, bytes: add.bytes };
  }
  const revoked = [...new Set([...(prev?.revoked || []), ...revoke])];
  const cur = prev?.current;
  const version = add?.version ?? target ?? cur?.version;
  if (!version) throw new Error('還沒有任何版本：請先 publish');
  if (version !== builtinVersion && !versions[version]) throw new Error(`清單裡沒有版本 ${version}`);
  if (revoked.includes(version)) throw new Error(`目前版本 ${version} 被撤銷了：請同時用 --rollback-to 指定要退回哪一版`);
  if (!add && target && cur && cmpVersion(target, cur.version) < 0 && !rollback) throw new Error('退回比較舊的版本要用 --rollback-to');
  const pct = rollout ?? (add || target ? (rollback ? 100 : 10) : cur?.rollout ?? 100);
  if (!Number.isInteger(pct) || pct < 0 || pct > 100) throw new Error('--rollout 要是 0～100 的整數');
  const issued = Math.max(now, prev?.issuedAt ? Date.parse(prev.issuedAt) + 1000 : 0); // 一定比上一份新（手機用 issuedAt 擋重放）
  const m = {
    schema: PACK_SCHEMA,
    issuedAt: new Date(issued).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    expiresAt: new Date(issued + expiresDays * 86400_000).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    current: { version, rollout: pct, ...(rollback && { rollback: true }) },
    versions,
    revoked,
  };
  return checkManifest(m, { now: issued });
}

// ───── Keychain（只有 CLI 用） ─────

function security(args, { input } = {}) {
  return execFileSync('security', args, { encoding: 'utf8', stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'], ...(input && { input }) });
}
/** 從 Keychain 讀私鑰（不印出）；找不到就說怎麼建立 */
export function keychainKey(keyId) {
  if (!KEY_ID_RE.test(keyId || '')) throw new Error('--key-id 只能是小寫英數字與 -（3～40 字），例：abang-2026-12');
  if (process.platform !== 'darwin') throw new Error('私鑰放在 macOS Keychain，要在發布者的 Mac 上執行');
  let b64;
  try { b64 = security(['find-generic-password', '-s', KEYCHAIN_SERVICE, '-a', keyId, '-w']).trim(); } catch {
    throw new Error(`Keychain 裡找不到 ${KEYCHAIN_SERVICE}／${keyId}：請先照 docs/EDGE_PACK.md「建立金鑰」做一次`);
  }
  return assertP256(createPrivateKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'pkcs8' }));
}

// ───── CLI ─────

function args(argv) {
  const [cmd, ...rest] = argv;
  const o = { _: cmd };
  for (let i = 0; i < rest.length; i++) {
    const m = /^--([a-z-]+)$/.exec(rest[i]);
    if (!m) throw new Error(`看不懂的參數：${rest[i]}`);
    o[m[1]] = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true;
  }
  return o;
}
const intOpt = (v, name) => { if (v === undefined) return undefined; const n = Number(v); if (!Number.isInteger(n)) throw new Error(`--${name} 要是整數`); return n; };
const versionOpt = (v, name) => { if (!isVersion(v)) throw new Error(`--${name} 要是 YYYY.MM.DD-N，例如 2026.12.20-1`); return v; };

async function appKeys() { return (await import('../public/js/edge-pack-keys.js')).EDGE_PACK_KEYS; }
async function appLists() { const j = await import('../public/js/edge-judge.js'); return { intents: j.EDGE_INTENTS, states: j.EDGE_STATES, builtin: j.BUILTIN_EDGE_PACK }; }

async function readManifest(dir, keys) {
  let env;
  try { env = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw new Error(`manifest.json 讀不懂：${e.message}`, { cause: e }); }
  return checkManifest((await verifyEnvelope(env, keys, { maxBytes: MAX_MANIFEST_BYTES })).data, { now: -Infinity }); // 驗章不過就停（不在別人改過的清單上簽名）
}
async function writeJson(dir, name, obj) {
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `.${name}.tmp`);
  await writeFile(tmp, `${JSON.stringify(obj, null, 2)}\n`);
  await rename(tmp, join(dir, name)); // 先寫暫存檔再改名：伺服器不會讀到寫一半的檔
}
function summary(m) {
  return `目前 ${m.current.version}（rollout ${m.current.rollout}%${m.current.rollback ? '，回滾' : ''}）；已發布 ${Object.keys(m.versions).length} 版；撤銷 ${m.revoked.length ? m.revoked.join('、') : '無'}；${m.expiresAt} 過期`;
}

async function main(argv) {
  const o = args(argv);
  const dir = typeof o.dir === 'string' ? o.dir : DEFAULT_EDGE_PACK_DIR;
  const expiresDays = intOpt(o['expires-days'], 'expires-days') ?? DEFAULT_EXPIRES_DAYS;

  if (o._ === 'keygen') {
    keychainKeyIdCheck(o['key-id']);
    try { security(['find-generic-password', '-s', KEYCHAIN_SERVICE, '-a', o['key-id']]); throw new Error(`Keychain 裡已經有 ${KEYCHAIN_SERVICE}／${o['key-id']}：不覆蓋（換金鑰請用新的 key id）`); } catch (e) { if (/已經有/.test(e.message)) throw e; }
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const der = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
    // -w 的值會短暫出現在本機的程序清單（只有同一個使用者或 root 看得到）；-T ""：任何程式（含 security 指令）每次讀都要在鑰匙圈的確認框按允許
    security(['add-generic-password', '-s', KEYCHAIN_SERVICE, '-a', o['key-id'], '-l', `阿幫 edge pack 簽章私鑰（${o['key-id']}）`, '-T', '', '-w', der]);
    console.log(`已存進 Keychain：${KEYCHAIN_SERVICE}／${o['key-id']}（私鑰不會印出，也沒有寫成檔案）`);
    console.log('把這一行加進 public/js/edge-pack-keys.js 的 EDGE_PACK_KEYS，重新打包 App：');
    console.log(`  { id: '${o['key-id']}', spki: '${spkiOf(privateKey)}' },`);
    return;
  }
  if (o._ === 'pubkey') {
    console.log(`  { id: '${o['key-id']}', spki: '${spkiOf(keychainKey(o['key-id']))}' },`);
    return;
  }
  if (o._ === 'verify') {
    const keys = await appKeys();
    if (!keys.length) throw new Error('public/js/edge-pack-keys.js 還沒有公鑰：App 不會接受任何下載的資料檔');
    const m = await readManifest(dir, keys);
    if (!m) { console.log(`${dir} 還沒有 manifest.json`); return; }
    const { intents, states } = await appLists();
    for (const [v, x] of Object.entries(m.versions)) {
      const env = JSON.parse(await readFile(join(dir, `${v}.json`), 'utf8'));
      if ((await sha256Hex(env.payload)) !== x.sha256) throw new Error(`${v}：雜湊跟清單不一致`);
      checkPack((await verifyEnvelope(env, keys)).data, { intents, states, version: v });
    }
    console.log(`✓ 簽章與雜湊都對。${summary(m)}${Date.parse(m.expiresAt) < Date.now() ? '（⚠️ 已過期：手機不會收，請跑 manifest 延長）' : ''}`);
    return;
  }
  if (o._ === 'publish' || o._ === 'manifest') {
    const key = keychainKey(o['key-id']);
    const keyId = o['key-id'];
    const spki = spkiOf(key);
    const appK = await appKeys();
    if (!appK.some((k) => k.id === keyId && k.spki === spki)) console.warn(`⚠️ public/js/edge-pack-keys.js 沒有 ${keyId} 這把公鑰：已上架的 App 不會接受這次簽的檔案`);
    const prev = await readManifest(dir, [{ id: keyId, spki }, ...appK]);
    const { intents, states, builtin } = await appLists();
    let add = null;
    if (o._ === 'publish') {
      const version = versionOpt(o.version, 'version');
      if (cmpVersion(version, builtin.version) <= 0) throw new Error(`版本要比 App 內建版 ${builtin.version} 新`);
      const src = o.builtin ? builtin : JSON.parse(await readFile(typeof o.pack === 'string' ? o.pack : fileURLToPath(new URL('../core/data/edge-pack.json', import.meta.url)), 'utf8'));
      const minApp = typeof o['min-app'] === 'string' ? o['min-app'] : src.minApp || '1.0.0';
      const payload = packPayload(src, { version, minApp, intents, states });
      add = { version, sha256: await sha256Hex(payload), minApp, bytes: Buffer.byteLength(payload) };
      await writeJson(dir, `${version}.json`, signEnvelope(payload, key, keyId)); // 先放資料檔，清單後寫：手機看到清單時檔案一定在
    }
    const m = nextManifest(prev, {
      expiresDays, add, rollout: intOpt(o.rollout, 'rollout'), builtinVersion: builtin.version,
      ...(o['rollback-to'] && { target: versionOpt(o['rollback-to'], 'rollback-to'), rollback: true }),
      revoke: o.revoke ? String(o.revoke).split(',').map((v) => versionOpt(v.trim(), 'revoke')) : [],
    });
    await writeJson(dir, 'manifest.json', signEnvelope(JSON.stringify(m), key, keyId));
    console.log(`✓ 已簽好放進 ${dir}：${summary(m)}`);
    console.log('接著：node scripts/edge-pack-publish.js verify，commit 這個目錄並部署（伺服器 60 秒內讀到新清單）。');
    return;
  }
  throw new Error('用法：keygen｜pubkey｜publish｜manifest｜verify（見檔案開頭的說明）');
}
function keychainKeyIdCheck(id) { if (!KEY_ID_RE.test(id || '')) throw new Error('--key-id 只能是小寫英數字與 -（3～40 字），例：abang-2026-12'); if (process.platform !== 'darwin') throw new Error('私鑰放在 macOS Keychain，要在發布者的 Mac 上執行'); }

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(`✗ ${e.message}`); process.exit(1); });
