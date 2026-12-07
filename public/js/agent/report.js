// 回報這個回答（HY-11；Google Play「AI 生成內容」政策、App Store 1.2）：阿幫的回答下面一個小按鈕 →
// 選原因（不正確、不恰當、其他）→ 送到 /api/v1/report。
// 只送原因、意圖、回答來源（手機寫／伺服器 AI／規則）、版本（App、edge pack、手機上的模型）；
// 不送您的問題、不送回答文字、不送座標（伺服器 zod strict，多一個欄位就整筆不收；core/answer-report.js）。
// 可及性：按鈕 aria-expanded／aria-controls；原因是一組原生按鈕（role=group＋標題）；送出結果用 role=status 念出來，不搶焦點。
import { API_BASE } from '../base.js';
import { activeEdgePack } from '../edge-pack.js';
import { BUILTIN_EDGE_PACK_VERSION } from '../edge-judge.js';

/** 原因：[代碼, 中文, 英文]（代碼同 core/answer-report.js REPORT_REASONS） */
export const REPORT_REASONS = [['wrong', '不正確', 'Incorrect'], ['inappropriate', '不恰當', 'Inappropriate'], ['other', '其他', 'Other']];
const ENGINES = ['apple', 'gemini-nano'];
const T = {
  zh: { open: '回報這個回答', title: '這個回答哪裡有問題？', cancel: '取消', note: '只送原因、問題類型、回答是誰寫的與版本，不送您的問題、回答內容和位置。', thanks: '謝謝您，收到了。阿幫會拿來改進。', fail: '沒送出，請稍後再試一次。', sent: '已回報' },
  en: { open: 'Report this answer', title: "What's wrong with this answer?", cancel: 'Cancel', note: "Only the reason, question type, who wrote the answer and version numbers are sent — not your question, the answer or your location.", thanks: 'Thanks, got it. Abang will use this to improve.', fail: "Couldn't send. Please try again later.", sent: 'Reported' },
};

/**
 * 這一輪的回答是誰寫的：手機改寫通過＝edge；手機改寫沒過、用程式版＝rule；伺服器的 AI 模型（Claude／地端、經同意的升級）＝server；其他（示範、規則、沒接模型）＝rule
 * @param {{ writer?: string|null, mode?: string|null, escalated?: boolean }} t
 */
export function answerSource({ writer = null, mode = null, escalated = false } = {}) {
  if (writer === 'edge') return 'edge';
  if (writer === 'program') return 'rule';
  if (escalated || mode === 'claude' || mode === 'local') return 'server';
  return 'rule';
}

/** App 版本（build-app.js 注入）；網頁版是 web */
const appVersion = () => {
  const v = globalThis.__ABANG_APP_VERSION__;
  return typeof v === 'string' && /^\d{1,4}(\.\d{1,4}){0,3}$/.test(v) ? v : 'web';
};

/**
 * 要送出的內容（只有這些欄位）
 * @param {{ reason: string, intent?: string|null, source: string, engine?: string|null }} o
 */
export function reportBody({ reason, intent, source, engine = null }) {
  const eng = ENGINES.includes(engine) ? engine : null;
  let pack = null;
  try { pack = activeEdgePack()?.version || null; } catch { /* 還沒啟動 */ }
  if (!pack && eng) pack = BUILTIN_EDGE_PACK_VERSION; // 手機上的模型有用到、edge pack 還沒載入：用的是內建版
  return { reason, intent: typeof intent === 'string' && intent ? intent : 'unknown', source, version: { app: appVersion(), ...(pack && { pack }), ...(eng && { engine: eng }) } };
}

/** 送出；成功回 true */
export async function postReport(body, { fetchImpl = globalThis.fetch } = {}) {
  try {
    const r = await fetchImpl(`${API_BASE}/api/v1/report`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return r.ok;
  } catch { return false; }
}

let seq = 0;
/**
 * 回答下面的「回報這個回答」：按了展開原因，選一個就送出；一個回答只回報一次。
 * @param {{ intent?: string|null, source: string, engine?: string|null, lang?: string|null, send?: (body: object) => Promise<boolean> }} o
 * @returns {HTMLElement}
 */
export function mountReport({ intent = null, source, engine = null, lang = null, send = postReport }) {
  const t = lang === 'en' ? T.en : T.zh;
  const id = `ar-${++seq}`;
  const box = document.createElement('div');
  box.className = 'answer-report';
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'report-open';
  open.textContent = t.open;
  open.setAttribute('aria-expanded', 'false');
  open.setAttribute('aria-controls', id);
  const panel = document.createElement('div');
  panel.className = 'report-panel';
  panel.id = id;
  panel.hidden = true;
  const head = document.createElement('p');
  head.className = 'report-title';
  head.id = `${id}-t`;
  head.textContent = t.title;
  const opts = document.createElement('div');
  opts.className = 'report-opts';
  opts.setAttribute('role', 'group');
  opts.setAttribute('aria-labelledby', head.id);
  const note = document.createElement('p');
  note.className = 'report-note';
  note.textContent = t.note;
  const status = document.createElement('p');
  status.className = 'report-status';
  status.setAttribute('role', 'status');
  const buttons = REPORT_REASONS.map(([code, zh, en]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'report-opt';
    b.dataset.reason = code;
    b.textContent = lang === 'en' ? en : zh;
    b.addEventListener('click', async () => {
      for (const x of buttons) x.disabled = true;
      cancel.disabled = true;
      status.textContent = '';
      const ok = await send(reportBody({ reason: code, intent, source, engine }));
      if (ok) {
        box.classList.add('sent');
        panel.hidden = true;
        open.textContent = t.sent;
        open.disabled = true;
        open.setAttribute('aria-expanded', 'false');
        status.textContent = t.thanks;
      } else {
        for (const x of buttons) x.disabled = false;
        cancel.disabled = false;
        status.textContent = t.fail;
      }
    });
    return b;
  });
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'report-cancel';
  cancel.textContent = t.cancel;
  cancel.addEventListener('click', () => { panel.hidden = true; open.setAttribute('aria-expanded', 'false'); status.textContent = ''; open.focus(); });
  opts.append(...buttons, cancel);
  panel.append(head, opts, note);
  open.addEventListener('click', () => {
    const show = panel.hidden;
    panel.hidden = !show;
    open.setAttribute('aria-expanded', String(show));
    if (show) buttons[0].focus({ preventScroll: true });
  });
  box.append(open, panel, status);
  return box;
}
