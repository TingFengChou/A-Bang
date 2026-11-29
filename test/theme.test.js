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
});
