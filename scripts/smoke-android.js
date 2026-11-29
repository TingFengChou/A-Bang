#!/usr/bin/env node
// T8b 原生 App 煙霧測試（Android 實機或模擬器，不在 CI）：
// 透過 Chrome DevTools 協定連到 App 裡的 WebView（debug 版預設開啟），逐頁檢查畫面、原生外掛、沒有錯誤，並截圖到 test/screenshots/android-*.png。
// 先決條件：adb 連得到手機、App 已安裝（npm run app:sync 後 gradlew installDebug）、本機 npm start（App 經 adb reverse 連 8787）。
// 用法：npm run smoke:android            （重新啟動 App 再測）
//       npm run smoke:android -- --keep  （不重開 App，接著現在的畫面測）
// 不解鎖手機、不改手機設定；手機鎖著或螢幕關著時 WebView 仍可測，但截圖可能是黑的。
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

const APP = 'tw.abang.app';
const PORT = 9333;
const OUT = new URL('../test/screenshots/', import.meta.url);
const keep = process.argv.includes('--keep');
let serial = '';
/** 手機現在的畫面（PNG） */
const screencap = () => execFileSync('adb', [...(serial ? ['-s', serial] : []), 'exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 });
const adb = (...a) => execFileSync('adb', [...(serial ? ['-s', serial] : []), ...a], { encoding: 'utf8' }).trim();

/** 每一頁要看到什麼（選擇器）；chrome：底部放什麼（ADR-0023 頁面矩陣：home 首頁輸入列、dock 總覽頁輸入列、fab 問阿幫浮動鍵、none 都不放；兩個煙霧測試同一份清單） */
const PAGES = [
  { name: 'home', hash: '#/', want: '#hs-card[aria-busy="false"]', chrome: 'home' },
  { name: 'services', hash: '#/services', want: '.svc-list', chrome: 'dock' },
  { name: 'reminders', hash: '#/reminders', want: '#rem-list', chrome: 'dock' },
  { name: 'me', hash: '#/me', want: '.me-ai', chrome: 'dock' },
  { name: 'agent', hash: '#/agent', want: '.chat-form', chrome: 'none' },
  { name: 'bus', hash: `#/bus/Taipei/307?stop=${encodeURIComponent('敦化市場')}&dir=0`, want: '.timeline', chrome: 'fab' },
  { name: 'weather', hash: '#/s/weather', want: '#pagehero .page-hero', chrome: 'fab' },
  { name: 'nearby', hash: '#/nearby', want: '#pagehero .page-hero', chrome: 'fab' },
  { name: 'settings', hash: '#/settings', want: '#saved', chrome: 'none' },
  { name: 'ai', hash: '#/ai', want: '.ai-hero #ai-chip:not([hidden])', chrome: 'fab' }
];

function fail(msg) { console.error(`✗ ${msg}`); process.exitCode = 1; }

async function main() {
  const devices = execFileSync('adb', ['devices'], { encoding: 'utf8' }).split('\n').slice(1).filter((l) => /\tdevice$/.test(l)).map((l) => l.split('\t')[0]);
  if (!devices.length) throw new Error('adb 找不到裝置（USB 偵錯要打開、允許這台電腦）');
  serial = process.env.ANDROID_SERIAL || devices[0]; // 接了好幾台：用 ANDROID_SERIAL 指定，否則第一台
  try { adb('reverse', 'tcp:8787', 'tcp:8787'); } catch { /* 模擬器可能用 10.0.2.2 */ }
  if (!keep) { adb('shell', 'am', 'force-stop', APP); adb('shell', 'am', 'start', '-n', `${APP}/.MainActivity`); }
  let pids = [];
  for (let i = 0; i < 20 && !pids.length; i++) { try { pids = adb('shell', 'pidof', APP).split(/\s+/).filter(Boolean); } catch { /* 還沒起來 */ } if (!pids.length) await sleep(500); }
  if (!pids.length) throw new Error('App 沒有啟動（有安裝嗎？）');
  let sock = '';
  for (let i = 0; i < 20 && !sock; i++) { sock = (adb('shell', 'cat', '/proc/net/unix').match(new RegExp(`webview_devtools_remote_(${pids.join('|')})\\b`)) || [''])[0]; if (!sock) await sleep(500); }
  if (!sock) throw new Error('找不到 WebView 偵錯通道（要用 debug 版）');
  let browser = null, page = null, onboarded;
  try {
    adb('forward', `tcp:${PORT}`, `localabstract:${sock}`);
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    page = browser.contexts().flatMap((c) => c.pages()).find((p) => /^(https?|capacitor):\/\/localhost/.test(p.url()));
    if (!page) throw new Error('找不到 App 的頁面');
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    // 不被首次使用引導擋住：先記下原本的值（結束時還原，不改使用者手機上的資料），設好再重新載入（開機時的錯誤也收得到）
    onboarded = await page.evaluate(() => globalThis.localStorage.getItem('abang.onboarded'));
    await page.evaluate(() => globalThis.localStorage.setItem('abang.onboarded', '1'));
    await page.reload();
    await page.waitForSelector('#main', { timeout: 15000 });
    // 深色模式（ADR-0024）：手機的深淺色（唯讀查詢，不改設定）＋ App 的外觀偏好 → App 有沒有跟著
    const night = /yes/.test(adb('shell', 'cmd', 'uimode', 'night'));
    await page.waitForFunction(() => globalThis.localStorage.getItem('abang.sysDark') !== null, null, { timeout: 5000 }).catch(() => {}); // 等原生 AbangSystem.appearance 回來（Android WebView 自己的 prefers-color-scheme 不跟手機）
    const th = await page.evaluate(() => ({ theme: globalThis.document.documentElement.dataset.theme, pref: globalThis.localStorage.getItem('abang.theme') || 'system' }));
    const wantTheme = th.pref === 'system' ? (night ? 'dark' : 'light') : th.pref;
    if (th.theme !== wantTheme) fail(`外觀是 ${th.theme}，應該是 ${wantTheme}（手機${night ? '深色' : '淺色'}模式、偏好 ${th.pref}）`);
    else console.log(`✓ 外觀：${th.theme === 'dark' ? '深色' : '淺色'}（手機${night ? '深色' : '淺色'}模式、偏好 ${th.pref === 'system' ? '跟著手機' : th.pref}）`);
    // 原生外掛都註冊了（專案內外掛要手動註冊，漏了不會報錯）
    const plugins = await page.evaluate(() => ['Geolocation', 'LocalNotifications', 'AbangEdgeAI', 'AbangSystem', 'AbangVision', 'AbangVoice', 'AbangHealth'].map((n) => [n, !!globalThis.Capacitor?.isPluginAvailable?.(n)]));
    for (const [n, ok] of plugins) ok ? console.log(`✓ 外掛 ${n}`) : fail(`外掛 ${n} 沒有註冊`);
    mkdirSync(OUT, { recursive: true });
    for (const p of PAGES) {
      await page.evaluate((h) => { globalThis.location.hash = h; }, p.hash);
      try {
        await page.waitForSelector(p.want, { timeout: 15000 });
        const st = await page.evaluate(() => { const d = globalThis.document; const vis = (s) => { const e = d.querySelector(s); return !!e && e.getClientRects().length > 0 && globalThis.getComputedStyle(e).visibility !== 'hidden'; }; return { fab: vis('#abang-fab'), dock: vis('#sd-form'), home: vis('.hs-dock'), tabbar: !!d.querySelector('.tabbar') }; });
        const want = { home: { home: true, dock: false, fab: false }, dock: { home: false, dock: true, fab: false }, fab: { home: false, dock: false, fab: true }, none: { home: false, dock: false, fab: false } }[p.chrome];
        const bad = ['home', 'dock', 'fab'].filter((k) => st[k] !== want[k]);
        if (st.tabbar) fail(`${p.name}：還有分頁列（ADR-0023 已拿掉）`);
        else if (bad.length) fail(`${p.name}：底部不對（${bad.map((k) => `${k}=${st[k]}`).join('、')}；應該是 ${p.chrome}）`);
        else console.log(`✓ ${p.name}（${p.chrome}）`);
      } catch { fail(`${p.name}：15 秒內沒看到 ${p.want}`); }
      await sleep(600);
      try { writeFileSync(fileURLToPath(new URL(`android-${p.name}.png`, OUT)), screencap()); } catch (e) { console.warn(`  （${p.name} 截圖失敗：${e.message}）`); } // 用手機實際畫面（WebView 截圖在重新載入後可能卡住）
    }
    // 語音問阿幫（M14-01）：外掛回報能不能用、是不是在手機上辨識；能用時問阿幫的輸入列有麥克風鍵（不按，不跳權限框、不開麥克風）
    await page.evaluate(() => { globalThis.location.hash = '#/agent'; });
    const v = await page.evaluate(() => globalThis.Capacitor.nativePromise('AbangVoice', 'available', { lang: 'zh-TW' }).catch((e) => ({ error: e.message })));
    if (v.error) fail(`AbangVoice.available 失敗：${v.error}`);
    else {
      console.log(`✓ 語音辨識：${v.engine}，${v.onDevice ? '在手機上' : '不是在手機上'}，${v.lang}，麥克風權限 ${v.permission}${v.onDeviceLanguages ? `，手機上語言包 ${v.onDeviceLanguages.join('/')}` : ''}`);
      const mic = await page.waitForSelector('.chat-form .chat-mic:not([hidden])', { timeout: 5000 }).then(() => true, () => false);
      const on = await page.evaluate(() => globalThis.localStorage.getItem('abang.voice') !== 'off'); // 使用者在設定關掉了就不該有
      if (v.available && on && !mic) fail('語音能用，但問阿幫沒有麥克風鍵'); else if (mic) console.log('✓ 麥克風鍵');
    }
    // 健康與運動（ADR-0018）：只問狀態（不跳權限框、不讀步數、不印數字）
    const hs = await page.evaluate(() => globalThis.Capacitor.nativePromise('AbangHealth', 'status', {}).catch((e) => ({ error: e.message })));
    if (hs.error) fail(`AbangHealth.status 失敗：${hs.error}`);
    else console.log(`✓ 健康資料：${hs.available ? `Health Connect 可用，權限 ${hs.permission}` : `不能用（${hs.reason}）`}`);
    // 「問阿幫」浮動鍵拉出對話、Android 返回鍵收起（dialog.close）；沒拉出來就不按返回（--keep 時前面可能是別的 App）
    await page.evaluate(() => { globalThis.location.hash = '#/s/weather'; });
    await page.waitForSelector('#abang-fab');
    await page.$eval('#abang-fab', (b) => b.click()); // 直接點（手機螢幕變暗或沒在畫畫面時，等「穩定」會一直等不到）
    const opened = await page.waitForSelector('#abang-sheet[open] .chat-form', { timeout: 8000 }).then(() => true, () => false);
    if (!opened) fail('浮動鍵沒有拉出對話');
    else {
      console.log('✓ 浮動鍵拉出對話');
      await sleep(400);
      if (!/mWakefulness=Awake/.test(adb('shell', 'dumpsys', 'power'))) { console.warn('－ 手機螢幕關著：返回鍵這項略過（不喚醒、不解鎖手機；螢幕亮著時再跑一次）'); await page.evaluate(() => globalThis.document.getElementById('abang-sheet').close()); }
      else {
      adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
      await page.waitForFunction(() => !globalThis.document.getElementById('abang-sheet').open, null, { timeout: 5000 }).then(() => console.log('✓ 返回鍵收起對話'), () => fail('返回鍵沒有收起對話'));
      }
    }
    // 手機上的 AI 在背景猜下一句失敗（剛裝好模型還在載入、忙碌、逾時）會退回規則建議，不是畫面錯誤：列成警告並附原生端記錄的錯誤種類
    const BG_AI = /message: (suggest failed|judge failed|write failed|timeout|cancelled|unavailable|busy|background|battery-quota)\b/;
    const bg = errors.filter((e) => BG_AI.test(e));
    if (bg.length) {
      let code = '';
      try { code = (adb('logcat', '-d', '-s', 'AbangEdgeAI:*').match(/suggest (?:failed: \S+|timeout)/g) || []).pop() || ''; } catch { /* 讀不到 logcat 就只列次數 */ }
      console.warn(`－ 手機上的 AI 這次沒用上 ${bg.length} 次（背景被擋、忙碌或逾時；改用伺服器或規則）${code ? `：${code}` : ''}`);
    }
    const real = errors.filter((e) => !BG_AI.test(e) && !/favicon|net::ERR_|Failed to load resource|OS-PLUG-GLOC-/.test(e)); // 定位逾時或被拒（螢幕關著、室內）是環境，不是畫面錯誤；畫面上的說明另有測試
    if (real.length) fail(`畫面錯誤：\n  ${real.join('\n  ')}`); else console.log('✓ 沒有畫面錯誤');
  } finally {
    if (page && onboarded !== undefined) await page.evaluate((v) => { if (v == null) globalThis.localStorage.removeItem('abang.onboarded'); else globalThis.localStorage.setItem('abang.onboarded', v); }, onboarded).catch(() => {}); // 還原
    await browser?.close().catch(() => {});
    try { adb('forward', '--remove', `tcp:${PORT}`); } catch { /* 已移除 */ }
  }
  console.log(process.exitCode ? '\n有項目沒過（截圖在 test/screenshots/android-*.png）' : '\n全部通過（截圖在 test/screenshots/android-*.png）');
}

main().catch((e) => { console.error(`✗ ${e.message}`); process.exitCode = 1; });
