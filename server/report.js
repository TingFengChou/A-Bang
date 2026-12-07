// POST /api/v1/report（HY-11 回報這個回答）：驗證（core/answer-report.js，zod strict）→ 存一行 → 回 { ok: true }。
// 隱私：限流鍵是「每天換一次的亂數鹽＋IP」的雜湊（只在記憶體，換日就對不回原本的 IP）；log 只記原因、意圖、來源，不記 IP 與版本組合。
import { createHash, randomBytes } from 'node:crypto';
import { createRateLimiter } from './rate-limit.js';
import { validateReport } from '../core/answer-report.js';
import { UserError, nowTW } from '../core/util.js';

/** 同一個來源每小時最多回報幾次（一般人一段對話回報一兩次） */
export const REPORT_PER_HOUR = 20;
/** 全站每天最多存幾筆（換 IP 灌回報也塞不滿磁碟；一筆約 120 bytes） */
export const REPORT_DAILY_MAX = 10_000;

/**
 * @param {{ store: ReturnType<import('../core/answer-report.js').createReportStore>, log?: (message: string, o?: object) => void,
 *   now?: () => number, perHour?: number, dailyMax?: number }} opts
 */
export function createReportHandler({ store, log = () => {}, now = () => Date.now(), perHour = REPORT_PER_HOUR, dailyMax = REPORT_DAILY_MAX }) {
  const limiter = createRateLimiter({ limit: perHour, windowMs: 3_600_000, now });
  let day = null, salt = null, count = 0;
  const today = () => {
    const d = nowTW(now()).date;
    if (d !== day) { day = d; salt = randomBytes(16); count = 0; }
    return d;
  };
  /** 限流用的鍵：每天換鹽的雜湊（不留 IP 本身） */
  const keyOf = (ip) => { today(); return `report:${createHash('sha256').update(salt).update(String(ip)).digest('hex').slice(0, 24)}`; };
  return {
    /** 這個來源還能不能回報：{ ok, retryAfterSec } */
    limit(ip) {
      const r = limiter(keyOf(ip));
      return { ok: r.ok, retryAfterSec: r.retryAfterSec };
    },
    /** 驗證並存起來；格式不對丟 UserError（400），今天全站滿了丟 429 */
    async handle(body) {
      const report = validateReport(body);
      today();
      if (count >= dailyMax) throw Object.assign(new UserError('今天收到的回報太多了，請明天再試'), { status: 429 });
      count++;
      await store.add(report);
      log('answer report', { reason: report.reason, intent: report.intent, source: report.source });
      return { ok: true };
    },
  };
}
