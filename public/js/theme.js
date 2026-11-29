// 深色模式（ADR-0024，2026-11-29 Austin：喜歡 iPhone 深色模式的 App 圖示，整個 App 換成那個色系、跟著手機設定）。
// 偏好：system（跟著手機，預設）／light（一律淺色）／dark（一律深色）；只存在這支手機。
// 結果寫在 <html data-theme="dark|light">，CSS 用它切色彩變數；手機切換深淺色時即時跟著換。
export const THEME_KEY = 'abang.theme';
export const THEME_PREFS = ['system', 'light', 'dark'];
export const THEME_LABEL = { system: '跟著手機', light: '一律淺色', dark: '一律深色' };
/** 頁面背景色（網頁版的 theme-color、原生的狀態列底色）：要跟 app.css 的 --bg 一樣 */
export const THEME_BG = { light: '#f4f6f5', dark: '#000000' };

/** 偏好＋手機現在是不是深色 → 這次用哪個 */
export const resolveTheme = (pref, systemDark) => (pref === 'dark' || (pref !== 'light' && !!systemDark) ? 'dark' : 'light');

export function themePref() {
  try { const v = localStorage.getItem(THEME_KEY); return THEME_PREFS.includes(v) ? v : 'system'; } catch { return 'system'; }
}
const media = () => globalThis.matchMedia?.('(prefers-color-scheme: dark)');
/** Android App：WebView 的 prefers-color-scheme 不跟手機深色模式（2026-11-30 Pixel 實測），改由 AbangSystem.appearance 告訴我們；
 *  記在 abang.sysDark，下次開 App 時 theme-boot.js 畫第一個畫面就用（不閃白） */
export const SYS_DARK_KEY = 'abang.sysDark';
let nativeDark = null;
const systemDark = () => (nativeDark ?? media()?.matches);
export const currentTheme = () => resolveTheme(themePref(), systemDark());
const androidApp = () => { const c = globalThis.Capacitor; try { return !!(c?.isNativePlatform?.() && c.getPlatform?.() === 'android' && typeof c.nativePromise === 'function'); } catch { return false; } };
function setNativeDark(dark) {
  nativeDark = !!dark;
  try { localStorage.setItem(SYS_DARK_KEY, nativeDark ? '1' : '0'); } catch { /* 無痕 */ }
  applyTheme();
}
async function askNative() {
  try { const r = await globalThis.Capacitor.nativePromise('AbangSystem', 'appearance', {}); if (typeof r?.dark === 'boolean') setNativeDark(r.dark); } catch { /* 舊版 App 沒有這個方法：照 WebView */ }
}

/** 套用到 <html>；有變就送 abang:theme（外殼更新狀態列與 theme-color） */
export function applyTheme() {
  const t = currentTheme();
  const root = globalThis.document?.documentElement;
  if (root && root.dataset.theme !== t) {
    root.dataset.theme = t;
    globalThis.dispatchEvent?.(new CustomEvent('abang:theme', { detail: { theme: t } }));
  }
  return t;
}
export function setThemePref(pref) {
  try { if (pref === 'system') localStorage.removeItem(THEME_KEY); else if (THEME_PREFS.includes(pref)) localStorage.setItem(THEME_KEY, pref); } catch { /* 無痕模式：這次照樣換 */ }
  return applyTheme();
}
/** 手機切換深淺色時跟著換（只綁一次） */
let watching = false;
export function watchTheme() {
  if (watching) return;
  watching = true;
  const m = media();
  m?.addEventListener?.('change', () => applyTheme());
  if (androidApp()) {
    try { const v = localStorage.getItem(SYS_DARK_KEY); if (v === '1' || v === '0') nativeDark = v === '1'; } catch { /* 無痕 */ }
    askNative();
    try { globalThis.Capacitor.addListener?.('AbangSystem', 'appearance', (e) => setNativeDark(e?.dark)); } catch { /* 舊版 */ }
    globalThis.document?.addEventListener?.('visibilitychange', () => { if (globalThis.document.visibilityState === 'visible') askNative(); }); // 回到 App 時再問一次（保險）
  }
  applyTheme();
}
