// 手機上的 edge pack（ADR-0025 第 3 點；docs/EDGE_PACK.md）：下載、驗章、保留三份、分批、撤銷、本機自動退回。
// 判斷規則都在 core/edge-pack.js（純函式）；這裡只管存取（localStorage）、下載（/api/v1/edge-pack/*）與這次開 App 用哪一版。
// 只在手機 App 裡下載（網頁版沒有手機上的模型）；任何一步失敗都照用現在這一版，使用者看不出差別。
// 存在手機上的：資料檔（有簽章的原文）、最後收到的清單、亂數種子（分批用，不送伺服器）、每一版前 20 次判斷的成功失敗次數、本機退回的版本。
import { verifyEnvelope, checkPack, checkManifest, pickActive, planUpdate, recordJudge, bucketOf, sha256Hex, isVersion, MAX_MANIFEST_BYTES, PackError } from '../../core/edge-pack.js';
import { EDGE_PACK_KEYS } from './edge-pack-keys.js';
import { API_BASE } from './base.js';

export const EDGE_PACK_KEY = 'abang.edgePack';
export const EDGE_PACK_SEED_KEY = 'abang.edgePack.seed';
/** 最多一天檢查一次 */
export const CHECK_EVERY_MS = 24 * 3600 * 1000;
export const FETCH_TIMEOUT_MS = 10_000;

const defaultStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
async function defaultFetchJson(path) {
  const res = await fetch(`${API_BASE}${path}`, { cache: 'no-store', signal: AbortSignal.timeout?.(FETCH_TIMEOUT_MS) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json())?.data ?? null;
}
const randomSeed = () => [...globalThis.crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * @param {{ builtin: object, intents: string[], states?: string[], appVersion?: string|null, keys?: Array<{id: string, spki: string}>,
 *   storage?: Storage|null, fetchJson?: (path: string) => Promise<any>, now?: () => number }} o
 */
export function createEdgePack({ builtin, intents, states = null, appVersion = null, keys = EDGE_PACK_KEYS, storage = defaultStorage(), fetchJson = defaultFetchJson, now = () => Date.now() }) {
  let st = blank();
  let slots = { current: null, previous: null }; // 驗章後的 { version, pack, env }
  let manifest = null; // 驗章後的清單內容
  let active = { pack: builtin, slot: 'builtin', version: builtin.version };
  let last = null; // 最近一次檢查的結果（「阿幫的腦袋」）
  let checking = null;

  function blank() { return { current: null, previous: null, manifest: null, issuedAt: null, localBad: [], stats: {}, rollbacks: 0, lastCheck: 0 }; }
  function read() {
    try {
      const o = JSON.parse(storage?.getItem(EDGE_PACK_KEY) || 'null');
      if (!o || typeof o !== 'object') return blank();
      return { ...blank(), ...o, localBad: Array.isArray(o.localBad) ? o.localBad.filter(isVersion).slice(-20) : [], stats: o.stats && typeof o.stats === 'object' ? o.stats : {}, rollbacks: Number.isInteger(o.rollbacks) ? o.rollbacks : 0, lastCheck: Number.isFinite(o.lastCheck) ? o.lastCheck : 0 };
    } catch { return blank(); }
  }
  function write() { try { storage?.setItem(EDGE_PACK_KEY, JSON.stringify(st)); } catch { /* 存不了（空間滿、無痕）：這次開 App 照用記憶體裡的 */ } }
  function seed() {
    try {
      let s = storage?.getItem(EDGE_PACK_SEED_KEY);
      if (!/^[0-9a-f]{32}$/.test(s || '')) { s = randomSeed(); storage?.setItem(EDGE_PACK_SEED_KEY, s); }
      return s;
    } catch { return randomSeed(); } // 存不了：每次開 App 換一個（只影響分批）
  }
  const revoked = () => manifest?.revoked ?? [];
  const slotOf = (v) => (v === builtin.version ? { version: v } : null);
  function recompute() {
    active = pickActive({ builtin, current: slots.current ?? slotOf(st.current?.version), previous: slots.previous ?? slotOf(st.previous?.version), revoked: revoked(), localBad: st.localBad, appVersion });
    return active;
  }
  /** 存著的資料檔：重新驗章（被改過、金鑰換了就丟掉） */
  async function loadSlot(s) {
    if (!s || !isVersion(s.version)) return null;
    if (s.version === builtin.version) return { version: s.version };
    try {
      const { data } = await verifyEnvelope(s.env, keys);
      return { version: s.version, pack: checkPack(data, { intents, states, appVersion, version: s.version }), env: s.env };
    } catch { return null; }
  }

  /** 開 App 時載入存著的版本並決定用哪一版（不連網） */
  async function init() {
    st = read();
    const [c, p] = await Promise.all([loadSlot(st.current), loadSlot(st.previous)]);
    slots = { current: c, previous: p };
    if (!c) st.current = null;
    if (!p) st.previous = null;
    manifest = null;
    if (st.manifest) {
      try { manifest = checkManifest((await verifyEnvelope(st.manifest, keys, { maxBytes: MAX_MANIFEST_BYTES })).data, { now: -Infinity }); st.issuedAt = manifest.issuedAt; } catch { st.manifest = null; st.issuedAt = null; } // 存著的清單過期了照樣用它的撤銷清單（只在收新清單時看期限）
    }
    return recompute();
  }

  /** 下載並驗證一版（雜湊、簽章、格式、minApp） */
  async function download(version, sha) {
    const env = await fetchJson(`/api/v1/edge-pack/pack?version=${encodeURIComponent(version)}`);
    if (!env || typeof env.payload !== 'string') throw new PackError('download', '下載不完整');
    if ((await sha256Hex(env.payload)) !== sha) throw new PackError('bad-hash', '雜湊不對');
    const { data } = await verifyEnvelope(env, keys);
    return { version, pack: checkPack(data, { intents, states, appVersion, version }), env };
  }
  function setSlots(current, previous) {
    slots = { current, previous };
    st.current = current && { version: current.version, ...(current.env && { env: current.env }) };
    st.previous = previous && { version: previous.version, ...(previous.env && { env: previous.env }) };
  }

  /**
   * 檢查有沒有新版（最多一天一次；force 不管間隔）。離線、下載中斷、驗證不過 → 照用現在這一版。
   * @returns {Promise<{ ok: boolean, action?: string, reason?: string, version?: string, error?: string }>}
   */
  function check({ force = false } = {}) {
    if (checking) return checking;
    if (!keys.length) return Promise.resolve((last = { ok: false, reason: 'no-key' }));
    if (!force && now() - st.lastCheck < CHECK_EVERY_MS) return Promise.resolve({ ok: true, action: 'none', reason: 'checked-today' });
    checking = (async () => {
      let env;
      try { env = await fetchJson('/api/v1/edge-pack/manifest'); } catch { return (last = { ok: false, reason: 'offline' }); } // 離線：下次開 App 再試
      const prevCheck = st.lastCheck;
      st.lastCheck = now();
      if (!env) { write(); return (last = { ok: true, action: 'none', reason: 'no-manifest' }); }
      let m;
      try {
        m = checkManifest((await verifyEnvelope(env, keys, { maxBytes: MAX_MANIFEST_BYTES })).data, { now: now(), lastIssuedAt: st.issuedAt });
      } catch (e) { write(); return (last = { ok: false, reason: 'bad-manifest', error: e.code || 'error' }); }
      manifest = m;
      st.manifest = env;
      st.issuedAt = m.issuedAt;
      const plan = planUpdate({ manifest: m, builtin, current: slots.current ?? slotOf(st.current?.version), previous: slots.previous ?? slotOf(st.previous?.version), localBad: st.localBad, bucket: await bucketOf(seed(), m.current.version), appVersion });
      try {
        // 新版的「上一版」是現在真的在用的那一版：目前版被本機退回或撤銷、正在用上一版時，不要把壞掉的目前版留成退路
        const cur = active.slot === 'previous' ? slots.previous ?? slotOf(st.previous?.version) : slots.current ?? slotOf(st.current?.version);
        if (plan.action === 'download') setSlots(await download(plan.version, plan.sha256), cur);
        else if (plan.action === 'use-builtin') setSlots({ version: builtin.version }, cur);
        else if (plan.action === 'use-previous') setSlots(slots.previous ?? slotOf(st.previous?.version), cur);
      } catch (e) {
        st.lastCheck = prevCheck; // 下載中斷、雜湊或簽章不對：下次開 App 再試
        recompute(); write(); // 撤銷清單照樣生效
        return (last = { ok: false, reason: 'bad-pack', version: plan.version, error: e.code || 'download' });
      }
      recompute(); write();
      return (last = { ok: true, action: plan.action, ...(plan.reason && { reason: plan.reason }), version: plan.version });
    })().finally(() => { checking = null; });
    return checking;
  }

  /**
   * 判斷完記一次（ok：解析得出結果；逾時、解析失敗是 false）。新版前 20 次失敗太多就自己退回上一版（只記本機）。
   * @returns {boolean} 這次有沒有退回
   */
  function noteJudge(ok) {
    if (!active.pack) return false;
    const fallback = pickActive({ builtin, current: null, previous: active.slot === 'current' ? slots.previous ?? slotOf(st.previous?.version) : null, revoked: revoked(), localBad: st.localBad, appVersion });
    const r = recordJudge(st.stats, active.version, ok, { prevVersion: fallback.version ?? null, slot: active.slot });
    st.stats = Object.fromEntries(Object.entries(r.stats).slice(-10)); // 只留最近 10 版的統計
    if (r.rollback && fallback.pack) {
      st.localBad = [...st.localBad, active.version].slice(-20);
      st.rollbacks += 1;
      recompute();
    }
    write();
    return r.rollback && !!fallback.pack;
  }

  return {
    init, check, noteJudge,
    /** 現在用的版本：{ pack, slot, version } 或 { disabled: true }（內建版也被撤銷：停用手機判斷） */
    active: () => active,
    /** 「阿幫的腦袋」顯示用（不含指示內容） */
    info: () => ({ version: active.version ?? null, slot: active.slot ?? null, disabled: !!active.disabled, builtin: builtin.version, rollbacks: st.rollbacks, lastCheck: st.lastCheck || null, last }),
  };
}

// ───── 這個 App 的實例（app.js 在手機 App 裡呼叫 startEdgePack） ─────
let inst = null;
/** 現在用哪一版（還沒啟動、網頁版：null → 呼叫端用內建版） */
export const activeEdgePack = () => inst?.active() ?? null;
export const edgePackInfo = () => inst?.info() ?? null;
/** 手機判斷完記一次（edge-judge.js 呼叫） */
export const noteEdgePackJudge = (ok) => inst?.noteJudge(ok) ?? false;
/**
 * 開 App 時：載入存著的版本（馬上生效），稍後在背景檢查新版。
 * @param {Parameters<typeof createEdgePack>[0] & { checkDelayMs?: number }} o
 */
export async function startEdgePack({ checkDelayMs = 3000, ...o }) {
  inst = createEdgePack(o);
  await inst.init().catch(() => {});
  setTimeout(() => inst.check().catch(() => {}), checkDelayMs); // 不跟開 App 搶網路
  return inst;
}
/** 測試用 */
export const _setEdgePack = (x) => { inst = x; };
