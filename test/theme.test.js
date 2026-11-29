// 深色模式（ADR-0024，2026-11-29 Austin：iPhone 深色模式的 App 圖示很好看，整個 App 換成那個色系、跟著手機設定）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveTheme, THEME_PREFS, THEME_BG } from '../public/js/theme.js';

test('跟著手機（預設）、一律淺色、一律深色', () => {
  assert.deepEqual(THEME_PREFS, ['system', 'light', 'dark']);
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('亂寫', true), 'dark', '看不懂的偏好＝跟著手機');
});

test('畫面畫出來前就決定（不閃白）：index.html 在樣式表前載入 theme-boot.js；狀態列底色跟 --bg 一樣', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('/js/theme-boot.js') > 0 && html.indexOf('/js/theme-boot.js') < html.indexOf('/css/app.css'));
  assert.match(html, /<meta name="color-scheme" content="light dark">/);
  const css = await readFile(new URL('../public/css/app.css', import.meta.url), 'utf8');
  assert.match(css, new RegExp(`--bg: ${THEME_BG.light};`));
  assert.match(css, new RegExp(`:root\\[data-theme="dark"\\] \\{\\s*--bg: ${THEME_BG.dark};`));
  const boot = await readFile(new URL('../public/js/theme-boot.js', import.meta.url), 'utf8');
  assert.match(boot, /abang\.theme/, '跟 theme.js 同一個儲存鍵');
  assert.match(boot, /abang\.sysDark/, 'Android App：先用上次原生告訴我們的深淺色（WebView 不跟手機）');
});

test('Android 主畫面小工具：顏色在 values／values-night，深色版每種文字顏色對比 ≥ 4.5；版面與底圖沒有寫死的顏色', async () => {
  const read = (p) => readFile(new URL(`../android/app/src/main/res/${p}`, import.meta.url), 'utf8');
  const colors = (xml) => Object.fromEntries([...xml.matchAll(/<color name="(widget_[a-z_]+)">(#[0-9A-Fa-f]{6})<\/color>/g)].map((m) => [m[1], m[2]]));
  const day = colors(await read('values/widget_colors.xml'));
  const night = colors(await read('values-night/widget_colors.xml'));
  assert.deepEqual(Object.keys(night).sort(), Object.keys(day).sort(), '深色版每個顏色都有');
  const lum = (hex) => { const c = hex.match(/\w\w/g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const fg of ['widget_text', 'widget_brand', 'widget_warn', 'widget_muted']) for (const bg of ['widget_bg_top', 'widget_bg_bottom', 'widget_say', 'widget_chip']) {
    assert.ok(contrast(night[fg], night[bg]) >= 4.5, `深色 ${fg} on ${bg}: ${contrast(night[fg], night[bg]).toFixed(2)}`);
  }
  for (const f of ['layout/widget_today.xml', 'drawable/widget_today_bg.xml', 'drawable/widget_kind_bg.xml', 'drawable/widget_say_bg.xml']) assert.doesNotMatch(await read(f), /="#[0-9A-Fa-f]{6}"/, `${f} 沒有寫死的顏色`);
});
