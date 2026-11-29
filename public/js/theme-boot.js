// 深色模式（ADR-0024）：畫面畫出來之前先決定深淺色，避免先閃一下白色。跟 public/js/theme.js 同一套規則（這支不能用 import）。
(function () {
  let pref = 'system';
  try { pref = localStorage.getItem('abang.theme') || 'system'; } catch (e) { /* 無痕模式 */ }
  const dark = pref === 'dark' || (pref !== 'light' && !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches));
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}());
