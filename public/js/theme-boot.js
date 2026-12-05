// 深色模式（ADR-0024）：畫面畫出來之前先決定深淺色，避免先閃一下白色。跟 public/js/theme.js 同一套規則（這支不能用 import）。
(function () {
  let pref = 'system';
  try { pref = localStorage.getItem('abang.theme') || 'system'; } catch (e) { /* 無痕模式 */ }
  let sys = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  try { const v = localStorage.getItem('abang.sysDark'); if (v === '1' || v === '0') sys = v === '1'; } catch (e) { /* 無痕模式 */ } // Android App：上次原生告訴我們的（theme.js）
  const dark = pref === 'dark' || (pref !== 'light' && sys);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}());
