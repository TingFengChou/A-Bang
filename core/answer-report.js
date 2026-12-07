// 回報這個回答（HY-11，ADR-0025 第 7 點：L1 的訊號之一；上架：Google Play「AI 生成內容」政策、App Store 1.2）。
// 只收四樣：原因、意圖、回答來源（手機寫／伺服器 AI／規則）、版本（App、edge pack、手機上的模型）；
// 不收原句、不收回答文字、不收座標、不收裝置識別碼（zod strict：多一個欄位就整筆不收）。
// 伺服器加上台灣日期後一行一筆寫進每天一個 NDJSON 檔（answer-reports-YYYY-MM-DD.ndjson），HY-13 的彙整照檔名讀；保存 REPORT_KEEP_DAYS 天。
import { z } from 'zod';
import { appendFile, mkdir, readdir, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { INTENTS } from './intents/index.js';
import { DEVICE_ENGINES } from './agent/judge.js';
import { VERSION_RE } from './edge-pack.js';
import { UserError, nowTW } from './util.js';

/** 原因：不正確、不恰當、其他（畫面上的字在 public/js/agent/report.js） */
export const REPORT_REASONS = ['wrong', 'inappropriate', 'other'];
/** 回答來源：edge＝手機上的模型寫的（ADR-0017）、server＝伺服器的 AI 模型（Claude／地端，含經同意的升級）、rule＝阿幫的程式照資料寫的 */
export const REPORT_SOURCES = ['edge', 'server', 'rule'];
/** 意圖：registry 裡的 id（防詐頁是 scam）；只收清單裡的，不收任意文字 */
export const REPORT_INTENTS = INTENTS.map((d) => d.id);
/** App 版本：網頁版是 web；App 是 build-app.js 注入的版本號（1.0.0） */
export const APP_VERSION_RE = /^(web|\d{1,4}(\.\d{1,4}){0,3})$/;
/** 保存幾天（待 Austin／法務確認；跟 HY-12 聽不懂的主題一樣 90 天） */
export const REPORT_KEEP_DAYS = 90;
/** 沒有設定存放目錄時（測試、ANSWER_REPORT_DIR=off）記憶體最多留幾筆 */
export const MEMORY_MAX = 1000;

export const ReportSchema = z.object({
  reason: z.enum(REPORT_REASONS),
  intent: z.enum(REPORT_INTENTS),
  source: z.enum(REPORT_SOURCES),
  version: z.object({
    app: z.string().regex(APP_VERSION_RE),
    pack: z.string().regex(VERSION_RE).optional(), // 手機判斷用的 edge pack 版本（ADR-0025）；網頁版沒有
    engine: z.enum(DEVICE_ENGINES).optional(), // 手機上的模型（apple／gemini-nano）；沒用到就不帶
  }).strict(),
}).strict();

/**
 * 驗證回報；錯誤丟 UserError（說哪個欄位，不把送來的值回給對方）
 * @returns {{ reason: string, intent: string, source: string, version: { app: string, pack?: string, engine?: string } }}
 */
export function validateReport(body) {
  const r = ReportSchema.safeParse(body ?? {});
  if (!r.success) {
    const i = r.error.issues[0];
    const where = i.code === 'unrecognized_keys' ? `不收這些欄位：${i.keys.join('、').slice(0, 60)}` : `欄位 ${i.path.join('.') || '（整筆）'} 不對`;
    throw new UserError(`回報格式錯誤：${where}；只收原因、意圖、回答來源與版本`);
  }
  return r.data;
}

/** 存檔的一行：日期（台灣時間，不記幾點幾分）＋四樣欄位；版本攤平，彙整時好算 */
export function toRow(report, now = Date.now()) {
  const v = report.version;
  return { date: nowTW(now).date, reason: report.reason, intent: report.intent, source: report.source, app: v.app, ...(v.pack && { pack: v.pack }), ...(v.engine && { engine: v.engine }) };
}

const FILE_RE = /^answer-reports-(\d{4}-\d{2}-\d{2})\.ndjson$/;
export const fileOf = (date) => `answer-reports-${date}.ndjson`;
const daysAgo = (now, n) => nowTW(now - n * 86_400_000).date;

/**
 * 回報的存放：每天一個 NDJSON 檔；dir 是 null 時只在記憶體（測試、ANSWER_REPORT_DIR=off）。
 * 每天第一次寫入時刪掉超過 keepDays 天的檔案。
 * @param {{ dir?: string|null, now?: () => number, keepDays?: number }} [opts]
 */
export function createReportStore({ dir = null, now = () => Date.now(), keepDays = REPORT_KEEP_DAYS } = {}) {
  const mem = [];
  let prunedOn = null;
  async function prune() {
    if (!dir) return 0;
    const cut = daysAgo(now(), keepDays);
    let n = 0;
    for (const f of await readdir(dir).catch(() => [])) {
      const m = FILE_RE.exec(f);
      if (m && m[1] < cut) { await unlink(join(dir, f)).catch(() => {}); n++; }
    }
    return n;
  }
  return {
    dir,
    /** 存一筆（先驗證過的）；回傳存下的那一行 */
    async add(report) {
      const row = toRow(report, now());
      if (!dir) {
        mem.push(row);
        if (mem.length > MEMORY_MAX) mem.shift();
        return row;
      }
      await mkdir(dir, { recursive: true });
      await appendFile(join(dir, fileOf(row.date)), `${JSON.stringify(row)}\n`);
      if (prunedOn !== row.date) { prunedOn = row.date; await prune(); }
      return row;
    },
    /** 讀回（彙整用）：since＝從哪一天起（YYYY-MM-DD，含當天）；壞掉的行跳過 */
    async rows({ since = null } = {}) {
      if (!dir) return mem.filter((r) => !since || r.date >= since);
      const out = [];
      for (const f of (await readdir(dir).catch(() => [])).sort()) {
        const m = FILE_RE.exec(f);
        if (!m || (since && m[1] < since)) continue;
        for (const line of (await readFile(join(dir, f), 'utf8')).split('\n')) {
          if (!line.trim()) continue;
          try { out.push(JSON.parse(line)); } catch { /* 寫到一半的行 */ }
        }
      }
      return out;
    },
    prune,
  };
}

/**
 * 彙整（HY-13 的提案腳本、每週報表用）：總數、依原因、來源、意圖（各意圖再分原因與來源）、edge pack 版本。只有次數。
 * @param {Array<{ reason: string, intent: string, source: string, pack?: string }>} rows
 */
export function summarizeReports(rows) {
  const inc = (o, k) => { o[k] = (o[k] || 0) + 1; };
  const s = { total: 0, byReason: {}, bySource: {}, byPack: {}, byIntent: {} };
  for (const r of rows) {
    s.total++;
    inc(s.byReason, r.reason);
    inc(s.bySource, r.source);
    if (r.pack) inc(s.byPack, r.pack);
    const it = (s.byIntent[r.intent] ||= { total: 0, reasons: {}, sources: {} });
    it.total++;
    inc(it.reasons, r.reason);
    inc(it.sources, r.source);
  }
  return s;
}
