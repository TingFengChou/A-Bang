// 無障礙（M6-04）：到站播報句、播報節流（第一次不念、相同不重念）、色彩對比 ≥ 4.5（WCAG AA）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { t } from '../public/ui/cards/i18n/zh-TW.js';
import busRoute from '../public/ui/cards/cards/bus-route.js';
import busStation from '../public/ui/cards/cards/bus-station.js';
import metro from '../public/ui/cards/cards/metro.js';
import { announcer } from '../public/js/pages/bus.js';

const stop = (seq, stopName, etaSec, statusText) => ({ seq, stopName, etaSec, status: 0, statusText });
const route = { routeName: '307', directions: [{ stops: [stop(1, '撫遠街', 90, '即將進站'), stop(2, '民權二段', 400, '7 分'), stop(3, '敦化市場', 60, '進站中')] }] };

test('卡片播報句：公車路線（點開的站優先、否則即將進站）、站牌、捷運', () => {
  assert.equal(busRoute.announce(route, { t, state: {} }), '307 即將進站：撫遠街、敦化市場');
  assert.equal(busRoute.announce(route, { t, state: { stop: 2 } }), '307「民權二段」：7 分');
  assert.equal(busRoute.announce({ routeName: '307', directions: [] }, { t, state: {} }), null);
  assert.equal(busStation.announce({ name: '臺北車站', arrivals: [{ routeName: '307', statusText: '3 分' }, { routeName: '藍15', statusText: '即將進站' }] }, { t }), '臺北車站：307 3 分；藍15 即將進站');
  assert.equal(busStation.announce({ arrivals: [] }, { t }), null);
  assert.equal(metro.announce({ trains: [{ line: '板南線', destination: '南港展覽館', etaMin: 3, status: 'minutes' }] }, { t }), '板南線 往 南港展覽館 3 分');
});

test('PWA 播報：第一次載入不念、文字沒變不重念、空字串不清掉', () => {
  const el = { textContent: '' };
  const say = announcer(el);
  say('307 即將進站：撫遠街');
  assert.equal(el.textContent, '');
  say('307 即將進站：撫遠街');
  assert.equal(el.textContent, '');
  say('307 即將進站：敦化市場');
  assert.equal(el.textContent, '307 即將進站：敦化市場');
  say('');
  assert.equal(el.textContent, '307 即將進站：敦化市場');
});

function contrast(a, b) {
  const full = (h) => (h.length === 4 ? `#${[...h.slice(1)].map((c) => c + c).join('')}` : h);
  const lum = (h0) => {
    const h = full(h0);
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test('色彩對比：淺色主題的文字色在底色上 ≥ 4.5（深色另一項測）', async () => {
  const css = await readFile(new URL('../public/css/app.css', import.meta.url), 'utf8');
  const blocks = [...css.matchAll(/(--bg:[^}]*)/g)].map((m) => Object.fromEntries([...m[1].matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\b/gi)].map((x) => [x[1], x[2]])));
  assert.equal(blocks.length, 2, '淺色、深色各一組變數（ADR-0024）');
  assert.match(css, /color-scheme: light;/);
  for (const v of blocks.slice(0, 1)) {
    for (const fg of ['text', 'muted', 'off']) {
      for (const bg of ['bg', 'card']) assert.ok(contrast(v[fg], v[bg]) >= 4.5, `${fg} on ${bg}: ${contrast(v[fg], v[bg]).toFixed(2)}`);
    }
    assert.ok(contrast(v.off, v['off-soft']) >= 4.5, `off on off-soft: ${contrast(v.off, v['off-soft']).toFixed(2)}`);
  }
  const cards = await readFile(new URL('../public/ui/cards/cards.css', import.meta.url), 'utf8');
  const cv = Object.fromEntries([...cards.matchAll(/--(ab-[a-z-]+):\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\b/gi)].map((x) => [x[1], x[2]]));
  for (const fg of ['ab-text', 'ab-muted', 'ab-off', 'ab-brand', 'ab-ok', 'ab-warn', 'ab-bad']) assert.ok(contrast(cv[fg], cv['ab-bg']) >= 4.5, `${fg}: ${contrast(cv[fg], cv['ab-bg']).toFixed(2)}`);
});

test('深色模式（ADR-0024）：跟著手機（iOS、Android 主題不強制淺色）；深色的文字顏色對比 ≥ 4.5（頁面底、卡片底）；品牌色底上用深色字', async () => {
  const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.doesNotMatch(await read('ios/App/App/Info.plist'), /<key>UIUserInterfaceStyle<\/key>\s*<string>Light<\/string>/, 'iOS 不強制淺色');
  const styles = await read('android/app/src/main/res/values/styles.xml');
  assert.match(styles, /AppTheme\.NoActionBar" parent="Theme\.AppCompat\.DayNight/, 'Android 主題跟著系統深色');
  assert.match(styles, /windowLightStatusBar">true/, '啟動畫面狀態列圖示深色');
  assert.equal(JSON.parse(await read('capacitor.config.json')).plugins?.SystemBars?.style, 'DEFAULT');
  const tok = (css, sel) => { const blk = css.slice(css.indexOf(sel)); const body = blk.slice(0, blk.indexOf('}')); return Object.fromEntries([...body.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\b/gi)].map((x) => [x[1], x[2]])); };
  const app = await read('public/css/app.css');
  const d = tok(app, ':root[data-theme="dark"]');
  for (const fg of ['text', 'muted', 'brand', 'ok', 'warn', 'bad', 'off', 'warn-text', 'teal-ink', 'ask-ink', 'ask-head']) for (const bg of ['bg', 'card']) assert.ok(contrast(d[fg], d[bg]) >= 4.5, `深色 ${fg} on ${bg}: ${contrast(d[fg], d[bg]).toFixed(2)}`);
  assert.ok(contrast(d['brand-ink'], d.brand) >= 4.5, '品牌色底上的字');
  assert.ok(contrast(d['ok-ink'], d.ok) >= 4.5, '綠色底上的字');
  assert.ok(contrast(d['warn-text'], d['warn-soft']) >= 4.5, '黃底上的字');
  const cards = await read('public/ui/cards/cards.css');
  const cd = tok(cards, '[data-theme="dark"] .ab-card');
  for (const fg of ['ab-text', 'ab-muted', 'ab-off', 'ab-brand', 'ab-ok', 'ab-warn', 'ab-bad', 'ab-warn-text']) assert.ok(contrast(cd[fg], cd['ab-bg']) >= 4.5, `深色卡片 ${fg}: ${contrast(cd[fg], cd['ab-bg']).toFixed(2)}`);
  assert.ok(contrast(cd['ab-brand-ink'], cd['ab-brand']) >= 4.5);
  assert.match(app, /^input, select, textarea \{ font-size: max\(16px, 1em\); \}/m, '輸入框至少 16px（iOS 不自動放大）');
});
