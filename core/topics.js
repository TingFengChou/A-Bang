// 聽不懂的主題（HY-12，ADR-0025 第 4 點）：伺服器端的請求驗證、存檔、保存期限、每週彙整。
// 使用者在手機打開「幫阿幫補功能」（預設關閉）才會送來；只收 cleanTopic 整理過的幾個字＋類別＋版本＋引擎＋日期。
// 不收原句、前文、位置、裝置識別碼；伺服器不記 IP（server/topics.js）。存檔只有這六個欄位，一天一個檔，保存 90 天。
// 用途只有兩個：產品負責人決定要不要補功能；離線提案（scripts/edge-pack-propose.js --topics）當作例句來源。不拿來訓練或調整決策層。
import { z } from 'zod';
import { mkdir, appendFile, readdir, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOPIC_CATEGORIES, TOPIC_ENGINES, APP_VERSION_RE, PACK_VERSION_RE, reportableTopic } from './topic.js';
import { isDate, nowTW } from './util.js';

/** 原始紀錄保存幾天（ADR-0025；⛔ 期限待 Austin／法務確認，可用 TOPICS_RETAIN_DAYS 改） */
export const TOPICS_RETAIN_DAYS = 90;
/** 彙整時一個主題一週至少出現幾次才列出（少於這個數的主題、分項都不列） */
export const TOPICS_MIN_COUNT = 5;
/** 每個來源（每天換鹽的雜湊）一天最多收幾筆（TOPICS_RPD） */
export const TOPICS_RPD = 30;
const DAY_MS = 86_400_000;

/** 預設存放位置：repo 的 .cache/topics/（.gitignore 已排除 .cache/）；正式環境用 TOPICS_DIR 指到 repo 外 */
export const defaultTopicsDir = (env = process.env) => env.TOPICS_DIR || fileURLToPath(new URL('../.cache/topics/', import.meta.url));

/** 台灣日期往前 n 天 */
const shiftDate = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * 請求的白名單（zod strict：多一個欄位就整筆不收）。日期只收台灣的今天或昨天（跨午夜送出的那一筆）。
 * @param {number} now
 */
export const topicReportSchema = (now = Date.now()) => {
  const today = nowTW(now).date;
  return z.strictObject({
    topic: z.string().max(40).refine((s) => reportableTopic(s) === s, '主題要是 2～10 個字的短語，不含數字、符號或整句話'),
    category: z.enum(TOPIC_CATEGORIES),
    app: z.string().max(16).regex(APP_VERSION_RE),
    pack: z.string().max(16).regex(PACK_VERSION_RE),
    engine: z.enum(TOPIC_ENGINES),
    date: z.string().refine((d) => isDate(d) && (d === today || d === shiftDate(today, -1)), '日期要是今天（台灣時間）'),
  });
};

/**
 * 驗證一筆回報；不合格回 null（不說哪裡不合格，也不回傳收到的內容）。
 * @returns {{ topic: string, category: string, app: string, pack: string, engine: string, date: string } | null}
 */
export function parseTopicReport(body, now = Date.now()) {
  const r = topicReportSchema(now).safeParse(body);
  return r.success ? r.data : null;
}

const FILE_RE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;

/**
 * 存放：一天一個 JSONL 檔（檔名是收到的台灣日期），一行一筆、只有六個欄位、沒有時間與來源。
 * dir 是 null 時存在記憶體（測試用）。
 * @param {{ dir?: string|null, now?: () => number, retainDays?: number }} [opts]
 */
export function createTopicStore({ dir = null, now = () => Date.now(), retainDays = TOPICS_RETAIN_DAYS } = {}) {
  const mem = new Map(); // date → records（dir 是 null）
  let prunedOn = null;
  const cutoff = () => shiftDate(nowTW(now()).date, -retainDays); // 早於這天（不含）的刪掉
  const days = async () => (dir ? (await readdir(dir).catch(() => [])).map((f) => FILE_RE.exec(f)?.[1]).filter(Boolean) : [...mem.keys()]).sort();

  /** 刪掉超過保存期限的檔案；回傳刪了幾天 */
  async function prune() {
    const limit = cutoff();
    let n = 0;
    for (const d of await days()) {
      if (d >= limit) continue;
      if (dir) await unlink(join(dir, `${d}.jsonl`)).catch(() => {}); else mem.delete(d);
      n++;
    }
    prunedOn = nowTW(now()).date;
    return n;
  }

  return {
    dir,
    prune,
    /** 存一筆（呼叫端已用 parseTopicReport 驗過）；一天第一次寫入時順便清過期的檔 */
    async add(rec) {
      const day = nowTW(now()).date;
      const line = { topic: rec.topic, category: rec.category, app: rec.app, pack: rec.pack, engine: rec.engine, date: rec.date }; // 只存這六個欄位
      if (prunedOn !== day) await prune();
      if (!dir) { if (!mem.has(day)) mem.set(day, []); mem.get(day).push(line); return; }
      await mkdir(dir, { recursive: true, mode: 0o700 });
      await appendFile(join(dir, `${day}.jsonl`), `${JSON.stringify(line)}\n`, { mode: 0o600 });
    },
    /** 讀 from～to（含）的紀錄；壞掉的行跳過 */
    async read({ from = '0000-00-00', to = '9999-99-99' } = {}) {
      const out = [];
      for (const d of await days()) {
        if (d < from || d > to) continue;
        if (!dir) { out.push(...mem.get(d)); continue; }
        const text = await readFile(join(dir, `${d}.jsonl`), 'utf8').catch(() => '');
        for (const l of text.split('\n')) {
          if (!l.trim()) continue;
          try { const r = JSON.parse(l); if (parseTopicReport(r, Date.parse(`${r.date}T04:00:00Z`))) out.push(r); } catch { /* 跳過 */ }
        }
      }
      return out;
    },
  };
}

/** ISO 週（週一開始）：'2026-W49' */
export function isoWeek(date) {
  const d = new Date(`${date}T00:00:00Z`);
  const wd = (d.getUTCDay() + 6) % 7; // 週一＝0
  const thu = new Date(d.getTime() + (3 - wd) * DAY_MS);
  const y = thu.getUTCFullYear(); // 那一週的週四在哪一年，就算哪一年的週
  const w = 1 + Math.floor((thu.getTime() - Date.UTC(y, 0, 1)) / (7 * DAY_MS));
  return `${y}-W${String(w).padStart(2, '0')}`;
}

/**
 * 每週彙整（純函式）：依「週 → 主題」計數，一週出現 min 次以上的主題才列；分項只到類別與引擎（不列 App 版本、edge pack 版本與它們的組合：
 * 分批初期人數少，組合可能認得出人），分項有任何一格少於 min 就整個分項不列（null）。
 * 手機同一主題同一類別 7 天只送一次，所以「一週 5 次」大致是 5 支手機，不是同一個人問 5 天。
 * @param {Array<{ topic: string, category: string, engine: string, date: string }>} records
 * @param {{ min?: number }} [opts]
 * @returns {{ min: number, weeks: Array<{ week: string, total: number, hidden: number, topics: Array<{ topic: string, count: number, category: Record<string, number>|null, engine: Record<string, number>|null }> }> }}
 */
export function aggregateTopics(records, { min = TOPICS_MIN_COUNT } = {}) {
  const weeks = new Map();
  for (const r of records) {
    const wk = isoWeek(r.date);
    if (!weeks.has(wk)) weeks.set(wk, new Map());
    const m = weeks.get(wk);
    if (!m.has(r.topic)) m.set(r.topic, { count: 0, category: {}, engine: {} });
    const t = m.get(r.topic);
    t.count++;
    t.category[r.category] = (t.category[r.category] || 0) + 1;
    t.engine[r.engine] = (t.engine[r.engine] || 0) + 1;
  }
  // 分項：任何一格少於 min 就整個分項不列（只遮那一格的話，用總數減回去就知道了）
  const cell = (o) => (Object.values(o).some((n) => n < min) ? null : Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1])));
  return {
    min,
    weeks: [...weeks].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([week, m]) => {
      const all = [...m].map(([topic, t]) => ({ topic, ...t }));
      const shown = all.filter((t) => t.count >= min).sort((a, b) => b.count - a.count || (a.topic < b.topic ? -1 : 1));
      return {
        week,
        total: shown.reduce((s, t) => s + t.count, 0), // 只算列出的主題（含沒列出的，減回去就知道它們的次數）
        hidden: all.length - shown.length, // 沒列出的主題數（次數太少）
        topics: shown.map((t) => ({ topic: t.topic, count: t.count, category: cell(t.category), engine: cell(t.engine) })),
      };
    }),
  };
}

const CAT_ZH = { 'out-of-scope': '阿幫沒有這項服務', escalated: '交給伺服器 AI', declined: '選了不交給' };

/** 彙整結果 → Markdown 報表 */
export function topicsReportMarkdown(agg, { generated = nowTW().date, retainDays = TOPICS_RETAIN_DAYS } = {}) {
  const L = [`# 聽不懂的主題（每週彙整）`, '', `產生日期：${generated}（台灣）。一週出現 ${agg.min} 次以上的主題才列出；分項有任何一格少於 ${agg.min} 就整個不列（寫「—」）。`,
    `不列 App 版本與 edge pack 版本（ADR-0025 第 4 點）。原始紀錄保存 ${retainDays} 天。`, ''];
  if (!agg.weeks.length) L.push('（這段期間沒有紀錄）', '');
  for (const w of agg.weeks) {
    L.push(`## ${w.week}`, '', `列出 ${w.topics.length} 個主題、共 ${w.total} 筆；另有 ${w.hidden} 個主題次數太少沒有列出。`, '');
    if (!w.topics.length) continue;
    L.push('| 主題 | 次數 | 類別 | 引擎 |', '|---|---:|---|---|');
    for (const t of w.topics) {
      const cats = t.category ? Object.entries(t.category).map(([k, n]) => `${CAT_ZH[k] || k} ${n}`).join('、') : '—';
      const engs = t.engine ? Object.entries(t.engine).map(([k, n]) => `${k} ${n}`).join('、') : '—';
      L.push(`| ${t.topic} | ${t.count} | ${cats} | ${engs} |`);
    }
    L.push('');
  }
  return L.join('\n');
}
