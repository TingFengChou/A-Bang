// edge pack：手機判斷用的資料檔（ADR-0025 第 3 點「離線迭代」；格式與發布流程見 docs/EDGE_PACK.md）。
// 純函式，伺服器（發布腳本、測試）與手機（前端以 /core/edge-pack.js 共用）同一份；驗章只用 WebCrypto（crypto.subtle），不加依賴。
//
// 三種東西：
//   pack      資料檔：各引擎的判斷指示（engines[].when 依模型版本選，HY-07）、意圖清單、分類器參數（選用）。只放資料，不放程式碼。
//   manifest  發布清單：目前版本與分批比例（rollout）、各版雜湊與 minApp、撤銷清單、issuedAt／expiresAt。
//   envelope  簽章信封：{ alg: 'ES256', keyId, payload: <JSON 字串>, sig: <base64 的 r||s> }；簽的是 payload 字串本身（不必重新排序 JSON）。
// 手機保留「目前版、上一版、App 內建版」三份（pickActive）；撤銷優先、防降級（planUpdate）；本機自動退回（recordJudge）。

export const PACK_SCHEMA = 1;
export const SIG_ALG = 'ES256';
/** 版本號：YYYY.MM.DD-N（同一天第 N 版，0～999）；可以直接比大小（cmpVersion） */
export const VERSION_RE = /^(\d{4})\.(\d{2})\.(\d{2})-(\d{1,3})$/;
export const PACK_ENGINES = ['apple', 'gemini-nano'];
/** 一份指示最多幾個字（手機模型上下文約 4,000 token，ADR-0025 P1；超過一定放不下） */
export const MAX_INSTRUCTIONS = 6000;
/** 一份資料檔最多幾個位元組（ADR-0025：預估 < 200 KB；含分類器參數時留餘裕） */
export const MAX_PACK_BYTES = 512 * 1024;
export const MAX_MANIFEST_BYTES = 64 * 1024;
/** 本機自動退回：新版前 WINDOW 次判斷裡失敗 ≥ MIN_FAILS，而且失敗率高於上一版同期的 RATIO 倍（上一版是 0 時只看絕對門檻） */
export const AUTO_ROLLBACK = { window: 20, minFails: 4, ratio: 3 };
/** 最多記幾個撤銷版本、幾個版本的雜湊（manifest 太大就不收） */
const MAX_LIST = 200;

const enc = new TextEncoder();
const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('這個環境沒有 WebCrypto（crypto.subtle），不能驗證 edge pack');
  return s;
};
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const b64ToBytes = (s) => {
  if (typeof s !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) throw new Error('base64 格式不對');
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** 驗證失敗的原因（測試與「阿幫的腦袋」用；不含資料內容） */
export class PackError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}
const fail = (code, message) => { throw new PackError(code, message); };

// ───── 版本 ─────

/** 比較兩個 edge pack 版本：a < b 回負數、相同 0、a > b 正數；格式不對丟 PackError */
export function cmpVersion(a, b) {
  const pa = VERSION_RE.exec(String(a)), pb = VERSION_RE.exec(String(b));
  if (!pa || !pb) fail('bad-version', `版本格式不對：${String(pa ? b : a).slice(0, 20)}`);
  for (let i = 1; i <= 4; i++) { const d = Number(pa[i]) - Number(pb[i]); if (d) return d; }
  return 0;
}
export const isVersion = (v) => typeof v === 'string' && VERSION_RE.test(v);

/** 點分隔的數字版本（App 版本 1.4.0、系統版本 26.1、AICore 版本）→ 數字陣列；前面不是數字回 null */
export function numericVersion(v) {
  const m = /^\s*v?(\d+(?:\.\d+)*)/.exec(String(v ?? ''));
  return m ? m[1].split('.').map(Number) : null;
}
/** 比較數字版本（缺的位數當 0）；有一邊解析不了回 null */
export function cmpNumeric(a, b) {
  const pa = numericVersion(a), pb = numericVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return d; }
  return 0;
}
/** App 版本夠新嗎（minApp ≤ appVersion）；App 版本不知道（網頁版、舊版沒注入）當作不夠 */
export const appOk = (minApp, appVersion) => { const c = cmpNumeric(appVersion, minApp); return c != null && c >= 0; };

// ───── 雜湊與簽章 ─────

/** SHA-256（十六進位小寫）：文字用 UTF-8 */
export async function sha256Hex(text) {
  return hex(await subtle().digest('SHA-256', enc.encode(String(text))));
}

const keyCache = new Map();
async function importKey(spki) {
  if (!keyCache.has(spki)) {
    keyCache.set(spki, subtle().importKey('spki', b64ToBytes(spki), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']).catch((e) => { keyCache.delete(spki); throw e; }));
  }
  return keyCache.get(spki);
}

/**
 * 驗證簽章信封，回 payload 解析後的物件。
 * @param {any} env { alg, keyId, payload, sig }
 * @param {Array<{ id: string, spki: string }>} keys 打包在 App 裡的公鑰（SPKI DER 的 base64）
 * @param {{ maxBytes?: number }} [o]
 * @returns {Promise<{ data: object, payload: string, keyId: string }>}
 */
export async function verifyEnvelope(env, keys, { maxBytes = MAX_PACK_BYTES } = {}) {
  if (!isObj(env) || env.alg !== SIG_ALG || typeof env.payload !== 'string' || typeof env.sig !== 'string' || typeof env.keyId !== 'string') fail('bad-envelope', '簽章信封格式不對');
  if (env.payload.length > maxBytes) fail('too-big', '資料太大');
  const key = (Array.isArray(keys) ? keys : []).find((k) => k && k.id === env.keyId && typeof k.spki === 'string');
  if (!key) fail('unknown-key', '不認得的簽章金鑰');
  let sig;
  try { sig = b64ToBytes(env.sig); } catch { fail('bad-signature', '簽章格式不對'); }
  if (sig.length !== 64) fail('bad-signature', '簽章格式不對'); // P-256 的 r||s（IEEE P1363）
  let ok;
  try { ok = await subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, await importKey(key.spki), sig, enc.encode(env.payload)); } catch { ok = false; }
  if (!ok) fail('bad-signature', '簽章不對');
  let data;
  try { data = JSON.parse(env.payload); } catch { fail('bad-json', '內容不是 JSON'); }
  if (!isObj(data)) fail('bad-json', '內容不是物件');
  return { data, payload: env.payload, keyId: env.keyId };
}

// ───── 格式檢查 ─────

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const time = (v) => (typeof v === 'string' && ISO_RE.test(v) && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null);
const okWhenValue = (v) => typeof v === 'string' && v.length >= 1 && v.length <= 40 && /^[\w.*<>=\s-]+$/.test(v);

/**
 * 檢查資料檔內容（驗章之後）：只收這個 App 版本認得的東西。不對丟 PackError。
 * @param {any} p
 * @param {{ intents: string[], states?: string[], appVersion?: string|null, version?: string }} o intents：App 認得的意圖；version：manifest 說的版本
 */
export function checkPack(p, { intents, states = null, appVersion, version = null } = {}) {
  if (!isObj(p) || p.schema !== PACK_SCHEMA) fail('bad-schema', `不認得的資料檔格式（schema ${String(p?.schema).slice(0, 8)}）`);
  if (!isVersion(p.version)) fail('bad-version', '資料檔版本格式不對');
  if (version != null && p.version !== version) fail('version-mismatch', '資料檔版本跟清單不一致');
  if (typeof p.minApp !== 'string' || !numericVersion(p.minApp)) fail('bad-min-app', 'minApp 格式不對');
  if (appVersion !== undefined && !appOk(p.minApp, appVersion)) fail('min-app', `要 App ${p.minApp} 以上`); // undefined：不檢查（發布腳本）；null：不知道 App 版本 → 不收
  if (!Array.isArray(p.engines) || !p.engines.length || p.engines.length > 20) fail('bad-engines', '沒有判斷指示');
  for (const e of p.engines) {
    if (!isObj(e) || !PACK_ENGINES.includes(e.engine)) fail('bad-engines', '不認得的引擎');
    if (typeof e.instructions !== 'string' || e.instructions.length < 20 || e.instructions.length > MAX_INSTRUCTIONS) fail('bad-instructions', '指示長度不對');
    if (e.id !== undefined && !(typeof e.id === 'string' && /^[\w.-]{1,40}$/.test(e.id))) fail('bad-engines', '引擎 id 格式不對');
    if (e.when !== undefined) {
      if (!isObj(e.when)) fail('bad-when', 'when 格式不對');
      for (const [k, v] of Object.entries(e.when)) if (!WHEN_KEYS.includes(k) || !okWhenValue(v)) fail('bad-when', `when 不認得的條件：${k.slice(0, 20)}`);
    }
  }
  if (p.intents !== undefined) {
    const known = new Set(intents || []);
    if (!Array.isArray(p.intents) || !p.intents.length || !p.intents.every((i) => typeof i === 'string' && known.has(i)) || !p.intents.includes('unknown')) fail('bad-intents', '意圖清單有這個 App 不認得的');
  }
  if (p.states !== undefined && states) {
    const known = new Set(states);
    if (!Array.isArray(p.states) || !p.states.every((s) => typeof s === 'string' && known.has(s))) fail('bad-states', '狀態清單有這個 App 不認得的');
  }
  if (p.classifier !== undefined && !isObj(p.classifier)) fail('bad-classifier', '分類器參數格式不對');
  return p;
}

/**
 * 檢查發布清單（驗章之後）：格式、沒過期、不比上次收到的舊（防重放）。不對丟 PackError。
 * @param {any} m
 * @param {{ now?: number, lastIssuedAt?: string|null }} [o]
 */
export function checkManifest(m, { now = Date.now(), lastIssuedAt = null } = {}) {
  if (!isObj(m) || m.schema !== PACK_SCHEMA) fail('bad-schema', '不認得的清單格式');
  const issued = time(m.issuedAt), expires = time(m.expiresAt);
  if (issued == null || expires == null || expires <= issued) fail('bad-time', '清單時間格式不對');
  if (now >= expires) fail('expired', '清單過期了');
  const last = time(lastIssuedAt);
  if (last != null && issued < last) fail('replay', '收到比上次舊的清單');
  if (!isObj(m.current) || !isVersion(m.current.version)) fail('bad-current', '清單沒有目前版本');
  if (!Number.isInteger(m.current.rollout) || m.current.rollout < 0 || m.current.rollout > 100) fail('bad-rollout', 'rollout 要是 0～100');
  if (m.current.rollback !== undefined && typeof m.current.rollback !== 'boolean') fail('bad-current', 'rollback 要是 true／false');
  if (!isObj(m.versions) || Object.keys(m.versions).length > MAX_LIST) fail('bad-versions', '清單的版本表格式不對');
  for (const [v, x] of Object.entries(m.versions)) {
    if (!isVersion(v) || !isObj(x) || !/^[0-9a-f]{64}$/.test(x.sha256) || typeof x.minApp !== 'string' || !numericVersion(x.minApp)) fail('bad-versions', '清單的版本表格式不對');
  }
  if (!Array.isArray(m.revoked) || m.revoked.length > MAX_LIST || !m.revoked.every(isVersion)) fail('bad-revoked', '撤銷清單格式不對');
  return m;
}

// ───── 分批 ─────

/**
 * 這支手機在這一版的桶號（0～99）：hash(種子:版本) % 100。種子只在手機上（不送伺服器），每一版先拿到的是不同的一群人。
 * rollout 大於桶號才用新版。
 */
export async function bucketOf(seed, version) {
  const h = new Uint8Array(await subtle().digest('SHA-256', enc.encode(`${seed}:${version}`)));
  return (((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0) % 100;
}

// ───── 依模型版本選指示（HY-07） ─────

/** engines[].when 可用的條件：modelName（Android 基礎模型名稱，可用 * 萬用字元）、aicore（AICore 版本範圍）、os（系統版本範圍） */
export const WHEN_KEYS = ['modelName', 'aicore', 'os'];

/** 萬用字元比對（只有 *，不分大小寫） */
export function globMatch(pattern, value) {
  if (pattern === '*') return true;
  if (typeof value !== 'string' || !value) return false;
  const re = new RegExp(`^${String(pattern).split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i');
  return re.test(value);
}

/** 版本範圍：空白分隔的條件都要成立，例「>=26」「>=26 <27」「1.2.3」（等於）；value 解析不了就不成立 */
export function rangeMatch(range, value) {
  if (range === '*') return true;
  const parts = String(range).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return false;
  for (const part of parts) {
    const m = /^(>=|<=|>|<|=)?(\d+(?:\.\d+)*)$/.exec(part);
    if (!m) return false;
    const c = cmpNumeric(value, m[2]);
    if (c == null) return false;
    const op = m[1] || '=';
    if (!((op === '>=' && c >= 0) || (op === '<=' && c <= 0) || (op === '>' && c > 0) || (op === '<' && c < 0) || (op === '=' && c === 0))) return false;
  }
  return true;
}

/**
 * when 成不成立：每個條件都要成立；手機沒回報的欄位（例：iOS 沒有 modelName）只有條件是 * 時成立。沒有 when 一律成立（預設指示）。
 * @param {object|undefined} when
 * @param {{ modelName?: string, aicoreVersion?: string, osVersion?: string }} info 外掛 status() 回報的
 */
export function whenMatches(when, info = {}) {
  if (!when || !Object.keys(when).length) return true;
  for (const [k, v] of Object.entries(when)) {
    if (k === 'modelName' && !globMatch(v, info.modelName)) return false;
    if (k === 'aicore' && !rangeMatch(v, info.aicoreVersion)) return false;
    if (k === 'os' && !rangeMatch(v, info.osVersion)) return false;
    if (!WHEN_KEYS.includes(k)) return false;
  }
  return true;
}

/**
 * 這支手機要用資料檔裡的哪一份指示：同一個引擎的項目依序比對，第一個 when 成立的。都不成立回 null（呼叫端改用內建版）。
 * @param {{ engines: Array<{ engine: string, id?: string, instructions: string, when?: object }> }|null} pack
 * @param {string} engine apple｜gemini-nano
 * @param {object} [info] 外掛 status() 回報的模型資訊
 * @returns {{ engine: string, id: string|null, instructions: string, index: number } | null}
 */
export function selectEngine(pack, engine, info = {}) {
  const list = Array.isArray(pack?.engines) ? pack.engines : [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e?.engine === engine && whenMatches(e.when, info)) return { engine, id: e.id ?? null, instructions: e.instructions, index: i };
  }
  return null;
}

// ───── 手機上的選版 ─────

/**
 * 手機現在用哪一版：目前版 → 上一版 → 內建版，跳過被撤銷的、本機退回的、App 版本不夠的（防禦：存下來的版本 minApp 照樣檢查）、
 * 比內建版舊的（App 更新後內建版較新；內建版被撤銷時例外）。
 * 內建版也被撤銷 → disabled（停用手機判斷，改走伺服器判斷）。內建版不會被本機退回（沒有更後面的可以退）。
 * @param {{ builtin: object, current?: { version: string, pack?: object }|null, previous?: { version: string, pack?: object }|null,
 *   revoked?: string[], localBad?: string[], appVersion?: string|null }} s 槽位的 pack 是驗章後的內容；version 等於內建版時用內建版
 * @returns {{ pack: object, slot: 'current'|'previous'|'builtin', version: string } | { disabled: true, reason: 'revoked' }}
 */
export function pickActive({ builtin, current = null, previous = null, revoked = [], localBad = [], appVersion = null }) {
  const rv = new Set(revoked), bad = new Set(localBad);
  const builtinOk = !rv.has(builtin.version);
  for (const [slot, s] of [['current', current], ['previous', previous]]) {
    if (!s || !isVersion(s.version) || rv.has(s.version) || bad.has(s.version)) continue;
    if (builtinOk && cmpVersion(s.version, builtin.version) < 0) continue; // App 更新後內建版比下載的新：下載的那份過時了
    if (s.version === builtin.version) return { pack: builtin, slot, version: builtin.version };
    if (s.pack && appOk(s.pack.minApp, appVersion)) return { pack: s.pack, slot, version: s.version };
  }
  if (!builtinOk) return { disabled: true, reason: 'revoked' };
  return { pack: builtin, slot: 'builtin', version: builtin.version };
}

/**
 * 收到新的清單後要做什麼（不下載、不改狀態，只決定）：
 *   none（附 reason：revoked、local-bad、not-in-rollout、downgrade、same、min-app、no-hash）｜download｜use-builtin｜use-previous
 * 撤銷優先；不接受比目前版舊的（防降級），除非清單把它標為回滾（current.rollback）。
 * @param {{ manifest: object, builtin: object, current?: { version: string }|null, previous?: { version: string }|null,
 *   localBad?: string[], bucket: number, appVersion?: string|null }} s
 */
export function planUpdate({ manifest, builtin, current = null, previous = null, localBad = [], bucket, appVersion = null }) {
  const { version: target, rollout, rollback = false } = manifest.current;
  if (manifest.revoked.includes(target)) return { action: 'none', reason: 'revoked', version: target };
  if (localBad.includes(target)) return { action: 'none', reason: 'local-bad', version: target };
  if (!(bucket < rollout)) return { action: 'none', reason: 'not-in-rollout', version: target };
  const have = current?.version || builtin.version;
  if (target === have) return { action: 'none', reason: 'same', version: target };
  const floor = [have, builtin.version].filter(isVersion).reduce((a, b) => (cmpVersion(a, b) >= 0 ? a : b));
  if (cmpVersion(target, floor) < 0 && !rollback) return { action: 'none', reason: 'downgrade', version: target };
  if (target === builtin.version) return { action: 'use-builtin', version: target };
  if (target === previous?.version) return { action: 'use-previous', version: target };
  const meta = manifest.versions[target];
  if (!meta) return { action: 'none', reason: 'no-hash', version: target };
  if (!appOk(meta.minApp, appVersion)) return { action: 'none', reason: 'min-app', version: target };
  return { action: 'download', version: target, sha256: meta.sha256 };
}

/**
 * 判斷完記一次（解析失敗或逾時算失敗）；只記每一版的前 window 次。回傳新的統計與要不要自動退回。
 * 要不要退回：這一版是「目前版」、前 window 次裡失敗 ≥ minFails，而且失敗率 > 上一版同期失敗率 × ratio（上一版沒有失敗或沒有資料：只看絕對門檻）。
 * @param {Record<string, { n: number, fail: number }>} stats
 * @param {string} version 這次用的版本
 * @param {boolean} ok
 * @param {{ prevVersion?: string|null, slot?: string }} [o] prevVersion：退回後會用的版本（比較基準）；slot：這次用的槽位（只有 current 會退回）
 */
export function recordJudge(stats, version, ok, { prevVersion = null, slot = 'current' } = {}) {
  const { window, minFails, ratio } = AUTO_ROLLBACK;
  const s = { ...(stats || {}) };
  const cur = s[version] && Number.isInteger(s[version].n) ? { ...s[version] } : { n: 0, fail: 0 };
  if (cur.n >= window) return { stats: s, rollback: false };
  cur.n += 1;
  if (!ok) cur.fail += 1;
  s[version] = cur;
  if (slot !== 'current' || !prevVersion || cur.fail < minFails) return { stats: s, rollback: false };
  const prev = s[prevVersion];
  const prevRate = prev && prev.n > 0 ? prev.fail / prev.n : 0;
  return { stats: s, rollback: prevRate === 0 || cur.fail / cur.n > prevRate * ratio };
}
