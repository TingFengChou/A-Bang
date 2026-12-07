// POST /api/v1/topics（HY-12，ADR-0025 第 4 點）：聽不懂的主題。
// 不記 IP：這條路由不寫存取 log（server/http.js 跳過）、這裡的 log 只有事件名稱；
// 限流的鍵是「每天換一次的鹽＋IP」的雜湊，鹽只在記憶體、不寫檔不寫 log，換日後前一天的鍵就對不回任何人。
// 也不用全站 api 限流（那個以 IP 當鍵）。
import { createHash, randomBytes as rand } from 'node:crypto';
import { createRateLimiter } from './rate-limit.js';
import { parseTopicReport, TOPICS_RPD } from '../core/topics.js';
import { nowTW } from '../core/util.js';

export const TOPICS_PATH = '/api/v1/topics';
const BAD = '只收主題、類別、版本、引擎、日期；主題要是 2～10 個字的短語，不含數字、網址或整句話';

/**
 * @param {{ store: { add: (r: object) => Promise<void> }, env?: Record<string, string|undefined>, now?: () => number,
 *   log?: { info: Function, warn: Function }, randomBytes?: (n: number) => Buffer }} opts
 */
export function createTopicsHandler({ store, env = process.env, now = () => Date.now(), log = null, randomBytes = rand }) {
  const enabled = env.TOPICS_COLLECT !== '0'; // 伺服器端整個關掉（收到也不存）
  const limiter = createRateLimiter({ limit: Number(env.TOPICS_RPD) || TOPICS_RPD, windowMs: 86_400_000, now });
  let salt = null, saltDay = null;
  /** 每天換鹽的雜湊（台灣日期換日就換鹽） */
  const keyOf = (ip) => {
    const day = nowTW(now()).date;
    if (day !== saltDay) { salt = randomBytes(32); saltDay = day; }
    return `topics:${createHash('sha256').update(salt).update(String(ip)).digest('base64url').slice(0, 22)}`;
  };
  return {
    enabled,
    keyOf,
    /**
     * 收一筆。ip 只拿來算限流的雜湊，不存、不寫 log、不回傳。
     * @returns {Promise<{ status: number, body: object, headers?: Record<string, string> }>}
     */
    async accept(body, ip) {
      const lim = limiter(keyOf(ip));
      if (!lim.ok) return { status: 429, body: { error: `今天送太多次了，請明天再試` }, headers: { 'retry-after': String(lim.retryAfterSec) } };
      const rec = parseTopicReport(body, now());
      if (!rec) return { status: 400, body: { error: BAD } }; // 不回傳收到的內容
      if (!enabled) return { status: 200, body: { ok: true, stored: false } };
      try {
        await store.add(rec);
      } catch (e) {
        log?.warn('topics store failed', { code: e?.code || e?.name || 'Error' }); // 不記內容與來源
        return { status: 503, body: { error: '暫時存不了，阿幫下次再送' } };
      }
      return { status: 200, body: { ok: true, stored: true } };
    },
  };
}
