// 裝置端判斷評測（ADR-0014 E6）：在手機 App 的 WebView 裡，用評估集（scripts/eval/decision-set.json）
// 逐題呼叫 edgeJudge（Gemini Nano／Apple Intelligence），報告意圖正確率、狀態 F1、全對、延遲，與伺服器判斷層比較。
// 不進 CI（要實機）。用法（Android）：
//   1) App 開著（debug 版 WebView 可除錯）；adb forward tcp:9334 localabstract:webview_devtools_remote_$(adb shell pidof tw.abang.app)
//   2) node scripts/eval-edge.js 9334 [題數]
// 結果寫到 docs/research/edge-eval-<engine>.json（分數、延遲、每題判斷、模型資訊與 edge pack 版本；評估集是自行撰寫的題目，沒有個資）。
// 與伺服器判斷層組合的分數：node scripts/eval-edge-combo.js <engine>
//
// 比較兩份指示（ADR-0025、PLAN HY-03／HY-13）：node scripts/eval-edge.js 9334 --compare <基準指示.txt> [--candidate <候選指示.txt>] [--scenarios] [--out <報告.json>]
//   基準與候選逐題交錯呼叫同一個手機模型（減少時間造成的差異）；沒給候選就用 App 目前內建的指示（edge pack）。
//   報告整體與每個意圖的正確率差異、判斷不同的題目，並照 PLAN HY-03 門檻（整體差 ≤ 1 個百分點、每個意圖差 ≤ 2 個百分點）說過或沒過。
//   --scenarios：另外拿情境集（test/scenarios/life.json）每一輪使用者說的話，算兩份指示判斷一致的比例（情境集沒有標意圖）。
import { readFile, writeFile } from 'node:fs/promises';
import { loadItems, score, isHoldout } from './eval/lib.js';

const argv = process.argv.slice(2);
const flag = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : null; };
const VALUED = ['--compare', '--candidate', '--out'];
const positional = argv.filter((x, i) => !x.startsWith('--') && !VALUED.includes(argv[i - 1]));
const [port = '9334', limit] = positional;
const compareFile = flag('compare');
const items = (await loadItems('decision-set.json')).slice(0, limit ? Number(limit) : undefined);
const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = list.find((p) => p.type === 'page');
if (!page) throw new Error('找不到 App 的 WebView（App 要開著、debug 版）');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
// App 被關掉或重新安裝（別人在同一支手機上裝 App）：連線斷了就停，不要靜靜地卡住
ws.addEventListener('close', () => { if (!closing) { console.error('✗ WebView 連線中斷（App 被關掉或重新安裝？）：重開 App、重設 adb forward 後再跑'); process.exit(2); } });
let closing = false;
let id = 0;
const evaluate = (expression) => new Promise((resolve) => {
  const my = ++id;
  const h = (m) => { const d = JSON.parse(m.data); if (d.id === my) { ws.removeEventListener('message', h); resolve(d.result?.result?.value); } };
  ws.addEventListener('message', h);
  ws.send(JSON.stringify({ id: my, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
});

const st = await evaluate(`import('/js/edge-judge.js').then(async (m) => { window.__ej = m; m.edgePrewarm(); return m.edgeStatus(); })`);
if (!st?.available) throw new Error(`裝置模型不可用：${JSON.stringify(st)}`);
// 每次評測都記：引擎、模型名稱、AICore、系統版本、機型、用的是哪一版 edge pack 的哪一項指示（HY-07，docs/research/edge-eval-checklist.md）
const picked = await evaluate(`(() => { const s = window.__ej.judgeSelection?.(); return s ? { version: s.version, id: s.id, builtin: s.builtin } : null; })()`);
const model = Object.fromEntries(['modelName', 'aicoreVersion', 'osVersion', 'device'].filter((k) => typeof st[k] === 'string').map((k) => [k, st[k]]));
console.log(`模型：${st.engine} ${JSON.stringify(model)}；edge pack：${picked ? `${picked.version}／${picked.id}` : '（舊版 App，沒有 edge pack）'}`);
const pct = (ms, p) => [...ms].sort((a, b) => a - b)[Math.min(ms.length - 1, Math.floor(ms.length * p))];
const f = (x) => `${(x * 100).toFixed(1)}%`;

async function single() {
  const rows = [], ms = [];
  for (const it of items) {
    const r = await evaluate(`(async () => { const t = performance.now(); const j = await window.__ej.edgeJudge(${JSON.stringify(it.text)}, ${JSON.stringify(it.history || [])}, { timeout: 30000 }); return { ms: Math.round(performance.now() - t), j }; })()`);
    ms.push(r?.ms ?? 0);
    rows.push({ it, r: r?.j || { intent: 'unknown', states: [] } });
    if (r?.j?.intent !== it.intent) console.log(`✗ #${it.id} ${it.intent} → ${r?.j?.intent ?? '（失敗）'}`);
  }
  const all = score(rows), hold = score(rows.filter((x) => isHoldout(x.it)));
  const out = { engine: st.engine, model, edgePack: picked, date: new Date().toISOString().slice(0, 10), n: items.length, all, holdout: hold, latencyMs: { p50: pct(ms, 0.5), p95: pct(ms, 0.95) }, failed: rows.filter((x) => x.r.intent !== x.it.intent).map((x) => ({ id: x.it.id, want: x.it.intent, got: x.r.intent })), results: rows.map((x) => ({ id: x.it.id, intent: x.r.intent, states: x.r.states })) };
  console.log(`${st.engine}：意圖 ${f(all.intentAcc)}、狀態 F1 ${f(all.f1)}、全對 ${f(all.exact)}；驗收集 意圖 ${f(hold.intentAcc)}／全對 ${f(hold.exact)}；延遲 p50 ${out.latencyMs.p50} ms、p95 ${out.latencyMs.p95} ms`);
  if (!limit) await writeFile(new URL(`../docs/research/edge-eval-${st.engine}.json`, import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
}

/** 直接呼叫外掛（指定指示），結果用 App 的 normalizeJudge 整理（跟 edgeJudge 同一套，但不經斷路器與前一題的狀態） */
const judgeWith = (text, history, instructions) => evaluate(`(async () => {
  const m = window.__ej, c = window.Capacitor, t = performance.now();
  try {
    const r = await c.nativePromise('AbangEdgeAI', 'judge', { text: ${JSON.stringify(String(text).slice(0, 500))}, history: ${JSON.stringify((history || []).slice(-2).map((h) => String(h).slice(0, 200)))}, instructions: ${JSON.stringify(instructions)}, intents: m.EDGE_INTENTS, states: m.EDGE_STATES, context: '' });
    return { ms: Math.round(performance.now() - t), j: m.normalizeJudge(r.result, r.engine) };
  } catch (e) { return { ms: Math.round(performance.now() - t), j: null, err: String(e?.message || e).slice(0, 80) }; }
})()`);

// 外掛自己 1.5 秒逾時（JUDGE_TIMEOUT_MS）；逾時後馬上再叫常會撞到「模型還在收尾」的錯誤，外掛就停用 10 分鐘（之後全部 unavailable）。
// 比較時每題之間停一下、逾時或忙碌就等 2 秒重試（最多 2 次），重試次數兩份指示分開記在報告裡。
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const retries = { base: 0, cand: 0, scenBase: 0, scenCand: 0 }; // 情境集的重試另外記（題目的重試數才對得上 242 題）
async function judgeRetry(text, history, instr, k) {
  let r;
  for (let n = 0; n < 3; n++) {
    if (n) { retries[k]++; await sleep(2000); }
    r = await judgeWith(text, history, instr);
    if (r?.j || !/timeout|busy|Cancel/i.test(r?.err || '')) break;
  }
  await sleep(250);
  return r;
}

async function compare() {
  const base = (await readFile(compareFile, 'utf8')).replace(/\n$/, '');
  const candFile = flag('candidate');
  const appInstr = await evaluate(`window.__ej.judgeInstructions()`);
  const cand = candFile ? (await readFile(candFile, 'utf8')).replace(/\n$/, '') : appInstr;
  const ab = [['base', base], ['cand', cand]];
  console.log(`${st.engine}：基準 ${[...base].length} 字、候選 ${[...cand].length} 字${base === cand ? '（兩份指示完全相同：差異只來自模型本身的不穩定）' : ''}`);
  const R = { base: [], cand: [] }, MS = { base: [], cand: [] }, errs = { base: 0, cand: 0 };
  for (const [i, it] of items.entries()) {
    for (const [k, instr] of i % 2 ? [...ab].reverse() : ab) { // 交錯先後，避免總是同一份先跑（預熱）
      const r = await judgeRetry(it.text, it.history, instr, k);
      if (!r?.j) { errs[k]++; if (errs.base + errs.cand <= 3) console.log(`呼叫失敗 #${it.id}（${k}）：${r?.err ?? '回傳看不懂'}`); }
      MS[k].push(r?.ms ?? 0);
      R[k].push({ it, ok: !!r?.j, r: r?.j || { intent: 'unknown', states: [] } });
    }
    if (R.base[i].r.intent !== R.cand[i].r.intent) console.log(`≠ #${it.id} ${it.intent}：基準 ${R.base[i].r.intent}、候選 ${R.cand[i].r.intent}`);
  }
  const S = { base: score(R.base), cand: score(R.cand) };
  const intents = [...new Set(items.map((x) => x.intent))];
  const per = Object.fromEntries(intents.map((k) => {
    const acc = (rows) => { const xs = rows.filter((x) => x.it.intent === k); return xs.filter((x) => x.r.intent === k).length / xs.length; };
    return [k, { n: items.filter((x) => x.intent === k).length, base: acc(R.base), cand: acc(R.cand) }];
  }));
  const overall = S.cand.intentAcc - S.base.intentAcc;
  const worst = Object.entries(per).map(([k, v]) => [k, v.cand - v.base]).sort((a, b) => a[1] - b[1]);
  // PLAN HY-03 門檻：整體 ≥ −1、每個意圖 ≥ −2 個百分點（失敗的題目算答錯，兩份指示一樣算）。
  // 呼叫失敗（App 在背景、外掛 1.5 秒逾時）超過 20% 時結果沒有意義：不算過；另外報「兩份都有回答的題目」的分數（paired）
  const gate = { overall: overall >= -0.01, perIntent: worst.every(([, d]) => d >= -0.02), calls: errs.base <= items.length * 0.2 && errs.cand <= items.length * 0.2 };
  const both = items.map((it, i) => i).filter((i) => R.base[i].ok && R.cand[i].ok);
  const paired = { n: both.length, base: both.filter((i) => R.base[i].r.intent === items[i].intent).length / (both.length || 1), cand: both.filter((i) => R.cand[i].r.intent === items[i].intent).length / (both.length || 1) };
  let scen = null;
  if (argv.includes('--scenarios')) {
    const sc = JSON.parse(await readFile(new URL('../test/scenarios/life.json', import.meta.url), 'utf8'));
    const turns = (sc.scenarios || sc).flatMap((s) => s.turns.map((t, j) => ({ text: t.say, history: s.turns.slice(Math.max(0, j - 2), j).map((x) => x.say) }))).filter((t) => t.text);
    let same = 0, both = 0; const diff = [];
    for (const t of turns) {
      const a = await judgeRetry(t.text, t.history, base, 'scenBase'), b = await judgeRetry(t.text, t.history, cand, 'scenCand');
      if (!a?.j || !b?.j) continue; // 有一份失敗就不算（兩份都失敗不是「一致」）
      both++;
      if (a.j.intent === b.j.intent) same++; else diff.push({ text: t.text, base: a.j.intent, cand: b.j.intent });
    }
    scen = { n: turns.length, compared: both, agree: both ? same / both : null, diff };
    console.log(`情境集 ${turns.length} 句（兩份都有回答 ${both} 句）：判斷一致 ${scen.agree == null ? '—' : f(scen.agree)}`);
  }
  const out = {
    engine: st.engine, model, edgePack: picked, date: new Date().toISOString().slice(0, 10), n: items.length, identical: base === cand,
    chars: { base: [...base].length, cand: [...cand].length },
    retries,
    base: { ...S.base, failures: errs.base, latencyMs: { p50: pct(MS.base, 0.5), p95: pct(MS.base, 0.95) } },
    cand: { ...S.cand, failures: errs.cand, latencyMs: { p50: pct(MS.cand, 0.5), p95: pct(MS.cand, 0.95) } },
    overallDiff: overall, paired, perIntent: per, gate, pass: gate.overall && gate.perIntent && gate.calls,
    disagree: items.map((it, i) => ({ id: it.id, want: it.intent, base: R.base[i].r.intent, cand: R.cand[i].r.intent })).filter((x) => x.base !== x.cand),
    ...(scen && { scenarios: scen }),
  };
  console.log(`意圖正確率：基準 ${f(S.base.intentAcc)}、候選 ${f(S.cand.intentAcc)}（差 ${(overall * 100).toFixed(1)} 個百分點）；全對 ${f(S.base.exact)} → ${f(S.cand.exact)}`);
  console.log(`延遲 p50／p95：基準 ${out.base.latencyMs.p50}／${out.base.latencyMs.p95} ms、候選 ${out.cand.latencyMs.p50}／${out.cand.latencyMs.p95} ms；失敗 ${errs.base}／${errs.cand} 次、重試 ${retries.base}／${retries.cand} 次`);
  console.log(`兩份都有回答的 ${paired.n} 題：基準 ${f(paired.base)}、候選 ${f(paired.cand)}`);
  console.log(`退步最多的意圖：${worst.slice(0, 3).map(([k, d]) => `${k} ${(d * 100).toFixed(1)}`).join('、')}`);
  console.log(`門檻（整體 ≥ −1、每個意圖 ≥ −2 個百分點；呼叫失敗 ≤ 20% 才算數）：${out.pass ? '過' : '沒過'}${gate.calls ? '' : '（呼叫失敗太多：App 要在前景、手機要解鎖；外掛 1.5 秒逾時）'}`);
  const outFile = flag('out');
  if (outFile) await writeFile(outFile, `${JSON.stringify(out, null, 2)}\n`);
}

if (compareFile) await compare();
else await single();
closing = true;
ws.close();
