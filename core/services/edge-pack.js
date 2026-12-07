// 發布出去的 edge pack（ADR-0025 第 3 點；docs/EDGE_PACK.md）：伺服器只「放」有簽章的檔案，不簽、不改內容、沒有私鑰。
// 檔案由發布者用 scripts/edge-pack-publish.js 在自己的機器簽好，放在 core/data/edge-pack-published/（或 EDGE_PACK_DIR）：
//   manifest.json      簽章信封（清單）
//   <版本>.json        簽章信封（資料檔），例 2026.12.20-1.json
// 手機自己驗章與雜湊；這裡只擋路徑（版本號格式）與太大的檔，讀過的放記憶體快取（清單 60 秒、資料檔內容不變所以一直留著）。
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { UserError } from '../util.js';
import { isVersion, MAX_PACK_BYTES, MAX_MANIFEST_BYTES } from '../edge-pack.js';

export const DEFAULT_EDGE_PACK_DIR = fileURLToPath(new URL('../data/edge-pack-published/', import.meta.url));
export const MANIFEST_TTL_MS = 60_000;

const isEnvelope = (o) => !!o && typeof o === 'object' && o.alg === 'ES256' && typeof o.keyId === 'string' && typeof o.payload === 'string' && typeof o.sig === 'string';
const notFound = (msg) => Object.assign(new UserError(msg), { status: 404 });

/**
 * @param {{ dir?: string, now?: () => number, log?: (m: string) => void }} [o]
 */
export function createEdgePackStore({ dir = DEFAULT_EDGE_PACK_DIR, now = () => Date.now(), log = () => {} } = {}) {
  let manifest = { at: -Infinity, value: null };
  const packs = new Map(); // 版本 → Promise<信封|null>

  async function load(file, max) {
    let text;
    try {
      if ((await stat(join(dir, file))).size > max * 4) { log(`[edge-pack] ${file} 太大，不提供`); return null; } // 先看大小再讀（UTF-8 中文一字 3 bytes＋JSON 跳脫）
      text = await readFile(join(dir, file), 'utf8');
    } catch (e) { if (e.code !== 'ENOENT') log(`[edge-pack] 讀不到 ${file}：${e.code || e.message}`); return null; }
    try {
      const env = JSON.parse(text);
      if (isEnvelope(env) && env.payload.length <= max) return { alg: env.alg, keyId: env.keyId, payload: env.payload, sig: env.sig };
    } catch { /* 下面 log */ }
    log(`[edge-pack] ${file} 不是簽章信封，不提供`);
    return null;
  }

  return {
    /** 目前的清單（簽章信封）；還沒發布過回 null */
    async manifest() {
      if (now() - manifest.at < MANIFEST_TTL_MS) return manifest.value;
      const value = await load('manifest.json', MAX_MANIFEST_BYTES);
      manifest = { at: now(), value };
      return value;
    },
    /** 一版資料檔（簽章信封）；版本格式不對 UserError、沒有這一版 404 */
    async pack({ version } = {}) {
      if (!isVersion(version)) throw new UserError('version 要是 YYYY.MM.DD-N 的版本號，例如 2026.12.20-1');
      if (!packs.has(version)) packs.set(version, load(`${version}.json`, MAX_PACK_BYTES));
      const env = await packs.get(version);
      if (!env) { packs.delete(version); throw notFound(`沒有這一版的資料檔：${version}`); }
      return env;
    },
  };
}
