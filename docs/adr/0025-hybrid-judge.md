# ADR-0025：Hybrid 判斷——手機處理高頻問題，判斷不出的經同意交給伺服器大模型；判斷指示由 registry 產生、離線迭代、以有簽章的資料檔發布

狀態：已採用（2026-12-07，產品負責人 Austin：照建議採用；要求快速推進，M17 解凍、不受 V 驗證期限制）。部分取代 ADR-0017「edge 模式聽不懂一律不退回伺服器模型」（`docs/AGENT.md` §3.5 最後一點）與 ADR-0014 第 1 點「指示詞寫在 `public/js/edge-judge.js`」。

## 背景

### 現在「問阿幫」怎麼走（edge 模式）

1. **手機判斷**：App 送出前呼叫外掛 `AbangEdgeAI.judge`（iOS Foundation Models 用 `@Generable`、Android Gemini Nano 經 ML Kit GenAI Prompt API 回 JSON），依 `EDGE_JUDGE_INSTRUCTIONS` 回 `{ intent, states, ask?, topic? }`，整理成 `deviceJudge`（ADR-0014、ADR-0020）。
2. **伺服器決定查什麼**：zod 只收列舉值（`core/agent/run.js`）；`createJudge`（`core/agent/judge.js`）把手機結果跟嵌入分類器 A、規則 `parseIntent`（`core/agent/demo-intent.js`）合併，**規則有最後決定權**（`KEYWORD_INTENTS`、`strong`、`followUp`、`meta`）；由程式規則（`core/agent/demo-steps.js`）決定查哪些工具；行程在 `plan_trip` 裡由 `decide.js` 計分（ADR-0010）。edge 模式下伺服器不呼叫語言模型。
3. **手機寫回答**：手機把程式版總結改寫成一兩句，`checkRewrite`（`core/edge-write.js`）比對數字、時間與名稱，不過就用程式版（ADR-0017）。

產品負責人看過對外簡報後的要求（2026-12-07）：**手機模型的限制要照實呈現**，並開始規劃 hybrid 架構——手機處理高頻問題，超出的交給大模型；大模型也離線幫忙產生並更新手機用的指示與例句，讓 prompt 能持續迭代；決策層維持程式計分、人工審核。

### 問題（已對照程式確認）

| # | 問題 | 證據 |
|---|---|---|
| P1 | **手機模型上下文小，指示快放不下** | `EDGE_JUDGE_INSTRUCTIONS` 已 2,066 字（判斷 1,453 字＋出題規則），32 種意圖、9 種狀態；Apple 文件寫每個 session 4,096 tokens，指示、schema、輸入與輸出全部算在內，超過丟 `contextSizeExceeded`（iOS 26.x 的 `contextSize` 是 back-deploy 的固定值；WWDC26 範例在 iOS 27 印出 8,192，文件未改，要在執行時讀）；ML Kit Prompt API 輸入加輸出一般約 4,000 tokens（以 `getTokenLimit()` 為準）。指示、情境（最多 400 字）、前文、使用者這一句、`@Generable` schema 與輸出（Android 上限 160 token）共用這個額度。中文約一字一 token，工具包從 8 個再加，指示會先擠掉前文與情境。伺服器版 `judge-prompt.txt` 已 6,624 bytes，手機只能用精簡版。 |
| P2 | **混淆例子手寫，加一個功能要改很多處** | 混淆句（「307 到哪了」是 bus_route 不是 trip）寫死在指示裡；規則 `demo-intent.js` 1,707 行。加一個意圖要動：`JUDGE_INTENTS`、`EDGE_INTENTS`＋`EDGE_INSTRUCTIONS`、iOS `edgeIntents`（`.anyOf` 編譯期常數）、`judge-prompt.txt`、`judge-train.json`＋重算分類器、規則、`demo-steps.js` 工具順序、`INTENT_TOOLS`、`INTENT_SLOTS`、`KEYWORD_INTENTS`——至少「指示、規則、工具順序」三類、約十個地方。 |
| P3 | **超出清單只會反問，不會轉給大模型** | edge 模式規則聽不懂時回 `unknownAsk`（四個固定選項：怎麼去台北101、附近公車站、現在天氣、發票對獎），產品負責人 2026-11-21 決定「edge 模式一律不退回伺服器模型」。換個說法的範圍內問題（新口語、台語、長句）也會落到這裡。 |
| P4 | **prompt 打包在 App 裡、沒有版本與評測閉環** | 指示在 `public/js/edge-judge.js`、分類器參數在 `core/data/judge-classifier.json`，都隨 App 打包，改一個字要重新上架；手機模型不能在 CI 跑（只有 `scripts/eval-edge.js` 實機評測，最近一次是 2026-11-20 Gemini Nano 172 題：意圖 90.1%、全對 85.5%、p50 268 ms）；沒有版本號、沒有回滾；不收集「聽不懂的主題」（`topic` 只顯示在畫面上，不回傳）。 |
| P5 | **手機模型會被系統換掉** | Gemini Nano 由 AICore 更新、Apple 的模型隨 iOS 更新；同一份 prompt 的表現會變（2026-11-25 iOS 的安全護欄就讓整份指示失敗，只好另做 `EDGE_JUDGE_INSTRUCTIONS_APPLE`）。目前沒有依模型版本換指示的機制。 |

## 決策

### 1. 分流：高頻、明確的留在手機；判斷不出的，經使用者同意交給伺服器大模型

**三層**（由便宜到貴，前一層處理得了就不往下；用 T0～T2 稱呼，避免跟工具風險分級 L1～L3、第 7 點的自動化等級 L0～L3 混淆）：

| 層 | 誰判斷、誰回答 | 用在 |
|---|---|---|
| T0 程式 | 規則與固定回覆 | 安全情境（S19 求助電話）、打招呼／道謝／問能做什麼、關鍵字明確的生活查詢（`KEYWORD_INTENTS`）、接著改條件（`followUp`） |
| T1 手機 | 手機判斷＋伺服器規則查資料＋手機改寫（現行 edge 模式） | 意圖清單內、手機與規則一致或規則保底得了的問題（預期是大多數） |
| T2 伺服器大模型 | `runModel`（ADR-0012；Claude 或本站設定的地端模型）在候選工具白名單內挑工具、轉述結果 | **判斷不出、而且看起來在阿幫的範圍內**，使用者同意 |

**「判斷不出」由伺服器的程式算，不採用手機模型自報的信心**（小模型的自評不可靠，ML Kit 也不回報機率）。新增純函式 `core/agent/escalate.js` `escalation({ judge, rules, embedTop, pendingSlotFailed, offeredThisTurn, budgetLeft })`，回 `{ offer: boolean, reason }`。所有輸入都明列（不靠隱含狀態）：`pendingSlotFailed` 由伺服器依請求的 `pendingAsk` 與這一輪 `resolvePending` 的結果判定；`offeredThisTurn` 由請求帶的對話紀錄判定。**判斷順序固定：先看「不提議」，再看「聽不懂」與「像是範圍內」，兩者都符合才提議。**

1. **不提議**（優先，任一就不提議）：安全情境（T0 直接給求助電話）、防詐（交給防詐 agent 的完整判斷）、行動類工具（訂票、叫車、官方入口：照 ADR-0011 先確認）、`topic` 明確在範圍外（例：「幫我訂台北車站附近的餐廳」——就算抽得到地名也不提議，照實說沒有這項服務）、這段對話這一輪已經提議過、伺服器沒有設定模型（示範模式）、這個 IP 今天的升級額度或全站預算用完。
2. **聽不懂**（任一）：
   - `U1` 最後意圖是 `unknown`，而且不是道謝、道歉、重來、只回「好」、問能做什麼（`meta`）；
   - `U2` 規則不是 `strong`，而且（手機、A、規則三方沒有任何兩方一致，或手機與 A 都說 `unknown`、規則卻是靠非關鍵字的寬鬆比對硬選出來的）；
   - `U3` 意圖已知但必要欄位（`INTENT_SLOTS`）抽不出，問過一次（ADR-0016 的 `ask`）使用者的回答仍接不回（`pendingSlotFailed`）；
   - `U4` 一句話裡有兩件以上規則接不起來的事，或規則只抽得出一部分（去掉意圖欄位後剩下的字超過門檻，沿用 `leftoverUnits` 的算法）。
3. **像是範圍內**（任一）：規則抽得出地名、路線號碼、站名、股票代號等槽位；A 的前兩名之一信心 ≥ 0.5；手機給的意圖不是 `unknown` 且 A 的前兩名包含它。（只是「三方不一致」不算範圍內的證據，避免 A 信心很低時也提議。）

**同意怎麼取得**：

- **每次問我（預設）**：伺服器這一輪照現行規則回答，另外送 `ask` 事件（ADR-0016，新動作 `escalate`）：「這題阿幫在手機上聽不太懂。要交給〔Claude／本站設定的模型〕再看一次嗎？這句話和這段對話最近幾則文字會送過去處理。」選項「交給伺服器 AI」「只送這一句」「不用了」。文字依 `status.mode` 照實寫送到哪裡（同 AGENT.md §7）。按了之後手機重送同一句，請求帶 `escalate: { consent: true, mode: 'ask', reason, scope: 'thread'|'sentence' }`；`reason` 是伺服器上一輪給的理由碼，伺服器用同一組輸入再算一次，對不上就不升級。
- **設定頁「聽不懂時」三選一**（只存在手機）：每次問我／不用問，直接交給伺服器 AI／不要交給伺服器。選「直接交給」時，第一輪請求就帶 `escalate: { consent: true, mode: 'auto', scope }`（不帶 `reason`）；伺服器照樣先跑 `escalation()`，符合才呼叫模型，不符合就照 T1 回答——同意只是「允許」，不是「一定送」。選「不要交給」時不帶欄位、也不顯示 `ask`。
- **沒有 `escalate.consent: true`，伺服器一律不呼叫模型**（zod `.strict()`；測試要守住模型呼叫次數為 0）。
- 送出的範圍：`scope: 'thread'` 是這一句與最近的對話文字（與現行模型模式相同：最多 10 則、每則 500 字）；`scope: 'sentence'` 只有這一句。手機上組的情境（`judgeContext`）、座標、常用地點座標、健康資料都不送；需要位置時照現行 `device_location` 流程再問一次。
- 這對應 App Store 審查指南 5.1.2(i)：把個人資料分享給第三方 AI 前要明確告知並取得同意。同意文案與隱私權政策上線前請法務確認。
- **回答下方一次只放一個提問**（ADR-0016「一輪最多一個問題」）：提議升級時不放 `unknownAsk` 的四個選項；不提議的範圍外問題照現行放 `unknownAsk`；第 4 點「幫阿幫補功能」的首次詢問只在沒有其他提問的那一輪出現。

**T2 的界線**：T2 就是現行的模型模式（ADR-0012、`runModel`），不是新的權限——大模型可以在**候選工具白名單**（`INTENT_TOOLS` 依 A 前三名與規則抽到的槽位，只含查資料的 L1 工具）內挑工具、組參數；不給行動類 L2 工具；行程一律呼叫 `plan_trip`，排序由 `decide.js` 計分；回答經 `core/output-guards.js`。ADR-0014「手機不能指定工具」的界線不變：同意升級的是伺服器自己的模型，手機送來的仍只有列舉值。

**成本與延遲上限**（上線前用 HY-10 實測調整，數字以實測為準）：

- 模型：profile 的模型（`life.json` 目前 `claude-haiku-5-5`），`effort: low`、system 與 tools 設 `cache_control`（現行 `claude.js`）。
- 工具只給候選子集，不給全部 43 個；工具迴圈 3 輪（現行 5 輪）；一題輸出上限沿用 `max_tokens` 2048。
- 每 IP 每日升級上限（新環境變數 `AGENT_ESCALATE_RPD`，預設 20）＋全站 `AGENT_DAILY_BUDGET` 共用；超過就不提議（照現行 `unknownAsk`）。
- 延遲：升級那一輪 20 秒沒完成就中止，改回規則版回答並照實說；目標 p50 ≤ 6 秒（地端模型實測 6～17 秒，地端模式的同意文案先說「可能要十幾秒」）。
- 計量：`usage` 多 `escalations`、log 記理由碼、tokens、耗時（不記句子），可算每千次升級的成本。

**手機不支援時怎麼走**：網頁版、不支援的手機、手機 AI 關掉 → 不帶 `clientCaps.edgeWrite`，維持現行行為（伺服器有模型就用模型模式、沒有就規則；`status.mode` 照實說）。hybrid 的同意只保護 ADR-0017 的承諾「手機支援時問題不送模型伺服器」；不支援手機的路徑要不要也改成先問，列為待決事項（見最後）。

### 2. 判斷指示由 registry 自動產生；兩段式判斷先評估再定

**意圖 registry**（`core/intents/`，`defineIntent()`，比照 ADR-0002 的 `defineTool`）。工具與意圖不是一對一（`help`、`chat`、`emergency`、`calendar` 沒有工具；`trip` 用到十幾個工具），所以意圖另外定義、引用工具名稱：

```js
defineIntent({
  id: 'bus_route', pack: 'transit',
  label: { zh: '公車到站', en: 'Bus arrival' },
  describe: { zh: '某條公車路線到哪、多久到、末班', en: '...' },   // 一行，進手機指示
  examples: ['307 到哪了', '藍15 還要多久', ...],                    // 進 judge-train.json 與指示的例句
  confusers: [{ text: '從板橋到台北車站', intent: 'trip' }],           // 混淆對，取代寫死在指示裡的句子
  slots: { route: 'required', stop: 'optional:location' },          // 取代 INTENT_SLOTS
  tools: ['bus_route_eta', 'bus_search_routes', 'bus_station_eta'], // 取代 INTENT_TOOLS（必須在 tool registry）
  keyword: true,                                                     // 取代 KEYWORD_INTENTS
  platforms: { apple: { describe: false } },                        // 例：Apple 安全護欄擋的描述（取代 EDGE_JUDGE_INSTRUCTIONS_APPLE 的字串替換）
  rules: 'parseIntent',                                              // 規則保底的入口（規則本身仍手寫）
});
```

- **由它產生**：`JUDGE_INTENTS`、`EDGE_INTENTS`、手機指示（每個平台一份）、`judge-prompt.txt`、`judge-train.json` 的例句部分（再由 `build:edge-classifier` 算參數）、`INTENT_TOOLS`、`INTENT_SLOTS`、`KEYWORD_INTENTS`。
- **不產生**：規則（`demo-intent.js` 的抽參數與保底判斷）與步驟（`demo-steps.js`）仍手寫——它們是程式邏輯，要逐條有測試；registry 只要求每個意圖指名它的規則入口，測試檢查每個意圖都有規則或明寫「只靠模型」。
- **測試守住**：每個工具（不論風險分級）至少屬於一個意圖或標 `internal`；每個意圖的例句用規則跑一次，規則標的意圖要一致或列入已知差異；產生的指示超過**預算**（每個平台的字數與實測 token 上限，HY-01 量）就 CI 失敗。
- **預算用平台的 token API 量**：iOS `SystemLanguageModel.tokenCount(for:)`（iOS 26.4 起）與執行時的 `contextSize`；Android `countTokens()`（structured output 的 schema 也算）與 `getTokenLimit()`。產生器在 CI 只能用字數估，HY-01 在實機量出「字數 → token」的換算再定預算。
- **iOS 意圖清單不再寫死**：`@Generable` 的 `.anyOf(edgeIntents)` 是編譯期常數，改用 `DynamicGenerationSchema`（iOS 26.0 起正式版，`init(name:description:anyOf:)` 在執行時組出列舉，再轉成 `GenerationSchema`），清單由資料檔提供（HY-04 已做，`docs/EDGE_PACK.md` §2 第 7 點）。Android 現在是指示裡要求回 JSON、JS 端只收列舉值（`normalizeJudge`），本來就不綁編譯期清單；ML Kit 的 structured output 是 Alpha、只有編譯期 KSP 定義，不改用。

**兩段式判斷（先評估，HY-05 決定）**：

| 做法 | 怎麼做 | 好處 | 代價 |
|---|---|---|---|
| A 現況 | 一次呼叫、全部意圖 | 一次延遲（p50 約 270 ms） | 指示隨意圖線性變長（P1） |
| B 兩次模型 | 先選工具包（8 包＋保底類約 12 個選項），再用該包的意圖與例句判斷 | 每次指示都短 | 延遲約兩倍、錯誤會累積（第一段錯就全錯）、Android 配額用兩倍 |
| C 先篩候選、一次模型 | 規則關鍵字、前文的包、手機上的 A（有下載時）選出前 2～3 包，再呼叫一次模型、只放這幾包的意圖＋保底類 | 一次延遲、指示長度看候選數不看總數 | 篩錯就看不到對的意圖 → 篩不出或信心低時退回「只判斷工具包」，由伺服器規則在包內定意圖 |

**傾向 C**，但以實驗定案：224 題（`scripts/eval/decision-set.json`）＋情境集，在 Pixel（Gemini Nano）與 iOS（先用模擬器驗功能與動態 schema，延遲以 iPhone 實機定案）各跑一次。**採用條件**：整體意圖正確率不低於現況 −1 個百分點；**「沒有命中規則關鍵字」的子集**（新口語、台語、長句——最需要模型的那一群）單獨計算，也不低於現況 −1 個百分點；安全與防詐子集 **0 退步**；實機 p95 ≤ 1.5 秒（在 `EDGE_TIMEOUT_MS` 1.8 秒內）；模擬工具包加倍到 16 個時指示仍在預算內。C 篩不出候選時退回「只判斷工具包」，那一類題目的結果要在報告單獨列出，確認不是把原本手機答得出的題推到 T2。

### 3. 離線迭代：大模型產生 → 回歸＋實機評測 → 有版本、有簽章、可回滾的資料檔

**流程**（第一步採 L1：每一步都有人看，不自動上線；L2 的自動發布見第 7 點）：

1. **提案**（開發機或 CI 手動觸發，`scripts/edge-pack-propose.js`）：大模型（Claude）讀意圖 registry、最近一版的實機評測失敗題、第 4 點彙整的聽不懂主題，提出：新例句（口語、台語、錯字、英文）、新混淆對、指示措辭修改。輸出成 registry 的 diff，開 PR。
2. **人審**：PR 逐條看例句（不能有真實個資、不能把範圍外的事標成範圍內）。
3. **回歸**（CI，必過）：`npm test`（情境集 260 個、規則路徑）、`scripts/eval-decision.js` 224 題（A＋規則）、產生器的同步與預算檢查、形狀檢查（`edge-ask` 規則、L2 護欄）。
4. **實機評測**（手動，CI 跑不了手機模型）：`scripts/eval-edge.js` 支援指定資料檔版本，Pixel 與 iPhone（沒有實機先用模擬器）各跑一次，報告存 `docs/research/`，跟目前發布版比較；門檻同第 2 點。
5. **發布**：產生 `edge-pack`（資料檔），簽章後放到伺服器；App 下載。

**資料檔（edge pack）**：

```jsonc
{
  "schema": 1, "version": "2026.12.20-1", "minApp": "1.4.0",
  "engines": {
    "gemini-nano": { "instructions": "…", "when": { "modelName": "*" } },
    "apple":       { "instructions": "…", "when": { "os": ">=26" } }
  },
  "intents": [{ "id": "trip", "pack": "transit" }, …],   // iOS 動態 schema 用
  "classifier": { … },                                    // 手機上的小模型（E3）參數
  "eval": { "gemini-nano": { "intentAcc": 0.91, "report": "sha256-…" }, … },
  "rollout": 10                                           // 百分比
}
```

- **只放資料，不放程式碼**：文字指示、列舉清單、分類器數字。App 的功能、畫面、工具都不因資料檔而增加；意圖清單只能是這個 App 版本認得的（`minApp`），新功能仍要新版 App。商店規範（2026-12-07 查證）：
  - App Store 審查指南 2.5.2 禁止下載、安裝或執行「會新增或改變功能的程式碼」，條文只談程式碼、沒有談資料；但若下載的指示讓 App 出現新功能，仍可能被認定改變功能 → 資料檔只用來改善既有意圖的判斷品質，不開新功能。
  - Google Play「裝置與網路濫用」政策禁止從 Play 以外下載可執行程式碼（dex、JAR、.so）；JSON 資料檔不是可執行程式碼。
  - 送審說明（App Review notes、Play 的審查備註）寫明：下載的是判斷用的文字指示與分類器參數，有簽章、不含程式碼。
- **簽章與版本**：ECDSA P-256（Node 內建 `crypto` 簽、App 用 WebCrypto `crypto.subtle.verify` 驗；Capacitor 的 `capacitor://`、`https://localhost` 是安全來源），公鑰打包在 App，**私鑰不在 repo、不在伺服器**（只在發布者的機器或金鑰保管服務）。**資料檔與 manifest 都簽章**：manifest 的內容（目前版本、各版雜湊、`rollout`、撤銷清單、`issuedAt`、`expiresAt`）整份簽，過期的 manifest 不用（防止重放舊的 manifest 拿掉撤銷清單）。不加新依賴。
- **下載與保留**：`GET /api/v1/edge-pack/manifest` → `/edge-pack/<version>.json`。App 啟動時最多一天檢查一次、在背景下載（預估 < 200 KB，不限 Wi-Fi）；簽章或雜湊不對、`minApp` 不符、被撤銷 → 不用。手機保留**目前版、上一版、App 內建版**三份。**不接受比目前版舊的版本**（防降級），除非簽過的 manifest 明確把它指定為回滾目標；**撤銷清單優先於本機保留的版本**：上一版也被撤銷就用內建版，內建版也被撤銷就停用手機判斷、改走伺服器判斷（等於現在不支援手機的路徑）。
- **分批與回滾**：手機第一次啟動時在本機產生一個亂數種子（**不送伺服器**），每一版的桶號是 `hash(種子:版本) % 100`，`rollout` 大於桶號才用新版——每一版先拿到的是不同的一群人，不會固定同一批人當第一批。回滾＝簽過的 manifest 指回上一版，或把版本列入撤銷清單。手機本機另有保險：新版前 20 次判斷裡解析失敗或逾時**達 4 次以上（≥ 20%），而且高於上一版同期失敗率的 3 倍**（上一版是 0 時只看絕對門檻）就自己退回上一版；退回只記本機，另外以第 7 點的計數型指標（不含內容）回報「本機退回」次數，讓發布者看得到某一版被大量退回。
- **依模型版本選指示**（P5）：`engines[].when` 依外掛 `status()` 回報得到的欄位（Android `modelName`、AICore 版本；iOS 系統版本）選指示；新的 iOS beta、Gemini Nano 更新時跑一次實機評測，必要時發一版只改那個引擎的指示。

### 4. 經使用者同意，只收集不含個資的「聽不懂的主題」

- 設定頁「幫阿幫補功能」開關，**預設關閉**；第一次遇到聽不懂時在回答下方問一次（不擋回答）。
- 只送：`topic`（`core/topic.js` `cleanTopic` 整理後的 2～10 字，已擋網址、email、4 位以上數字、長句）、類別（`out-of-scope`／`escalated`／`declined`）、App 版本、edge pack 版本、引擎、台灣日期（到日）。**不送原句、前文、位置、裝置識別碼**。
- 伺服器 `POST /api/v1/topics`（zod 白名單）：**不記 IP**——這條路由不寫進含 IP 的存取 log，限流的鍵用每天換鹽的雜湊；每週彙整次數，出現 5 次以上的主題才進報表，報表只到「週、意圖類別、引擎」，不列 App 版本與 edge pack 版本的組合（分批初期人數少，組合可能認得出人）；原始紀錄保存 90 天。
- 用途只有兩個：產品負責人決定要不要補功能；第 3 點提案時當作新例句與混淆對的來源。不拿來訓練或調整決策層。
- 隱私權政策與設定頁說明要同步更新（上架前法務確認）。

### 5. 不變的界線

- **方案只由 `decide.js` 程式計分**（ADR-0010）；升級到大模型那一輪一樣：模型只選工具、轉述，排序與分數照工具結果，`plan_trip` 不變。
- **數字來自工具資料、由護欄檢查**：手機改寫走 `checkRewrite`；大模型回答走 `core/output-guards.js` 的 L2 輸出護欄；卡片與決策圖顯示程式算的數字。
- **行動需確認**（ADR-0011、ADR-0021）：大模型只產生官方連結，L2 工具產生前要確認；裝置動作由系統畫面做最後一步。
- **決策層不自動學習**：權重、門檻、狀態對照的變更一律由人提出、改測試、審過才上線。離線大模型只產生**判斷層**的指示與例句，不碰 `decide.js`。
- **規則有最後決定權**：手機與大模型的判斷仍是提示（ADR-0014 第 2 點），zod 只收列舉值，不能指定工具名稱。edge pack 只改「怎麼問手機模型」，不改伺服器的合併規則。
- **照實呈現**：手機模型做不到的地方（上下文小、聽不懂就問、會隨系統更新）寫在「阿幫的腦袋」與對外簡報；升級那一輪畫面寫明「這題交給伺服器的 AI（Claude）」。

### 6. 更遠的選項（只評估、不採用）

2026-12-07 依官方文件查證（網址見文末）：

| 選項 | 現況 | 為什麼現在不採用 | 什麼時候再看 |
|---|---|---|---|
| Apple Foundation Models `Tool`（手機上的模型自己呼叫 App 的功能） | iOS 26.0 起正式版；工具定義算進 4,096 tokens，官方建議一次 3～5 個工具、描述要短；iOS 27 另有內建 OCR、條碼、Spotlight 工具與 Dynamic Profiles（同一個 session 換指示、工具） | 阿幫的工具在伺服器（金鑰、快取、計分），手機上的 `Tool` 只能包成「呼叫伺服器」，等於把判斷層的列舉換成模型自由產生參數，信任邊界變大（ADR-0014 不讓手機指定工具）；而且 3～5 個工具的上限比 43 個工具差太多 | 兩段式判斷定案後，評估「工具包選好後，用 `Tool` 抽參數（地名、路線）」能不能取代部分規則（M16-02b 已列實驗） |
| Apple Foundation Models adapter（LoRA） | 部署要 Account Holder 申請 entitlement；每個約 160 MB，要用 Background Assets 下載；每個系統模型版本都要重訓；**adapter toolkit 26.0.0 是最後一版，不相容 iOS 27 以後** | iOS 27 沒有可用的路線；就算有，每次 iOS 更新都要重訓、160 MB 下載，與「資料檔 < 200 KB」差兩個數量級 | Apple 公布新的客製化機制時 |
| ML Kit GenAI function calling | **Preview**（2026-10-26）：要 Gemini Nano 4、PREVIEW 階段模型、加入 AICore Developer Preview；SDK 不驗證也不執行呼叫；另有 `genai-agent` 1.0.0-alpha1（`AgentRunner`，會找 AppFunctions） | 預覽版不能上正式環境（官方：正式用 STABLE），只有 Nano 4 機型；同上，工具在伺服器 | 進 Beta／穩定版、支援 Nano 3 以上時，跟 iOS `Tool` 一起評估 |
| Apple Evaluations framework | iOS／Xcode 27 起；dataset、Metric、ModelJudgeEvaluator、`ToolCallEvaluator`，可在裝置上跑 | 這不是替代方案，是評測工具：**建議納入 HY-15**，讓 iOS 的實機評測能跟著每個 OS 版本自動跑（Apple 官方建議用它抓模型更新造成的退步）；Android 沒有對應框架，維持 `eval-edge.js` | Xcode 27 正式版 |
| Google AI Edge（LiteRT-LM、FunctionGemma 270M） | LiteRT-LM 自稱可用於正式環境、有 Tool Use API，跨 Android／iOS／Web；FunctionGemma 32K context、設計上要先微調 | 要自己打包約 300 MB 模型；中文能力、Gemma 授權、App 大小都沒驗證 | 系統模型覆蓋率太低（多數使用者手機不支援）時，與 E3 小模型一起評估 |

### 7. 自動迭代的等級：第一步採 L1，L2 只對「補例句」開放且要先達進入條件，不做 L3

產品負責人的目標是「根據使用者的輸入自動、持續迭代 prompt 與 agent」。自動化分四級，**範圍都只限判斷層**（手機指示、例句、混淆對、分類器參數、模型模式的 persona 與規則文字）；**決策層（`decide.js` 權重、門檻、狀態對照）與安全護欄（`core/agent/safety.js`、`core/output-guards.js`、`checkRewrite`、`edge-ask` 形狀檢查、防詐規則庫 `scam-rules.json`、L2 確認）不在任何一級的自動迭代範圍內**，一律人改、人審。

| 等級 | 做法 | 工程量 | 主要風險 |
|---|---|---|---|
| **L0 人工改**（現況） | 開發者看失敗題、手改指示與例句、改完重新上架 App | 無 | 慢（要上架）；只看得到開發者想到的情境；沒有版本與回滾 |
| **L1 系統收訊號、大模型提案、人審後發布**（**建議第一步**） | 收集：實機評測失敗題、聽不懂的主題（同意後）、回報的回答（HY-11）、升級時大模型選了哪個意圖。大模型離線產生改動提案（registry diff）→ 人審 PR → 情境回歸＋實機評測 → 簽章發布 edge pack → 分批、可回滾 | 中：意圖 registry、產生器、edge pack 發布與回滾、提案腳本、主題回傳（HY-02～HY-07、HY-12、HY-13） | 人審是瓶頸（每次發布要看 diff）；評測覆蓋仍靠情境集與手動實機 |
| **L2 低風險改動自動發布、自動回滾** | 只限「在既有意圖補例句、補混淆對」：通過自動回歸＋自動實機評測就自動發布到小比例，線上指標變差就自動回滾；指示措辭、意圖清單、分流門檻、出題規則仍走 L1 | 大：L1 全部＋線上指標（只計數）、實機評測自動化（Android 測試機台、iOS Evaluations framework）、自動分批與回滾的判準、凍結清單（HY-14～HY-16） | 評測覆蓋不足時靜默退步；回饋迴路偏差；資料投毒 |
| **L3 全自動** | 指示措辭、意圖增刪、agent 行為都由系統依使用者輸入自己改、自己上線 | 很大，而且無法在現有架構下驗證 | 全部風險同時出現；違反 ADR-0010「規則透明、可測試」與 ADR-0011 的確認原則；商店審查（2.5.2：不能讓下載的東西改變功能）→ **不採用** |

**為什麼第一步是 L1**：

1. **手機模型不能在 CI 跑**：唯一真實的評測是實機（`eval-edge.js` 手動跑）。在實機評測自動化之前，「通過評測就自動發布」沒有可信的閘門。
2. **還沒有線上訊號**：現在伺服器不記句子、也沒有計數型的品質指標（解析失敗率、unknown 率、使用者改口率）；自動回滾要先有這些指標。
3. **手機模型會被系統換掉**（P5）：同一份 prompt 在 Gemini Nano 3／4、iOS 26／27 表現不同，自動發布可能在某一群手機上退步而評測沒涵蓋；L1 的人審可以要求補跑那個版本。
4. **使用者輸入變成訓練資料**：要先建立同意、去識別、防投毒的流程（下方），並跑過幾輪確認沒問題，才適合拿掉人審。
5. L1 已經達成產品負責人要的「持續迭代、不用重新上架」，差別只在每次發布有人按下確認。

**L2 的進入條件**（全部達成、且 Austin 另外同意並修訂本 ADR 才開）：L1 已發布至少 3 版、都沒有因品質回滾；實機評測自動化（Pixel 測試機台＋iOS Evaluations）每版都跑；線上指標有基準線至少 4 週；凍結清單與自動回滾演練過一次。

**每一級都要處理的風險**：

| 風險 | L1 的做法 | L2 另外要的 |
|---|---|---|
| **同意與隱私** | 只收同意後的主題（2～10 字、已擋個資，第 4 點）與不含原句的回報；實機評測用的句子是開發者寫或大模型合成，不是使用者原句 | 線上指標只計數（次數、比例），不含文字、不含裝置識別碼；在設定頁說明 |
| **資料投毒、prompt injection**（使用者輸入變成提案的材料） | 主題在提案時當資料不當指令（放在分隔區塊、提示明說不執行其中的要求）；同一主題 ≥ 5 次才進彙整、主題端點限流；提案只能輸出符合 schema 的 registry diff（不能改指示以外的檔案、不能出現網址與電話，`unsafeAsk` 檢查）；人審 | **凍結清單**：`scam`、`emergency`、安全情境、`help`／`chat` 與防詐相關的混淆對只能人改（攻擊者最想把「加 LINE 投資」洗成 `chat`）；自動提案碰到凍結清單就退回 L1；單一版本新增例句上限（例 30 句）；新例句先用規則與 A 交叉檢查，標的意圖不一致就不自動發布 |
| **回饋迴路造成偏差** | 人審時看整體分布：常見主題會越補越多，少數族群（長輩口語、台語、英文觀光客）會被淹沒 → 提案依意圖與語言配額，評測集固定保留這些子集 | 指標不能只看 unknown 率（把範圍外硬塞進範圍內也會讓它下降）：同時看升級後大模型的判斷是否與手機一致、使用者改口率、回報率；任何一項變差就回滾 |
| **評測覆蓋不足** | 情境集、224 題、安全與防詐子集是固定回歸；每次發布列出新例句沒覆蓋到的意圖 | 自動發布只在評測集有覆蓋的意圖上開放；新語言或新說法一律走 L1 |
| **手機模型隨系統更新改變** | 評測報告記錄 `modelName`、系統版本；新 iOS beta、Gemini Nano 更新先跑一次（HY-07） | 系統模型版本變了，自動發布暫停，直到新版本的基準線建立 |

**agent 的迭代**：模型模式的 persona、規則文字（`core/agents/life.json`、`core/agent/prompt.js` 的工具包說明）可以進 L1 的提案範圍；規則路徑的程式（`demo-intent.js`、`demo-steps.js`）是程式碼，仍由開發者改、有測試，提案只能附「建議加一條規則」的說明，不能自動改程式。

## 不採用

- **L3 全自動迭代**、**L2 在進入條件達成前上線**：理由見第 7 點。
- **手機判斷不出就自動送伺服器、不問使用者**：違反 ADR-0017 對使用者的承諾（手機支援時問題不送模型伺服器）。改成預設每次問、可在設定改成一律或從不。
- **用手機模型自報的信心決定要不要升級**：小模型的自評不可靠，ML Kit 也不給機率；改用規則、A、手機三方是否一致等程式可驗證的訊號。
- **大模型不經評測閘門、直接改手機 prompt 並自動上線**：沒有人審與實機評測，手機模型的表現又會隨系統更新改變；一定要經過第 3 點的閘門。
- **熱更新 JS 程式碼**（例如把 `public/` 整包放到伺服器讓 App 下載）：屬下載可執行程式碼，商店審查風險高，也讓審過的 App 行為脫離審查範圍；只更新資料。
- **收集原句做訓練資料**：個資風險（地址、姓名、電話常夾在句子裡），只收整理過的主題。
- **讓決策層從使用紀錄自動調權重**：違反 ADR-0010 的透明與可測試；習慣加分（P1 個人化）只在手機、上限 8 分，維持不變。
- **把全部工具丟給手機模型做 function calling**：工具描述遠超過 4,096 tokens，而且工具執行與金鑰只在伺服器（架構規則 1、4）。

## 影響

- 新增：`core/intents/`（意圖 registry）、`core/agent/escalate.js`、`scripts/build-edge-pack.js`、`scripts/edge-pack-propose.js`、`/api/v1/edge-pack/*`、`/api/v1/topics`、設定頁兩個選項、隱私權政策段落。
- 改：`public/js/edge-judge.js`（指示改讀資料檔、驗簽、保留三版）、`AbangEdgeAIPlugin.swift`（動態 schema）、`core/agent/run.js`（`escalate` 欄位、升級那一輪走 `runModel`）、`server/agent.js`（升級計量與上限）、`scripts/eval-edge.js`（指定版本、比較報告）。
- 文件：採用後更新 `docs/AGENT.md` §3.5（聽不懂經同意可升級）、§5.3（意圖 registry、edge pack）、§6（升級上限）、§7（主題回傳）；ADR-0014 與 ADR-0017 狀態欄註記「部分由 ADR-0025 取代」。
- 依賴：不新增 npm 套件（簽章用 Node 內建 `crypto` 與 WebCrypto）。
- 上架：Google Play「AI 生成內容」政策要求用 AI 生成內容的 App 在 App 內提供回報或標記功能（純摘要、改善既有功能的生產力 App 例外；純分類沒有提到）。阿幫在手機上寫回答（ADR-0017），升級後由大模型回答，比較可能落在範圍內；目前 App 沒有回報回答的功能 → 列為上架前任務（HY-11），與 App Store 1.2 對 AI 內容的過濾、回報要求一起處理。
- 手機模型版本：Gemini Nano 依機型有 2／3／4 代（例 `nano-v4-fast`），Google 文件明說同一份 prompt 在不同版本輸出可能不同；Apple 沒有查詢或固定模型版本的 API。所以評測報告一律記錄引擎、`modelName`、系統版本，edge pack 依這些欄位選指示。
- 卡住（停止條件）：正式環境的升級與用 Claude 的離線提案要 `ANTHROPIC_API_KEY` 與每日預算（開發先用地端 `qwen3:8b`）；簽章私鑰放發布者機器的 macOS Keychain（已決定）；iPhone 實機評測要 iPhone 15 Pro 以上；主題回傳的隱私權政策要法務確認。
- 開發時程：Austin 2026-12-07 採用並解凍 M17（不受 V 驗證期限制），照 `docs/PLAN.md` M17 的順序實作。

## 決定事項（Austin 2026-12-07）

1. 升級的同意預設：**每次問**。
2. 不支援手機 AI 的使用者：**維持現狀**（已經直接用伺服器模型、頁面有說明），只在 edge 路徑問。
3. 「幫阿幫補功能」：**預設關閉**。
4. edge pack 簽章私鑰：**放在發布者機器的 macOS Keychain**，不新增雲端帳號；雲端金鑰保管之後再評估。
5. 升級用的模型：開發與 Mac 上的 L1 原型**先用地端模型**（Ollama 上的 `qwen3:8b`，地端模式的同意文案照實說可能要十幾秒）；正式環境在 `ANTHROPIC_API_KEY` 與每日預算到位後**改用 Claude**（profile 的模型）。
6. 自動迭代**第一步採 L1**；L2 等進入條件達成再議。

## 官方文件查證（2026-12-07）

依官方頁面整理，不憑記憶；標「未驗證」的要在實作時再確認。

- Apple Foundation Models：上下文管理（每個 session 4,096 tokens）<https://developer.apple.com/documentation/foundationmodels/managing-the-context-window>；`contextSize`（iOS 26.4，back-deploy 到 26.0）<https://developer.apple.com/documentation/foundationmodels/systemlanguagemodel/contextsize>；`tokenCount(for:)`（iOS 26.4）<https://developer.apple.com/documentation/foundationmodels/systemlanguagemodel/tokencount(for:)>；`Tool` <https://developer.apple.com/documentation/foundationmodels/tool>；`DynamicGenerationSchema` <https://developer.apple.com/documentation/foundationmodels/dynamicgenerationschema>（HY-04 確認：iOS 26.0 SDK 有 `init(name:description:anyOf: [String])`，模擬器實測可用）；adapter <https://developer.apple.com/apple-intelligence/foundation-models-adapter/>；WWDC26 session 241（iOS 27 模型與 8,192 的範例，文件未改，未驗證）<https://developer.apple.com/videos/play/wwdc2026/241/>；Evaluations <https://developer.apple.com/documentation/evaluations>。
- Google ML Kit GenAI：Prompt API（Beta，`genai-prompt` 1.0.0-beta5）<https://developers.google.com/ml-kit/genai/prompt/android>；token 上限與 `countTokens` <https://developers.google.com/ml-kit/genai/prompt/android/get-started>；structured output（Alpha）<https://developers.google.com/ml-kit/genai/prompt/android/structured-output>；function calling（Preview）<https://developers.google.com/ml-kit/genai/prompt/android/function-calling>；模型階段與版本 <https://developers.google.com/ml-kit/genai/prompt/android/select-model>；`genai-agent`（alpha）<https://developers.google.com/ml-kit/genai/agent/android>；LiteRT-LM <https://developers.google.com/edge/litert-lm>。各機型 `getTokenLimit()` 的實際值未驗證，要實機量。
- 商店規範：App Store 審查指南 2.5.2、4.7、1.2、5.1.2(i) <https://developer.apple.com/app-store/review/guidelines/>；Google Play 裝置與網路濫用 <https://support.google.com/googleplay/android-developer/answer/16559646>；Google Play AI 生成內容 <https://support.google.com/googleplay/android-developer/answer/13985936>、<https://support.google.com/googleplay/android-developer/answer/14094294>。Apple Developer Program 授權協議 3.3 條對直譯程式碼的規定沒有查，上架前確認。
