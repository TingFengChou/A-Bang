#!/usr/bin/env node
// 聽不懂的主題：每週彙整（HY-12，ADR-0025 第 4 點）。npm run report:topics
// 讀 TOPICS_DIR（預設 .cache/topics/）最近幾週的紀錄，一週出現 5 次以上的主題才列，報表只到「週、類別、引擎」（不列 App 版本與 edge pack 版本）。
// 先刪掉超過保存期限（預設 90 天，TOPICS_RETAIN_DAYS）的原始紀錄。
// 用法：node scripts/topics-report.js [--dir <資料夾>] [--weeks 4] [--min 5] [--out <報表.md>] [--json <彙整.json>] [--topics-out <主題.json>] [--no-prune]
//   --topics-out：只有主題的字串陣列，直接給 scripts/edge-pack-propose.js --topics 當資料（HY-13）
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createTopicStore, aggregateTopics, topicsReportMarkdown, defaultTopicsDir, TOPICS_MIN_COUNT, TOPICS_RETAIN_DAYS } from '../core/topics.js';
import { nowTW } from '../core/util.js';

/**
 * @param {string[]} argv
 * @param {{ env?: Record<string, string|undefined>, now?: () => number, log?: (s: string) => void }} [opts]
 * @returns {Promise<{ agg: object, markdown: string, topics: string[], pruned: number }>}
 */
export async function runTopicsReport(argv, { env = process.env, now = () => Date.now(), log = (s) => process.stdout.write(`${s}\n`) } = {}) {
  const flag = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
  const weeks = Math.max(1, Math.min(13, Number(flag('weeks')) || 4));
  const min = Math.max(1, Number(flag('min')) || TOPICS_MIN_COUNT);
  const retainDays = Number(env.TOPICS_RETAIN_DAYS) || TOPICS_RETAIN_DAYS;
  const store = createTopicStore({ dir: flag('dir') || defaultTopicsDir(env), now, retainDays });
  const pruned = argv.includes('--no-prune') ? 0 : await store.prune();
  const today = nowTW(now()).date;
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - (weeks * 7 - 1) * 86_400_000).toISOString().slice(0, 10);
  const agg = aggregateTopics(await store.read({ from, to: today }), { min });
  const markdown = topicsReportMarkdown(agg, { generated: today, retainDays });
  const topics = [...new Set(agg.weeks.flatMap((w) => w.topics.map((t) => t.topic)))];
  const write = async (p, s) => { await mkdir(dirname(p), { recursive: true }); await writeFile(p, s); };
  if (flag('out')) await write(flag('out'), markdown); else log(markdown);
  if (flag('json')) await write(flag('json'), `${JSON.stringify({ from, to: today, ...agg }, null, 2)}\n`);
  if (flag('topics-out')) await write(flag('topics-out'), `${JSON.stringify(topics, null, 2)}\n`);
  if (pruned) log(`刪掉 ${pruned} 天超過 ${retainDays} 天的原始紀錄`);
  return { agg, markdown, topics, pruned };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { loadEnv } = await import('../core/index.js');
  await loadEnv(); // 跟伺服器讀同一份 .env（TOPICS_DIR、TOPICS_RETAIN_DAYS）
  runTopicsReport(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
