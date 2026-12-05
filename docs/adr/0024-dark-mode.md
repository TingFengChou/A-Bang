# ADR-0024：深色模式——照 iPhone 深色模式的 App 圖示配色，跟著手機設定

- 狀態：**已採用**（2026-11-29，Austin）
- 取代：BRAND.md「深色模式：不跟系統深色模式，網頁與 App 一律淺色」（2026-11-20）；ADR-0009 第 5 點「不使用深色主題作為預設」改成「預設跟著手機」
- 不變：ADR-0009「不做深色指揮中心 HUD」（粒子地圖、扇形圖、儀表）；ADR-0023 首頁夜晚的天空

## 背景

2026-11-20 決定一律淺色，原因是當時系統深色模式只讓外框變深、卡片還是白底，混在一起不好看。

2026-11-29 Austin：「Abang 在 iPhone 上的黑色系列很好看，我想整個都變成這個色系。」確認後指的是 iPhone 深色模式下的 App 圖示（黑底、薄荷白的 Λ 與軌道、琥珀色核心），要的是整個 App 換成這個色系，什麼時候深色則「跟著手機設定」。

## 決策

1. **偏好三選一，存在手機**：跟著手機（預設）／一律淺色／一律深色（`public/js/theme.js`，`abang.theme`；設定頁「顯示 → 外觀」）。結果寫在 `<html data-theme="dark|light">`。
2. **畫面畫出來前就決定**：`index.html` 在樣式表前同步載入 `public/js/theme-boot.js`（不閃白）；手機切換深淺色時即時跟著換（`matchMedia` change）。
3. **配色取自深色圖示**（`public/brand/icon-fg.svg`：Λ 是 `#CCFBF1` 到白的漸層、軌道是 28% 的淡薄荷細線、核心琥珀 `#FBBF24`、底是黑的）：純黑底 `#000000`、卡片中性深灰 `#161618`、框線 `#2c2c30`；`--brand` 是 Λ 的淡薄荷 `#ccfbf1`（多半當文字、圖示、框線用），品牌色底上的字用 `--brand-ink`（深色字）；強調色是核心的琥珀 `#fbbf24`（`--warn`）。第一版用深青綠底，Austin：「現在顏色還是很綠」→ 改成中性黑灰、綠只留在「正常、有空位」的標示。所有文字顏色在頁面底與卡片底的對比 ≥ 4.5（`test/a11y.test.js` 檢查）。
4. **同一套色彩變數**：`app.css` 的 `:root[data-theme="dark"]`、卡片 `cards.css` 的 `[data-theme="dark"] .ab-card`；寫死的淺色改成變數（`--ab-surface`、`--ab-subtle`、`--warn-text`、`--teal-ink`、`--ask-*`…）。卡片放在 Claude 等 MCP Apps 宿主裡時沒有 `data-theme`，維持淺色。
5. **原生殼跟著系統**：iOS 拿掉 `UIUserInterfaceStyle = Light`（WKWebView 的 `prefers-color-scheme` 就會跟著手機）；Android 主題改 `Theme.AppCompat.DayNight`，但 2026-11-30 Pixel 實測 WebView 的 `prefers-color-scheme` 仍不跟手機深色模式（主題標 `isLightTheme=false` 也一樣），所以改由原生外掛 `AbangSystem.appearance` 讀手機的 `uiMode` 告訴網頁、手機切換時送 `appearance` 事件，結果記在 `abang.sysDark` 讓 `theme-boot.js` 下次開 App 第一個畫面就用；狀態列圖示在深色模式用淺色（`SystemBars`，`capacitor.config.json` 預設 `DEFAULT`）。煙霧測試 `smoke:android` 檢查外觀有沒有跟著手機。
6. **分批**：第一批是色彩變數、外觀設定、原生殼、各頁與卡片寫死的淺色。第二批：首頁在深色模式下天空一律是夜色（接近黑的深藍黑，`home.js` 依 `data-theme` 把 `data-sky` 換成 night）、建議卡與底部輸入列改中性深灰、光暈改淡薄荷；阿幫的腦袋大卡片改中性深灰；Android 啟動畫面深色時黑底（`values-night`）。第三批：iOS 啟動畫面深色版（`scripts/build-icons.js` 產生黑底、淡薄荷 Λ 與字的啟動圖，`Splash.imageset` 標 luminosity dark，系統深色時自動換）。第四批：Android 主畫面小工具「阿幫・今天」的顏色移到 `values`／`values-night` 的 `widget_colors.xml`（深色：中性黑灰底、淡薄荷字、琥珀提醒，對比 ≥ 4.5），跟著手機深淺色。

## 不採用

- 一律深色當預設：長輩在大太陽下看淺色比較清楚；手機開深色的人才會看到深色。
- 讓 Android WebView 自動反色（algorithmic darkening）：顏色不受控、卡片圖示會怪；用我們自己的配色。

## 影響

- 新增顏色時要用變數，不要寫死淺色；新卡片要在深色下截圖看過。
- 截圖：`test/screenshots/dark-settings.png`、`dark-agent.png`（e2e）。
