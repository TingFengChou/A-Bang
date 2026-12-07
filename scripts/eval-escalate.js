// 升級到伺服器大模型的成本與延遲（ADR-0025 HY-10）：50 題「手機聽不懂、像在範圍內」的樣本，照升級那一輪的設定跑真的模型
// （候選工具白名單、3 輪、只送對話文字），量每題耗時、模型呼叫次數、input／output tokens，算 p50／p95 與每千次成本。
// 不進 CI（要模型、會花時間或額度）。結果寫 docs/research/escalate-<模式>.json，摘要貼到 docs/research/escalate-latency.md。
//   地端：LOCAL_LLM_URL=http://localhost:11434/v1 LOCAL_LLM_MODEL=qwen3:8b node scripts/eval-escalate.js
//   Claude：node --env-file=.env scripts/eval-escalate.js（要 ANTHROPIC_API_KEY）
//   EVAL_N=10 只跑前 10 題；EVAL_PRICE_IN／EVAL_PRICE_OUT＝每百萬 tokens 的美元價格（算每千次成本用，沒給就不算）
import { writeFile } from 'node:fs/promises';
import { runModel, escalationTools } from '../core/agent/model-loop.js';
import { validateRequest, escalationFor } from '../core/agent/run.js';
import { escalationBody, ESCALATE_ROUNDS, ESCALATE_TIMEOUT_MS } from '../core/agent/escalate.js';
import { pickProvider } from '../core/agent/provider.js';
import { judgeFromEnv } from '../core/agent/judge.js';
import { createServices } from '../core/index.js';
import { getProfile } from '../core/agents/index.js';

/** 樣本：錯字、台語、口語、英文、長句、規則聽不懂但有地名（都是開發者寫的，不是使用者原句） */
export const SAMPLES = [
  '淡水老街好玩嗎', '九份老街現在人多嗎', '陽明山擎天崗怎麼樣', '西門町晚上還有什麼', '象山步道難不難走',
  '士林夜市幾點開始熱鬧', '台北101觀景台值得去嗎', '中正紀念堂附近有什麼可以逛', '大稻埕碼頭看夕陽好嗎', '北投溫泉區適合帶小孩嗎',
  '從板僑去北投要坐什麼', '台北車戰到松山機場最快', '我要去忠孝敦化站那邊的那個百貨', '去新店碧潭要坐哪個', '要去市政府站附近那個展覽館',
  '阮欲去台北車頭', '欲去西門町愛按怎', '我欲去病院看醫生愛按怎去', '這馬去板橋敢會塞', '阮阿嬤欲去龍山寺拜拜',
  'how far is the night market from here lah', 'is jiufen worth going today', 'which way to the old street in tamsui', 'best way to see taipei 101 at night', 'can i walk to ximending from main station',
  '我想知道從板僑去北投要坐什麼比較不會累又便宜我阿嬤腳不好', '明天早上要帶我媽去台大醫院回診她膝蓋不好不能走太多路然後回程想順便去買個東西', '從板橋到台北101，然後順便幫我找一間可以帶狗進去的咖啡廳', '下班後想去信義區晃晃再回中和，有沒有不用轉太多次的', '週末想帶爸媽去宜蘭礁溪泡湯，當天來回怎麼安排比較輕鬆',
  '公車到板橋了嗎', '那班去機場的那個車還有沒有', '動物園那邊現在好走嗎', '貓空纜車今天有開嗎', '去大安森林公園那邊散步可以嗎',
  '新北投那邊有什麼好吃的順便怎麼去', '華山文創今天有什麼', '饒河夜市跟寧夏夜市哪個近', '中山站附近好逛嗎', '台大公館那一帶怎麼樣',
  '想去八里左岸騎腳踏車', '要去南港展覽館那個展', '去小巨蛋看演唱會散場好回家嗎', '松山文創園區好玩嗎', '台北車站地下街逛得完嗎',
  '去關渡宮拜拜方便嗎', '石碇老街值得去嗎', '烏來老街好玩嗎', '深坑老街附近有什麼', '三峽祖師廟附近好逛嗎',
];

const median = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : null; };

async function main() {
  const provider = pickProvider(process.env, { defaultModel: getProfile('life').model });
  if (!provider) throw new Error('沒有設定模型（LOCAL_LLM_URL＋LOCAL_LLM_MODEL 或 ANTHROPIC_API_KEY）');
  const { judge, ready, info } = judgeFromEnv(process.env);
  await ready;
  const svc = createServices({ forceMock: true });
  const profile = getProfile('life');
  const n = Number(process.env.EVAL_N) || SAMPLES.length;
  const rows = [];
  for (const say of SAMPLES.slice(0, n)) {
    const req = validateRequest({ messages: [{ role: 'user', content: say }], clientCaps: { edgeWrite: true, engine: 'gemini-nano', escalate: true }, deviceJudge: { intent: 'unknown', states: [], engine: 'gemini-nano' }, escalate: { consent: true, mode: 'auto', scope: 'thread' } });
    const esc = await escalationFor(judge, req, { model: true, budgetLeft: 99, offered: false });
    const tools = esc.offer ? escalationTools(profile, esc.intents) : [];
    if (!esc.offer || !tools.length) { rows.push({ say, offer: false, reason: esc.reason }); console.log(`略過（${esc.reason}）`, say); continue; }
    const es = [];
    const t0 = Date.now();
    let error = null;
    try {
      await runModel(svc, escalationBody(req, 'thread'), (e) => es.push(e), { provider, judge, escalated: { reason: esc.reason, tools, rounds: ESCALATE_ROUNDS } });
    } catch (e) { error = e?.name || 'Error'; }
    const ms = Date.now() - t0;
    const done = es.findLast((e) => e.type === 'done');
    const row = { say, offer: true, reason: esc.reason, tools: tools.length, ms, timeout: ms > ESCALATE_TIMEOUT_MS, modelCalls: done?.usage?.modelCalls ?? null, inputTokens: done?.usage?.inputTokens ?? null, outputTokens: done?.usage?.outputTokens ?? null, used: [...new Set(es.filter((e) => e.type === 'tool_start').map((e) => e.name))], answered: es.some((e) => e.type === 'text'), ...(error && { error }) };
    rows.push(row);
    console.log(`${String(ms).padStart(6)} ms  ${row.reason}  呼叫 ${row.modelCalls}  in ${row.inputTokens} out ${row.outputTokens}  ${say}`);
  }
  const ran = rows.filter((r) => r.offer && !r.error);
  const ms = ran.map((r) => r.ms), inT = ran.map((r) => r.inputTokens || 0), outT = ran.map((r) => r.outputTokens || 0);
  const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  const pin = Number(process.env.EVAL_PRICE_IN), pout = Number(process.env.EVAL_PRICE_OUT);
  const summary = {
    mode: provider.mode, model: provider.model, judge: info(), at: new Date().toISOString(), samples: rows.length, ran: ran.length,
    skipped: rows.filter((r) => !r.offer).length, errors: rows.filter((r) => r.error).length, overTimeout: ran.filter((r) => r.timeout).length,
    p50ms: median(ms, 0.5), p95ms: median(ms, 0.95), avgModelCalls: ran.length ? +(ran.reduce((x, r) => x + (r.modelCalls || 0), 0) / ran.length).toFixed(2) : null,
    avgInputTokens: avg(inT), avgOutputTokens: avg(outT),
    ...(pin > 0 && pout > 0 && { usdPer1000: +((avg(inT) * pin + avg(outT) * pout) / 1e6 * 1000).toFixed(2) }),
  };
  console.log(summary);
  await writeFile(new URL(`../docs/research/escalate-${provider.mode}.json`, import.meta.url), `${JSON.stringify({ summary, rows }, null, 2)}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
