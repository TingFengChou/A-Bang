# 手機模型更新時的評測檢查清單（ADR-0025 HY-07）

手機上的模型會隨系統更新改變：Gemini Nano 依機型有不同代（例 `nano-v4-fast`），Google 文件明說同一份 prompt 在不同版本輸出可能不同；Apple 沒有查詢或固定模型版本的 API，只能看系統版本。所以每次評測都要記下「誰、哪個版本」，edge pack 才能用 `engines[].when` 給不同的模型不同的指示（格式見 `docs/EDGE_PACK.md` §1.1）。

## 什麼時候要跑

- 新的 iOS（含 beta）、新的 Android 版本裝到測試機。
- AICore 更新（Play 商店自動更新；`adb shell dumpsys package com.google.android.aicore | grep versionName`）或 `modelName` 變了（「阿幫的腦袋」→ 手機上的模型 → 模型名稱）。
- 發一版 edge pack 之前（ADR-0025 第 3 點第 4 步）。

## 每次評測都要記的欄位

`scripts/eval-edge.js` 會自動寫進 `docs/research/edge-eval-<engine>.json` 的 `model` 與 `edgePack`：

| 欄位 | 從哪裡來 | 例 |
|---|---|---|
| 引擎 | 外掛 `status().engine` | `gemini-nano`、`apple` |
| `modelName` | Android `getBaseModelName()`（iOS 沒有） | `nano-v4-fast` |
| AICore 版本 | Android `aicoreVersion` | `26.11.12.4.release.prod_aicore_20261112.00_RC04` |
| 系統版本 | `osVersion` | Android `17`、iOS `26.1` |
| 機型 | `device` | `Google Pixel 11 Pro XL` |
| edge pack 版本與指示項目 | `judgeSelection()` | `2026.12.07-0`／`nano-default` |

報告（`edge-eval.md` 或新的 `edge-eval-YYYY-MM-DD.md`）的表頭一定寫上這幾項；沒有實機時（iOS 模擬器）標「模擬器，暫定」。

## 步驟

1. **確認模型資訊**：App 開「阿幫的腦袋」，看「手機上的模型」與「判斷指示」兩列（引擎、模型名稱、AICore、系統版本、edge pack 版本與項目）。
2. **跑評測**（Pixel，USB）：
   ```bash
   adb forward tcp:9334 localabstract:webview_devtools_remote_$(adb shell pidof tw.abang.app)
   node scripts/eval-edge.js 9334
   node scripts/eval-edge-combo.js gemini-nano
   ```
   iOS 模擬器：`npm run smoke:ios` 的 Web Inspector 通道（`scripts/webinspector.js`）；延遲以 iPhone 15 Pro 以上實機定案。
3. **跟目前發布版比**：整體意圖正確率不低於 −1 個百分點；**沒有命中規則關鍵字的子集**也不低於 −1 個百分點；安全與防詐子集 0 退步；實機 p95 ≤ 1.5 秒（ADR-0025 §2 的門檻）。
4. **變差時**：先只為那個模型寫一份指示（同一個引擎前面加一項 `when`），其他模型照舊：
   ```jsonc
   { "engine": "gemini-nano", "id": "nano-v5", "instructions": "…", "when": { "modelName": "nano-v5*" } },
   { "engine": "gemini-nano", "id": "nano", "instructions": "…" }        // 預設放最後
   { "engine": "apple", "id": "ios27", "instructions": "…", "when": { "os": ">=27" } },
   ```
   重跑評測確認新項目被選到（「阿幫的腦袋」的「判斷指示」顯示項目 id；評測 JSON 的 `edgePack.id`），再照 `docs/EDGE_PACK.md` §4.2 發布（先小比例 `--rollout 10`）。
5. **系統模型版本變了**：L2 自動發布（HY-16）一律暫停，直到新版本的基準線建立（ADR-0025 風險表）。

## 已知的模型資訊（實測）

| 日期 | 裝置 | 引擎 | modelName | AICore | 系統 | 選到的指示 |
|---|---|---|---|---|---|---|
| 2026-12-07 | Pixel 11 Pro XL（實機） | gemini-nano | `nano-v4-full` | 26.11.12.4.release.prod_aicore_20261112.00_RC04 | Android 17 | 內建 `2026.12.07-0`／`nano-default` |
| 2026-12-07 | iPhone 18 Pro（模擬器，暫定） | apple | （iOS 不回報） | — | iOS 27.0 | 內建 `2026.12.07-0`／`apple-default` |

HY-07 確認方式（2026-12-07）：在 App 的 WebView 裡（Android 用 WebView 除錯通道、iOS 用 `scripts/webinspector.js`）查 `status()` 與 `judgeSelection()`，再拿一份測試用 pack（只在記憶體，不經下載）跑 `selectEngine`：
- Pixel：`when: { modelName: 'nano-v4*' }` 的項目被選到；把 `modelName` 拿掉時改選 `when: { aicore: '>=26' }` 的項目（AICore 版本只看前面的數字 26.11.12.4）；三題實際判斷（行程、公車路線、天氣）都對，約 1.0～1.3 秒。
- iOS 模擬器：`when: { os: '>=27 <28' }` 的項目被選到，寫 `modelName` 條件的項目跳過（iOS 沒有這個欄位）；模擬器上模型一次判斷約 6 秒（超過 1.8 秒逾時，手機上照常改由伺服器判斷），延遲以 iPhone 實機為準。
