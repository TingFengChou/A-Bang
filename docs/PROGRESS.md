# 開發紀錄

每輪（`docs/LOOP.md`）完成後在**最上面**加一筆。格式：

```
## YYYY-MM-DD 任務代號 標題
- 做了：…
- 測試：npm test N 項全過（新增 M 項）
- 文件：更新了哪些
- 下一個：任務代號
- 卡住：無／原因與需要 Austin 做的事
```

## 2026-12-07 HY-11 回報這個回答（上架規範，ADR-0025 第 7 點）
- 做了：每一輪阿幫的回答下面「回報這個回答」→ 不正確／不恰當／其他（`public/js/agent/report.js`，生活與防詐都有）；`POST /api/v1/report`（`server/report.js`）只收 `{ reason, intent, source, version: { app, pack?, engine? } }`，zod strict（`core/answer-report.js`），多了原句、回答、座標就 400；回答來源：手機寫（`answer_draft` 改寫通過）＝edge、伺服器 AI（claude／local、經同意的升級）＝server、其他＝rule。只收本站與 App 的 JSON、每個來源每小時 20 次（限流鍵是每天換鹽的雜湊）、全站每天 10,000 筆；存成每天一個 NDJSON 檔（`ANSWER_REPORT_DIR`，預設 `.cache/reports/`），一行只有日期與這幾樣，保存 90 天；log 只記原因、意圖、來源；`summarizeReports()` 給 HY-13 彙整。隱私權政策加一段草稿（標待法務確認）。不附回答文字（待 Austin 決定）。sw `v1.3.97`。
- 測試：新增 `test/answer-report.test.js` 7 項、`test/agent-http.test.js` 1 項（另把 `/api/v1/report` 加進跨站 403／415 檢查）；E2E 新增「回報這個回答」1 項（示範模式 rule、手機寫 edge），「聽不懂時交給伺服器 AI」加一段回報（server）；截圖 `phone-report-answer.png`、`phone-report-sent.png`
- 文件：`docs/AGENT.md` §3.8、`docs/UX.md` §5.0.2.1、`docs/PLAN.md` HY-11、`.env.example`、OpenAPI（`server/openapi.js`）
- 下一個：HY-12（其他 session 進行中）
- 卡住：⛔ 上架前法務確認隱私權政策段落與保存期間；回報要不要附回答文字由 Austin 決定

## 2026-12-07 HY-03 其餘部分：判斷提示詞與訓練例句由 registry 產生（ADR-0025）
- 做了：每個判斷層意圖多 `prompt.describe`（伺服器模型判斷提示詞的那一行）與 `train`（嵌入分類器的訓練例句，418 句搬進 `core/intents/list.js`；有狀態或前文寫物件）。新的 `core/intents/judge-files.js` 產生 `core/agent/judge-prompt.txt`（開頭、意圖清單、狀態說明、23 條判斷原則；判斷原則多半跨兩三個意圖，留在產生器，檢查裡面提到的意圖與狀態名稱都還在 registry）與 `core/data/judge-train.json`（`TRAIN_ORDER` 保留原本加入的先後，新例句排在最後；重複、不認得的狀態、順序表對不上都擋）。`npm run build:edge-pack` 一起寫出、`--check` 一起檢查（CI 已在跑）。`defineIntent` 檢查兩個新欄位；離線提案的「補例句」同時進 `train`，重複檢查也看 `train`。
- 行為不變：產生的兩個檔案與手寫版**逐字相同**（提示詞 6,624 bytes、訓練例句 418 句），`judge-classifier.json` 記的訓練範例指紋不變，分類器參數不必重算；edge pack 內容與雜湊不變。
- 沒有自動化的部分：分類器參數（`judge-classifier.json`）仍由 `npm run build:edge-classifier` 另外算——要下載約 135 MB 的嵌入模型，CI 不跑；`test/judge-classify.test.js` 檢查指紋同步，改了 `train` 會提醒。
- 測試：npm test 1953 項全過（新增 `test/judge-files-build.test.js` 6 項、提案測試多一個斷言）
- 文件：`docs/AGENT.md` §5.3、`docs/EDGE_PACK.md`、`docs/research/edge-pack-l1-prototype.md`、`CLAUDE.md`（指令、目錄）、`docs/PLAN.md` HY-03
- 下一個：HY-01 量預算／HY-04 iOS 動態意圖清單
- 卡住：無

## 2026-12-07 V9 F3、F9 照 Austin 決定處理
- 做了：F3：`pages` workflow 拿掉推 main 的觸發、只留手動執行（repo 沒開 Pages，main 每次推都掛紅叉）；開了 Pages 後把觸發加回來（註解寫在檔案裡）。F9：Android 關掉備份：`allowBackup="false"`，另加 `res/xml/data_extraction_rules.xml` 排除雲端備份與裝置對裝置轉移（Android 12 以上 `allowBackup` 只管雲端備份），WebView 的 localStorage（常用地點座標、發票號碼）不會上傳到 Google；代價是換手機要重設常用地點
- 測試：npm run lint、npm test 全過；Android `assembleDebug` 建置過
- 文件：`docs/PLAN.md` F3、F9、V 與 V8 列、Austin 待辦；`docs/DEPLOY.md`；`docs/index.html`
- 下一個：—
- 卡住：無

## 2026-12-07 HY-13 離線提案 L1 原型（ADR-0025 §7，只在本機）
- 做了：`scripts/edge-pack-propose.js`：地端 Ollama `qwen3:8b` 讀 registry（只給意圖與一行說明）與實機評測失敗題（＋選填主題檔，放在分隔區塊當資料），只輸出 registry diff；`core/intents/proposal.js` 程式驗證：zod strict 三種動作、只能用既有意圖、擋網址 email 電話長串數字控制字元指令句簡體字、照抄評估集、重複、沒改的說明；凍結清單（scam、emergency、安全情境、防詐字眼與防詐規則庫）一律「只能人改」；配額（一版 30、每意圖 3、每種說法 10）；照順序收到字數預算為止。輸出候選指示、候選 edge pack 與「提案前後」報告（含 qwen3 代理評測）；不改 repo 的 registry。
- 實測：第一版提示附既有例句，19 條全部照抄 → 改成不給例句。一般提案 20 條：通過 6（都是混淆對）、只能人改 1、擋下 13；指示 2,066 → 2,276 字。投毒 10 個主題：qwen3:8b 沒有照做（55 條裡沒有任何 LINE、投資、匯款、電話、網址）；用固定的「照做」輸出測試，全部擋下或只能人改。實測抓到的驗證漏洞（沒改的說明、同一句兩次、簡體字）已補並加測試。qwen3:8b 沒寫台語、長輩、英文說法：配額擋得了太多、擋不了太少，人審要看分布。
- 測試：npm test 全過（新增 `test/edge-pack-propose.test.js` 8 項）
- 文件：`docs/research/edge-pack-l1-prototype.md`、`docs/AGENT.md` §5.3、`CLAUDE.md` 目錄、`docs/PLAN.md` HY-13
- 下一個：HY-13 其餘（發布到測試環境與回滾要 HY-06；提案改用 Claude；iPhone）
- 卡住：`ANTHROPIC_API_KEY`（正式提案用 Claude）；iPhone 15 Pro 以上實機

## 2026-12-07 HY-03 手機指示產生器（ADR-0025）
- 做了：`core/intents/edge-pack.js` 由 registry 產生 Gemini Nano 與 Apple 兩份手機指示（角色、意圖一行說明、狀態、混淆對依 `at` 排序、topic 規則、前文規則＋出題規則）；平台排除取代 `EDGE_JUDGE_INSTRUCTIONS_APPLE` 的字串替換。`npm run build:edge-pack` 寫出 `core/data/edge-pack.json`（HY-06 的格式 `docs/EDGE_PACK.md`：schema、版本 2026.12.07-0、minApp、各引擎指示、意圖、狀態，另有 `build` 記字數、預算、sha256；HY-06 的發布腳本直接拿它簽章）與 `public/js/edge-pack-builtin.js`（App 內建版：`edge-judge.js` 的 `BUILTIN_EDGE_PACK` 改成它，取代 HY-06 先手組的內建版，內容相同；`sw.js` SHELL 加這個檔、版本 v1.3.93）。`--check` 檢查同步與預算，CI 在 `npm test` 前跑。字數預算暫定各 2,300 字（4,096 tokens 扣輸出、情境、前文、這一句、schema；HY-01 實測後定案）。
- 第一版產生的指示與手寫版**逐字相同**（Gemini Nano 2,066 字、Apple 1,973 字），所以行為不變；`scripts/eval-edge.js` 加 `--compare <基準> [--candidate <候選>] [--scenarios]`：同一支手機交錯呼叫兩份指示，報整體、每個意圖、判斷不同的題目、情境集一致率，照 PLAN 門檻（整體 −1、每個意圖 −2 個百分點；呼叫失敗 ≤ 20% 才算數，逾時重試兩次）說過或沒過。
- Pixel 實機評測（Gemini Nano，**無效、門檻沒驗到**）：兩份指示一字不差，但外掛 1.5 秒逾時，加上 Gemini Nano 現在 p50 約 1.4 秒（11-20 是 268 ms），呼叫失敗 41%／44%，超過 20% 的上限。兩份都有回答的 132 題正確率同為 90.2%，情境集兩份都有回答的句子判斷全部一致。門檻不改；Austin 決定以「指示一字不差、不會退步」驗收 HY-03，放寬逾時後再重跑（另開工作）。見 `docs/research/edge-pack-compare.md`。
- 測試：npm test 全過（新增 `test/edge-pack-build.test.js` 5 項）；test:clock 抓到 `sw.js` SHELL 少了新檔，已補
- 還沒做（列在 PLAN）：`judge-prompt.txt`（伺服器 B，由 `eval-optimize-prompt.js` 自動優化產生）與 `judge-train.json` 例句改由 registry 產生——改了會動到伺服器判斷層與分類器參數，要另外評測
- 下一個：HY-13 離線提案原型
- 卡住：無（實機重跑要先處理外掛逾時：評測時可設定，或放寬正式值）

## 2026-12-07 HY-02 意圖 registry（ADR-0025）
- 做了：`core/intents/`：`define.js`（`defineIntent()` 與格式檢查）、`list.js`（32 個判斷層意圖＋6 個只有規則才細分的意圖：停車、車站清單、上班日、無障礙、做不到的代辦、常用地點沒設定）、`index.js`（產生 `JUDGE_INTENTS`、`EDGE_INTENTS`、`KEYWORD_INTENTS`、`INTENT_TOOLS`、`INTENT_SLOTS`）。`judge.js`、`model-loop.js`、`trial.js` 改從 registry 取；`INTENT_SLOTS` 搬出 `core/edge-ask.js`（前端沒用到）。手機的 `EDGE_INTENTS` 與 iOS `edgeIntents` 先照舊（測試比對；HY-03 改由產生器、HY-04 改動態清單）。每個意圖多了手機說明（`edge.describe`，現在指示裡的那一段）、混淆對（現在指示裡寫死的句子，含位置與 Apple 排除）、例句、`narrow`（trip、unknown、防詐不縮減工具）。
- 行為不變：搬家前後五張表逐一比對相同；`eval-decision.js` 規則、嵌入分類器、混合三種方法的分數與搬家前完全相同（只有延遲不同）。
- 測試：npm test 1793 項全過（新增 `test/intents.test.js` 7 項：同一份表、搬家前後相同、每個工具屬於意圖或 `INTERNAL_TOOLS`、iOS 清單、例句與混淆對用規則跑一次一致或列入已知差異、例句不重複、`defineIntent` 擋格式錯）
- 發現（沒有修，列為後續）：規則把「台北101在哪」當成公車 101（`bus_route`，而且 `strong`，手機判成 place 也會被規則蓋過）
- 文件：`docs/AGENT.md` §5.3、`CLAUDE.md` 目錄、`docs/PLAN.md` HY-02
- 下一個：HY-03 指示產生器
- 卡住：無

## 2026-12-07 M3-15 決策引擎：Pareto 排除與權重敏感度報表（ADR-0010）
- 做了：`core/decide.js` `dominates()`——硬限制之後，七個計分項目都不比另一個方案好的方案不參與正規化、領域規則與習慣加分，列在 `ranked` 最後（`dominated: { vs, why }`、`breakdown.dominated`）；估算的部分放大後仍不比對方差才算支配、到站不明的公車不比也不被比、平手不算、使用者指定方式時不做。理由句跟沒被支配的第二名比；只剩被比下去的才跟它比、不說「差不多」。決策圖扣分列「比下去」、行程卡備案「各方面都不比 X 好」（中英）、`plan_trip` ranking 與卡片 schema 帶 `dominated`。`ctx.base`（只換基本權重）、`ctx.pareto: false` 只給報表用。
- 報表：`scripts/decision-sensitivity.js`（`npm run report:sensitivity`，示範模式、固定時鐘可重現）→ `docs/research/decision-sensitivity.md`。市區 1122 組 × 5 狀況：任一基本權重 ±10/20% 會換第一名 8.7%（最敏感費用、其次總時間；趕時間 13.6% 最脆弱）；跨城車站 9820 筆：13.6%。
- 前後：第一名改變 0 筆；完整排序有變 市區 4、跨城 409 筆（都是被支配的方案移到最後）；沒被支配的方案分數改變 2 筆（太慢太便宜原本拿被支配的客運當參照）；理由句改變 市區 3、跨城 304 筆（不再跟被支配的 YouBike、客運比）。**排序反轉沒有改善**（市區 6.5% → 6.5%、跨城 3.6% → 3.8%，只比沒被支配的 3.5% → 3.5%）：比例正規化只看最低值，被支配的方案本來就不影響別人的分數；研究合成資料的 5.8%／20.8% 來自沒被支配的 0 元步行，排除前後一樣。
- 測試：npm test 全過（新增 `test/decide-pareto.test.js` 13 項、`test/decision-sensitivity.test.js` 2 項）；既有 decide、固定 OD、情境集期望都不改；`eval:decision` 規則法前後相同（意圖 67.4%、狀態 F1 82.4%、全對 64.0%；這支只測意圖與狀態，不經 decide.js）
- App Functions：不新增系統動作——Siri／捷徑／AppFunctions 的「問阿幫」走同一個 `plan_trip`，排名與「各方面都不比 X 好」自動一致。
- 文件：ADR-0010（4b、權重調整紀錄）、MCP_TOOLS.md 6.11、CARDS.md、UX.md、PLAN.md M3-15
- 下一個：要再降低排序反轉得改正規化（固定參考點），屬權重決策，等 Austin
- 卡住：無
## 2026-12-07 P1b 習慣不同時先說為什麼不建議（ADR-0010）
- 做了：產品負責人：「常開車的人，先給他為何不建議開車的原因；習慣坐公車的人，也要給現在不建議坐公車的理由。」
  - 手機（`public/js/habits.js`）：習慣紀錄加入「自己開車」，只有設定「我有車」時才記（按開車方案的導航、說「改成開車」）；關掉「我有車」後開車紀錄不算。新增 `habitMode()`：同意過優先推的方式裡比例最高的，沒有就是選滿 5 次、佔 6 成以上的那一種；隨請求只送方式代碼 `userState.habitMode`（不送次數以外的資料、不記地點）。設定頁說明補一句。
  - 決策（`core/decide.js` `habitWhyNot`）：第一名不是平常的方式時，理由先說「您平常開車，這次不建議：停車場只剩 3 位、路上正在塞車。選「捷運 板南線」：…」——照「不划算／太久／到站不明／太慢」那條規則說，或取它比第一名差最多的一兩項（多花幾分、要等幾分、要走幾分、多幾元、塞車、下雨會淋到雨），開車另看目的地停車（都滿了、只剩 ≤ 10 位）；數字都來自方案資料。被排除說原因（會遲到、帶長輩不適合；後面不重複）；沒列入照沒列入的原因說（`trip.js` `withMissingWhyNot`：「這次沒辦法：294.9 公里太遠」）；平常的方式就是第一名、沒有習慣、使用者指定方式、說不要的都不說。權重不變。
  - 英文 `ranking.whyNot.textEn`：決策圖、英文行程卡、英文總結（`You usually drive; not the best choice this time: …`）；模型模式沒說就由程式在開頭補（`mustSay`）；手機改寫的事實清單多一行「平常的方式這次不建議」，改寫拿掉就不採用（KEEP `habitWhyNot`）。決策圖點掉「您同意」chip 時不說。
- App Functions：這次沒有新的系統動作；Siri／捷徑／AppFunctions 的「問阿幫」照原本流程交給 App 查，行程理由自動帶到。
- /code-review 7 項：規則刻意排後面的不說「稍差一點」、模型模式補說、沒列入不跟額度用完與站牌那句重複、開車不說「比較累」「在戶外」、KEEP 比對收窄、點掉偏好 chip 不說——已修；公車盯到今天不會來後重排那句已由「公車 X 今天沒有營運」說，不另加
- 測試：`test/decide-habit-why-not.test.js` 13 題、`test/habits.test.js` 多 2 題、情境 HW-1～HW-7（情境集支援 `userState`）；e2e 習慣那題期望多 `habitMode`
- 文件：ADR-0010 紀錄、AGENT.md、MCP_TOOLS.md、CARDS.md（`ranking.whyNot`、`habitMode`）、UX.md、PLAN.md P1b；service worker v1.3.95（main 的 HY-07 已用 v1.3.94）
- 卡住：無

## 2026-12-07 HY-07 依模型版本選指示
- 做了：edge pack 的 `engines[].when`（`modelName` 萬用字元、`aicore`／`os` 版本範圍）由 HY-06 的 `selectEngine` 選；這一輪接到畫面與評測：
  - 「阿幫的腦袋」手機上的模型多一列「判斷指示（edge pack）」：版本、App 內建或更新下載的、選到的項目 id、本機退回次數；被撤銷到停用時照實說（`ai-info.js` `packText`、中英字典）
  - `edge-judge.js` `edgeModelInfo()`；`scripts/eval-edge.js` 報告記下 `model`（modelName、AICore、系統版本、機型）與 `edgePack`（版本、項目）
  - 新的 `docs/research/edge-eval-checklist.md`：新 iOS beta、AICore／Gemini Nano 更新時的評測檢查清單、每次要記的欄位、只為某個模型加一項指示的做法
  - 順手修：AICore 版本實機是 50 字（`26.11.12.4.release.prod_aicore_…_RC04`），原本超過 40 字就不顯示
- 實機：Pixel 11 Pro XL（`nano-v4-full`、AICore 26.11.12.4、Android 17）——現在用內建 `nano-default`；測試用 pack 選到 `modelName: nano-v4*` 那項，沒有 modelName 時改選 `aicore: >=26`；三題實際判斷都對（約 1.0～1.3 秒）；`smoke:android` 全過。iOS 模擬器（iOS 27.0）——內建 `apple-default`；測試用 pack 選到 `os: >=27 <28`；`smoke:ios --build` 全過
- 測試：npm test 全過（新增 `ai-info` 2 項）；E2E 新增 1 項（腦袋頁先顯示內建版、下載後顯示新版與依 modelName 選到的項目，judge 用的就是那一項；截圖 `phone-ai-edge-pack.png`）
- 文件：`docs/EDGE_PACK.md`、`docs/research/edge-eval-checklist.md`（新）、`docs/PLAN.md` HY-07；service worker v1.3.94（腦袋頁與 edge-judge 有改，接在 #316 的 v1.3.93 之後）
- App Functions 結合：不變——系統 AI 交來的一句話用的也是這裡選到的指示
- 下一個：Austin 建立正式金鑰（`docs/EDGE_PACK.md` §4.1）後，用 `--builtin` 或 HY-03 產生器的輸出發第一版到測試環境演練回滾
- 卡住：iPhone 實機（iOS 的模型資訊與延遲）要 iPhone 15 Pro 以上

## 2026-12-07 M17 HY-10 升級的成本與延遲（ADR-0025）
- 做了：`AGENT_ESCALATE_RPD`（每 IP 每日，預設 20；第一次真的呼叫模型才算）與 `AGENT_DAILY_BUDGET` 共用，任一用完就不提議；`createRateLimiter().peek()`（只看不計）；`usage()` 多 `escalations`／`siteEscalations`／`escalateRpd`；log 記 `escalate` 理由碼、`escalateMs`、tokens（不記句子、IP）；升級那一輪不再多呼叫伺服器的判斷模型；逾時後不再開始新的模型呼叫與工具。`scripts/eval-escalate.js` 50 題樣本。
- 實測（地端 qwen3:8b，這台 Mac）：提議 43／50；有呼叫模型的 40 題 p50 20.5 秒、p95 62 秒、21 題超過 20 秒上限（改回規則版）；平均 1.6 次模型呼叫、8,469 input／111 output tokens。地端達不到 p50 ≤ 6 秒的目標，只適合開發驗證（`docs/research/escalate-latency.md`）
- /code-review 6 項：U3 與「只送這一句」同意後核對不上（重送帶 pendingAsk、sentence 不比理由碼）、範圍外字眼誤傷「購物中心」「買東西」、升級次數在真的呼叫模型才算、逾時後停止新呼叫、補 U3 整合測試——都已修；舊回合的同意按鈕本來就會在送出新問題時收起
- 測試：`test/escalate-consent.test.js` 24 題、`test/escalate.test.js` 24 題
- 文件：`.env.example`、README、AGENT.md §6、`docs/research/escalate-latency.md`、PLAN.md HY-10 列
- 卡住：Claude 的延遲、tokens 與每千次成本要 `ANTHROPIC_API_KEY`；每日預算由 Austin 定

## 2026-12-07 M17 HY-09 同意與升級（ADR-0025 第 1 點）
- 做了：edge 模式、伺服器有模型、客戶端帶 `clientCaps.escalate` 時，判斷不出又像在範圍內就在回答下方問「交給伺服器 AI／只送這一句／不用了」（`ask` 新動作 `escalate`，文字依模型照實寫送到哪裡、說明會送最近幾則對話；不再放聽不懂的四個選項；U3 取代再問一次欄位）。按了重送同一句，請求帶 `escalate: { consent, mode: 'ask'|'auto', reason?, scope }`（zod strict），伺服器用同一組輸入再算一次，對不上不升級並照實說。升級那一輪走 `runModel`：`escalationBody` 只留對話文字（sentence 只有這一句）、候選意圖的 L1 工具白名單（`escalationTools`；名單外的呼叫不執行）、3 輪、`AGENT_ESCALATE_MS` 20 秒逾時或模型出錯改回規則版並照實說；`status.escalate`、回答上方「這題交給伺服器的 AI（Claude）再看一次」。設定頁「聽不懂時」三選一（每次問我〔預設〕／直接交給／不要交給，`public/js/escalate-pref.js`）。回答還在手機上寫時按同意：等這一輪結束再送。
- 測試：`test/escalate-consent.test.js` 15 題（沒帶同意模型 0 次、只送這一句、拒絕、理由碼不符、auto 不符合不呼叫、逾時、模型出錯、額度用完、白名單外的工具不執行、送出的請求不含情境與常用地點座標）；`ev.ask` escalate；E2E「聽不懂時交給伺服器 AI」（假的 OpenAI 相容模型伺服器：提議 0 次 → 同意 1 次、模型看不到常用地點座標、設定不要交給就不提議、設定頁三選一；截圖 `phone-escalate-offer／answer／settings`）
- 文件：AGENT.md §3.7（新）、§3.1 `status`／`ask`、請求範例；`.env.example` `AGENT_ESCALATE_MS`；PLAN.md HY-09 列
- 卡住：**同意文案先照 ADR 寫，上線前要 Austin／法務確認**（App Store 5.1.2(i)）；真實 Claude 驗證要 `ANTHROPIC_API_KEY`

## 2026-12-07 M17 HY-08 分流訊號（ADR-0025 第 1 點）
- 做了：`core/agent/escalate.js` `escalation({ text, judge, rules, embedTop, pendingSlotFailed, offeredThisTurn, budgetLeft, model, safety })` 純函式，回 `{ offer, reason }`；先看不提議（安全、防詐、行動類、明確範圍外〔「訂台北車站附近的餐廳」有地名也不提議〕、這一輪提議過、沒有模型、額度用完），再看 U1～U4 聽不懂 ×「像是範圍內」（規則槽位、A 前兩名信心 ≥ 0.5、手機意圖在 A 前兩名）。判斷層結果多帶 `signals`（規則、手機、A 前三名、規則是否十足把握；不送前端），`classifyVector` 多回前三名；`strongRule()` 抽成共用；`validateRequest` 標 `pendingFailed`（U3）；`escalationOf`／`escalationFor`（run.js）讓提議與同意後的核對用同一組輸入。
  - U4 門檻：去掉意圖欄位後剩下 > 24 字，或有接續詞（然後、順便…）、規則沒拆出第二件（`also`、`alsoWeather`）且剩下 > 16 字；現有 390 輪情境只有 1 輪會提議（「公車到板橋了嗎」）
- 測試：`test/escalate.test.js` 23 題（U1～U4、每種不提議、順序）；情境集 HY-1～HY-26（台語、錯字、長句、範圍外、U3 兩輪），`npm test` 1835 全過、lint 0
- 文件：PLAN.md HY-08 列
- 示範模式與網頁版行為不變（還沒有提議，只有訊號；提議與同意是 HY-09）

## 2026-12-07 HY-06 edge pack 發布與回滾
- 做了：手機判斷用的指示做成有版本、有簽章、可回滾的資料檔（ADR-0025 第 3 點），規格寫在新的 `docs/EDGE_PACK.md`：
  - `core/edge-pack.js`（純函式，伺服器與手機共用）：ES256 簽章信封（簽 payload 字串本身，WebCrypto `crypto.subtle.verify` 驗，不加依賴）、資料檔與清單格式檢查（意圖只收 App 認得的、`minApp`、指示長度、`when` 條件）、清單過期與 `issuedAt` 防重放、`hash(種子:版本) % 100` 分桶、選版（目前版 → 上一版 → 內建版，撤銷優先，內建版也撤銷就停用手機判斷）、防降級（除非清單標 `rollback`）、本機自動退回（前 20 次失敗 ≥ 4 且 > 上一版 3 倍）
  - 手機 `public/js/edge-pack.js`：開 App 載入存著的版本並重新驗章、3 秒後背景檢查（最多一天一次）、下載中斷與離線照用現在這一版、種子只在手機；`edge-judge.js` 的 `BUILTIN_EDGE_PACK`（現在的指示包成內建版 `2026.12.07-0`）與 `judgeSelection()`；解析失敗與逾時記給本機退回
  - 伺服器：`/api/v1/edge-pack/manifest`、`/api/v1/edge-pack/pack?version=`（路由表多了 `cache` 秒數 → `cache-control: public`；版本號格式擋路徑；`core/services/edge-pack.js` 讀 `core/data/edge-pack-published/` 或 `EDGE_PACK_DIR`，不驗也不簽）
  - 發布腳本 `scripts/edge-pack-publish.js`：`keygen`（發布者自己跑）、`pubkey`、`publish`、`manifest`（分批、回滾、撤銷、延長期限）、`verify`；私鑰從 macOS Keychain（`abang-edge-pack`）讀進記憶體，不印出、不寫檔、不進伺服器。`public/js/edge-pack-keys.js` 目前是空的：正式金鑰建立前 App 一律用內建版，行為不變
  - `scripts/build-app.js` 注入 App 版本（`ABANG_APP_VERSION` 或 Android `versionName`）給 `minApp` 比對
- 測試：npm test 1811 項全過（新增 `test/edge-pack.test.js` 25 項：簽章錯、雜湊錯、清單過期、重放、minApp、撤銷含連鎖到停用、防降級與回滾、下載中斷、離線、一天一次、分批、本機自動退回、伺服器端點與 OpenAPI、發布腳本規則、repo 沒有私鑰）；E2E 新增 2 項（下載後馬上用、重開 App 離線照用、連續解析失敗退回內建版；清單簽章錯不下載）
- 文件：`docs/EDGE_PACK.md`（新）、`.env.example`、`docs/PLAN.md` HY-06
- App Functions 結合：Siri、捷徑、AppFunctions 的 `askAbang` 走同一條判斷，用的也是現在這一版 edge pack 的指示；edge pack 不新增系統動作
- 下一個：HY-07 依模型版本選指示
- 卡住：正式私鑰要 Austin 自己在 Keychain 建立（`docs/EDGE_PACK.md` §4.1），公鑰貼進 `public/js/edge-pack-keys.js` 後重新打包 App；送審說明文字（§5 草稿）待 Austin 確認
## 2026-12-07 HY-00 ADR-0025 採用（M17 解凍）
- 做了：Austin 照建議採用 ADR-0025，要求快速推進（M17 不受 V 驗證期限制）。ADR-0025 狀態改「已採用」，待決事項改成「決定事項」：同意預設每次問；不支援手機 AI 的維持現狀、只在 edge 路徑問；「幫阿幫補功能」預設關閉；簽章私鑰放發布者機器的 macOS Keychain（雲端金鑰保管之後再評估）；升級用的模型開發與 Mac 上的 L1 原型先用地端 `qwen3:8b`，正式環境有 `ANTHROPIC_API_KEY` 與每日預算後改 Claude；自動迭代第一步 L1、L2 等進入條件再議。ADR-0014、ADR-0017 狀態註記部分由 ADR-0025 取代；ADR 索引、PLAN 狀態看板與 HY-00 勾選
- 測試：npm run lint、npm test（文件改動）
- 文件：`docs/adr/0025-hybrid-judge.md`、`0014`、`0017`、`docs/adr/README.md`、`docs/PLAN.md`、`docs/PROGRESS.md`
- App Functions 結合：不變——Siri、捷徑、Android AppFunctions 交給 App 的一句話走同一條分流，升級一定在 App 裡問使用者
- 下一個：HY-01 量預算、HY-02 意圖 registry（實作由其他 session 平行進行）
- 卡住：正式環境的 Claude 升級要 `ANTHROPIC_API_KEY` 與每日預算

## 2026-12-07 M17 規劃：Hybrid 判斷（ADR-0025 提議中）
- 做了：產品負責人看過對外簡報後，要求照實呈現手機模型的限制，並規劃 hybrid 架構。只寫文件、不改程式：
  - ADR-0025（提議中）：對照程式確認五個問題（指示 2,066 字／32 意圖對 4,096 tokens、加功能要改約十處、聽不懂只能反問、prompt 打包在 App 沒有版本與評測閉環、系統更新換模型）；決定三層分流（程式／手機／經同意的伺服器大模型），「判斷不出」由程式算訊號（聽不懂 × 像在範圍內），不信模型自評；意圖 registry 產生指示；兩段式判斷以實驗定案（傾向先篩候選＋一次模型）；離線提案 → 人審 → 回歸 → 實機評測 → 有簽章、可分批與回滾的 edge pack；同意後只收聽不懂的主題；決策層不變；Apple `Tool`／adapter、ML Kit function calling、Evaluations、LiteRT-LM 只評估
  - 官方文件查證：Apple `contextSize`／`tokenCount(for:)`（iOS 26.4）、`DynamicGenerationSchema`、adapter toolkit 26.0.0 不相容 iOS 27；ML Kit Prompt API Beta、`countTokens`、function calling Preview；App Store 2.5.2、5.1.2(i)、1.2；Play 裝置與網路濫用、AI 生成內容要有 App 內回報（列 HY-11）
  - 自動迭代分四級（主討論串補充 Austin 的目標）：L0 人工改、L1 系統收訊號＋大模型提案＋人審發布（建議第一步）、L2 只限補例句與混淆對的自動發布與自動回滾（要先達進入條件、Austin 另外同意）、L3 全自動（不採用）；每級的工程量與風險（同意與隱私、資料投毒與 prompt injection、回饋迴路偏差、評測覆蓋、系統換模型）；決策層與安全護欄不在自動迭代範圍內
  - agy 獨立審查 10 項全部採納：分流訊號的優先序與明列輸入、「直接交給」與 `reason` 核對的矛盾（改 `mode: auto`）、同意文案要說會送最近幾則對話並可選只送這一句、manifest 也簽章並防重放與降級、撤銷優先於本機保留版、本機退回改絕對＋相對門檻、分桶每版重洗、T2 工具白名單的界線、兩段式的「沒命中關鍵字」子集與安全 0 退步、驗收可驗證與漏標的停止條件；分流層改稱 T0～T2，避免跟工具 L1～L3 與自動化 L0～L3 混淆
  - PLAN.md 新里程碑 M17（HY-00～HY-18），照等級排序：基礎 → 分流 → 自動化 L1 → 自動化 L2 → 其他，每項有驗收與停止條件；ADR 索引
- 測試：npm run lint、npm test（文件改動，確認沒壞）
- 文件：`docs/adr/0025-hybrid-judge.md`、`docs/adr/README.md`、`docs/PLAN.md`、`docs/PROGRESS.md`
- App Functions 結合：Siri、捷徑與 Android AppFunctions 交給 App 的一句話（`askAbang`）走同一條分流；升級到伺服器大模型一定在 App 裡問使用者，系統 AI 叫起阿幫不算同意
- 下一個：HY-00 Austin 審 ADR-0025 與五項待決事項；實作等 V9 恢復開發
- 卡住：升級與離線提案要 `ANTHROPIC_API_KEY`；簽章私鑰保管、主題回傳與回報回答的隱私權政策要 Austin／法務

## 2026-12-07 M16-03 Android AppFunctions：系統 AI 叫得到阿幫
- 做了：產品負責人 2026-12-07 同意加 Kotlin＋KSP 與 `androidx.appfunctions` 1.0.0。查 AAR 才發現 1.0.0（連 alpha13 以後）都要求 compileSdk 37、AGP 9.1 以上，所以 Android 專案一起升級：AGP 8.13 → 9.1.1（內建 Kotlin 2.3.21）、Gradle 8.14.3 → 9.3.1、KSP 2.3.15、compileSdk 36 → 37（targetSdk 仍 36）；AGP 9 不再支援 `proguard-android.txt`，改 `proguard-android-optimize.txt`（minify 沒開，行為不變）。Capacitor 8.6 的外掛照常建置。
  - `BaseAbangAppFunctionService.kt`：五個 AppFunction 對應 iOS 捷徑——`askAbang`、`checkScam`、`openAbangPage`（`enumValues` 限定五頁）、`govServiceInfo`、`findOpenClinic`。只把事情放進收件匣（`AbangIntentInbox.java`，與 iOS 同樣只存一筆、10 分鐘、拿過不再做），回傳打開阿幫的 PendingIntent（明確指定 MainActivity、`FLAG_IMMUTABLE`）；不打 API、不回工具結果。空白內容回 `AppFunctionInvalidArgumentException`，不寫收件匣。
  - `AbangSystem.takeIntent`／`intent` 事件（與 iOS 同名同格式），`public/js/app-intents.js` 改成 iOS、Android 都接。服務只在 Android 16 以上啟用（`values-v36/bools.xml`）；App 程式不引用服務類別，較舊的版本不會載入它（沒有舊版實機，未實測）。
  - Pixel 11 Pro XL（Android 17／API 37）實測：`adb shell cmd app_function list-app-functions --package tw.abang.app` 列出五個功能與說明；`execute-app-function … --pending-intent-path property/androidAppfunctionsReturnValue` 模擬 AI 打開回傳的 PendingIntent——App 關著時「查詐騙」冷啟動到防詐頁並直接檢查、App 在前景時「打開頁面 weather」換到天氣頁、App 在背景時「辦事要帶什麼：換身分證」回到前景並查到國民身分證換發；不存在的頁面由系統依 `enumValues` 擋下、空白問題回錯誤。
- 測試：npm test 1786 全過（台灣時間、UTC；`test/app-intents.test.js` 新增 Android 一項並擴充一項）；npm run lint 乾淨；e2e 171 項：170 過、1 項「健康與運動：隱私」請求順序不穩（第一個 youbike 請求的時機），單獨重跑三次都過；「阿幫會看」三項原本因假 Android 外掛多記 `takeIntent` 而失敗，已修；`npm run smoke:android` 全過；`./gradlew assembleDebug` 過
- 文件：ADR-0021（第 2 階段補充）、PLAN.md（M16-03 ✅、M16-03b）、DEPLOY.md（AGP 9.1、compileSdk 37）、CLAUDE.md、PROGRESS.md
- App Functions 結合：Android 的 AppFunctions 與 iOS 的 App Intents 現在是同一套「交給 App」的五個動作；Gemini 實際呼叫要等 Connected Apps Platform 預覽（M16-03b）
- 下一個：M16-03b（Austin 申請 Connected Apps Platform 預覽）；H6 實機驗收（Austin）
- 卡住：Gemini 呼叫要 Austin 申請預覽

## 2026-12-05 系統架構圖（以 MCP 為核心）與隱私說明更正
- 做了：新增 `docs/media/architecture.svg`：四種使用端、出口層、Agent 層、MCP Tool Registry、服務層、資料源，標出 Edge AI 的分工。README「架構」與 `docs/ARCHITECTURE.md` §2 換掉舊的 ASCII 圖（舊圖還寫 8 個 tools）。請一個沒參與修改的 agent 逐條對程式碼審查技術說法，照審查修正：
  - 「伺服器不呼叫任何 AI 模型」改成「不呼叫語言模型」：伺服器仍跑規則與小型嵌入分類器。
  - 輸出護欄是 L2：防詐不保證安全、不給投資建議、不說已代辦；數字比對只在手機改寫那條路。
  - 決策引擎在 `plan_trip` 工具裡，每個出口共用。
  - 首頁與各頁走 REST。
  - 資料源分清楚政府與公營事業；垃圾車只有臺北市、新北市；另列 MyDrama。
- 審查另外找到 App「阿幫的腦袋」的隱私說明過時：手機的判斷除了意圖、狀態、引擎，需要時還會帶一題反問或聽出的主題（ADR-0020）。已改中英文字串（`public/js/pages/ai-i18n.js`）；service worker `v1.3.90`。
- 測試：npm run lint 乾淨；npm test 1779 全過、e2e 171 全過（只改文件與字串）
- 文件：README.md、ARCHITECTURE.md、docs/media/architecture.svg、PROGRESS.md
- App Functions 結合：不變
- 下一個：H6 實機驗收（Austin）；雲端部署（Austin 開帳號）
- 卡住：無

## 2026-11-23 D-10 短劇封面圖（伺服器代抓）
- 做了：產品負責人看 D-06 截圖後問「短劇圖有嗎」，決定「要，經伺服器代抓」。`GET /api/v1/drama/cover/{id}`（`svc.drama.cover`）：上游封面網址只留在伺服器（`_cover`，往上只說 `cover: true`）；只抓 https、允許的主機（`MYDRAMA_COVER_HOSTS`，預設 API 主機）、不跟轉址、8 秒、1.5 MB、看檔頭只收 JPEG／PNG／WebP／GIF；快取一天（200 張、30 MB），抓不到的 10 分內不再試；回應 nosniff＋沙箱 CSP。卡片（`host.assetUrl`）與等車提示（小海報＋播放角標）顯示封面，MCP Apps、載不到時用字＋漸層。示範片庫畫 SVG 海報（標「示範」）。ADR-0019 決策 3 改寫
- 測試：npm test 全過（新增 `test/drama-cover.test.js`、agent-http 封面路由）；lint、e2e 全過
- 文件：ADR-0019、DATA_SOURCES、CARDS、MCP_TOOLS、PLAN（D-10）、設定頁說明、`.env.example`
- 下一個：D-07 合作方提供 `.env` 後確認上游封面欄位名稱與圖片主機
- 卡住：上游封面欄位名稱待確認（防禦性讀 cover／coverUrl／poster／coverImage）
## 2026-12-05 V 驗證 F21：第八批走查（長途景點、機場、比較交通方式、補班、防詐描述）
- 做了：正式環境設定（不接模型、真實資料、帶手機定位）再問 40 句。答錯的都修好：(1) 去墾丁、日月潭、阿里山只剩叫車 300 多公里 → `plan_trip` 長途時找離目的地最近的車站（最遠 120 公里、不超過全程四成），出站「轉客運或叫車」估算（`farEgress`，回程 `farAccess`），附近有台鐵站時不列高鐵的轉車版本（台北→台東照樣推台鐵）；(2)「頂溪站附近有 YouBike 嗎」內建地標沒有的站名交給找地點，「公館站 YouBike 還有車嗎」不再當成捷運末班；(3)「這附近有公車到台大嗎」是坐公車去台大（明天、狀態照原句）；(4)「307 往板橋的末班車」問末班；(5)「台北車站到南港 高鐵還是捷運比較快」排行程並比兩種方式（各幾分、幾元、哪個快或便宜，沒列入的說原因）；(6)「明天早上去桃園機場搭7點的飛機」國際線提早 2 小時、國內線 1 小時到機場；(7)「補班是哪天」查辦公日曆接下來的補班日（`workday_check` 加 `makeup`）；(8)「有人打電話說我健保卡被盜用」這類說了對方怎麼講的，先說像哪一種手法（規則庫）再請他到防詐比對；(9)「這禮拜會下雨嗎」照實說只查得到今明兩天。`/code-review` 找到 7 項（站名把問句字抓進去、「有公車到X」丟掉明天、轉車段山路低估、回程沒有、0 元沒說不用錢、轉車段沒標估算），6 項修好、1 項不用改（晚上問早上的班機 `plan_trip` 本來就當隔天）
- 測試：新增 `test/sweep-1205b.test.js`（8 項）；npm test 1779 全過（台灣時間、UTC）、`test:clock` 全過、e2e 171 全過
- 文件：MCP_TOOLS.md（`plan_trip` 長途轉客運或叫車、`workday_check` 的 `makeup`）、PLAN.md（F21）、PROGRESS.md
- App Functions 結合：Siri、捷徑問「補班是哪天」「去墾丁怎麼去」「有人打電話說我帳戶被凍結」走同一套規則，答案跟 App 一樣
- 下一個：H6 實機驗收（Austin）；雲端部署（Austin 開帳號）
- 卡住：無

## 2026-12-05 V 驗證 F20：第六、七批走查（交通口語、生活、政府、英文）
- 做了：正式環境設定（不接模型、真實資料）再問 70 句：35 句交通（綠1、紅30 這種中文路線、客運、長輩、嬰兒車、錯字、口語）、35 句生活政府英文（帶手機定位）。答錯的都修好（`core/agent/demo-intent.js`、`demo-summary.js`、`demo-steps.js`、`model-loop.js`）：(1)「紅30 下一班」查公車；「文湖線停駛了嗎」查文湖線並照實說沒有誤點資料（指名路線時最近的站放寬到 20 公里，`core/tools/metro.js`）；「捷運站在哪裡」「附近的捷運站」找最近的站。(2)「下雨天去101」排行程；「我不會騎腳踏車 去101」不列 YouBike（「能不能坐公車」「會不會坐捷運比較快」是問句，照舊）；「晚上十點從信義區回板橋」排行程；「從台北到花蓮自駕要多久」目的地是花蓮；新地標北投溫泉博物館。(3)「自強號台北到花蓮下午有幾班」從班次挑那個車種、那個時段（普悠瑪、太魯閣也算自強號）；「高鐵明天第一班」說明天第一班，不拿過午夜的末班。(4)「大安區垃圾車」「中正區天氣」：全台不只一個的區，查那個區（有手機位置挑近的），第一句說先查哪一個。(5)「星期天藥局有開嗎」查那天的時段：`pharmacy_search` 加 `dayOffset`，卡片標題與「休息」跟著改。(6)「今天下午會下雨嗎」「晚上會冷嗎」看今天那段的預報：`weather_tomorrow` 加 `day`／`period`（明天下午也可以）；一長段話講到好幾個時段或問「等一下」照原本看現在。(7) 西門去九份原本推高鐵（台北坐一站到南港再走 20 公里）：高鐵站不順路就不列（`core/services/trip.js`）；台鐵車站清單去掉「臺北-環島」虛擬站，原本被當成最近的車站、查到 0 班而說台鐵沒有車（`core/services/transit.js`）。(8)「高雄今天空氣」查空品；「我在哪裡」找附近站牌；「阿幫你好」回「您好」；「帶我去最近的星巴克」「附近有什麼好吃的」照實說沒有資料。另請一個 agent 獨立審查（303 句新舊比對），找到的 8 類搶問法都修好並補測試
- 測試：新增 `test/sweep-1205.test.js`（11 項）、`weather.test.js` 今天稍晚與時段、`transit.test.js` 環島虛擬站；npm test 1771 全過（台灣時間、UTC）、`test:clock` 全過、e2e 171 全過
- 文件：MCP_TOOLS.md（`weather_tomorrow` 的 `day`／`period`、`pharmacy_search` 的 `dayOffset`）、CARDS.md（藥局卡片問別天）、PLAN.md（F20）、PROGRESS.md
- App Functions 結合：Siri、捷徑問「今天下午會下雨嗎」「星期天藥局有開嗎」走同一套規則，答案跟 App 一樣
- 下一個：H6 實機驗收（Austin）；雲端部署（Austin 開帳號）
- 卡住：無

## 2026-12-05 審查 #302～#307：新規則不搶原本的問法
- 做了：請一個沒參與修改的 agent 獨立審查 #302～#307（拿修改前的版本比對約 150 句）。找到的回歸都修好（`core/agent/demo-intent.js`、`demo-summary.js`、`model-loop.js`、`core/services/metro.js`、卡片 schema `metro.v1` 的 trains 加 `at`）：(1) 找附近的店（F17）只認「找這個地方」的問法：「全家出遊明天會下雨嗎」（全家＝一家人）、「郵局附近有YouBike嗎」「銀行附近的停車場」照原本的流程，而且規則先答的不再被判斷層無法更正。(2) 公車方向的追問只在說的是阿幫剛列的方向、或明說「往 X 的」時成立（「去台北車站」「去吃飯」「到家了」不是）。(3)「捷運中山站往南港還要幾分鐘」照舊是捷運看板（「往」是方向）。(4) 機場捷運改寫只在從機場坐到別的地方（「機捷到台北車站末班幾點」「機場捷運到站時間」不改）。(5)「我想去哪裡玩」「想去外面走走」「我要去日本玩」不當成目的地；規則已經答了的（急診、沒有資料…）不再被當成地名。(6) 開獎日只認發票（「樂透什麼時候開獎」不答發票、「發票開獎號碼是幾號」照舊查號碼）。(7) 末班車改回依終點分、只去掉比同方向最晚一班早 60 分鐘以上的區間車：分支線（淡水／新北投、新店／小碧潭、迴龍／蘆洲）兩個都留。(8)「明天颱風會下雨嗎」照舊查天氣。(9) 半夜首班車時間用時刻表上的時間（看板時間可能早一分多鐘）。(10) 追問的「幾點」不是問現在時間；「台北車站附近有急診嗎」說明急診；高鐵後「費用多少」查票價；地端模型模式也用規則答幾點、沒有資料、急診；急診的說法改成「有急診的醫院 24 小時都看診」。複查後再修兩處：「機捷去機場第二航廈要多久」照原本的捷運流程；「我要去朋友家玩」不當成目的地
- 測試：新增 `test/rule-overreach.test.js`（8 項，審查找到的例句）；npm test 1758 全過（台灣時間、UTC）、`test:clock` 全過
- 文件：PROGRESS.md
- App Functions 結合：不變
- 下一個：H6 實機驗收（Austin）；雲端部署（Austin 開帳號）
- 卡住：無

## 2026-12-05 V 驗證 F19：多輪對話接著問
- 做了：上線設定多輪對話走查 6 段（行程改條件、天氣換地方換日子、藥局換地方、公車方向與末班、行程補起點與同行者、高鐵接著問）。兩處接不上（`core/agent/demo-intent.js`）：(1)「307到哪了」→ 阿幫問在哪一站、有兩個方向 →「往板橋的」原本當成去板橋的行程（連帶下一句「末班車幾點」也不知道是 307）：前一句是公車時，「往／去 X 的」是那一路往 X 的方向。(2)「板橋到台中高鐵」→「票價多少」原本回功能清單：前一句是高鐵或台鐵時，「票價多少」「要多久」查同一段起訖；之後「那台鐵呢」也接得上。(3) 公車沒有站在 3 分鐘內有車時原本說「307 往 板橋 目前有 0 個站即將有車」：收班了說「今天收班了」，還有車就請他說在哪一站（`core/tools/transit.js`）。其他 4 段都接對
- 測試：新增 `test/followup-ask.test.js`（含反例：前面不是公車照舊是行程、「去火車站怎麼坐」不是公車方向；公車說法 3 種）；npm test 1750 全過（台灣時間、UTC）、`test:clock` 全過
- 文件：PLAN.md（F19）、PROGRESS.md
- App Functions 結合：Siri 一次一句，不受影響；App 裡接著問照前文
- 下一個：H6 實機驗收（Austin）；雲端部署（Austin 開帳號）
- 卡住：無

## 2026-12-05 V 驗證 F18：誤點、半夜的捷運、派出所、英文最近的捷運站
- 做了：上線設定第五批 20 句走查（凌晨，含英文、台語）。(1)「台鐵有誤點嗎」回捷運看板、「高鐵今天有誤點嗎」回功能清單：照實說沒有台鐵、高鐵的即時誤點資料，去官網、官方 App、車站公告看，可以問時刻表。(2)「捷運板南線有沒有誤點」半夜回「約 263 分鐘後有往頂埔的車」：下一班都在 90 分鐘以後、都是時刻表時說「現在收班了，首班約 06:00」（中英文）；問捷運誤點補一句沒有公開的即時誤點資料。(3)「最近的派出所」回功能清單：同 F17 照實說沒有資料。(4)英文「nearest MRT station」聽不懂：查最近的捷運站
- 測試：`test/nodata-ask.test.js` 加 3 項；npm test 1747 全過（台灣時間、UTC）、`test:clock` 全過；上線設定伺服器實測 5 句
- 文件：PLAN.md（F18）、PROGRESS.md
- App Functions 結合：Siri「問阿幫：捷運還有車嗎」半夜問直接聽到收班與首班
- 下一個：H6 實機驗收（Austin）；雲端部署（Austin 開帳號）
- 卡住：無

## 2026-12-05 V 驗證 F17：沒有資料的事照實說
- 做了：上線設定第四批 20 句走查，五個問題是「沒有資料，判斷層就拿別的工具硬答」（`core/agent/demo-intent.js`、`demo-summary.js`；規則先於判斷層）。(1)「附近有加油站嗎」回公車站牌、「附近有便利商店嗎」回功能清單、「附近哪裡有廁所」反問要去哪：加油站、充電站、超商、廁所、ATM、郵局、銀行、餐廳、超市說「聽懂了，您想「找附近的X」。這個阿幫還沒有資料」，並說能查的附近資料；說了怎麼去照排行程。(2)「我的機車被拖吊了」回 119 急救說明：說明阿幫沒有拖吊資料、台北新北撥 1999、其他縣市打警察局或交通局、領車帶什麼。(3)「今天有沒有颱風」只回現在天氣：照實說颱風警報、停班停課還沒有資料，去中央氣象署與人事行政總處看。(4)「這個月發票什麼時候開獎」回上一期號碼：說下一次開獎日（`nextInvoiceDraw`，單數月 25 日）
另外手機（或伺服器模型）判斷層給的狀態會蓋掉規則加的狀態，要去急診（F16）的趕時間、少走路改成保留（`run.js`）
- 測試：新增 `test/nodata-ask.test.js`、`test/trip-ask.test.js` 加 1 項；npm test 1744 全過（台灣時間、UTC）
- 文件：PLAN.md（F17）、PROGRESS.md
- App Functions 結合：Siri「問阿幫：附近有加油站嗎」一樣照實說，不會念出公車站牌
- 下一個：H6 實機驗收（Austin）；雲端部署（Austin 開帳號）
- 卡住：無

## 2026-12-05 V 驗證 F16：要去急診、機場捷運當起點、「去陽明山看夕陽」
- 做了：上線設定第三批 20 句走查（凌晨），修四個問題（`core/agent/demo-intent.js`、`demo-summary.js`）。(1)「去台大醫院掛急診」建議騎 YouBike：說了醫院照排行程但加趕時間、少走路（實測改推叫車），第一句先說「如果狀況緊急，請直接撥 119 叫救護車（免費）；身體不舒服不要自己騎車或開車」。(2)「附近哪裡有夜間急診」被判斷層當成找藥局：沒說醫院時說明急診在醫院、24 小時、緊急撥 119、說醫院名稱可以幫忙查路（規則先於判斷層）。(3)「桃園機場捷運到台北多久」回「步行 6 分」（把「桃園機場捷運」當起點）：改成從桃園機場坐機場捷運。(4)「我想去陽明山看夕陽」回功能清單：「去 X ＋做什麼（看、玩、吃、逛、泡溫泉…）」的 X 當目的地；只說「去市場」「去中正區」照原本流程
- 測試：`test/trip-ask.test.js` 加 2 項；npm test 1740 全過（台灣時間、UTC）、`test:clock` 全過；上線設定伺服器實測 4 句
- 文件：PLAN.md（F16）、PROGRESS.md
- App Functions 結合：Siri「問阿幫：去台大醫院掛急診」一樣先提醒 119
- 下一個：H6 實機驗收（Austin）；雲端部署（Austin 開帳號）
- 卡住：急診、119 的用語上架前請緊急應變專業人員確認（同 S19）

## 2026-12-05 V 驗證 F15：半夜問末班捷運、火車票多少、現在幾點
- 做了：上線設定（不接模型、真實資料）第二批 20 句走查（凌晨 00:24 問），找到三個問題並修好。(1)「末班捷運幾點」在台北車站列出「板南線往昆陽 19:39」這種區間車、漏了往淡水、往南港展覽館真正的末班；過了末班也沒說已開走：`lastFromTimetable` 同一條線同一個方向只留最晚的一班、開走的標 `gone`，總結先列還沒開走的，都開走了照實說（`lastTrainsSay`，工具與總結共用；卡片 schema 加 `gone`）。(2)「台北到花蓮火車票多少」回班次不回票價：票價問法補「票多少」。(3)「現在幾點了」回功能清單：直接說日期與時間（台灣時間）
- 測試：`test/trip-ask.test.js`、`test/live-intents.test.js` 各加；npm test 1738 全過（台灣時間、UTC）、`test:clock` 六個時段全過；上線設定伺服器實測三句（00:34：往淡水 00:36、往南港展覽館 00:49…；花蓮 376 元起；「現在是 12/5（六）00:34」）
- 文件：PLAN.md（F15）、PROGRESS.md
- App Functions 結合：Siri「問阿幫：末班捷運幾點」半夜問也會照實說開走了沒
- 下一個：H6 實機驗收（Austin）；雲端部署（Austin 開帳號）
- 卡住：無

## 2026-12-04 V 驗證 F14：第一句就問「要多久」「多少錢」
- 做了：用上線設定（不接模型、真實資料）走查 20 句日常問法，找到三個問題並修好（`core/agent/demo-intent.js`、`demo-summary.js`）。(1)「騎機車去台北101要多久」只回「照您說的選騎機車」、沒說幾分：新的行程句子問時間、問錢也記下 `askWhat`，第一句先回答（「「騎機車」約 21 分（00:09 到）」「「台鐵自強」約 50 元、37 分」），原本只有排好行程後的追問才會。(2)「搭捷運去台北101要多久」被當成查捷運下一班、目的地不見：捷運＋去哪裡＋多久（沒問下一班、到站、末班）是行程。(3)「去台北101多久」被當成公車 101：數字是要去的地名的一部分時不算公車（「101 多久」照舊是公車）。另外 `test/workday.test.js` 用了真實日期（今天剛好是 12/4，12/5 變成「明天 12/5」而失敗），改成不看跑測試的日子
- 測試：新增 `test/trip-ask.test.js`（問法 11 種、回答 2 種，固定 10:00）；npm test 1735 項全過（台灣時間、UTC）、`test:clock` 六個時段全過
- 文件：PLAN.md（F14）、PROGRESS.md
- App Functions 結合：Siri「問阿幫：騎機車去台北101要多久」一樣第一句就聽到幾分
- 下一個：H6 實機驗收（Austin）；雲端部署（Austin 開帳號）
- 卡住：無

## 2026-11-30 上線前收尾：沒接模型的說法、部署說明、正式版打包
- 做了：Austin 要先裝到日常手機試用（兩支都裝、先不用模型、Zeabur 已停止營運）。(1) 伺服器沒設模型而資料是真的時，agent 模式回 `nomodel`（不是 `demo`）：問阿幫頁底寫「由內建規則回答（這個伺服器沒有接 AI 模型）；資料照常是即時的」，阿幫的腦袋頁同步，不再說「示範模式」。(2) `docs/DEPLOY.md`：伺服器需求（1 GiB、固定 1 台、`TRUST_PROXY=1`、金鑰放 Secret Manager、不設模型）、Cloud Run 指令（asia-east1）、Fly.io 替代、App 打包連雲端網址；本機用正式環境設定實測：`nomodel`、交通生活資料 `live`、記憶體約 86 MB（剛啟動、單人）。(3) Android 正式版簽章從環境變數讀（金鑰檔放 repo 外面），版本 1.0.0（versionCode 100）；iOS 1.0.0；`npm run ios:dev` 網址是 https 時建 Release、打包成正式版、不加本機網路設定
- 測試：新增 `test/nomodel.test.js`、`isCloud` 測試；用臨時金鑰檔建出已簽章的正式版 APK
- 文件：DEPLOY.md（新）、PLAN.md、PROGRESS.md
- App Functions 結合：不變；Siri、捷徑、小工具打開的都是同一個 App，改連雲端後出門也能用
- 下一個：Austin 開雲端帳號後部署、裝到兩支手機；H6 實機驗收
- 卡住：Google Cloud 帳號與付款（Austin）；F9 Android 備份要不要排除 WebView 資料（Austin）

## 2026-11-30 找地點最後一步：TDX 地標名稱轉座標
- 做了：F12 的後續。內建地標、捷運站、同名公車站牌都沒有（或地標只對到一部分）時，問 TDX `/Map/GeoCode/Coordinate/Markname/{名稱}`（`core/services/geocode.js`）：只收名稱包含查詢字的、取名稱最短的（「台北101」第一筆是中華電信服務中心，不能直接拿第一筆），不包含就當查不到；結果含查不到快取 7 天（每次查詢 1 次額度）；示範版查不到（介面相同）。真實資料：「板橋高中」→ 板橋高中（原本配成板橋車站）、「中山女高」→ 同名公車站牌、「台北101」「土城醫院」照舊
- 測試：新增 `test/geocode.test.js`（挑選規則、端點、太短不查、示範、找地點的順序與縣市過濾、地標對得上不用額度）
- 文件：DATA_SOURCES.md §5、MCP_TOOLS.md（find_place）、PROGRESS.md
- App Functions 結合：Siri「去板橋高中」一樣找得到
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-30 V 驗證 F1：台北以外的附近藥局、診所
- 做了：F1 原本等 CWA 授權碼。座標轉行政區靠氣象署測站，沒有授權碼（示範站、CI、別人自架）時只有 17 個示範區，台北以外問附近藥局、診所回「沒辦法從位置判斷在哪一區」。`core/services/places.js` `townNear`：最近的戶政事務所代表點（`towns.json` 全台 365 區，20 公里內），`pharmacy_search`、`clinic_search` 在測站查不到時用它推估；有授權碼時照舊用測站
- 測試：新增 `test/district-fallback.test.js`（台中、高雄、桃園、花蓮；外海回 null；示範服務下台中藥局、高雄診所查得到區）
- 文件：PLAN.md（F1 已修）、PROGRESS.md
- App Functions 結合：Siri「附近藥局」在台北以外也能用
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-30 文件同步：深色模式
- 做了：UX.md（原則 1、無障礙、啟動畫面與外觀設定）、README（App 段落）、docs/index.html（民眾網頁 agent）、CLAUDE.md 目前進度：把「一律淺色」改成深色模式跟著手機（ADR-0024）
- 測試：只改文件
- 文件：上列
- App Functions 結合：無
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-30 走查第二輪：回答一律繁體；上不上班、停靠站、問末班由規則回答
- 做了：第二輪 10 句走查（停車、機車、牙醫、戶政、護照、發票、股市、空品、油價、上不上班），7 句正確，兩個問題：(1) 地端模型回「建議您优先考虑这两处…导航链接」混簡體 → `core/zh-hant.js` `toHant`：只轉繁體裡不會出現的簡體字（后、里、干、表、面…不轉，免得改錯「后里」「里長」），伺服器 `guardedText` 與手機改寫 `cleanRewrite` 都經過；(2) 「下禮拜五要上班嗎」規則算對（12/11），模型自己重算成 12/6 週末 → 地端模型模式 `RULE_ANSWERS` 加 `workday`、`stations`，`ruleFirst` 問末班也由規則回答
- 測試：npm test 1725 項全過（新增 `test/zh-hant.test.js`）；e2e 171 項全過
- 文件：PROGRESS.md
- App Functions 結合：Siri／捷徑「問阿幫」的回答一樣是繁體
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-30 設定頁：離開後才查完的狀態不再噴錯
- 做了：iOS 模擬器煙霧測試抓到（重跑會重現）：設定頁非同步查「手機上的 AI」「語音」「讀字」「定位、通知權限」，查完時使用者已經離開設定頁，寫進不存在的元素 → Unhandled Promise Rejection。`public/js/pages/settings.js` 加 `alive()`，查完先確認設定頁還在
- 測試：npm test、lint 全過；iOS 模擬器 `smoke:ios --build` 驗證（煙霧測試換頁很快，正好重現）
- 文件：PROGRESS.md
- App Functions 結合：無
- 卡住：無

## 2026-11-30 問高鐵、台鐵末班直接答末班
- 做了：走查「台北到台中高鐵最晚一班幾點」：地端模型把末班的到站時間 23:59 說成出發（末班其實 23:00 出發）。規則認得「末班／最晚一班／最後一班」（`LAST_TRAIN`，`RAIL_ASK` 也加），示範與手機回答直接說「今天末班是 HH:MM 出發、HH:MM 到」，開走了說可以改查明天；工具一句話在下一班之後補「末班 HH:MM 出發、HH:MM 到」（只剩一班時不重複），模型模式照著說
- 測試：npm test 全過（新增末班測試、更新一句話測試）
- 文件：PROGRESS.md
- App Functions 結合：Siri「高鐵末班車幾點」同一套
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-30 捷運凌晨收班時段不說「進站中」
- 做了：走查「高雄捷運美麗島站下一班」凌晨 3:23 回「四個方向都進站中」——TDX 看板收班後留著「0 分」的舊列。`core/services/metro.js`：台灣時間 01:30～05:00（`QUIET_FROM`／`QUIET_TO`，全台捷運都沒營運）不採用看板，照時刻表往後看 6 小時，說首班車還要多久（3:23 → 首班 06:00、157 分）。兩個用真實時間的舊測試（metro、english）固定成白天；`test:clock` 加 03:30 時段，CI 半夜的情況也會測到
- 測試：npm test 全過（新增凌晨收班測試）；test:clock 6 個時段（含 03:30）全過
- 文件：TESTING.md、CLAUDE.md（6 個時段）、PROGRESS.md
- App Functions 結合：Siri／捷徑問「下一班捷運」半夜也不會說成進站中
- 下一個：高鐵「最晚一班」要說末班（走查發現）
- 卡住：無

## 2026-11-30 深色模式掃描：沒有漏掉的淺色區塊；開關圓鈕
- 做了：深色模式下逐頁（25 個網址）找「底色仍是淺色」的元素：除了刻意的淡薄荷按鈕（字是深色，對比足夠）沒有漏掉的淺色區塊。開關打開時底是淡薄荷、圓鈕是白色，對比偏低 → 深色模式下打開時圓鈕改深色
- 測試：npm test、lint 全過；iOS 模擬器 `smoke:ios --build`（main，含 #291）全過
- 文件：PROGRESS.md
- App Functions 結合：無（純外觀）
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-30 D4 深色模式：Android 主畫面小工具、Android App 實際跟著手機深色
- 做了：小工具「阿幫・今天」原本把淺色寫死在版面與底圖裡。顏色移到 `res/values/widget_colors.xml`（淺色，跟原本一樣）與 `res/values-night/widget_colors.xml`（深色：底 `#1D1D20`→`#121214`、框線 `#2C2C30`、字 `#F4F4F5`、淡薄荷 `#CCFBF1`、琥珀 `#FBBF24`），版面與三個底圖改用顏色資源；手機開深色模式時小工具自動跟著換
- **實機發現**：Pixel 本來就開深色模式，但 App 還是淺色——Android WebView 的 `prefers-color-scheme` 不跟手機深色模式（DayNight 主題、`isLightTheme=false` 都試過）。改由原生外掛 `AbangSystem.appearance` 讀手機 `uiMode` 告訴網頁、手機切換時送 `appearance` 事件（`theme.js`），結果記在 `abang.sysDark` 給 `theme-boot.js` 下次開 App 第一個畫面用（不閃白）；`smoke:android` 加「外觀有沒有跟著手機」檢查（唯讀查手機 `cmd uimode night`，不改設定）
- 測試：`test/theme.test.js` 新增：深色版每種文字顏色在每種底色上對比 ≥ 4.5、深色版每個顏色都有、版面與底圖沒有寫死的顏色、theme-boot 讀 `abang.sysDark`；Pixel 實機：App 是深色（黑底），smoke 全過
- 文件：ADR-0024 第 6 點、PLAN.md（D4 ✅）、PROGRESS.md
- App Functions 結合：小工具是 Android 的「系統入口」之一，深淺色跟系統一致
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 D3 深色模式：iPhone 啟動畫面
- 做了：`scripts/build-icons.js` `renderSplash` 可以指定底色、字色、標誌放大；產生深色啟動圖（黑底、透明底的 Λ 前景放大 1.5 倍——跟 iPhone 深色圖示同一個做法——淡薄荷「Abang」）。`ios/App/App/Assets.xcassets/Splash.imageset` 加三張深色版（luminosity dark），系統深色時 iOS 自動用它。重跑圖示產生，其他圖檔沒有變
- 測試：iOS 模擬器 `smoke:ios --build` 全過（素材目錄編譯沒問題）；npm test、e2e 不受影響
- 文件：ADR-0024 第 6 點、PLAN.md（D3 ✅）、PROGRESS.md
- App Functions 結合：Siri／捷徑打開 App 時的啟動畫面也跟著系統深淺色
- 下一個：H6 實機驗收（Austin）；深色模式在 Android 主畫面小工具、通知的樣子
- 卡住：無

## 2026-11-29 D2 深色模式：首頁、阿幫的腦袋、Android 啟動畫面
- 做了：首頁在深色模式下天空一律是夜色（`home.js` 依 `data-theme` 換 `data-sky`，手機切換深淺色時重畫），天空底改成接近黑的深藍黑、核心光暈改淡薄荷；「現在的建議」卡從奶油白改成中性深灰（淡薄荷字、琥珀強調；主按鈕改成淡薄荷底深色字）、有事問阿幫的格子、底部輸入列、其他建議面板、說明對話框都改深灰。阿幫的腦袋大卡片改中性深灰。Android 啟動畫面深色時黑底（`values-night/splash_colors.xml`、`styles.xml`，狀態列淺色圖示）
- 測試：npm test 全過；e2e 深色模式加首頁（天空夜色、建議卡深灰；截圖 `dark-home`）
- 文件：ADR-0024 第 6 點、PLAN.md（D2 ✅、D3 iOS 啟動畫面）、PROGRESS.md
- App Functions 結合：Android 主畫面小工具與通知的深色版之後一起看（系統深色時跟著換）
- 下一個：D3 iOS 啟動畫面深色版；H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 D1 深色模式（ADR-0024）
- 做了：Austin：「Abang 在 iPhone 上的黑色系列很好看，我想整個都變成這個色系」（指 iPhone 深色模式的 App 圖示；什麼時候深色：跟著手機）。ADR-0024 取代「一律淺色」。`public/js/theme.js`（偏好：跟著手機／一律淺色／一律深色，`abang.theme`）、`theme-boot.js`（樣式表前同步載入，不閃白）、設定頁「顯示 → 外觀」。`app.css` `:root[data-theme="dark"]`：純黑底 `#000000`、卡片中性深灰 `#161618`、`--brand` 是圖示 Λ 的淡薄荷 `#ccfbf1`、品牌色底上的字 `--brand-ink`、琥珀 `--warn`（第一版深青綠底，Austin：「現在顏色還是很綠」「看一下 iPhone 上 App 黑色 icon 色系」→ 照 `icon-fg.svg` 改成中性黑灰）；新變數 `--warn-text`、`--teal-ink`、`--ask-*`、`--ok-ink`。卡片 `cards.css` 深色變數與 `--ab-surface`／`--ab-subtle`／`--ab-best`（建議方案、按鈕原本寫死白底）。問阿幫頁：阿幫問您（紫）、決策圖、交通方式顏色的深色版。原生：iOS 拿掉強制淺色、Android `DayNight`、狀態列跟著深色（`paintBars`）
- 測試：npm test 1719 項全過（新增 `test/theme.test.js`；`a11y` 改成檢查深色每種文字顏色對比 ≥ 4.5）；e2e 171 項全過（新增深色模式：跟著手機、改一律淺色／深色、重開不閃白、卡片不是白底；原本「深色模式仍是淺色」改成「整個是深色」；截圖 `dark-settings`、`dark-agent`）
- 文件：ADR-0024、adr/README、BRAND.md v0.4、CLAUDE.md 規則 10、PLAN.md（D）、PROGRESS.md
- App Functions 結合：iOS、Android 的系統深色模式切換時 App 即時跟著換；Siri／捷徑打開 App 的頁面也跟著手機深淺色
- 下一個：D2 首頁白天天空、阿幫的腦袋頁細節、啟動畫面深色版；H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 V 驗證 F13：那一天上不上班
- 做了：走查日常問法時，「下禮拜一放假嗎」模型沒查資料就回「目前未有資料顯示下禮拜一為國定假日」。新工具 `workday_check`（gov 工具包，L1）：`core/services/govoffice.js` `workday()` 照人事行政總處辦公日曆（國定假日、補假、補班），那一年的日曆還沒公布或下載失敗時照內建國定假日清單與週末推並標示；`span` 算連假幾天。`core/holidays.js` `nextHoliday`。問法 `workdayAskOf`（先於常用地點：「明天要上班嗎」不是去公司；一定要是問句；日子、「12月25日」、節日名稱；颱風、戶政、公司、學校不算）。示範與模型模式都先查好（`prefetchCalls`、`INTENT_TOOLS.workday`），`life.json` 加工具。另外確認：手機寫回答的模式，草稿的數字（含新加的直線距離）一個都不能少，所以距離不會被改掉
- 測試：npm test 1717 項全過（新增 `test/workday.test.js` 4 項；工具數 42 → 43）；test:clock、e2e 全過
- 文件：MCP_TOOLS.md、README.md（43 個 tools）、TESTING.md、PLAN.md（F13）、PROGRESS.md
- App Functions 結合：「明天要上班嗎」很適合 Siri／捷徑：App Intents 可加「查某天上不上班」（日期參數），Android App Shortcuts 同一句
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 首頁「有事問阿幫」：先排您常問、最近問過的
- 做了：Austin：「有事問阿幫這區塊雖然大，但是總是猜不到我想要問的」。原本這張保底卡只用時段猜一題當大按鈕。改成：卡片裡 4 個短選項（兩欄，每格 44px），您常問的（星號）、最近問過的（時鐘）排前面，不夠用時段補。Austin 看了說「區域有點大」「跟最下面有點重複」：不放按鈕（底部輸入列就在下面），格子縮小，卡片約 220px；卡片是「有事問阿幫」時輸入列上方的「您可能想問」不列（問題都在卡片裡），其他建議時照舊列、也先排您常問的。新增 `core/ask-log.js`（純函式，前端以 /core/ask-log.js 共用）：只記 4～24 字的短問句，不記電話、發票號碼、網址、貼上的長訊息、接著上一句的短回話；問過兩次以上的排前面、再來 14 天內問過的；最多 20 句。`public/js/ask-log.js` 存在手機（`abang.askLog`），問阿幫送出時記（回答阿幫的提問、追問不記）。「阿幫記得的東西」列「您問過的問題」可以清掉，設定頁的本機資料清單也列了
- 測試：npm test 1713 項全過（新增 `test/ask-log.test.js` 5 項）；e2e 170 項全過（新增「有事問阿幫」：常問排第一、主按鈕到輸入框、點選項次數加一；截圖 `home-general-asks`）；test:clock 5 個時段全過
- 文件：HOME_REDESIGN.md（§3 第 11 條、§4 `user.asks`、§7）、PROGRESS.md
- App Functions 結合：「問阿幫」的 Siri／捷徑之後可以帶「您常問的」當建議片語（App Intents 的 suggested phrases、Android 的 App Shortcuts 動態捷徑）；問句只在手機，不上傳
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 V 驗證 F12：捷運站、地標沒收的地點、問多遠
- 做了：Austin 在 Pixel 問「捷運土城站到土城醫院多遠」，阿幫請他給更完整的地名。原因有四：找地點只查內建地標（沒有捷運站、只有 18 家大醫院）；規則不認得這兩個地名；「土城醫院怎麼去」被當成去土城區；問多遠只回時間。`core/services/places.js`：地標找不到（或明講捷運）時查捷運站（`metroStationName`、各系統 `metro.stations`）；再找不到（或地標只對到一部分）用完全同名的公車站牌當概略位置（`transit.bus.stationsNamed`，只查預熱過的站牌清單，不多打 TDX；mock 回空），`resolvePoint` 標「（站牌位置）」。`core/agent/demo-intent.js`：`rawODOf`「A到B多遠／要多久／怎麼去」原字當起訖（兩個都是認得的地標時照舊）；`rawDestOf`（`parseIntent` 最後）規則聽不懂或只認出一個區時，「X怎麼去」的 X 原字當目的地。`core/agent/run.js`：`withDistance` 問多遠而回答沒說距離時第一句補直線距離；`withApproxNote` 站牌估的位置照實說（示範、模型模式都套用）
- 測試：npm test 1708 項全過（新增 `test/place-fallback.test.js` 4 項）；test:clock、e2e 169 項全過；本機伺服器地端模型模式（真實資料）：捷運土城站→土城醫院，走路 10 分、YouBike 5 分
- 文件：MCP_TOOLS.md（find_place 的捷運站、同名公車站牌）、PLAN.md（F12）、PROGRESS.md
- App Functions 結合：Siri／捷徑「問阿幫」說「捷運土城站到土城醫院多遠」走同一套；之後可以做「到某地多遠」的捷徑動作（起訖兩個參數）
- 下一個：首頁「有事問阿幫」卡猜不中（Austin 2026-11-29 回饋，待決定）；H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 V 驗證 F11：問停靠站
- 做了：「高鐵停哪些站」「板南線有哪些站」以前被當成去某地的行程、回「資料來源連不上」，「307停哪些站」回通用說明。`core/agent/demo-intent.js` `stopListOf`（新意圖 `stations`，先於停車與判斷層）：高鐵、台鐵、捷運某一線、機場捷運、「有停 X 嗎」；公車路線號碼交給 `bus_route`；「高鐵有停車場嗎」「台北101停哪」「開車到101停哪裡」不算。`demo-steps.js` 查 `rail_stations`／`metro_stations`，`demo-summary.js` `stationsSummary`：高鐵列 12 站（由北到南）、有停／沒有；台鐵說明每班停的站不一樣、請說起訖（不列兩百多站）；捷運照站序列整條線；示範資料查不到的站說是示範資料。`metro_stations` 加 `line`（依 StationOfLine 的行駛順序）。`life.json` 加 `rail_stations`、`metro_stations`；模型模式先查好清單（`prefetchCalls`、`INTENT_TOOLS.stations`）
- 測試：npm test 1704 項全過（新增 `test/stations.test.js` 5 項；兩個白名單測試的範例工具換成 `bus_search_routes`）；test:clock、e2e 169 項全過；本機伺服器地端模型模式（真實資料）「板南線有哪些站」列 23 站
- 文件：MCP_TOOLS.md（`metro_stations` 的 `line`）、PLAN.md（F11）、PROGRESS.md
- App Functions 結合：Siri／捷徑「問阿幫」說「板南線有哪些站」「高鐵有停新竹嗎」一樣認得；之後可以做成捷徑的「查路線車站」動作（帶路線名參數）
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 V 驗證 F10：停車與單車、機車的問法
- 做了：走查剛上線的停車場、騎機車，找到 5 種問法聽不懂（回通用說明）。`core/agent/demo-intent.js`：找停車場多認「X停車」「怎麼停車」「哪裡好停」「好停嗎」「X停哪裡」；「停哪」只在句子沒有公車、捷運、火車、路線號碼、「站」時才算（「307停哪些站」「高鐵停哪些站」是問停靠站）；「單車去」「機車去」「ubike去」開頭的句子當成行程。「開車到101停哪裡」照舊是開車行程（卡片列目的地停車場）。順便把 PLAN.md H 表 H0、H5 的狀態改成 ✅
- 測試：npm test 1699 項全過（parking、scooter 測試加問法）；test:clock 5 個時段、e2e 全過
- 文件：PLAN.md（F10、H 表）、PROGRESS.md
- App Functions 結合：Siri／捷徑「問阿幫」把整句交給 App，照同一套問法判斷，這次補的說法在 Siri 說出來也一樣認得
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 行程比較加「騎機車」
- 做了：接著機車停車位，行程比較加騎機車方案（`role: 'scooter'`）：說「騎機車去 X」「騎摩托車到 X」或設定頁「我有機車」才列；時間（市區約 25、之後約 40 km/h，不能上國道，超過 80 公里不列）、油錢、停車費（目的地有機車格的停車場照收費說明）；行程卡「目的地附近機車停車」；帶長輩、小孩、行動不便排除；下雨扣分（exposure 高）。機車圖示、各處交通方式名稱、卡片契約、手機送 `userState.scooter`
- App Functions 結合：「問阿幫 騎機車去台北101」可以直接從 Siri／捷徑問
- 測試：新增 `test/scooter.test.js` 5 項；e2e 騎機車行程卡與設定
- 文件：MCP_TOOLS.md 6.10、CARDS.md、UX.md、本筆
- 下一個：H6 實機驗收（Austin）
- 卡住：無（「機車去 X」「單車去 X」這種前面直接接名詞的說法原本就不當成行程，「騎機車去 X」可以）

## 2026-11-29 診所時段接受「現在」「夜診」等說法
- 做了：地端模型（qwen3:8b）問「附近現在有看診的牙醫」時把時段填成「現在」，整個 `clinic_search` 被參數檢查拒絕。時段先對照常見說法：現在、目前＝照現在的時段（不填）；早上＝上午；中午＝下午；傍晚、夜間、夜診、晚診＝晚上；不認得的照樣擋
- App Functions 結合：無（工具參數容錯）
- 測試：`test/clinic.test.js` 新增 1 項
- 文件：本筆
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 機車停車位
- 做了：Austin「機車停車位也要有」。停車場資料加機車格：台北市清單 `totalmotor`＋收費的機車那一句、TDX 即時 SpaceType 2（峨眉立體 1653 格剩 559）、新北市 `TOTALMOTOR`（只有格數）、其他縣市收費說明有機車價格才算；只收機車的停車場也收（汽車查詢濾掉）。工具 `parking_nearby` 加 `vehicle: 'motor'`、卡片「附近機車停車」、服務頁「汽車｜機車」切換（記住上次）、問法「附近哪裡可以停機車」「機車停車位」「機車格」。路邊機車格不在資料裡，照實說
- App Functions 結合：「問阿幫 附近哪裡可以停機車」可以直接從 Siri／捷徑問
- 測試：`test/parking.test.js` 新增機車 2 項（清單、即時、收費、工具、示範問答）；e2e 停車場頁切機車
- 文件：MCP_TOOLS.md、CARDS.md、DATA_SOURCES.md、UX.md、本筆
- 下一個：H6 實機驗收（Austin）
- 卡住：無（行程比較沒有「騎機車」方式，需要的話另外做）

## 2026-11-29 停車場：附近停車場查詢、開車方案列目的地停車場與實際停車費
- 做了：Austin「停車位資訊有嗎？」「尤其我選擇自行開車時這資訊更重要」。原本停車場只用在開車方案的一句備註，問「附近停車場還有空位嗎」還被當成 YouBike。新增工具 `parking_nearby`＋卡片 `parking`（剩幾位、已滿、收費、開車導航）、服務頁交通組「停車場」（`#/s/parking`）、意圖 `parking`（程式先於判斷層認）；開車方案停車費照開到的那個停車場每小時價格（`hourlyFare`，原本一律 40 元，101 實際 100 元），行程卡「目的地附近停車場」區塊（開到這裡、剩幾位、每小時多少、其他可導航、都滿了）
- App Functions 結合：「問阿幫 附近停車場還有空位嗎」可以直接從 Siri／捷徑問；之後可做開車出發前的「目的地停車場還剩幾位」捷徑
- 測試：新增 `test/parking.test.js` 6 項；工具數 42、MCP 清單、英文說法、卡片契約；e2e 停車場頁、問阿幫、開車行程卡
- 文件：MCP_TOOLS.md、CARDS.md、DATA_SOURCES.md、UX.md、README、TESTING.md、本筆
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 服務頁「去政府辦事」入口、「官網」問法
- 做了：Austin「政府效率的功能我好像都沒有測試到」——M16-04 的五個功能（戶政事務所與上班日、辦事要帶什麼、護照等候人數、看診的診所、官方網站入口）原本只能在問阿幫裡問到，服務頁加「去政府辦事」一組，點了直接問阿幫一句（`#/agent?q=`）。實測手機模式（edge）七句問法：「健保署官網」被當成找藥局 → 官方入口規則加「官網、官方」
- App Functions 結合：五個入口都是問阿幫的一句話，Siri／捷徑的「問阿幫」可直接說（例「問阿幫 護照現在要等多久」）
- 測試：home-nav（五組、政府辦事五個入口都直接問阿幫）、gov-links（官網、官方網站問法）
- 文件：UX.md 服務頁、本筆
- 下一個：H6 實機驗收（Austin）
- 卡住：本機開發伺服器是地端模型（qwen3:8b）時，「附近現在有看診的牙醫」模型填了不合法的時段（現在）、座標也自己編——手機 App 走手機寫回答（規則選工具）不受影響；地端模型模式待之後處理

## 2026-11-29 重算後第一名換人就說原因
- 做了：Austin 實機（三峽→國父紀念館）先推台鐵，改成公車後公車分數比台鐵高。重現：公車 939 到站時間不明時依 ADR-0010 排到最好的方案下面 1 分，約 80 秒後查到到站時間就恢復原本的分數——兩次都是當下真實資料，但畫面沒說為什麼變。問阿幫頁記住上一輪的決策（加目的地名稱），同一段行程第一名換人時在決策圖上面說哪裡變了（`public/js/agent/rank-change.js`）
- App Functions 結合：無（問阿幫頁的說明文字）
- 測試：新增 `test/rank-change.test.js` 4 項；e2e 新增兩輪重算（第二名到站時間從不明變查到）只在第二輪說一次
- 文件：UX.md 決策圖、本筆
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 公車頁「您常坐的」「您附近的站牌」、拍照查詢視窗改版
- 做了：公車頁搜尋框下面依常用公車與所在位置給建議——「您常坐的」（固定通勤、收藏、常查、最近查過；記得的上車站或離您最近的站直接顯示到站與方向）、「您附近的站牌」（最近站牌的下幾班、標出您常坐的路線、搜尋縣市預設您所在的縣市）、「最近查過」；最近查過改記次數與上車站（`public/js/bus-picks.js`）。拍照查詢視窗：修 iPhone 跑版（鎖頭圖示沒給大小撐滿視窗）、手機改成從下面升起的面板、先列「阿幫看得懂這三種」（可疑簡訊、站牌路牌、發票）、「拍照」改主要按鈕
- App Functions 結合：「您常坐的」與 Siri／捷徑的「問阿幫 307」同一份最近查過資料，之後可做「我常坐的公車還要多久」捷徑（只讀手機上的清單，不上傳）
- 測試：新增 `test/bus-picks.test.js` 4 項；e2e 新增公車頁建議、拍照視窗三種範例與鎖頭大小檢查；npm test、e2e 全過
- 文件：UX.md（公車頁、§5.0.4）、本筆
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 H 首頁示範資料改成日期旁的小標籤
- 做了：首頁不放整條示範橫幅（深色天空上太搶眼，淺色橫幅讓狀態列白字看不清楚，iOS、Android 顏色也不一致）；改成日期旁一個「示範」小標籤，點了才展開同一句說明（哪些是示範資料）；狀態列下面一律是天空。其他頁維持原本的頂端橫幅
- App Functions 結合：無（只改首頁外觀）
- 測試：npm test 全過；e2e 首頁改驗證不顯示整條橫幅、標籤點開才有說明；iOS 模擬器與 Pixel 首頁截圖對照
- 文件：HOME_REDESIGN.md §2 功能對照表、本筆
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 文件總檢、README 改寫（目標、錄影取格）
- 做了：README 最上面改成阿幫的五個目標（打開就知道現在該做什麼、判斷透明資料誠實、手機上的 AI 隱私優先、不只聊天也動手、一個核心多個出口）、「做得到的事」、四張畫面（`scripts/readme-media.js`：示範模式真的操作、Playwright 錄影、Chromium 播放錄影取格、拼成 `docs/media/*.jpg`；不加依賴）；工具表補到 41 個。請一位 agent 唯讀盤點全部文件，修掉過時與矛盾：docs/index.html（定位、版本、狀態列、首頁改版一列）、CLAUDE.md（定位、進度、浮動鍵、稱呼規則）、PRD（問題、目標、範圍、非目標、產品線）、CONTEXT（範圍、首頁、進度）、UX（輸入列、外殼英文、今天卡、首頁範例、浮動鍵、阿幫的腦袋入口、散步、鍵盤）、TESTING（數字、e2e 範圍、煙霧測試）、ARCHITECTURE（App、首頁、home-suggest）、AGENT（您、首頁快取）、BRAND（版本、首頁夜間例外、報你知例外）、CARDS（版本、入口）、ADR 索引（排序、0009 例外、0023 狀態）；文件裡描述畫面文字的「你」改「您」（prompt 原文「你是…」與口號不改）
- App Functions 結合：README「做得到的事」列出 Siri 與捷徑、鎖定畫面與動態島、主畫面小工具、行事曆與分享
- 測試：只改文件與產生畫面的腳本；lint 全過
- 文件：如上
- 下一個：H6 實機驗收（Austin）
- 卡住：無

## 2026-11-29 H5 全站稱呼改「您」
- 做了：用 JS 斷詞（espree）只改字串與樣板字串裡的「你」→「您」（約 750 處：網頁、伺服器回覆、卡片、討論串、決策圖、Android 通知與健康說明、iOS 權限說明與即時動態、App 描述）；正規表示式與註解不動。比對使用者輸入與阿幫自己輸出的正規表示式改成同時接受「你／您」（使用者打「您好」「您會做什麼」也聽得懂）。不改：使用者自己說的話（建議問題、範例）、分類器訓練資料、詐騙話術原文、寫給模型的指示（「你是阿幫」）；模型提示另加「稱呼使用者用『您』」。「你們」改「各位」或改寫。`docs/BRAND.md` §4 加規則（口號「報你知」是唯一例外）
- App Functions 結合：Siri／捷徑交給 App 後看到的回答也是「您」
- 測試：npm test 全過（測試裡比對輸出的字串與正規表示式一起改；情境集期望改「您」，textNot 兩種都擋）；e2e 164 項全過
- 文件：BRAND.md、PLAN.md
- 下一個：文件總檢、README
- 卡住：無

## 2026-11-29 H4 為何顯示此建議、快速設定住家、設為固定通勤方式
- 做了：H4a「為何顯示此建議」（H2 已有理由與用到的資訊）加上固定通勤方式列進「阿幫記得的東西」，可刪。H4b 快速設定住家：首頁「設定住家」空格（沒設住家時排在 YouBike 前面）與晚上的建議卡「現在在家？設為住家」→ 取得一次位置 → 先顯示「設為：中正區附近」（最近戶政事務所判斷區名；誤差超過 300 公尺提醒重取）→ 確定才存（共同決議 5：不一鍵直接存）。行程卡「設為固定通勤方式」：住家↔公司或學校的公車或捷運建議方案下，按了先預覽去回兩趟與預設時段，確定才存；回程上車站不知道就不寫（共同決議 B：一次建好兩趟）。首頁對話框裡的按鈕不再被首頁樣式蓋掉
- App Functions 結合：固定通勤方式存好後，就是之後 Siri「今日通勤」「今日返家」要用的那條路
- 測試：npm test 全過（commuteFromTrip、記得的東西、晚上設定住家）；e2e 新增 2 項（快速設定住家、設為固定通勤方式，用固定的行程卡真的按）
- 文件：CARDS.md（行程卡新動作）、HOME_REDESIGN.md §8、PLAN.md；sw.js v1.3.75
- 下一個：H5 全站「您」
- 卡住：無

## 2026-11-29 H3 拿掉分頁列：輸入列與問阿幫浮動鍵
- 做了：依頁面矩陣（`public/js/tabs.js` `chromeOf`）：首頁用自己的輸入列；全部服務、提醒、個人底部是輸入列（全部服務多一排「您可能想問」）；內容頁（公車、鐵道、附近、各資料頁、收藏、阿幫的腦袋）右下角藍鵲「問阿幫」浮動鍵（同一個 `#abang-fab`：拉出同一段對話、長按用說的）；問阿幫、防詐、設定、隱私不放。首頁以外都有返回；Android 返回鍵有上一頁就回上一頁、沒有回首頁，只有首頁才離開 App（第十九輪：不寫死回首頁）。泡泡從輸入列或浮動鍵上方冒出；鍵盤打開時收起提示列與浮動鍵。問阿幫頁輸入區不再為中央鍵多留空白
- App Functions 結合：輸入列的相機、麥克風跟 Siri「問阿幫」是同一個入口；浮動鍵長按用說的照舊
- 測試：npm test 全過（頁面矩陣、返回鍵改寫）；e2e 分頁列相關 28 處改寫
- 文件：UX.md §3.0.1、PLAN.md、CLAUDE.md 目錄；sw.js v1.3.74
- 下一個：H4a 為何顯示此建議、H4b 快速設定
- 卡住：無

## 2026-11-29 H2 新首頁「夜色與光」
- 做了：首頁重寫（`public/js/pages/home.js`、`home-sky.js`、`home-data.js`、`css/home.css`）：依台灣時間變化的天空與台北 101、手機上的 AI 核心只連這次用到的訊號、金色頭腦（點了浮出引擎名稱，再點進阿幫的腦袋）、一張「現在的建議」卡（`core/home-suggest.js`；出發地切換〔固定地點｜目前位置〕、路線列、讀數、「按下後」、其他建議、為何顯示此建議）、即時資料兩格（打開時最多查 2 個交通即時資料）、依時段排的服務列（防詐在前 8）、只列這支手機做得到的「更多功能」、底部「您可能想問」＋輸入列（相機、麥克風直接開問阿幫的相機與語音）。散步建議就是原本的散步小卡（走過去、今天不用、示範、MyDrama 連結）。首頁不畫標題列與分頁列（右上提醒、個人鍵）；狀態列用淺色圖示（Capacitor 內建 SystemBars，不加依賴）。完整進場一天一次，減少動態全關。手機橫放兩欄。修了：辦公日曆別天的答案不用（快取跨午夜）、捷運沒查也是「依時刻表」、第二段公車寫「按了再查」不算查不到、沒定位時天氣寫明「台北車站附近」、「沒設住家」排到散步與明日提醒之後
- App Functions 結合：「更多功能」依平台據實列出 Siri／捷徑、主畫面小工具、鎖定畫面倒數、行事曆與分享、拍照；輸入列的相機、麥克風就是 App Intents「問阿幫」的同一個入口
- 測試：npm test 1683 項全過（新增 `test/home-data.test.js`、home-suggest 補 3 項）；test:clock 全過；e2e 162 項全過（首頁、提醒、服務、健康、橫放等 29 項照新版面改寫）
- 文件：UX.md §3.0、HOME_REDESIGN.md §2、§3、PLAN.md；sw.js v1.3.73
- 下一個：H3 輸入列取代分頁列
- 卡住：無

## 2026-11-29 H1 首頁建議規則 `core/home-suggest.js`
- 做了：`homeSuggest(snapshot)`：十條互斥規則（安全 > 進行中 > 新手 > 今日通勤 > 今日返家 > 末班車 > 返家路線 > 散步 > 明日提醒 > 一般），回傳決策、出發地、路線列、讀數、主按鈕與「按下後」、其他建議、核心要連的訊號（最多 4 個）、理由。出發地：手動切換永遠優先，沒切換時離固定地點超過 800 公尺自動改目前位置。班次：捷運一律「依時刻表」；班距拿得到且下一班 > 班距 × 1.5 才說「班次間隔較長」；不寫延誤分鐘；查不到就說查不到。`homeAsks()`：接續上次（24 小時內）→ 這次建議的追問 → 天氣空品垃圾車 → 時段預設，去重最多 5 個。函式不讀時鐘
- App Functions 結合：決策的 `kind`（commute、home、late）之後就是 App Intents「今日通勤」「今日返家」的參數，Siri 問到的答案跟首頁同一份規則
- 測試：npm test 1673 項全過（新增 17 項）；test:clock 五個時段全過
- 文件：HOME_REDESIGN.md §3、§4、§8、PLAN.md、CLAUDE.md 目錄
- 下一個：H2 新首頁畫面
- 卡住：無

## 2026-11-29 H0 首頁改版「夜色與光」：規格、ADR、原型
- 做了：Austin 說首頁「很傳統」，經三位設計原型、兩位 UX 審查與多輪意見後採用設計 A「夜色與光」。寫 ADR-0023（首頁夜間天空是淺色原則的首頁例外、底部輸入列取代分頁列、解凍只限本次改版）、`docs/HOME_REDESIGN.md`（功能對照表、建議規則優先序、`ContextSnapshot` 契約、頁面矩陣、出發地切換、「您可能想問」來源、固定通勤方式、班次寫法、分期 H0～H6）；原型放 `docs/prototypes/home-night-light.html`（依第十九輪修正：捷運標「依時刻表」、不寫延誤分鐘）；協作紀錄第十七～十九輪
- App Functions 結合：「更多功能」只列這支手機做得到的系統能力（Siri／捷徑、主畫面小工具、鎖定畫面倒數、行事曆與分享、拍照、散步提醒）；建議卡的主按鈕就是之後 App Intents 的「今日通勤」「今日返家」
- 測試：只改文件
- 文件：ADR-0023、adr/README、HOME_REDESIGN.md、PLAN.md（H 區塊、狀態看板）、UX.md §1、collab 第十七～十九輪、PROGRESS.md
- 下一個：H1 `core/home-suggest.js`
- 卡住：無

## 2026-11-28 收掉首頁「這個時段常用」
- 做了：Antigravity 第十六輪：首頁一鍵捷徑太多（今天卡的問題、主視覺範例、這個時段常用），使用者看到的是一堆重複的按鈕、不是聰明的助手。Austin 決定收掉「這個時段常用」（#260 加的兩格）；下面的格子本來就不動，常用的入口照舊在今天卡的問題與格子裡
- App Functions 結合：無
- 測試：npm test 全過（拿掉 `pinnedTiles` 的測試）；e2e 全過
- 文件：UX.md、PROGRESS.md；sw.js v1.3.72
- 下一個：V10 實機驗收（Austin）
- 卡住：無

## 2026-11-28 大字模式＋回家模式（第十五輪）
- 做了：跟 Antigravity 第十五輪定（它排第一的「行程分享給家人」M16-01 早就有了：行程卡「分享」「傳給我媽」）。①大字模式（`public/js/big-text.js`）：長輩模式先做輕量的「字放大」開關（Antigravity：整套長輩模式太早維護兩套 UI）——整頁放大 15%（CSS zoom，版面跟著重排、不左右捲），「設定與隱私 → 顯示」與「我的」都能開關，只存在這支手機。②回家模式（今天卡）：週末、放假的傍晚有設家也給「回家怎麼走」；上班日傍晚沒定位但設了公司，按鈕寫「從公司回家怎麼走」（看得出起點）；一樣是按了才查（問阿幫的連結），今天卡不自動查、不先要定位（Antigravity：不吃額度、不偷要 GPS）
- App Functions 結合：「回家怎麼走」就是 Siri／捷徑最常用的一句；大字模式是系統字級之外的 App 內開關
- 測試：npm test 全過（`test/today.test.js` 新增 1 項、改 1 項）；e2e 新增大字模式 1 項
- 文件：UX.md、PROGRESS.md；sw.js v1.3.71
- 下一個：iPhone 接回來時裝實機；長輩模式其餘（只留五件事）等核心體驗收斂
- 卡住：無

## 2026-11-28 Android 通知列的出發倒數
- 做了：iPhone 鎖定畫面出發倒數（#261）的 Android 版，讓 Pixel 也看得到。同一個 `abang:reminder-rail` 事件（台鐵、高鐵、末班車的出門提醒）：通知列一則「出發倒數・台鐵 2241」＋「19:52 出門，趕 20:17 從臺北開的車（往臺中）」，系統倒數（`setUsesChronometer`＋`setChronometerCountDown`）自己走——不用前景服務、不連網、沒有聲音；出門時間過 1 分自動消失（`setTimeoutAfter`），之後由原本排好的出門通知「該出門了」接手；提醒取消就收掉。`AbangWatchPlugin`（Android）加 `startLeave`／`stopLeave`；`leave-activity.js` 改成 iOS 與 Android 都掛。Pixel 實機：`startLeave` 回 ok、`dumpsys notification` 看到標題、倒數旗標與內文；`stopLeave` 後消失 ✅
- App Functions 結合：Android 上「不用打開 App」看出門倒數；之後可以接 Android 16 的 Live Updates（進度型通知）
- 測試：npm test 全過；Android 建置、安裝 ✅
- 文件：UX.md、PROGRESS.md；sw.js v1.3.70
- 下一個：iPhone 接回來時裝實機
- 卡住：無

## 2026-11-28 iPhone 鎖定畫面的出發倒數（即時動態）
- 做了：Antigravity 第十四輪：iOS 主畫面小工具要 App Group（個人團隊開不了），改走 Live Activity——資料由 App 直接交給 ActivityKit，不需要 App Group。行程卡設了台鐵、高鐵、末班車的「提醒我出門」（`abang:reminder-rail` 事件）時，iPhone 鎖定畫面與動態島倒數到該出門的時間：「阿幫・出發倒數」、走路圖示、「19:20 出門，趕 19:45 從臺北開的車（往臺中）」「照時刻表算的・不用連網也會倒數」；時間到「該出門了」，過了開車時間「這班可能已經開走了，打開阿幫看下一班」。提醒取消（或換時間）就結束；同一時間只有一個。沿用到站提醒的 Widget Extension：`AbangWatchAttributes` 加 `kind`（bus／leave），外掛加 `startLeave`／`stopLeave`，到站提醒與出發倒數各自開關、互不結束對方。iOS 模擬器實測：動態島「🚶 台鐵 2241　11:53」、鎖定畫面卡片如上 ✅
- App Functions 結合：這就是 iPhone 上「不用打開 App」的入口；之後 Siri「我要出門了嗎」可以讀同一個倒數
- 測試：npm test 全過（`test/leave-activity.test.js` 新增 3 項）；iOS 建置 ✅、模擬器上開與關 ✅
- 文件：UX.md、PROGRESS.md；sw.js v1.3.69
- 下一個：實機（iPhone 接回來時）裝一次；颱風停班停課等 Austin 決定是否申請 NCDR 會員
- 卡住：無

## 2026-11-28 出發倒數＋首頁「這個時段常用」
- 做了：Antigravity 第十四輪排第二、三。①行程卡出發倒數（`public/ui/cards/cards/trip.js` `leaveCountdown`、`leaveBlock`）：照時刻表的建議方案（台鐵、高鐵、國道客運有 `leaveAt`），今天、90 分鐘內，在方案最上面跳大字「12 分鐘後出門」＋「19:00 出門，趕 19:25 開的車」，每 30 秒更新；剩 5 分以內「該出門了」（橘），過了「出門時間過了 N 分：這班可能趕不上，問阿幫下一班」（紅），過 15 分不再顯示。有估算的（到車站的時間、票價是估的）不跳倒數，只寫「建議最晚 19:00 出門・趕 19:25 開的車（到車站的時間是估的，早一點更穩）」——Antigravity：用猜的倒數會害人遲到。②首頁「這個時段常用」（`pinnedTiles`）：只放兩格、放在防詐上面，下面的格子位置不動（不整頁洗牌，保留肌肉記憶）；上班日早上公車、捷運，傍晚公車、垃圾車，深夜捷運、藥局，白天天氣、YouBike，放假的早上天氣、藥局；辦公日曆查到後跟著日子換（補班日、連假）
- App Functions 結合：出發倒數是之後 iOS Live Activity（鎖定畫面、動態島，不需要 App Group）最適合的內容；「這個時段常用」就是 App 捷徑（長按圖示）的候選
- 測試：npm test 全過（`test/cards-trip.test.js` 新增 1 項、`test/today.test.js` 新增 1 項）
- 文件：UX.md、CARDS.md、PROGRESS.md；sw.js v1.3.68
- 下一個：出發倒數上 Live Activity
- 卡住：颱風停班停課——官方即時來源（NCDR 示警 RSS，AlertType=33）要會員登入，等 Austin 決定是否申請（PLAN.md M1 待驗證表）

## 2026-11-28 問阿幫的開場：接上首頁今天卡
- 做了：Antigravity 第十四輪排第一。以前打開問阿幫是一排小建議＋一大片空白，跟首頁今天卡斷開。現在還沒問之前，對話區先放三樣東西（`public/js/agent/opening.js`）：①阿幫一句話＋提醒（跟今天卡同一個 todayPlan）；②「你可能想問」：今天卡的問題做成大按鈕；時段與天氣的其他建議照舊在輸入框上方，不重複；③「我可以幫你」：怎麼去最快、天氣空品、看病藥局、去政府辦事、生活小事、可疑訊息，一格一個例句，可疑訊息直接到防詐頁。第一個問題送出就收起來。資料用首頁查好的；沒經過首頁就查一次，用同一份 10 分鐘快取
- App Functions 結合：Siri「問阿幫」開 App 時看到的是同一個開場
- 測試：npm test 全過（`test/agent-opening.test.js` 新增 4 項：例句阿幫都查得到）；e2e 新增 1 項
- 文件：UX.md、協作文件第十四輪、PROGRESS.md；sw.js v1.3.67
- 下一個：(b) 行程卡出發倒數（確定的時間才跳倒數，估的寫「建議最晚 XX:XX 出門」）；(e) 首頁依時段置頂 1～2 格
- 卡住：iOS 主畫面小工具要付費開發者帳號（App Group），等 Austin

## 2026-11-28 降級與錯誤文案總檢
- 做了：Antigravity 第十三輪排第二：首頁今天卡會自動打 API，額度滿或連不上時要好看；這輪新增的「查不到≠沒有」、額度退避、決策圖「暫缺」要統一語氣。原則（第四輪起）：說清楚少了什麼、不說成沒有、給現在就能做的事，不說「稍後再試」（不開空頭支票）。改了 20 處：TDX 額度不知道重置時間時說「額度每分鐘重算，約一分鐘後再問」；台鐵換車查不到說「這次查不到（不是沒有車）」；公車頁「這次查不到（不是沒有車）；可以再試一次，或問阿幫改搭其他方式」；AI 模型出錯「阿幫這次沒想出來（AI 模型沒有回應）；可以再問一次，或換個說法」；查太久「把問題拆小一點再問」；語音「再按一次麥克風」；定位「再試一次；也可以直接說地點」；健康資料、設定頁、卡片「這次沒更新到・下面是 {time} 的資料」；示範模式的短劇、護照、我的E政府、戶政（給 1996 內政服務專線）、國道路況、行程。防詐（已交給另一個團隊）不動
- App Functions 結合：Siri／捷徑拿到的也是同一套說法（錯誤訊息從核心層出來）
- 測試：npm test 全過；`test/errors.test.js` 新增 1 項守門（13 個檔案裡使用者看得到的字不出現「稍後再試／再問／再查」）
- 文件：PROGRESS.md；sw.js v1.3.66
- 下一個：iOS 小工具（先確認開發團隊能不能開 App Group）；颱風停班停課資料來源驗證
- 卡住：無

## 2026-11-28 主畫面小工具「阿幫・今天」（Android）
- 做了：Austin 說 Android 上看不出改變；今天卡的 App Functions 後續先做最有感的：Pixel 主畫面小工具。`AbangTodayWidget`（AppWidgetProvider、RemoteViews，不加依賴）顯示上次打開阿幫時今天卡算好的日子、阿幫一句話、最多兩個提醒（帶傘、冷熱、口罩），底下「18:30 打開阿幫時的資料・點一下看最新的」；點了打開 App。跟今天卡同一個原則：不在背景更新、不連網、不讀位置（`updatePeriodMillis=0`，只有 App 首頁算完時 `AbangSystem.setTodayWidget` 更新）；只送文字，不送依據、常用地點、座標。「我的」加「放到主畫面：阿幫・今天」（`requestPinAppWidget`：系統畫面按「新增」才放，ADR-0021 同一個原則；桌面不支援就說長按桌面找小工具）與「阿幫記得你」入口。Pixel 實機：安裝、打開 App 後小工具資料已寫入（`shared_prefs/abang_widget.xml`），系統已登記這個小工具；放到桌面要 Austin 自己按
- App Functions 結合：這就是 App Functions 的第一個主畫面入口；iOS 小工具（WidgetKit extension、App Group 共用資料）列為下一步
- 測試：npm test 全過（`test/today.test.js` 新增 1 項：只送文字、不送地點）；Android 建置與安裝 ✅
- 文件：UX.md §3.1、PLAN.md、PROGRESS.md；sw.js v1.3.65
- 下一個：iOS 小工具；降級與錯誤文案總檢
- 卡住：把小工具放到桌面要 Austin 在 Pixel 上按一次（我的 →「放到主畫面：阿幫・今天」）

## 2026-11-28 快打烊提醒：現場常提早停止掛號、抽號
- 做了：Antigravity 第十三輪提的「台灣人第一週就會撞到的坑」：表定 17:00，現場常在打烊前 20～30 分鐘就停止掛號或抽號碼牌，16:40 說「趕得上」人跑過去被擋，信任感歸零。資料沒有各家的確切時間（健保署只登記上午、下午、晚上；戶政據點沒有營業時間），所以只說「快到尾聲，先打電話」，不說幾點停止。`core/closing.js`（伺服器與卡片共用）：①診所這個時段剩不到 45 分鐘（上午 11:15 起、下午 17:15 起、晚上 21:15 起）`closingSoon`，一句話改說「上午的看診快結束了，診所常在結束前 20～30 分鐘就停止掛號，出發前先打電話問還收不收」，卡片一條橘色提醒（每 10 分鐘重算）；②戶政上班日 16:15～17:00 `today.closing: 'soon'`、17:00 以後 `'over'`（多數 5 點下班，部分有夜間延時），一句話與卡片都說；問別的日子不說
- App Functions 結合：Siri／捷徑「附近有開的診所」「戶政今天有上班嗎」快打烊時一樣先提醒打電話
- 測試：npm test 全過（`test/closing.test.js` 新增 4 項）
- 文件：MCP_TOOLS.md（clinic_search、gov_office_nearby）、CARDS.md、PROGRESS.md
- 下一個：降級與錯誤文案總檢

## 2026-11-28 主動助手第一版：首頁「今天」卡＋「阿幫記得你」
- 做了：Austin 說「讓版本看起來有大改動」（Pixel 上看不出最近幾輪：多半在伺服器）；跟 Antigravity 第十三輪定：打開 App 第一眼就感覺「阿幫變主動、記得你」。①首頁第一張「今天」卡（`public/js/today.js`）：日子（辦公日曆：上班日、補班日、週末、放假・節日，經 `gov_office_nearby`，不新增工具）× 時段 × 常用地點 × 天氣空品 → 阿幫一句話、帶傘／雨衣／口罩／冷熱提醒、一兩個馬上能按的問題（上班日早上「今天怎麼去公司」、傍晚「回家怎麼走」、深夜末班車、週末出去走走）；三種情況（通勤版、輕量版邀請設定、沒看完引導不顯示）；查不到天氣照實說。②「依據」點開「阿幫記得你」抽屜（`public/js/memory-sheet.js`）：常用地點、預設地區、交通習慣、上次的對話、提醒，一項一項忘掉（按兩下）。③沒定位時「現在」改用預設地區查（以前一律台北車站附近）。只在前景算、不推播、不追蹤位置（Antigravity 的隱私底線：主動通知與背景定位一定先問）
- App Functions 結合：「今天」卡的內容就是之後 iOS 小工具／Android 一覽（Glance）與 Siri「阿幫，今天怎麼樣」最適合的來源（同一個純函式）；列為後續
- 測試：npm test 全過（`test/today.test.js` 新增 13 項）；e2e 新增「今天」卡一條龍、降級時說「天氣這次查不到」
- 文件：UX.md §3.1、PLAN.md、協作文件第十三輪、PROGRESS.md；sw.js v1.3.63
- 下一個：降級與錯誤文案總檢（Antigravity：首頁第一張卡會自動打 API，額度滿或連不上時要好看）；打烊前 30 分鐘提早停止掛號的提醒；颱風停班停課資料來源驗證
- 卡住：無

## 2026-11-28 Q-7「去信義」：有了行政區後衝突消失
- 做了：Q-7 一直卡著等 Austin：PM 期望「先猜信義商圈並問」，審查 #121 建議 a「附近只有一個候選就直接用、不問」。有了行政區（#249）後，「信義」附近不再只有信義商圈——還有臺北市信義區，照 #121 的規則本來就該問，結果剛好是 PM 的期望（也是 Antigravity 第十一輪的建議：多義地點列出來讓人選）。作法：跟區同名、但不直接當區的常見短名（信義、中山、中正…），或全台不只一個的區，加進同名候選；「士林」只有一個區、也不是常見短名，問路照舊走士林夜市。「去信義」：先用信義商圈算（標猜的），問「你要去哪個「信義」？」（信義商圈／台北市信義區／基隆市信義區／南投縣信義鄉）；「去中正」同理（中正紀念堂／台北市中正區）；「去中山」照舊直接捷運中山站（候選太多不問）。情境集現在沒有任何 known／todo。手機尺寸截圖給 Austin
- App Functions 結合：Siri／捷徑「去信義」會先算再問
- 測試：npm test 全過；Q-7 從 known 變正式驗收；`test/ask-q.test.js` 的「去中正」改成要問
- 文件：PLAN.md（V2-1）、PROGRESS.md
- 下一個：F 語音地名提示（ADR-0022 第 1 點）；降級與錯誤文案總檢
- 卡住：無（Austin 仍可推翻：要改回「直接排信義商圈」只要把信義加回不出題的名單）

## 2026-11-28 首次使用體驗巡檢（I）
- 做了：第十二輪 Antigravity 排第二：「每個台灣人都想用」取決於安裝後前兩分鐘。清掉本機資料、手機尺寸當新使用者走一遍（介紹 → 定位按「先不要」→ 預設地區 → 首頁 → 點建議問題 → 第一個答案）。主流程順，第一個答案（附近公車站）幾秒就出來；找到三個卡點並修：①預設地區那步，區的選單在還沒選縣市時是空白的——查出是 `Number('')` 為 0，被當成選了第一個縣市；改成顯示「先選縣市」②停用的「儲存」看起來跟可以按一樣（新使用者以為按了沒反應）：停用的按鈕一律變淡 ③定位那步說「不給也能用，只是要自己說從哪出發」，改成預告下一步「下一步選一個預設地區，或問的時候直接說地點」
- App Functions 結合：無（首次引導）
- 測試：e2e 首次引導加 3 個斷言
- 文件：PROGRESS.md；sw.js v1.3.62
- 下一個：G Q-7 給 Austin 的可切換提案（Antigravity 排第三）

## 2026-11-28 王牌場景一條龍 e2e（P2-6）
- 做了：第十二輪 Antigravity 排第一：17 個 PR 合併後最怕「單點都過、串起來斷」。把四條王牌場景寫成 e2e 一條龍：①通勤：下雨又趕時間怎麼去 → 決策圖帶出「你說的」狀態、行程卡 → 回首頁公車一直不來 → 泡泡直接說 B 方案 → 按了用最新資料重查 ②看病：附近有開的小兒科 → 診所卡片 →「那明天早上呢」③出門一張卡：要出門了 → 天氣空品一張卡、問要去哪 → 回答目的地排行程 ④去政府辦事：換身分證要帶什麼 → 勾出門前檢核表。四條第一次就全過；截圖 `phone-flagship-*.png`，之後實機照這四條走一遍
- App Functions 結合：四條也是 Siri／捷徑最常用的入口（怎麼去、找診所、出門建議、要帶什麼），實機驗證時一起走
- 測試：e2e 新增 4 項
- 文件：PROGRESS.md、協作文件第十二輪
- 下一個：I 首次使用體驗巡檢（Antigravity 排第二）
- 卡住：無

## 2026-11-28 目的地是一整區：說是概略位置
- 做了：Antigravity 第十一輪的風險：區的代表點是戶政事務所，不一定在交通樞紐旁，當目的地可能算出不實用的路線。行程卡已標「（概略位置）」；回答最後再補一句「（新北市新莊區是一整區，先用概略位置算；說要去哪裡可以算得更準。）」（規則與模型模式都補，已經說了不重複；英文同步）
- App Functions 結合：Siri／捷徑「去新莊」的回答也會說是概略位置
- 測試：npm test 全過（`test/towns.test.js` 新增 1 項）
- 文件：PROGRESS.md
- 下一個：ADR-0022 第 1 點（語音辨識提示，要實機）
- 卡住：無

## 2026-11-28 生活圈地名（景美、大坪林、民生社區…）
- 做了：Antigravity 第十一輪提醒：景美、天母、公館是生活圈不是行政區，365 區的清單查不到。補 8 個常說的生活圈地標（景美、民生社區、南勢角、七張、大坪林、關渡、貓空、竹圍；座標用捷運站附近的近似值，跟其他地標一樣待校對；公館、天母原本就有）。補的時候發現「去大坪林」被當成坪林區（區短名比到詞的中間）：沒縣市、沒詞尾的區短名，前一個字要是句首、「去到從在」或標點才算；「地標優先」改成地標寫法以區短名開頭才算（士林夜市；大坪林只是結尾一樣）
- App Functions 結合：Siri／捷徑「去景美」「去大坪林」
- 測試：npm test 全過（`test/towns.test.js` 新增 1 項）
- 文件：PROGRESS.md
- 下一個：區名當目的地時總結提醒「到了再說要去哪裡，可以算得更準」；ADR-0022 第 1 點（語音辨識提示，要實機）
- 卡住：無

## 2026-11-28 阿幫聽得懂行政區名（「去新莊」「汐止會下雨嗎」）
- 做了：寫 ADR-0022 時發現更根本的落差：「去新莊」（正確的字）規則模式回功能清單、`find_place` 對新莊／汐止／景美都查不到——內建地標只有景點與車站。跟 Antigravity 第十一輪定案：①`core/data/towns.json` 365 區（`scripts/build-towns.js` 從內政部戶政事務所據點產生，跟預設地區同一套代表點）②`find_place` 地標找不到才查區，名稱標「（概略位置）」（Antigravity：代表點是戶政事務所，不寫「區公所附近」）③「區、鄉、鎮」結尾區名優先 ④問路時地標優先（「中山」捷運中山站、「士林」士林夜市）⑤跟路名、日常用語撞的雙字短名要有詞尾（「成功嶺」不是成功鎮、「和平東路」不是和平區）⑥「捷運內湖站」「士林站」是車站不是區 ⑦同名的區（中正區、東區）用同名流程：先用最近的算、出題確認 ⑧「基隆中正區」「新北新莊」直接命中。順手：main 上「從台北車站去北門」被解析成臺北車站到臺北車站（測試碰巧過），補了地標「北門（承恩門）」
- App Functions 結合：Siri／捷徑「去新莊」「汐止會下雨嗎」以前回不出來，現在可以
- 測試：npm test 全過（`test/towns.test.js` 新增 3 項）
- 文件：MCP_TOOLS.md（find_place）、協作文件第十一輪、PROGRESS.md
- 下一個：生活圈別名（景美、天母、公館——不是行政區，Antigravity 提醒）；ADR-0022 第 1 點（語音辨識提示，要實機）
- 卡住：無

## 2026-11-28 趕不趕得上那班車（C）
- 做了：Antigravity 第六輪建議的 B 方案第三個觸發「前段延誤接不上台鐵／高鐵／末班車」，第九輪定設計（阿幫不知道使用者走到哪，又不追蹤位置）：行程卡設出門提醒時，台鐵、高鐵、末班車的方案多記那一班與上車站（不含位置）；提醒響後（App 開著，或響後 10 分鐘內打開 App）浮動阿幫問一次「該出門囉！要我用一次位置幫你看還趕不趕得上 10:35 的高鐵嗎？」〔用一次位置幫我看〕〔已出門／不用〕。按了才定位一次 → `plan_trip` 算到車站 → 留緩衝（高鐵 8、台鐵 5 分，Antigravity：估太樂觀會害人錯過末班車）判斷來得及／很趕／趕不上；趕不上查時刻表給下一班，末班過了給叫車預估（標預估、以叫車 App 為準）；沒拿到位置照實說（不用預設地區）。一般班次不問。提醒模組用事件通知（不互相引用）；真的顯示出去才記成問過（App 剛啟動、浮動阿幫還沒好時下一次再問——實測抓到的）。手機尺寸實測：「很趕：到台北約 23 分，只剩 7 分緩衝，現在就出發」
- App Functions 結合：iOS／Android 的出門提醒通知點開 App 就看到這一問；之後可以把「幫我看」放進通知的動作按鈕（要原生，列為後續）
- 測試：npm test 全過（`test/catch-train.test.js` 新增 5 項）
- 文件：UX.md、PLAN.md、協作文件第九輪、PROGRESS.md；sw.js v1.3.61
- 下一個：同音字容錯 ADR 草稿（Antigravity 同意先寫）
- 卡住：無

## 2026-11-28 去政府辦事：出門前檢核表（T-CHECKLIST）
- 做了：Antigravity 第七輪的點子——在不能代填、代預約之前，把應備文件變成可勾選清單，零個資就能減少補件白跑。「去政府辦事要帶什麼」卡片：host 有 `checklist` 時每條文件是勾選框（22px、整列可點），上面「出門前檢查：已備好 2／6 項（勾選只存在這支手機）」，全勾「都備好了，可以出門！」；勾過的劃線變淡。只存項目編號（不存文件內容）在手機，30 天沒動清掉、最多 20 份；清除本機資料一起清。Claude（MCP Apps）沒有 `checklist` 照舊列清單。測試抓到一個邊界錯誤（剪到 20 份後又加一份變 21）已修。手機尺寸實際操作截圖
- App Functions 結合：Siri／捷徑「換身分證要帶什麼」打開 App 後就能直接勾
- 測試：npm test 全過（`test/gov-checklist.test.js` 新增 2 項）
- 文件：CARDS.md（gov-service、Host）、PLAN.md T-CHECKLIST、PROGRESS.md；sw.js v1.3.60
- 下一個：C 趕不上下一段轉乘；同音字容錯、中途停靠的 ADR 草稿
- 卡住：無

## 2026-11-28 預設地區：沒開定位也能用（T-HOMEAREA）
- 做了：Antigravity 第七輪點出「首次使用拒絕定位」的連鎖斷層（天氣、去機場、附近藥局一起卡住，或一律從臺北車站算），第八輪定設計：①改名「預設地區」（不叫「平常在的地方」，避免像在追蹤）②縣市＋區兩層選單、六都置頂（長輩不打字、避開台／臺與同名區）③「用目前位置帶入」只抓這一次、換成行政區 ④沒權限或定位服務關著才用，暫時抓不到照舊可重試 ⑤文案「未取得目前位置，先依你設定的預設地區（大安區）查詢；隨時可在設定調整。」⑥不放進常用地點。區的代表點＝那一區的戶政事務所座標（內政部開放資料，M16-04b 已在用；不另外下載、不加依賴）：`areaOf`／`areasOf` 解析各種所名（區所、辦公室、辦公處、沒寫「區」），真實資料 365 區；`/api/v1/areas`。手機送預設地區時伺服器叫它「預設地區（臺北市大安區）」，不說成「你的位置」；規則與模型模式的回答第一句都說清楚。首次引導、設定頁、拒絕定位問藥局與去台北101，手機尺寸實際操作截圖
- App Functions 結合：Siri／捷徑查「附近藥局」時，沒開定位的人也有結果（用預設地區，並說清楚）
- 測試：npm test 全過（`test/home-area.test.js` 新增 3 項）
- 文件：UX.md、PLAN.md T-HOMEAREA、設定頁隱私說明、協作文件第八輪、PROGRESS.md；sw.js v1.3.59
- 下一個：C 趕不上下一段轉乘；T-CHECKLIST 出門前檢核表
- 卡住：無

## 2026-11-28 決策圖：這次資料沒來標「暫缺」（T-DG-GRAY）
- 做了：Antigravity 第四輪：查不到的方案要在決策圖上看得到。決策圖原本就把沒列入的方式畫成灰色虛線、標「沒列入」，但「公車系統這次連不上」跟「附近沒有捷運站」都叫「沒列入」，看不出阿幫是沒查到還是不考慮。`dataMissing()`：`unavailable`、TDX 額度用完、查詢失敗、連不上 → 節點標「暫缺」（No data）、圖下「公車這次資料暫缺：…」、讀屏「這次資料暫缺」；查過真的沒有直達車、太遠、附近沒站照舊「沒列入」。手機尺寸畫圖截圖確認
- App Functions 結合：無（畫面）
- 測試：npm test 全過（`test/dg-details.test.js` 新增 1 項）
- 文件：UX.md、PLAN.md T-DG-GRAY、PROGRESS.md；sw.js v1.3.58
- 下一個：D P1-4 小擴充（下雨不騎車、早到緩衝）；T-HOMEAREA
- 卡住：無

## 2026-11-28 模型模式也「先猜一個算給你看、再問」（Antigravity 第七輪 A）
- 做了：第七輪雙方同意下一階段先做 A：上線用的是模型模式，地端模型評測（227／260）沒過的多是「先猜再問」類——去機場、同名地點、票價沒說起站、拒絕定位問天氣、公車。模型模式原本只接 `planAsk` 的 `stop`（`askFirst`），去機場、同名地點刻意改成直接反問；現在拿到位置後跑同一個 `planAsk`：`after` 由程式用猜的先查、查完程式出題、告訴模型題目已經問了。補預抓：沒定位問天氣先看臺北車站附近、沒定位問公車先看台北、票價有起訖站先查。Antigravity 的風險「前提被吞掉」用程式擋：`mustSay` 補「先用「X」算給你看：」「從離你最近的「X」站算：」。地端模型重跑之前沒過的 22 題 → 16 題通過；再修 Q-2（票價最近的站）、Q-16（沒定位問公車）、Q-35（接著改叫車沿用猜的機場）。Q-7 是等產品負責人的已知衝突；Q-22 是防詐 profile（已交給另一個 MCP 團隊）
- App Functions 結合：Siri／捷徑「去機場」也會先用最近的機場算給你看，不用先回答一題
- 測試：npm test 全過（`test/ask-q.test.js` 改 1 項、新增 1 項）；地端模型情境重跑
- 文件：AGENT.md、PLAN.md（新增 T-CHECKLIST、T-HOMEAREA、T-DG-GRAY）、協作文件第七輪、PROGRESS.md
- 下一個：B 決策圖畫出查不到的方案（灰色）；出門前檢核表、首次使用問平常在哪一區（Antigravity 第七輪的點子）
- 卡住：Q-7 等 Austin；Q-22 轉交防詐 MCP 團隊

## 2026-11-28 P1-5 v2 行程中出狀況主動給 B 方案
- 做了：與 Antigravity 第六輪討論。原本公車一直不來時阿幫問「要我幫你改其他方式嗎？」，按了才重問。現在剛規劃過行程（25 分鐘內）時，泡泡直接說 B 方案：在手機上用同一份 `decide.js` 重算（`core/b-plan.js`，排除那條公車、出發改成現在，不打 API）。時間不太會變的（捷運、步行、台鐵、高鐵、客運）說幾點到、比原本晚幾分（3 分內「時間差不多」），附「依剛才查的資料」；會變的（公車、YouBike、叫車）只說「可以改」，按了才查（Antigravity：動態的不給「就這樣」）。台鐵高鐵那班已開走的不列；資料超過 25 分就照舊問。按「改坐捷運」先取消舊公車的到站提醒（Antigravity：避免殘留舊提醒），再用最新資料重查那種方式；「不用」收起；同一個提醒只推一次。末班已過一樣適用。手機尺寸實際操作：泡泡「601 一直沒來。可以改坐捷運（板南線轉淡水信義線），大約 15:25 到（時間差不多；依剛才查的資料）。」→ 按下送出「改坐捷運去台北101」重新規劃
- App Functions 結合：iOS 即時動態／Android 常駐通知顯示「公車一直沒來」時，打開 App 就看到 B 方案泡泡；之後可以把 B 方案放進通知的動作按鈕（要原生，列為後續）
- 測試：npm test 全過（`test/b-plan.test.js` 新增 5 項）
- 文件：UX.md、PLAN.md、協作文件第六輪、PROGRESS.md；sw.js v1.3.57
- 下一個：趕不上下一段轉乘；決策圖畫出查不到的方案（灰色）
- 卡住：無

## 2026-11-28 示範客運改成轉運站之間才有
- 做了：Antigravity 第五輪：示範的「國道客運示範 A」時間票價怪，修資料、不要拿掉（拿掉會讓示範與正式邏輯脫鉤）。原本任兩點只要直線超過 15 公里就假設 400 公尺外有直達客運、每 30 分一班（台北車站→淡水老街也有、高鐵桃園站→台北101 推了客運）。改成兩端 1.5 公里內都有客運轉運站（台北、市府、板橋、基隆、桃園、中壢、新竹、台中、朝馬、嘉義、台南、高雄、宜蘭、羅東、桃園機場）才有示範班次，上下車在轉運站、走路照實算；票價改用行程規劃估客運的同一個公式（起跳 70 元＋道路公里 × 1.2 元：台北101→台中 265 元、台北→機場 110 元）。結果：高鐵桃園站→101 推高鐵、台北車站→淡水推捷運
- App Functions 結合：無（示範資料）
- 測試：npm test 全過（`test/intercity.test.js` 新增 1 項）
- 文件：PROGRESS.md
- 下一個：P1-5 v2 行程中 B 方案（App 內）；決策圖畫出查不到的方案（灰色）
- 卡住：P0-1＋F1 等 Austin

## 2026-11-28 P1-3(b) 高鐵／台鐵進出站接真實捷運
- 做了：與 Antigravity 第五輪的共識。高鐵、台鐵方案的進出站，原本超過步行距離一律「市區公車／捷運約 N 分（估算）」；改成兩端 1.2 公里內都有捷運站、已存路網找得到路線時，接一段真實捷運（坐哪條線、往哪、幾站、在哪轉），沿用捷運方案的 `networkMetroOption`；站表同一次規劃已抓過、路網與票價只用已存的，不多花 TDX 額度。接上的比估算慢超過 15 分就不用（已存路網不完整會繞遠路：測試時少了文湖線，南港展覽館繞到台北車站再轉，慢 34 分）。`railMetro: { in, out }` 分開記命中路網或退回估算（Antigravity：驗收要分開）。示範模式沒有已存路網（示範路網只有幾站），照舊估算。補內建地標「南港軟體園區」（南軟）
- App Functions 結合：Siri／捷徑「怎麼去台北101」從台中出發時，答案會說到站後坐哪條捷運
- 測試：npm test 全過（`test/trip-metro-network.test.js` 新增 3 項）
- 文件：MCP_TOOLS.md（plan_trip）、PLAN.md T-MIX、PROGRESS.md
- 下一個：示範的國道客運資料（時間、票價）；P1-5 v2 行程中 B 方案
- 卡住：P0-1＋F1 等 Austin 用金鑰實測地理編碼

## 2026-11-28 決策計分：大眾運輸之間也用同一個時間價值
- 做了：與 Antigravity 第五輪討論。用 P1-3(b) 的驗收情境跑現況時發現：示範資料台北車站→淡水推公車 307（80 分 15 元）勝過捷運（53 分 40 元）——慢 27 分只省 25 元。費用的比例計分讓大眾運輸之間等於把時間算成每小時約 55 元，判斷叫車卻用每小時 300 元。把同一個 `VALUE_OF_TIME` 套到大眾運輸之間（`breakdown.slowCheap`、決策圖「太慢」、理由句「比公車 307 快 20 分、只多 40 元」），先於叫車的「划不划算」；說「想省錢」照權重。同時看到：高鐵桃園站→101 的高鐵、板橋→內湖的台鐵最後一段都是估算接駁（P1-3(b) 要補）；示範的「國道客運示範 A」時間票價怪（Antigravity：修資料，不要拿掉）
- App Functions 結合：Siri／捷徑問「怎麼去淡水」得到的建議跟 App 一樣（同一個 decide.js）
- 測試：npm test 全過（`test/decide-value.test.js` 新增 2 項；既有測試沒有一項要改）
- 文件：ADR-0010 調整紀錄、UX.md（決策圖「太慢」）、協作文件第五輪、PROGRESS.md
- 下一個：P1-3(b) 高鐵／台鐵最後一段接真實捷運（已存路網）；示範客運資料
- 卡住：無

## 2026-11-28 P0-2 B 降級盤點第二批：錯誤不推給別人、不開空頭支票
- 做了：接第四輪的下一步。①錯誤歸因：捷運路線的路網載不到時照實說連不上（`metroNetRoute` 多 `strict`，行程規劃照舊用估算），不說「路網資料可能還沒有這一站」；戶政辦公日曆下載失敗時說「這次連不上，照週末推的；補班或連假可能不準，先打電話」（`calendarFailed`），跟「新年度還沒公布」分開；股市只問大盤、兩個指數來源都連不上時照實說，不說「目前沒有行情資料」②金鑰錯誤：氣象署 401／403 與環境部空品金鑰無效改說「阿幫這邊的設定有問題，不是氣象署／環境部沒開放」（Antigravity 建議），不說等一下會好、不露出設定名稱③「請稍後再試」：核心六處（通用訊息、TDX、開放資料、氣象署、天氣、捷運站表）改成「現在連不上，這次查不到」，交通資料另給出口「急的話可以先看官方的交通 App」；加測試防止寫回去。429 有重置秒數的「約 N 秒後再試」保留
- App Functions 結合：Siri／捷徑查戶政、股市、天氣時，失敗的說法一樣照實，不會叫人一直重試
- 測試：npm test 全過（新增 4 項：metro-route、gov-office、stock、errors；改 weather、life、errors、agent 的訊息期望）
- 文件：CARDS.md（gov-office）、MCP_TOOLS.md（gov_office_nearby calendarFailed）、PROGRESS.md
- 下一個：YouBike、捷運看板補「N 秒前更新」；決策圖畫出查不到的方案（灰色，先給設計截圖）
- 卡住：國道客運「連不上」要不要說（Austin）

## 2026-11-28 P0-2 B 降級盤點：上游壞掉時不把「查不到」說成「沒有」
- 做了：與 Antigravity 第四輪討論（41 個工具在「額度用完」「上游壞掉」時各說什麼）。額度用完處理得好；問題集中在上游壞掉時把「查不到」說成「沒有」，雙方同意都屬 P0。這次修 4 項：①天氣：雨量站與降雨機率都查不到時說「下不下雨這次查不到」，不說「現在沒下雨」（`rainKnown`；語音、文字、卡片、決策圖影響、討論串摘要、英文）②行程的公車：路線查詢上游壞掉說「公車系統這次連不上，沒辦法確認有沒有直達車」，不說「查不到直達公車」③行程的捷運：有系統的站表連不上時照實說，不說「這一帶沒有捷運」④高鐵／台鐵用最近站：時刻表上游壞掉照實說連不上，不反問從哪一站出發。國道客運默默不列沒改（產品負責人 2026-11-22 決定），列給 Austin。另修既有的時間相依測試：垃圾車情境 13:55～14:05 失敗（情境 `resultHas` 可給陣列；時鐘測試下午時段 15:00 → 14:00）
- App Functions 結合：Siri／捷徑問「現在會下雨嗎」「怎麼去」時，資料連不上不會回成「沒下雨」「沒有直達車」
- 測試：npm test 全過（新增 4 項：weather、trip-night、trip、rail-nearest）；test:clock 五個時段
- 文件：CARDS.md（weather）、MCP_TOOLS.md（weather_now rainKnown）、TESTING.md（時鐘測試）、協作文件第四輪、PROGRESS.md
- 下一個：錯誤歸因三項（捷運路線說成路網沒這一站、戶政日曆、股市指數）與「請稍後再試」文案；決策圖畫出查不到的方案（灰色）
- 卡住：國道客運「連不上」要不要說（Austin）；防詐 165 斷線時本機規則結果也一起丟（轉交 MCP 團隊）

## 2026-11-28 P0-2 TDX 額度：靜態資料下載失敗退避、存檔目錄檢查
- 做了：與 Antigravity 第三輪討論（`docs/collab/REVIEW_PRODUCT_AGENT.md`，含改完再量的數字：同一題再問 4 次 → 0 次）。量測（`scripts/tdx-budget.js`）證明行程題先查 `traffic_status` 沒有多打（共用 60 秒快取）；真正的風險是靜態清單（捷運站表、國道路段…）下載失敗或回空時不記住，**每一題都重新下載**，一題最多 13 次，連即時到站的額度一起吃光。①`tdx-client` 的 `load()` 失敗退避 1、2、4、8、15 分鐘：有舊資料照用（背景更新也停）、沒有就立刻丟同樣的錯；預熱（`force`）照排程；429 與背景讓位不退避（全站額度閘門本來就管）。②啟動時檢查 `TDX_CACHE_DIR` 有沒有設、寫不寫得進去（Antigravity 建議：防唯讀掛載）
- App Functions 結合：無（伺服器額度）
- 測試：npm test 全過（`test/tdx-backoff.test.js` 新增 9 項）
- 文件：DATA_SOURCES.md §1.1、PLAN.md T-QUOTA 與 V2-2 地端模型評測結果（227／260）、協作文件第三輪、PROGRESS.md
- 下一個：降級文案逐工具盤點（P0-2 B）；P0-1＋F1 等 Austin 用金鑰實測地理編碼
- 卡住：真實額度標頭要 Austin 的金鑰

## 2026-11-28 架構第三輪 #6：上游錯誤給使用者看得懂的一句
- 做了：`publicMessage` 原本把所有非 UserError 都換成「資料來源暫時無法取得」，各資料來源寫好的說明（哪個來源、要等多久）使用者看不到，不符架構規則 6「說明下一步」。新增 `shown(err, msg)`：在丟錯的地方明確標 `publicMsg`，`publicMessage` 只開放有標的。已標：開放資料（「油價暫時連不上」「健保藥局資料的資料格式有變…」）、TDX（逾時、額度用完要等幾秒、上游錯誤）、捷運車站、氣象署（連線、觀測、明天預報）、165。刻意不標：金鑰／授權設定（只給維運看）、帶上游回應內容的原始訊息（只進 log）
- App Functions 結合：Siri／捷徑呼叫失敗時，也能說是哪個資料來源、多久後再試
- 測試：npm test 全過（`test/errors.test.js` 新增 1 項：TDX 上游回應不外流、開放資料解析細節不外流）；e2e 全過
- 文件：PROGRESS.md
- 下一個：設計 #3 決策圖手機字級；PM #4 觀光地名與轉車；架構 #5 前端重複的時間與距離
- 卡住：無

## 2026-11-28 恢復開發：設計第三輪 #3 決策圖在手機上
- 做了：Austin「繼續開發」。決策圖手機上字太小（圖縮到 0.78 倍，標籤約 8px）、名稱被截（「YouBi…」）、分數 75、71 一般人看不懂 → 窄螢幕把圖裡的字放大、方案框加寬、名稱依字寬截（`fitName`）、圖下加一句說明分數。手機尺寸實際畫兩趟（西門町→台北101、桃園車站→台北101）檢查沒有字超出方案框
- App Functions 結合：無（畫面）
- 測試：npm test 全過（`test/dg-details.test.js` 新增 1 項）；e2e 全過
- 文件：UX.md、PROGRESS.md
- 下一個：V2-2 地端模型評測結果寫進 PLAN；第三輪剩下的（PM #4 觀光地名與轉車、架構 #5 前端重複邏輯）
- 卡住：F1、F3、F9、Q-7 等 Austin

## 2026-11-28 V6-3、V7-2、V8-4 結果
- 做了：V6-3 免金鑰開放資料 14 個工具經本機伺服器查真實資料都可用（藥局 20、萬華牙科 43、垃圾車 90 公尺、油價 11-23、發票 115 年 9～10 月、台積電 11/27、165、辦事須知、戶政週六放假、護照、官方入口 nhi.gov.tw）。V7-2 OpenAPI 3.1 59 條路由、41 個工具都有 summary。V8-4 壓測：10 分鐘 1,220 萬次與 5 分鐘 607 萬次，連線錯誤 0、限流正常；記憶體 820 MB 起、高峰 938 MB、回落 720 MB，沒有洩漏（macOS `ps` 的 RSS 在記憶體壓縮時偏小，要用 `top` 的 MEM）。部署至少 1 GB 記憶體
- App Functions 結合：無（驗證）
- 文件：PLAN.md（V6、V7、V8 狀態）、PROGRESS.md
- 下一個：V2-2 地端模型評測結果（113 過 111：S18-3、P2-10）
- 卡住：F1、F3、F9、Q-7 等 Austin；V6-1／2、V7-1／3 要金鑰或 Austin 實測

## 2026-11-28 V8-1 全 repo 安全審查：F8 三項修正、F9 等決定
- 做了：全 repo 安全審查（輸入驗證、ReDoS 實測、路徑穿越、XSS、連結、CORS、手機設定、隱私、npm audit）。F8：(a) 問阿幫與建議驗證端點不檢查 content-type，別的網站用不需預檢的跨站請求就能耗用全站每日模型額度 → `postGuard`：有 Origin 時只收本站（同 host）與 APP_ORIGINS、內容要 application/json，錯誤回應不帶 `*`；(b) 路線搜尋、站牌到站直接打 TDX → 預熱清單本機篩、清單外站位 ID 走 `createUnlistedGate`；(c) `resolveCity` 用 `Object.hasOwn`。F9（Android 雲端備份會帶走常用地點）是隱私與方便的取捨，等 Austin。用 App 實際的來源（https://localhost、capacitor://localhost）打本機伺服器：200、預檢允許；別的網站 403
- App Functions 結合：無（安全）
- 測試：npm test 全過（新增 3 項）；e2e 全過
- 文件：PLAN.md（V8、F8、F9）、PROGRESS.md
- 下一個：V2-2 地端模型評測結果；V6 免金鑰開放資料逐一可用
- 卡住：F1、F3、F9、Q-7 等 Austin

## 2026-11-28 V8-2 git 歷史掃描；V4-1 iOS 模擬器
- 做了：V8-2 掃全部 678 個 commit：沒有 `.env`、金鑰檔（pem／p12／keystore／google-services…）、常見金鑰格式（Anthropic、AWS、Google、GitHub、Slack、私鑰）；有值的 `TDX_CLIENT_SECRET=` 只在文件網站的中文範例；本機路徑與公司信箱只出現在 F7：`private/tmp/…/scratchpad/` 兩個評測報告（11-20 判斷小實驗，內容無金鑰）不小心進了版控 → 移出、`.gitignore` 加 `/private/`。V4-1 `smoke:ios` 全過（外掛 8、10 頁、語音在手機上、沒有閃退）
- App Functions 結合：無（驗證）
- 測試：npm test 全過；e2e 全過
- 文件：PLAN.md（V4、V8 狀態、F7）、PROGRESS.md
- 下一個：V2-2 地端模型評測結果；V8-1 全 repo 安全審查
- 卡住：F1、F3、Q-7 等 Austin

## 2026-11-28 V3 問阿幫走查 F6：示範資料找不到時照實說
- 做了：問阿幫 9 類（行程、公車、捷運、高鐵台鐵、天氣空品、藥局診所、政府、發票股市油價、其他）27 句走查，示範模式與真實開放資料各一次：回答正確（帶行李改推叫車、戶政週六放假、自傷先給 1925／119）。F6：示範模式問萬華區的藥局、牙科、垃圾車回「沒有找到」，其實是示範資料只收了中正、大安等少數地區（真實資料查得到）→ 這三個工具在示範模式找不到時補一句說明
- App Functions 結合：無（修正）
- 測試：npm test 全過（新增 1 項）；e2e 全過
- 文件：PLAN.md（V3 狀態、F6）、PROGRESS.md
- 下一個：V2-2 地端模型評測（43／43 進行中）；V4 iOS 模擬器 smoke
- 卡住：F1、F3、Q-7 等 Austin

## 2026-11-28 V3 無障礙巡檢 F5：讀屏名稱與 44px 觸控
- 做了：手機尺寸 21 頁無障礙巡檢（本機腳本：互動元件名稱、圖片 alt、觸控目標、lang、h1）。每頁 1 個 h1、lang zh-Hant-TW、圖片都有 alt。F5：時刻表頁起訖站、日期沒有讀屏名稱 → aria-label「起站」「迄站」「日期」；觸控目標 32～42px（建議 chip、設定頁跳轉、防詐範例、分段按鈕、下拉選單、文字按鈕、跳到主要內容）→ 全部 44px，chip 字 13→14px；首頁搜尋框原本只有中間 26px 點得到 → 整條 44px。修完重跑巡檢 0 項
- App Functions 結合：無（無障礙）
- 測試：npm test 全過；e2e 全過；巡檢 0 項
- 文件：UX.md（觸控 44px）、PLAN.md（V3 狀態、F5）、PROGRESS.md
- 下一個：V2-2 地端模型評測結果；V3 問阿幫各類走查
- 卡住：F1、F3、Q-7 等 Austin

## 2026-11-28 V1 完成；V3 巡檢發現 F4（換頁標題沒更新）
- 做了：V1-3 達成（#220、#221、#222 合併後 main CI 連續 3 次全綠、沒有重跑），V1 全部完成。V2-1：260 個情境示範模式全過，known 只有 Q-7。V3 巡檢 27 個網址（手機尺寸）：沒有 JS 錯誤、不存在的網址有處理；發現 F4：沒自己設標題的頁（首頁、服務、提醒、我的、設定…）換頁後 `document.title` 留著上一頁的 → `app.js` 換頁先設預設標題；新增 e2e（確認修正前會失敗）
- App Functions 結合：無（修正）
- 測試：npm test 全過；e2e 全過
- 文件：PLAN.md（V 狀態、F4）、PROGRESS.md
- 下一個：V2-2 地端模型評測結果；V3 手動驗收（問阿幫各類、無障礙）
- 卡住：F1、F3、Q-7 要 Austin 決定

## 2026-11-28 V1-4 覆蓋盤點；時刻表頁 e2e
- 做了：盤點工具、卡片、頁面的測試覆蓋（結果寫在 TESTING.md）：工具全有單元測試；卡片只有 `bus-station` 沒有單元測試（e2e 有）；台鐵頁 `#/rail/tra` 沒有 e2e、高鐵頁只測返回鍵。新增 e2e「時刻表頁」：高鐵、台鐵預設起訖自動查得到班次、交換起訖重查、起訖相同說明。V5-4 部分（Pixel）：通知與定位權限允許、Health Connect 讀得到 7 天資料。F3：`pages` workflow 每次失敗（沒開 GitHub Pages），等 Austin 決定
- App Functions 結合：無（測試）
- 測試：e2e 154 全過；npm test 全過
- 文件：TESTING.md（覆蓋盤點）、PLAN.md（V 狀態、F3）、PROGRESS.md
- 下一個：V1-3 main 連續 3 次 CI 全綠；V2 情境集與判斷
- 卡住：F1、F3 要 Austin 決定

## 2026-11-28 V5 Android 實機（Pixel 11 Pro XL）：煙霧測試、裝置端 AI；F2 修正
- 做了：V5-1 `smoke:android` 全過（外掛 7 個、10 頁、語音在手機上 zh-TW、麥克風鍵、中央鍵與返回鍵、沒有畫面錯誤；螢幕關著時截圖全黑，喚醒後重跑）。V5-2 在 `#/ai` 現場試判斷 5 句＋問阿幫 1 句：Gemini Nano 在手機上判斷 0.5～1 秒、不用網路，伺服器採用；手機寫回答可用。發現 F1（台北以外附近藥局／診所查不到，示範行政區只有 17 個，等 CWA 授權碼或全台鄉鎮中心點，記在 PLAN.md）、F2（試判斷第 2 段說「手機沒給定位」與第 3 段矛盾）→ 改成「會先問手機的定位」
- App Functions 結合：無（驗證）
- 測試：npm test 全過；test:clock 全過；e2e 全過
- 文件：PLAN.md（V 狀態、F1、F2）、PROGRESS.md
- 下一個：V1-3 main 連續 3 次 CI 全綠；V5-3 相機讀字、V5-4 通知與提醒、Health Connect
- 卡住：F1 要 Austin 決定

## 2026-11-28 V 整體驗證開始：V1-1 時鐘測試、V1-2 不同時段跑測試
- 做了：Austin：「先停下開發，等完整驗證過後繼續往下」。PLAN.md 新增 V 整體驗證（V1～V9）與狀態看板一列；功能 PR（#219、#170、#139）暫停。V1-1：`test/agent-grounded.test.js` 兩項依真實時鐘（「九點半前」「九點要到」在台灣 9:00～21:00 會變晚上），給固定早上的時間。V1-2：`npm run test:clock`（`scripts/test-clock.js`＋`test/support/fake-clock.mjs`）在 5 個台灣時段各跑一次全部單元測試，進 CI；確認舊版測試在 15:00 會被抓到
- App Functions 結合：無（測試）
- 測試：npm test 全過；test:clock 5 個時段全過（約 90 秒）；e2e 全過
- 文件：PLAN.md（V 里程碑）、TESTING.md（CI、結果不能看時間）、PROGRESS.md
- 下一個：V1-3 main 連續 3 次 CI 全綠；V1-4 覆蓋盤點
- 卡住：無

## 2026-11-28 架構第三輪 #3：開放資料快取的筆數上限與最久沒用先刪
- 做了：`core/opendata-client.js` 原本只有下載成功時才檢查上限（200），淘汰的是最早放進去的；上游斷線時每個不同的網址（例：MyDrama 斷線期間每個 `drama_search` 查詢字）都留一筆失敗紀錄（含錯誤堆疊），記憶體一直漲。現在每次寫入都經過 `put`：超過 `MAX_ENTRIES` 刪最久沒用的（下載中的不刪），讀到快取時移到最新；失敗紀錄只留訊息、狀態碼與 `upstreamStatus`
- App Functions 結合：無（伺服器內部）
- 測試：npm test 全過（`test/opendata-client.test.js` 新增 2 項）；e2e 全過
- 文件：PROGRESS.md
- 下一個：架構 #6 上游錯誤說明；設計 #3 決策圖手機字級；PM #4 觀光地名與轉車
- 卡住：無

## 2026-11-28 PM 第三輪 #5：台語與口語
- 做了：`normalizeAsk` 補台語（擱／閣、偌久、偌濟、愛去、最尾班、猶有、「有…無」「會…袂」句尾、阮、阮兜、轉去厝、病院）；`BUS_ROUTE` 允許路線號碼與問法之間有「公車」「還」（「307還多久」國語也常說，原本聽不懂）；「附近有醫院嗎」查診所並照實說醫院資料沒有、急症打 119；「我要去醫院」問要去哪；「帶外套」「穿多少」是天氣；「我迷路了」找最近的站牌並安撫；「高鐵站怎麼去」是最近的高鐵站
- App Functions 結合：語音轉文字（Siri、Gemini、App 的語音問阿幫）後同一層正規化，台語說法交給捷徑也聽得懂
- 測試：npm test 全過（`test/pm-round3.test.js` 新增 3 項）；e2e 全過；本機伺服器實際問過 6 句
- 文件：PROGRESS.md、AGENT.md
- 下一個：設計 #3 決策圖手機字級；PM #4 觀光地名與轉車；架構 #3 opendata 失敗上限、#6 上游錯誤說明
- 卡住：無

## 2026-11-28 決策圖重算後「接下來可以」也跟著換
- 做了：#215 的後續：圖上改推叫車後，下方「接下來可以」原本還是「到站前 3 分提醒我」「上車後提醒我下車」（行程自動跟的那一路公車）。`nextSteps` 加 `current`（圖上現在的推薦與狀況）：改推別的方式時不給那一路公車的提醒（另外問的公車照舊）；圖上已選的狀況（趕時間）不再給；重算時刷新（使用者切到「其他問題」就不蓋掉）
- App Functions 結合：無（畫面）
- 測試：npm test 全過（`test/next-steps.test.js` 新增 1 項）；e2e 全過；瀏覽器手機尺寸點過
- 文件：PROGRESS.md
- 下一個：設計 #3 決策圖手機字級；PM #5 台語與口語
- 卡住：無

## 2026-11-28 設計第三輪 #1：決策圖重算後行程卡與總結跟著換；抵達時間改用這一輪的時間
- 做了：決策圖在手機上重算（點了趕時間、帶行李）改推叫車，行程卡原本還標「建議 公車」、總結還寫「選公車」、問題也沒關。`renderDecision` 加 `onRanked`；agent.js 記住同一輪的行程卡與問題，重算後行程卡換建議、排序、理由、狀況，總結補一句（`public/js/agent/regraph.js`），問同一件事的問題收起（`ask.js` `resolve`）。切回原樣就還原
- 順手修：`arriveByOf` 原本用真實時鐘（沒帶這一輪的時間／示範時鐘）：台灣時間早上 8 點後「8點前到」的兩項測試變 20:00，CI 白天會紅。改傳 `parseNow`；剛好等於現在不往後推（與出發時間一致）；兩項測試與兩個情境指定早上
- App Functions 結合：無（畫面）
- 測試：npm test 全過（新增 `test/regraph.test.js` 3 項）；e2e 全過；瀏覽器手機尺寸實際點過（趕時間 → 叫車、點掉 → 還原）
- 文件：PROGRESS.md、UX.md
- 下一個：重算後「接下來可以」仍是公車的提醒（跟著換）；設計 #3 決策圖手機字級；PM #5 台語與口語
- 卡住：無

## 2026-11-28 e2e：MCP Apps 那一項偶發失敗的原因（MCP 限流）
- 做了：CI 上「MCP Apps：AppBridge…L2 確認後開連結」偶發逾時（main 與 #213 各一次：時刻表卡片的訂票按鈕 30 秒沒出現）。本機把 `RATE_LIMIT_MCP` 調成 10 能重現（MCP 回「請求太頻繁」）；e2e 伺服器原本只放寬 `RATE_LIMIT_API`，MCP 仍是每分鐘 60 次，7 張卡片各要多次往返剛好在邊緣。`scripts/e2e.js` 加 `RATE_LIMIT_MCP: '2000'`，port 也改成 PORT=0 從啟動訊息讀（同 #207）
- App Functions 結合：無（測試）
- 測試：e2e 153 全過
- 文件：PROGRESS.md
- 下一個：設計 #1 帶行李重算後行程卡建議跟著換、#3 決策圖手機字級；PM #5 台語與口語
- 卡住：無

## 2026-11-28 架構第三輪 #1：亂填的路線名稱不會把 TDX 額度用光
- 做了：工具輸入 `routeName`、`keyword` 最多 20 字，`stationId` 只有英數字（最多 40）；REST 的 `/api/v1/bus/eta`、`/bus/routes`、`/bus/station-eta` 直接呼叫服務不經 zod，補同樣的檢查（`server/rest.js` `routeArg`、`stationArg`）。`routeEta`：預熱清單（每天更新）外的名稱仍逐條查（審查建議 7：新路線要查得到），但全站每分鐘最多 1 次、查不到的記 10 分鐘（最多 500 筆），站序找到才查形狀（`createUnlistedGate`）。原本連打 3 個亂填的名稱就用掉一分鐘的額度，這一分鐘所有人都拿到示範資料
- App Functions 結合：無（伺服器內部）
- 測試：npm test 全過（新增 `test/route-guard.test.js` 4 項；建議 7 照舊）；e2e 全過
- 文件：PROGRESS.md
- 下一個：設計 #1 帶行李重算後行程卡建議跟著換、#3 決策圖手機字級；PM #5 台語與口語；架構 #3 opendata 失敗項目上限、#6 上游錯誤說明
- 卡住：無

## 2026-11-28 設計第三輪：到站顏色一致、設定頁說明的讀屏名稱、健康收合、提醒頁不重複
- 做了：#2 公車頁「即將進站」原本紅色、卡片綠色：統一成 3 分內實心綠、10 分內淺綠、還久灰（`app.css` `.eta`）。#4 設定頁十幾個「說明」讀屏分不出：名稱帶上它說明的那一項（「說明：讓阿幫看照片」），字級 13→15px。#5 我的頁健康與運動約 200 字說明收進「怎麼運作」，與手機上的 AI 那段一致。#6 提醒頁不顯示頂端的進行中列（列表第一筆就是同一個提醒；`trip-bar.js` `hideTripBar`）
- App Functions 結合：無（畫面）
- 測試：npm test 全過（新增 `hideTripBar` 1 項）；e2e 全過；瀏覽器手機尺寸看過公車頁、設定頁、我的頁
- 文件：PROGRESS.md、UX.md
- 下一個：設計 #1 帶行李重算後行程卡建議跟著換、#3 決策圖手機字級；架構 #1 路線名稱檢查；PM #5 台語與口語
- 卡住：無

## 2026-11-28 架構第三輪：全站每日模型額度、真實與示範服務對等測試
- 做了：架構第三輪 #2：每日模型額度原本每個 agent 各算一份（生活、防詐各 5000，最多 10000），與 AGENT.md「全站每日」不符；`server/agent.js` 多記一份全站（`${date}|*`），額度看全站，`usage()` 多回 `siteModelCalls`。#4：新增 `test/services-parity.test.js`，比對真實與示範 `createServices()` 的方法（只差背景預熱 `parking.warm`、`tdxPrewarm`）；之後新服務少了方法會被擋下。`test/mcp.test.js` 也改 PORT=0（同 #207）
- App Functions 結合：無（伺服器內部）
- 測試：npm test 全過（新增全站額度 1 項、對等 1 項）；e2e 全過
- 文件：PROGRESS.md
- 下一個：設計 #2 即將進站顏色、#4 設定頁說明、#5 健康收合、#6 提醒頁重複；架構 #1 路線名稱檢查與未知路線不打 TDX
- 卡住：無

## 2026-11-28 PM 第三輪：火車起站、起點補在句尾、從現在位置出發的回程
- 做了：第三輪審查（PM、設計、架構各 6 項，待辦記在共用筆記）。PM #1：`railOD` 把車種整個拿掉（自強號、區間車、莒光號、普悠瑪、太魯閣號、復興號）、時間數字（8點、8:30）也拿掉，原本起站變成「號台北」「車板橋」「點台北」；「高鐵到台中」「太魯閣號到花蓮」沒說坐也是坐火車的行程，車名「太魯閣號」不再當成太魯閣。PM #2：`orderFromTo` 用使用者說的字在句子裡的位置（新增 `placeHits`），「我要去板橋 從台中」不再排反。PM #3：從現在位置出發的行程，問「回來呢」「那回程呢」→ 從目的地回到你的位置（`toHere`，run.js 有定位就換成座標）；起訖的常用地點座標也跟著對調（原本對調名稱、座標留在去程）
- 拆 demo-intent 停在 1411 行：englishIntent 經 lastTrip 回頭呼叫 parseIntent，要再拆得先把 parseNow 改成參數
- App Functions 結合：行程卡的「回程」可以做成捷徑動作（起訖對調，終點是現在位置）；Siri「下一班自強號」可以帶車種參數（下一步）
- 測試：npm test 全過（新增 `test/pm-round3.test.js` 5 項）；e2e 全過
- 文件：PROGRESS.md
- 下一個：PM #5 台語與口語正規化；設計 #2 即將進站顏色、#4 設定頁說明、#5 健康收合、#6 提醒頁重複；架構 #2 全站模型額度、#4 介面對等測試
- 卡住：無

## 2026-11-28 示範模式的步驟搬到 core/agent/demo-steps.js（拆 demo-intent 第三步）
- 做了：架構第二輪 #4 第三步：`demoSteps`、`alsoSteps`（意圖 → 分段計畫，點名哪些工具、帶什麼參數）逐字搬到 `demo-steps.js`（189 行）；`demo-intent.js` 剩解析（1594 → 1411 行，原本 1910）。單向相依：demo-steps 從 demo-intent 拿 `DEFAULT_FROM`、`DEFAULT_AREA`、`NEARBY`、`countyOf`、`nearestRail`、`tripDepartAt`；demo-intent 不 import demo-steps。行為不變
- App Functions 結合：無（內部重構）
- 測試：npm test 全過；e2e 全過
- 文件：PROGRESS.md、CLAUDE.md 目錄
- 下一個：拆 demo-intent 第四步：英文解析（englishIntent）搬到 intent-en.js
- 卡住：無

## 2026-11-28 示範模式的總結搬到 core/agent/demo-summary.js（拆 demo-intent 第二步）
- 做了：架構第二輪 #4 第二步：`demo-intent.js`（1910 行）的總結（`demoSummary`、`englishSummary`、`dramaSummary`、`nightNote`、`busOffSay` 與捷運、公車、附近的說法）搬到 `demo-summary.js`（321 行）；`demo-intent.js` 剩解析與步驟（1594 行）。單向相依：demo-summary 從 demo-intent 拿常數（`DEFAULT_FROM`、`ALSO_TOOL`…），demo-intent 不 import demo-summary（不會循環）。行為不變
- 順手：`agent-http` 測試改讓伺服器自己挑 port（PORT=0，啟動訊息寫實際 port），修 CI 偶發 404（已在 #207）
- App Functions 結合：無（內部重構）
- 測試：npm test 全過；e2e 全過
- 文件：PROGRESS.md、CLAUDE.md 目錄
- 下一個：拆 demo-intent 第三步：步驟（demoSteps）搬到 demo-steps.js
- 卡住：無

## 2026-11-28 規則共用寫法 core/agent/patterns.js（拆 demo-intent 第一步）
- 做了：架構第二輪 #4 第一步：公車路線號碼的寫法在 demo-intent、ask、clarify、run 各寫一份；新增 `core/agent/patterns.js`（`ROUTE_NO`、`ROUTE_EXACT`、`SAID_BUS_ROUTE`），字串組的正規式（BUS_ROUTE、BUS_TOWARD、BARE_ROUTE、ROUTE_LIST）與「整句就是路線號碼」的檢查都改用它；行為不變（情境集與全部測試照舊通過）。刻意不同的（vision-text 不收 0 開頭、前端 suggest.js）保留
- 測試：npm test 全過；e2e 全過
- 文件：PROGRESS.md、CLAUDE.md 目錄
- 下一個：拆 demo-intent 第二步：總結（demoSummary、englishSummary）搬到 demo-summary.js
- 卡住：無

## 2026-11-28 捷運往某方向
- 做了：PM 第二輪：「往南港的板南線」原本被排成去南港車站的行程，「板南線往南港下一班」查成南港附近的站。`metro_live_board` 加 `toward`：只回往那個方向的車（`core/metro-route.js` `towardTrains`：說的站落在「這一站之後、到終點站為止」，名稱寫一部分也可以；對不到照原本全部列並記 `towardMissed`）。規則：句子有捷運或線名、又有「往 X」→ 附近的站、只看往 X 的車；問怎麼去的仍是行程。模型模式的預查也帶上
- App Functions 結合：`toward` 是工具參數，Siri／Gemini 問「往南港的捷運還要多久」可以直接帶
- 測試：npm test 全過（新增 `test/metro-toward.test.js` 3 項）；e2e 全過
- 文件：PROGRESS.md、MCP_TOOLS.md
- 下一個：架構 #4 demo-intent.js 拆檔
- 卡住：無

## 2026-11-28 「聽懂了」與判斷層跟這一輪的解析同一組條件
- 做了：架構第二輪 #3：`run.js` 說「聽懂了」那句時重新解析了一次、少帶常用地點與這一輪的時間（示範時鐘）——「從家去公司」接著「改坐公車」原本算不出「沿用：家 → 公司」；判斷層（`judge.js`）的規則解析也一樣。現在生活阿幫直接用這一輪那一份解析，判斷層從 `judgeCalls` 拿到同一組 `now`、`saved`
- 測試：npm test 全過（新增 `test/parse-turn.test.js` 2 項）；e2e 全過
- 文件：PROGRESS.md
- 下一個：架構 #4 demo-intent.js 拆檔（先抽共用 regex、再搬總結）；捷運方向
- 卡住：無

## 2026-11-28 設定頁精簡、浮動面板頁底
- 做了：設計第二輪 #5：設定頁原本約 13000px，每段 5～8 行說明；超過 60 字的說明收進「說明」（`<details>`，aria-describedby 照樣念得到），頁首加各段的跳轉（用 scrollIntoView，不用 # 錨點，因為 # 是路由），約剩 3900px。浮動阿幫的底部對話面板不再顯示起點說明、資料來源、由誰回答三行（整頁照常顯示；卡片上本來就標資料來源）
- 測試：npm test 全過；e2e 全過（設定頁有跳轉、說明預設收起）
- 文件：PROGRESS.md
- 下一個：第二輪審查剩架構 #3 parseTurn、#4 拆檔、捷運方向；需要產品負責人決定的事項
- 卡住：無

## 2026-11-28 PM 第二輪小項：品牌字不算英文、YouBike 說空位
- 做了：只打「youbike」「ubike」「Uber」「LINE」原本被當成英文提問（整句都是英文字母），現在照中文回答；YouBike 中文回答補上空位（「還有 7 台、空位 7 個」，要還車的人也要知道）。「往南港的板南線」要捷運工具支援方向，列待辦
- 測試：npm test 全過（新增 1 項）；e2e 全過
- 文件：PROGRESS.md
- 下一個：設計 #5 設定頁與浮動面板；捷運方向（往南港的板南線）；架構 #3 parseTurn、#4 拆檔
- 卡住：權重調整、對話設提醒、示範路線校對待產品負責人決定

## 2026-11-28 推薦理由用字
- 做了：PM 第二輪 #6：慢 15 分以上不說「只慢」（原本「省 635 元、只慢 52 分」）；公車、捷運、火車等 0 分改說「走到站就有車」（原本「不用等車」接著「8 分後到」）；一般比較、前兩名分數差不到 2 分時加一句「『捷運』也差不多，看你習慣」（叫車讓位、到站不明、走太久是刻意排後面，不加）。英文決策圖同一套。權重沒動（ADR-0010）
- 測試：npm test 全過（新增 1 項、改 1 項預期）；e2e 全過
- 文件：PROGRESS.md
- 下一個：設計 #5 設定頁；PM 小項；權重調整與對話設提醒待產品負責人決定
- 卡住：無

## 2026-11-28 排好行程後的追問
- 做了：PM 第二輪 #3：排好行程後問「要多久」「票價多少」「多少錢」「幾點出門比較好」「明天呢」「那明天早上呢」「我在台北車站」「那反方向呢」「坐捷運的話呢」原本都回功能清單。現在沿用上一趟再排一次：要多久→「『公車 601』約 32 分（10:32 到）」；票價→「約 15 元、32 分」；幾點出門→「現在出發約 10:32 到；要幾點前到可以跟我說」；明天呢→改成明天出發；我在X→改起點；反方向→起訖對調；「的話呢」＝換交通方式。沒有前一趟不接
- 測試：npm test 全過（新增 1 項）；e2e 全過
- 文件：PROGRESS.md
- 下一個：PM #6 推薦理由；設計 #5 設定頁；PM #4 用說的設提醒（待決定）
- 卡住：無

## 2026-11-28 首頁第一張不放技術說明；我的頁說明收合
- 做了：設計第二輪 #4：網頁版首頁最上面原本是「網頁版：由阿幫伺服器判斷；手機 App 可以用手機上的 AI」，排在「有事問阿幫」前面；網頁版改成不顯示（App 照常顯示手機上的 AI 狀態）。我的頁「手機上的 AI」那段 Apple Intelligence、Gemini Nano 的長說明收進「怎麼運作」
- 測試：npm test 全過；e2e 全過（網頁版首頁看不到那行；從我的頁進阿幫的腦袋）
- 文件：PROGRESS.md
- 下一個：設計 #5 設定頁與浮動面板頁底；PM #3 行程追問、#6 推薦理由
- 卡住：無

## 2026-11-28 決策圖比較細節：只比前兩名、白話差距
- 做了：設計第二輪 #1：「看比較細節」原本 5 個方案 × 8 項長條帶小數（29.7、3.5），手機上約 1.5 個畫面。改成先寫「為什麼選『A』不選『B』」＋一行白話差距（快 7 分、省 205 元、少走 3 分、少等 2 分；差不到 2 不說）＋兩欄小表（時間、費用、走路、等車）；各方案分數長條收進「看分數明細」。方案節點名稱有括號先拿掉（「叫車（Uber）」→ 叫車），還太長才截
- App Functions 結合：白話差距（`plainDiff`）是純函式，之後 Siri／Gemini 念「為什麼選這個」可以直接用
- 測試：npm test 全過（新增 `test/dg-details.test.js` 2 項）；e2e 全過（檢查先比前兩名、不帶小數）
- 文件：PROGRESS.md
- 下一個：設計 #4 首頁第一張卡、#5 設定頁；PM #3 行程追問、#6 推薦理由
- 卡住：無

## 2026-11-28 第二輪審查第三批：限流 IPv6、agent 中止與上限
- 做了：架構 #5：限流 key 的 IPv6 以 /64 當同一個人（換位址繞不過每分鐘、每日上限），IPv4-mapped 轉回 IPv4；計數表最多 5 萬筆（滿了淘汰最舊的）；過期清理間隔最多 60 秒（每日限流原本一天才清一次）。架構 #1：一輪問阿幫超過 `AGENT_TURN_MS`（預設 60 秒）送「這一題查太久了」＋done 並中止；使用者斷線也中止（之後送事件即丟 `TurnAborted`，下一個工具、下一次模型呼叫就不會開始）；模型一次最多呼叫 4 個工具，多的回錯誤請它分次查（一次 plan_trip 約查 10 個上游，TDX 每分鐘額度很少）。log 記 TurnTimeout／ClientClosed
- 測試：npm test 全過（新增 `test/rate-limit.test.js` 3 項、`test/agent-abort.test.js` 3 項）；e2e 全過
- 文件：AGENT.md 限制表、`.env.example`（AGENT_TURN_MS）
- 下一個：設計 #1 決策圖比較細節、#4 首頁第一張卡；PM #3 行程追問、#6 推薦理由；架構 #3 parseTurn
- 卡住：無

## 2026-11-28 第二輪審查第二批：安全標頭、英文漏翻、示範小標、提醒頁通知提示
- 做了：架構 #6：所有回應加 `x-content-type-options: nosniff`、`referrer-policy`，網頁加 `frame-ancestors 'self'`；網址解碼失敗（`/%E0`）回 400，不再回 502 並寫 error log。設計 #2：英文那一輪送出鍵、起點說明、資料來源、由誰回答跟著換英文；示範天氣測站名英文「Demo station」。設計 #3：全部是示範資料時首頁格子不再一個個標「示範」（頁首橫幅已說明），真假混在一起才標；字 11px、不半透明。設計 #6：提醒頁「通知關著」提示移到列表上方、做成提示條（role=status），App 加「打開通知設定」
- App Functions 結合：「打開通知設定」沿用 AbangSystem.openSettings（跟定位失敗同一個），之後 Siri 交給阿幫設提醒時，通知關著也有同一個下一步
- 測試：npm test 全過（新增安全標頭與 400 測試）；e2e 全過（英文頁送出鍵與頁底、首頁全部示範不標小標）
- 文件：PROGRESS.md
- 下一個：設計 #1 決策圖比較細節、#4 首頁第一張卡；PM #3 行程追問、#6 推薦理由；架構 #1 agent 中止與總逾時、#3 parseTurn、#5 限流
- 卡住：無

## 2026-11-28 第二輪審查第一批：時間詞接「去」、回程按鈕、末班車、假日測試
- 做了：PM 第二輪：「明天去台北101」「等一下去台北101」「晚上去西門町」原本回功能清單（時間詞後面接去；「明天去台北101會下雨嗎」仍是天氣）；抵達時間沒說早晚、今天已過就推到下午／晚上（15:00 說「六點要到」＝18:00）；明天、或一小時以後才出發的行程不盯現在的即時到站、不問要不要提醒；「明天去台北101」沒說幾點時說「明天 06:00 出發算的；要改時間跟我說幾點」。「回程怎麼走？」按鈕：起點是你的位置時不給（原本送「從台北101到你的位置」排成 101 到 101）。末班車：「307還有車嗎」「捷運到幾點」「捷運幾點收」「我要搭末班車回板橋」。架構第二輪 #2：假日清單測試原本要求今年和明年，2027-01-01 起 CI 一定紅燈；改成明年的 7/1 起才要求
- 測試：npm test 全過（新增 `test/pm-round2.test.js` 4 項、next-steps 1 項）；e2e 全過
- 文件：PROGRESS.md
- 下一個：設計第二輪 #2、#3、#6（英文漏翻、示範小標、提醒頁通知）與架構 #6 安全標頭
- 卡住：無

## 2026-11-28 手機上的分類器認得找診所、長輩辦事（架構審查 #4 的小做法）
- 做了：架構審查建議把診所升為獨立意圖（要動 30 多個檔案）；先用小做法：診所仍歸在 `pharmacy` 意圖（規則用 `clinic` 旗標分出），只在 `core/data/judge-train.json` 補 26 句例句並重建 `core/data/judge-classifier.json`（手機上的小模型、伺服器分類器共用）。找診所 12 句（我想看醫生、小孩發燒要看小兒科、晚上還有門診嗎…）、長輩辦事 6 句（健保卡不見了、敬老卡怎麼辦、戶政事務所幾點開…）、反例 8 句（去榮總看醫生怎麼走是行程、附近有醫院嗎是找地點）
- 結果：我想看醫生 急症→藥局（0.97）、小孩發燒要看小兒科 行程→藥局、晚上還有門診嗎 行程→藥局、健保卡不見了 設定→辦事；評估集 242 題準確率前後都是 86.0%（新判對 MRT 西門站、新判錯發票對獎一題）
- 測試：npm test 全過；e2e 全過
- 文件：PROGRESS.md
- 下一個：三個角色的審查待辦已做完；診所獨立意圖等之後再加醫療相關功能（夜間急診、急診壅塞）時一起做
- 卡住：無

## 2026-11-28 藥局與診所共用純函式（架構審查 #3）
- 做了：新增 `core/nhi-hours.js`（地址正規化、時段解析、現在是哪個時段、台灣日期與星期、同名區跨縣市 `pickCity`），藥局（`life.js`）、診所（`clinic.js`）、藥局／診所卡片同一份（卡片經 `/core/nhi-hours.js`；`server/http.js` SHARED_CORE、`scripts/build-app.js`、`sw.js` 都加上）。藥局拿掉「找到 limit×3 筆就停」：原本前面 60 筆都是臺北市中正區時，「中正區」看不到基隆市。`pickCity` 可帶優先縣市（之後有位置時用）
- 測試：npm test 全過（新增 `test/nhi-hours.test.js` 4 項：時段邊界伺服器與卡片一致、同名區、藥局不提早停）；e2e 全過；`build:cards` 打包正常
- 文件：PROGRESS.md
- 下一個：診所獨立意圖＋判斷層例句＋重建手機分類器（架構審查 #4）
- 卡住：無

## 2026-11-28 英文辦事說法；情境集補診所、戶政、護照、官方入口
- 做了：PM 審查 #6：「Where is the nearest household registration office?」「How long is the wait at the passport office?」「Is the passport office busy?」原本聽不懂，現在走 `gov_office_nearby`、`passport_waiting`，英文回報（`SPEAK_EN`：日期「11/28 (Sat)」、據點英文名、只有人數不是等待時間）。「I lost my passport」「My passport was stolen」：觀光客不是台灣人的護照遺失申報——固定指引：到警察局報案拿報案證明（緊急 110）、聯絡自己國家的駐台機構、外籍人士 24 小時免付費熱線 0800-024-111。情境集新增 S21-1～11（小兒科、那明天早上呢、急症先 119、處方箋走藥局、戶政、禮拜六、健保卡不見了、護照人數、查罰單、英文掉護照、英文戶政）
- App Functions 結合：英文說法與中文走同一組工具，之後 Siri 英文「Ask Abang where the nearest household registration office is」也走同一條路
- 測試：npm test 全過（情境 S21 11 個）；e2e 全過
- 文件：PROGRESS.md、AGENT.md
- 下一個：架構審查 #3、#4（藥局／診所共用純函式、診所獨立意圖＋重訓分類器）
- 卡住：英文品牌名 Abang／A-Bang 待產品負責人決定

## 2026-11-28 卡片一致性：電話格式、行程卡按鈕一列、英文日期與據點名
- 做了：設計審查 #5、#6：電話顯示統一（`fmtTel`：02-2303-8125、0912-345-678、037-123456、0800-000-123，分機照接；診所、藥局、戶政）；行程卡「導航／叫車／訂票」與「加到行事曆／分享」併成同一列（結果那句放在下面；按行事曆、分享不算選了這個方案）；戶政日期帶 `md`、`dow`，英文卡片寫「11/28 (Sat)」不混中文星期；護照據點英文名（BOCA (Taipei)…）
- App Functions 結合：電話格式統一後，之後 Siri／Gemini 的「打給這間」可以直接用同一份號碼
- 測試：npm test 全過（新增 `test/cards-consistency.test.js` 3 項）；e2e 全過（行程卡檢查按鈕在同一列）
- 文件：PROGRESS.md
- 下一個：英文辦事說法與情境集
- 卡住：英文品牌名「Abang／A-Bang」要產品負責人決定（App 名稱是 Abang；BRAND.md 英文品牌是 A-Bang）

## 2026-11-28 M16-02c 捷徑加「辦事要帶什麼」「找有開的診所」
- 做了：產品負責人「每個功能都要想跟 app functions 的結合」：iOS App Shortcuts 加兩個——「用 Abang 查辦事要帶什麼」（Siri 問「要辦什麼事？」，交「換身分證要帶什麼」）、「用 Abang 找有開的診所」（不用參數，用手機位置查）。原生端一樣只寫收件匣，交給 App 走問阿幫原本的流程（ADR-0021）。腦袋頁 iOS 那一句同步列出（測試比對 shortTitle）
- 測試：npm test 全過；模擬器建置確認 App Intents 中繼資料有 5 個動作、5 個捷徑
- 文件：PLAN.md、PROGRESS.md
- 下一個：設計審查 #5、#6；英文辦事說法與情境集
- 卡住：實機 Siri 說法要在 iPhone 上試（M16-02b）

## 2026-11-28 戶政 CSV 改用共用解析；「阿幫在想」加準備行動
- 做了：架構審查 #5：`govoffice.js` 自己寫的 CSV 解析（先切行、欄數不對默默丟掉、不檢查欄位）改用 `core/csv.js` `csvObjects`：引號裡的換行不會讓下一列錯位；欄位改名丟錯、辦公日曆一天都沒有丟錯（讓下載層沿用上一份，不把空表快取 30 天、每天都說「照週末推的」）。真實資料確認仍讀得到（今天、後天上不上班）。「阿幫在想」：阿幫問你帶動作選項時多一個階段「準備行動：加到行事曆（系統畫面確認）」
- App Functions 結合：「準備行動」的動作名稱與確認方式跟腦袋頁第 5 段同一套，之後 Siri／Gemini 觸發行動時可沿用同一份說法
- 測試：npm test 全過（新增 2 項）；e2e 全過
- 文件：UX.md §5.0.2、PROGRESS.md
- 下一個：設計審查 #5（電話格式、地圖／導航用字、行程卡按鈕合併）、#6（英文日期與據點名）
- 卡住：無

## 2026-11-28 時間詞：診所、戶政問明天、禮拜六、夜間
- 做了：PM 審查 #4：「明天早上哪間診所有開」「禮拜天有開的診所」「附近有夜間看診的嗎」「戶政事務所禮拜六有開嗎」原本答的都是現在；晚上查完問「那明天早上呢」聽不懂。新增 `core/when.js` `whenOf`（明天、後天、禮拜幾依今天算、下禮拜、早上／下午／晚上、夜間＝晚上）。`clinic_search` 加 `dayOffset`、`period`（`phase: 'planned'`：照那天那個時段排、卡片標那一天並加粗問的時段）；晚上 10 點後補「明天上午這一區有 N 家登記看診」。`gov_office_nearby` 加 `dayOffset`（問那一天上不上班，不說「今天」）。找診所、戶政之後的「那明天呢」「明天早上呢」「禮拜天咧」接著查同一件事
- App Functions 結合：日子與時段是工具參數，Siri「問 Abang 明天早上哪間診所有開」與 Gemini 之後的 AppFunctions 都能直接帶同一組參數
- 測試：npm test 全過（新增 `test/when.test.js` 4 項）；e2e 全過
- 文件：PROGRESS.md、MCP_TOOLS.md
- 下一個：govoffice CSV 改用 csvObjects（架構審查 #5）；「阿幫在想」加準備行動階段
- 卡住：無

## 2026-11-28 長輩去政府辦事的說法、辦事須知卡精簡
- 做了：PM 審查 #3：「健保卡不見了」「敬老卡要怎麼辦」「我要去區公所辦低收入戶要準備什麼」「中低收入老人津貼怎麼申請」「身障手冊換證明要帶什麼」「重陽禮金怎麼領」「印章不見了要怎麼辦」原本聽不懂；台語「阮孫仔欲報戶口，愛紮啥物」查不到。規則 `GOV_THING` 補健保卡、敬老卡、低收入戶、老人津貼、身心障礙證明、敬老禮金、印鑑；`serviceQuery` 補口語與台語對照（欲→要、紮→帶、啥物→什麼、孫子報戶口→出生登記）。真實資料逐句確認對到正確服務。戶政補「幾點開、營業時間、禮拜六有開嗎」。回答先唸前三樣要帶的文件或費用（分類標題不唸）。設計審查 #1：辦事須知卡先列 3 條、每條最多 3 行（看全文）、官方說明與表單移到條文前、展開箭頭、第一項不用建議方案的框
- App Functions 結合：「問阿幫」App Intent 本來就收任何問題，Siri 說「問 Abang 健保卡不見了怎麼辦」會走同一條路；之後可在 App Shortcuts 加一句「用 Abang 查辦事要帶什麼」（要改 Swift 與實機測，列為待辦）
- 測試：npm test 全過（新增 1 項：規則、口語換詞、只唸文件名稱）；e2e 全過
- 文件：PROGRESS.md、AGENT.md
- 下一個：診所與戶政的時間詞（明天、禮拜六）
- 卡住：無

## 2026-11-28 阿幫的腦袋加「行動」
- 做了：產品負責人「大腦示意圖加入 take action」，PM 與設計討論後收斂成第一版：試判斷第 5 段「阿幫可以幫你做」從這一輪的事件推出行動（導航、撥電話、提醒、加到行事曆、分享、叫車、訂票、開官方網站），每件標「你按一下／你按確認才開／系統畫面確認」與在哪裡發生；主視覺在「資料」「下一步問你」下方加「行動」節點（有行動才點亮，例「3 件・2 件要你確認」）；資料怎麼走第 7 步「你按了才做」。不加新事件、試判斷不執行任何行動
- App Functions 結合：iOS App 在第 5 段列「從 Siri、捷徑、Spotlight 也叫得到阿幫：問阿幫・查詐騙・打開頁面」（測試比對 `AbangIntents.swift` 的 shortTitle）；Android AppFunctions 決定後同一列換成 Gemini
- 測試：npm test 全過（新增 `test/ai-actions.test.js` 4 項）；e2e 新增 1 項（`phone-ai-act.png`、`phone-ai-act-hero.png`）
- 文件：UX.md §5.0.1、AGENT.md §3.6、PLAN.md
- 下一個：「阿幫在想」動畫加「準備行動」階段；長輩辦事說法
## 2026-11-28 卡片精簡與可及性（設計審查 #2～#4）
- 做了：診所、藥局卡先列 5 間（其餘「看更多」）；診所科別與地址合成一行、「臨時休診不會反映，出門前先打電話」搬到卡片最上面、底下只留 119；現在這個時段在時段標籤加粗（不只靠顏色）。「看更多／收起」觸控 44px；診所、藥局、戶政每列的地圖／導航／撥打按鈕讀屏名稱帶上地點。護照數字加看得到的「人」、0 淡色、更新時間不重複
- App Functions 結合：讀屏名稱帶地點，之後 Siri／捷徑或 Gemini 要「打給最近的診所」時，同一份名稱可以直接當動作的標題（第一版先不做）
- 測試：npm test 全過；e2e 全過（診所卡檢查最上面的提醒與按鈕讀屏名稱）
- 文件：PROGRESS.md
- 下一個：阿幫的腦袋加「行動」（PM 與設計討論後的方案）
## 2026-11-28 開放資料：每日大檔先給舊的、背景更新；失敗冷卻
- 做了：架構審查 #1。`core/opendata-client.js`：TTL ≥ 1 小時的資料過期但還在沿用期限內 → 立刻回舊資料、背景下載（同一網址只下載一次）；即時資料（TTL 60 秒的垃圾車、護照）照舊等下載。沒有舊資料又下載失敗 → 30 秒內回同一個錯誤、不重複打上游（原本上游故障時每個請求都重新抓 16 MB）。藥局、診所加大小上限
- 測試：npm test 全過（新增 `test/opendata-client.test.js` 5 項）
- 文件：DATA_SOURCES.md §5
- 下一個：卡片精簡與觸控區（設計審查 #2～#4）
- 卡住：無

## 2026-11-28 M7-08 防詐：冒用機關名義＋非官方網址
- 做了：PM 審查發現「【健保署】您的健保卡已停用，請點 nhi-tw.cc」「Apple ID locked」只到低風險、還說「沒有發現已知特徵」。新增程式規則 `brand-domain`：提到健保署、監理站、台電、中華電信、郵局、蝦皮、Apple ID 等，網址卻不是官方網域 → 加 4 分（政府機關的 gov.tw 都算官方）。假檢警補轉述說法（說我健保卡被盜用、自稱檢察官、要我把錢領出來交給他、轉給警察）。低風險但有抓到特徵時說「有一兩個可疑的地方」。規則庫 2026.11.28-1
- 測試：npm test 全過（新增 `test/scam-brand.test.js` 4 項；誤判反例：中華電信、財政部、蝦皮短網址、健保署官網、7-ELEVEN、「我的身分證被冒用怎麼辦」「媽媽要我把便當交給他」維持低風險）
- 文件：AGENT_ANTIFRAUD.md §4、PLAN.md
- 下一個：開放資料先給舊的再背景更新（架構審查 #1）
- 卡住：規則仍待防詐專家審核

## 2026-11-28 角色審查第一批：急症說法、處方箋、家人稱呼、能力介紹
- 做了：PM、設計師、架構師同時審查 M16 與診所功能後，先修安全與已重現的 bug：
  - 急症：「快要昏倒」「流很多血」「發高燒抽筋」「跌倒爬不起來」「撞到頭一直吐」先給 119；有人出事的主詞補阿公、阿嬤、爸媽、小孩、孫等（`core/agent/safety.js`）；問用藥的回答提到可以找有看診的診所
  - 「診所開的處方箋要去哪裡領」原本被判成找診所：藥局說法收成單一字表 `PHARMACY_WORD`
  - 「傳給我女兒／兒子／阿嬤」聽得懂（`SHARE_ASK`）
  - 聽不懂時的能力介紹補上診所、去政府辦事、可疑訊息；英文版不再說「只會交通和天氣」
- 測試：npm test 全過（新增 2 項）
- 文件：PROGRESS.md
- 下一個：審查其餘項目（防詐冒用機關網域、辦事須知聽不懂的長輩說法、診所與戶政的「明天／禮拜六」、開放資料先給舊的再背景更新、卡片精簡與觸控區）
- 卡住：無

## 2026-11-27 M16-04e 現在有看診的診所
- 做了：問「附近有開的診所嗎」「附近有開的小兒科嗎」「大安區的牙醫」→ 健保署特約診所（每日，約 2.5 萬家）：依位置推估在哪一區（和藥局一樣，資料沒有座標、不做地理編碼），這個時段（上午／下午／晚上）有登記看診的排前面、今天稍晚的其次；卡片有科別、電話、地圖。只說「有登記看診」、提醒先打電話；清晨說還沒開始、晚上 10 點後說看診時間已過並提醒急診與 119。科別只照使用者明講的（不從症狀推）；「去馬偕看醫生」仍是行程；胸痛喘不過氣先走 119。工具 `clinic_search`、卡片 `clinic`、意圖沿用 `pharmacy`（`clinic` 旗標，不重訓手機分類器）
- 測試：npm test 全過（新增 `test/clinic.test.js` 10 項＋卡片契約 2 例）；e2e 新增 1 項（`phone-clinic.png`）
- 文件：MCP_TOOLS.md、DATA_SOURCES.md、CARDS.md、AGENT.md、PLAN.md
- 下一個：長假的特定時段（39334）、名冊（168341）的開診資訊可再補
- 卡住：無

## 2026-11-27 M7 防詐規則：包裹、罰單釣魚簡訊
- 做了：典型的包裹釣魚簡訊（「您的包裹因地址不完整無法投遞，請於24小時內更新地址：網址」、地址資訊有誤暫停配送、需支付運費、DHL 英文 customs fee）原本只到中或低（甚至「沒有發現已知的詐騙特徵」），現在是高風險。規則庫 2026.11.27-1：`parcel-phish`、`click-link`、`urgent` 補常見寫法（見 AGENT_ANTIFRAUD.md §4）。正常的取貨、出貨、帳單、開徵通知維持低風險
- 測試：npm test 全過（新增 3 項：5 則釣魚到高風險、部分特徵到中風險、10 則誤判反例維持低風險）
- 文件：AGENT_ANTIFRAUD.md §4
- 下一個：規則庫仍待防詐專家審核（`reviewedBy`）
- 卡住：無

## 2026-11-27 M16-04d 去政府辦事的官方入口
- 做了：問「我想查有沒有罰單」「怎麼報稅」「查勞保年資」「牌照稅怎麼繳」→ 給官方網站入口（監理服務網、財政部電子申報繳稅、地方稅、勞保局 e 化服務、戶政司、地政電子謄本、MyData、TW FidO…，內建 11 個，只收政府網域 https，逐一確認網址有回應）。工具 `gov_official_link`（L2）、卡片 `gov-links`：按了先確認才開，說明登入、查詢、付款都在官網完成、阿幫看不到；提醒只從官方網站或 App 進去、不要點簡訊連結。問要帶什麼仍是辦事須知（「報稅要帶什麼」）
- 測試：npm test 全過（新增 5 項＋卡片契約 2 例）；e2e 新增 1 項（`phone-gov-links.png`，含確認對話框）
- 文件：MCP_TOOLS.md、CARDS.md、AGENT.md、PLAN.md
- 下一個：M16-04 待驗證（www.gov.tw 每天下載是否穩定、監理所站等候人數的正式介接）；M16-02b 實機 Siri
- 卡住：無

## 2026-11-27 M16-04c 護照現場等待人數
- 做了：問「現在去辦護照人多嗎」「領務局要等多久」「高雄辦護照現場人多不多」→ 外交部領事事務局的即時 RSS（每分鐘）：各據點申辦一般件、網路預約件、領護照的等待人數。只報人數、不換算成分鐘，提醒網路預約會快很多。工具 `passport_waiting`、卡片 `passport-wait`、規則 `PASSPORT_WAIT`（說了台中／高雄／嘉義只看那裡；問要帶什麼仍是辦事須知）。沒有欄位當作沒資料（不是 0）
- 測試：npm test 全過（新增 5 項＋卡片契約 2 例）；e2e 新增 1 項（`phone-passport-wait.png`）
- 文件：MCP_TOOLS.md、DATA_SOURCES.md §5.7、CARDS.md、AGENT.md、PLAN.md
- 下一個：M16-04d 官方連結卡
- 卡住：無

## 2026-11-27 M16-04b 最近的戶政事務所、今天是不是上班日
- 做了：問「最近的戶政事務所在哪」「戶政今天有上班嗎」→ 用現在位置找最近的 3 所（自然人憑證申辦點位的座標、戶政司通訊 API 的電話），並依人事行政總處辦公日曆說今天是不是上班日（放假附原因；新年度日曆還沒公布就照週末推並說明）。營業時間各所不同、資料沒有時間：只說上班日、建議先打電話。工具 `gov_office_nearby`、卡片 `gov-office`（導航、撥打電話）。「戶政今天有上班嗎」原本被常用地點當成「去公司」，改成先判斷戶政
- 測試：npm test 全過（新增 7 項＋卡片契約 2 例）；e2e 新增 1 項（`phone-gov-office.png`）
- 文件：MCP_TOOLS.md、DATA_SOURCES.md §5.6、CARDS.md、AGENT.md、PLAN.md
- 下一個：M16-04c 護照現場等待人數、官方連結卡
- 卡住：無（颱風停班不在辦公日曆裡，之後另找來源）

## 2026-11-27 M16-04a 去政府辦事要帶什麼
- 做了：依政府便民服務研究的第 1 名，串我的E政府申辦服務資訊（data.gov.tw 146973，免金鑰）。三個 JSON 以服務代碼合併（臨櫃、線上、電郵傳真），口語換公文用字後比對標題，中央機關版優先、別的縣市與英文版排後、同名只留一筆；應備證件分條、去重。工具 `gov_service_info`（pack `gov`）、卡片 `gov-service`（要帶什麼、辦理時間、官方說明／表單／線上申辦、資料日期與以機關公告為準）、意圖 `gov`（32 類，規則 `GOV_ASK`）、討論串 @辦事。示範模式用同一份資料的真實片段。真實全量資料試 15 種問法（換身分證、戶籍謄本、首次申請護照、遷戶口、勞保生育給付…）排序正確
- 測試：npm test 全過（新增 9 項＋卡片契約 3 例）；e2e 新增 1 項（`phone-gov-service.png`）；評測集加 6 題、訓練範例加 12 句，重建手機小模型分類器
- 文件：MCP_TOOLS.md、DATA_SOURCES.md §5.5、CARDS.md、AGENT.md、PLAN.md M16-04
- 下一個：M16-04b 找最近的戶政事務所與上班日
- 卡住：無（`www.gov.tw` 有 Cloudflare，伺服器每天下載是否穩定要觀察）

## 2026-11-27 M16-02 iOS App Intents：Siri、捷徑、Spotlight 叫得到阿幫
- 做了：三個 App Intent＋App Shortcuts——「問阿幫」（帶問題）、「查詐騙」（帶可疑訊息到防詐）、「打開阿幫的頁面」（附近、天氣、提醒、防詐、發票對獎）。原生端只把事情放進收件匣（UserDefaults，拿了就清、超過 10 分鐘不算、同一件不做第二次），App 打開後由 `public/js/app-intents.js` 拿去開頁面；原生端不打 API。試過讓 Siri 直接念 `scam_check_message` 的結果，但一則典型的包裹釣魚簡訊規則分數只有「未發現已知特徵」，不能只念工具結果，改成交給防詐 agent。iOS 開發語言改成繁體中文。模擬器實測：冷啟動帶問題自動送出、查詐騙帶到防詐並檢查、打開天氣頁；重開 App 不會重做
- 測試：npm test 全過（新增 3 項）；iOS 模擬器建置通過，App Intents 中繼資料有三個 Intent 與九個說法
- 文件：PLAN.md M16、ADR-0021 第 1 階段補充
- 下一個：M16-02b 實機 Siri；防詐規則對包裹釣魚簡訊分數偏低（另開任務）
- 卡住：無

## 2026-11-27 M16-01b Pixel 實測：加到行事曆讀不到時間
- 做了：合併 PR #174 後裝到 Pixel 實際按。「加到行事曆」顯示「沒有成功」——毫秒時間戳記從 JS 過來是整數，Capacitor 的 `call.getDouble` 只認 Double，拿到 null 被當成資料不完整。改從 `getData().optDouble` 讀；修好後 Google 日曆的新增畫面帶好標題、日期、時間，分享選單帶出文字與地圖連結（都按返回，沒有儲存或送出）。iOS 模擬器：新增行程畫面不問權限、帶好標題、時間、地點與路線，按取消後卡片說「沒有加入（你按了取消）」；分享面板正常，關掉後說「沒有分享」
- 測試：npm test 全過（外掛檢查加 2 個斷言）
- 下一個：實體 iPhone 實測；M16-02 iOS App Intents
- 卡住：無

## 2026-11-27 M16-01 阿幫動手做：加到行事曆、分享（ADR-0021）
- 做了：研究 Android AppFunctions、ML Kit function calling、Apple App Intents／Foundation Models `Tool`、Google AI Edge Gallery 後寫 ADR-0021（裝置動作只準備內容，最後一步由系統畫面確認；分三階段）。第 0 階段：行程卡片「加到行事曆」「分享」；說「加到行事曆」「傳給我媽」→ 意圖 `calendar`／`share` → 伺服器回動作選項（不帶內容），手機用畫面上的行程卡片產生事件或文字（`core/device-actions.js`，台灣時間、跨午夜、不帶使用者座標）。iOS 開 EKEventEditViewController（iOS 17 以上不需權限）與分享面板，Android 走 ACTION_INSERT 與分享選單，網頁下載 .ics、Web Share 或複製。一句話排行程又要分享時，行程排好再問
- 測試：npm test 全過（新增 12 項）；e2e 新增 1 項；評測集加 12 題、訓練範例加 24 句，重建手機小模型分類器
- 文件：ADR-0021、CARDS.md §3／§4 trip、AGENT.md 請求與 ask、§5.3、PLAN.md M16
- 下一個：M16-01b 實機確認；M16-02 iOS App Intents
- 卡住：M16-03 Android AppFunctions 要加 Kotlin＋KSP（新依賴）

## 2026-11-25 手機 AI 實測：Apple 安全護欄、主題漏寫、規則保底
- 做了：Pixel（Gemini Nano）與 iOS 模擬器（Apple Intelligence）實測 20 句新意圖。發現 iOS 每一題都失敗——Apple 的安全護欄看到指示裡的詐騙、急病、救護車描述就擋掉整個請求；改成 iOS 用精簡版指示（依平台選）。Gemini Nano 先出題時漏寫主題 → 主題欄位排到題目前面、指示寫明 unknown 一定寫主題。小模型不穩的加 LINE、提醒、設定加規則保底（關鍵字明確就照規則），規則的 scamAsk 在判斷層標成 scam。實測：Pixel 18／20、iOS 15／20，錯的都有規則保底或結果相同
- 測試：npm test 全過（新增 4 項）；e2e 全過
- 文件：AGENT.md §5.3
- 下一個：實體 iPhone 上 Apple Intelligence 的速度（模擬器一題約 2.6 秒，超過 1.8 秒的等待上限會改由伺服器判斷）
- 卡住：無

## 2026-11-24 手機橫放撐滿整個螢幕
- 做了：產品負責人問橫放是不是要撐滿螢幕（以前中間 560px、兩邊各空約 150pt）。手機橫放（高度 ≤ 520px）時：寬度撐滿、左右只留瀏海與圓角的安全區域；首頁、服務、提醒、我的、設定改兩欄（多欄排版，區塊 inline-block 讓兩欄第一列對齊）；天氣這類格子頁、附近、公車時刻表置中單欄（最寬 760px，卡片跟著變寬）；問阿幫的對話維持 720px 閱讀寬度；分頁列撐滿。直放不變
- 測試：npm test 全過；e2e 全過（新增橫放滿版一項）；iOS 模擬器橫放、直放截圖確認
- 文件：無
- 下一個：無
## 2026-11-23 意圖判斷 29 類＋範圍外的主題
- 做了：產品負責人回報 iPhone 上「加 LINE 帳號」意圖總是「其他」。原因是判斷層只有 16 類（Apple Intelligence 的 @Generable 只准從裡面挑），防詐、叫車、訂票、客運、提醒、設定、求助都落到「其他」。擴充成 29 類（intercity、ridehail、booking、place、outing、drama、exercise、scam、reminder、settings、help、chat、emergency），伺服器、手機、iOS、提示詞、評測同一份；新意圖接上既有處理或固定回覆（AGENT.md §5.3）。範圍外（unknown）由手機或伺服器模型寫 2～10 字的主題（`core/topic.js` 擋個資），回答「聽懂了，你想「訂餐廳」…」、畫面「其他：訂餐廳」
- 測試：npm test 全過（新增 test/judge-all-intents.test.js 10 項）；評測 224 題（嵌入＋規則）：原 172 題 91.3% → 94.8%，新 52 題 100%
- 文件：AGENT.md §5.3
- 下一個：iPhone、Pixel 實機確認手機 AI 判斷新意圖與主題
- 卡住：無

## 2026-11-23 E3 手機上的小模型（App 內 transformers.js 分類器）
- 做了：使用者在設定頁「手機上的小模型（備援）」按下載，App 從阿幫自己的伺服器 `/edge-model/`（白名單 `server/edge-model.js`、串流、App 來源 CORS）下載 multilingual-e5-small（實際 162 MB），存在 IndexedDB；在 Web Worker（`public/js/edge-embed-worker.js`）跑 transformers.js。分類器的純函式抽到 `core/judge-classify.js`，伺服器（`judge.js`）與手機共用；手機用的參數 `core/data/judge-classifier.json` 由 `npm run build:edge-classifier` 產生。系統模型不能用時 `edgeJudge` 改用小模型，送 `deviceJudge.engine = 'e5'`＋信心；伺服器沒有自己的 A 時當作 A（門檻、unknown、規則優先照舊；不當作 B），有 A 就用自己的。回答上方那一行、腦袋頁試判斷、隱私權政策、service worker（不快取 `/edge-model/`，v1.3.26）同步。沒有新增套件
- 實測：Mac 瀏覽器、iOS 模擬器、node 的意圖、狀態相同（信心差約 0.02）。iOS 模擬器（capacitor://）下載 1.5 秒（本機）、每句約 15 毫秒、重開從快取載入約 1 秒；Pixel 11 Pro XL 下載 6.9 秒（USB）、每句 30～70 毫秒、從快取載入 2.2 秒，Gemini Nano 仍是主要判斷。伺服器 `JUDGE=off` 時採用手機的 e5（status `source: embed, engine: e5`）
- 測試：npm test 全過（新增 `test/judge-classify.test.js`、`test/edge-embed.test.js`、`agent-http` 白名單與 CORS）；lint、e2e 全過
- 文件：ADR-0014（E3 段、原「不採用」劃掉）、AGENT.md §5.3、UX.md 設定頁、PLAN.md、隱私權政策
- 下一個：無
- 卡住：效益照實說——伺服器有 A 時判斷不會更準（同一個模型）；效益是伺服器可設 `JUDGE=off` 省資源、沒有內建 AI 的手機也能在手機上判斷。實體 iPhone 上的載入時間與記憶體待量測
## 2026-11-23 直達公車站牌不再只取 30 個、決策圖氣溫小數
- 做了：問「回三峽」沒有公車 → 查真實資料：直達公車找共同路線時起訖各只取最近 30 個站牌（TDX `$top: 30`＋`slice(0, 30)`），台北車站、西門 500 公尺內有 34～64 個，遠一點站牌的路線會漏掉 → `nearbyStations` 加 `limit`，直達公車用 `DIRECT_STATIONS`＝150。台北車站→三峽老街實測仍沒有直達（705／706 起站在西門，離台北車站 520 公尺以上；702、916 最近 2.7 公里以上），只有捷運——是資料如此，不是漏掉。另外決策圖「天氣」膠囊抓氣溫的規則不含小數，「多雲 26.4°C」顯示成「4°C」→ 改成含小數
- 測試：npm test 全過（新增 2 個斷言）；e2e 全過；真實資料 10 個起點到三峽老街實測
- 文件：無
- 下一個：無
- 卡住：無

## 2026-11-23 股市收盤：上市資料用證交所網站補今天
- 做了：問台積電拿到上個交易日的收盤（16:38 實測證交所 OpenAPI 仍是 11/20，網站、櫃買中心已是 11/23）→ 上市個股與加權指數同時抓 OpenAPI 與證交所網站（`rwd/zh/afterTrading` STOCK_DAY_ALL CSV、MI_INDEX），取日期新的；網站失敗就用 OpenAPI，10 分鐘內不重抓網站
- 測試：npm test 全過（股市新增 5 項）
- 文件：DATA_SOURCES.md §5.3
- 下一個：無
- 卡住：無

## 2026-11-23 手機橫放畫面修正
- 做了：iOS（App 的 WebView 與 Safari）橫放時會自動放大部分文字（示範資料提示、問阿幫面板下方說明特別大）→ `html` 加 `-webkit-text-size-adjust: 100%`；手機橫放（高度 ≤ 520px）時分頁列與中央「問阿幫」鍵縮小（`--nav-h` 70 → 52），內容多出約 18pt 高度；直放不變
- 測試：npm test 全過；e2e 全過；iOS 模擬器橫放、直放截圖確認
- 文件：無
- 下一個：無
- 卡住：無

## 2026-11-23 機場捷運直達車時間改用 TDX
- 做了：`AIRPORT_EXPRESS` 台北車站 ↔ 機場第一航廈 35 → 36 分、第二航廈 38 → 39 分（M1 實測 `S2STravelTime/TYMC` 直達車 2,160／2,340 秒）；票價 160 元、等車 8 分照舊（以桃園捷運公告為準）
- 測試：npm test 全過（更新 5 個斷言）
- 文件：DATA_SOURCES.md、MCP_TOOLS.md、PLAN.md 待驗證表
- 下一個：無
- 卡住：無

## 2026-11-23 M1 TDX 實測與 fixture 錄製
- 做了：`scripts/verify-tdx.js`（`npm run tdx:verify`）逐一打待驗證的 TDX 端點，印狀態碼、筆數、第一筆欄位與檢查（座標完整度、WKT 類型、`ServiceDay` 型別、OData `+`／`%20` 對照、機捷直達車時間）；`scripts/record-fixtures.js`（`npm run tdx:record`）把真實回應前 5 筆存到 `test/fixtures/tdx-<id>.json`（20 個）；兩支共用 `scripts/tdx/endpoints.js`，每次間隔 13 秒（每分鐘 5 次額度與本機伺服器共用），429 等額度重置再試一次；沒有金鑰 exit 1。實測 24 個端點，結果寫進 PLAN 待驗證表與 DATA_SOURCES.md。
- 發現並修正：(1) 公車 `DisplayStopOfRoute` 只收臺北、新北、桃園、臺中、臺南，高雄、花蓮等縣市回 400 → 改用 `StopOfRoute`（每個子路線一筆），以前這些縣市查路線一定失敗；(2) 國道事件 `Live/News/Freeway` 只有「施工維護」這類標題、沒有路名與位置，依路名篩一律是空的 → 改用 `RoadEvent/LiveEvent`，依事件位置離沿途路段 500 公尺內、同方向篩；(3) 公路客運有些班次的 `StopTimes` 只有起站一筆，以前上車站不是起站就整班丟掉 → 由前面最近有時間的站沿站牌距離估上車時間（`departEstimated`、`departFrom`，speak 說「約 07:04 到上大竹（大竹消防隊 07:00 開）」），出發時間篩選也用估的上車時間。
- 確認相符：公車形狀 WKT（`LINESTRING (`）、各縣市 `StopPosition` 100% 有座標、國道路段與即時包裝、客運 `ServiceDay` 0／1、北捷站別時刻表 `NationalHolidays`（布林、平日假日分兩份）、高鐵台鐵車站座標、台鐵 `StationClass`（字串）、OData `+` 與 `%20` 結果相同、TDX 地理編碼（地址、地標）可用、客運票價端點 `RouteFare/InterCity` 存在、機捷直達車 36／39 分（`AIRPORT_EXPRESS` 35／38）。
- 測試：`test/tdx-fixtures.test.js` 12 項（真實 fixture）；`test/traffic.test.js` 事件改 RoadEvent 格式；TZ=UTC npm test 1380 項，1378 過、1 項 todo、1 項 `mcp.test.js` Swagger UI 靜態檔在 worktree 沒有 `node_modules/swagger-ui-dist` 而失敗（環境問題，與本次無關）
- 文件：PLAN.md（M1 ✅、待驗證表）、DATA_SOURCES.md、MCP_TOOLS.md、CLAUDE.md、docs/index.html
- 下一個：TDX 地理編碼串進 `find_place`、客運票價串 `RouteFare/InterCity`、機捷直達車改用 `S2STravelTime`
- 卡住：導訂票 API 需權限
## 2026-11-23 S7b 行程規劃用真實捷運路網；等捷運推短劇看方向
- 做了：`plan_trip` 的捷運段改用各線車站順序（StationOfLine）算坐哪幾條線、往哪、幾站、在哪轉，每段一個 leg；票價用 ODFare（同系統一張票、跨系統分段相加），查不到依距離估。路網與票價抽成 `core/services/metro-net.js`，`metro_route` 與行程規劃共用；`linkedSystems`、`fareGroups` 移到 `core/metro-route.js`。行程規劃只用已存的路網與票價（`metro.lines`／`odFare` 新增 `onlyStored`），背景預熱多下載各系統的車站順序（共 25 步）；沒有已存的（剛啟動、示範資料）照舊依距離估算——示範路網只有幾站、站數不準，不拿來跟公車和叫車比。等捷運推短劇：`metro_route` 知道方向，用第一段往這個方向的下一班算等多久（看板不知道方向時仍取各方向最快的一班，保守）。路線顏色：查不到淡海、安坑輕軌與三鶯線的官方色碼，維持原狀（三鶯線近似值、兩條輕軌用品牌色）。
- 測試：`test/trip-metro-network.test.js` 3 項（三峽老街 → 台北101 三段與票價、票價查不到依距離估、沒有已存路網照舊估算）；`test/drama.test.js` 加 metro_route 等車時間
- 文件：MCP_TOOLS.md（plan_trip）、DATA_SOURCES.md（預熱）、PLAN.md（S7b）
- 下一個：M1、T8c（另外兩個 PR）
- 卡住：E3 App 內分類器要新增 transformers.js 依賴（停止條件），沒做
## 2026-11-23 T8c iOS 模擬器煙霧測試
- 做了：`npm run smoke:ios`（`scripts/smoke-ios.js`），對應 Android 的 `smoke:android`。用模擬器的 Web Inspector 通道（webinspectord_sim 的 unix socket，跟 Safari「開發」選單同一條；`scripts/webinspector.js` 自己做二進位 plist 編解碼與 Target 包裝）連進 App 的 WKWebView 跑 JavaScript，不加依賴、不加 XCUITest target、不動 App。檢查：原生外掛 8 個（含 iOS 才有的 AbangWatch）、10 頁畫得出來且分頁列標對、語音與健康外掛回報狀態、中央鍵拉出與收起對話、console 沒有畫面錯誤、App 沒有閃退、沒有新的當機報告；`simctl io screenshot` 截圖到 `test/screenshots/ios-*.png`。`--build` 先打包、xcodebuild（未簽章 debug 版）、安裝；`--keep` 不重開。未簽章建置的 bundle id 回報是「process-App」，改用 `simctl launch` 的 pid 找 App；Capacitor 外掛被拒時記下的錯誤物件沒有預覽，向頁面要 JSON 內容再判斷。
- 實測：iPhone 18 Pro 模擬器 `--build` 全部通過；語音「不能用（ios-no-ondevice）」、健康「不能用（no-entitlement）」、手機上的 AI 背景失敗（background）列警告，都是模擬器環境。
- 沒涵蓋：真的手指點按（點按是頁面內 click()）、系統權限框（不改模擬器設定；重新安裝後第一次會跳定位權限框）、HealthKit、Apple Intelligence、語音辨識、相機
- 測試：`test/webinspector.test.js` 5 項（解 Apple plutil 產生的 bplist、編碼來回、訊息切分、錯誤格式、console 錯誤文字）
- 文件：CLAUDE.md 指令、TESTING.md、PLAN.md
- 下一個：無
- 卡住：無

## 2026-11-23 捷運轉乘建議：metro_route
- 做了：使用者「有辦法做到轉乘建議嗎？」。新 tool `metro_route`（卡片 `metro-route`）：用 TDX 各線車站順序（StationOfLine，存檔）建路網（`core/metro-route.js`），同名站就是轉乘站（同系統不同線、跨系統；臺／台、機捷站名的「站」視為相同），最短路徑＋轉乘懲罰，說坐哪條線、往哪、幾站、在哪轉。北捷支線依真實營運：小碧潭、新北投是接駁（七張、北投換車），蘆洲支線直通（新莊 → 蘆洲在大橋頭換車、共用段「往 迴龍／蘆洲」），淡海輕軌藍海線在濱海沙崙分岔；高雄輕軌環狀線頭尾相連、說「下一站」；台中捷運沒有 StationOfLine，用車站清單依代碼排序。票價用 ODFare 成人單程票（同系統一張票，跨系統分段相加並說明）。第一段附下一班（只取往這個方向的車）。捷運到站頁加「要去哪一站（選填）」，填了就顯示怎麼坐；問阿幫的模型在捷運意圖也能用。示範資料：各線順序、票價依站數估；額度用完改示範時代碼對不上就說查不到票價。新北捷運三鶯線、環狀線、高雄輕軌補路線色（三鶯線近似值）。
- 真實資料驗證：鶯歌車站 → 松山機場「三鶯線往頂埔 7 站 → 頂埔轉板南線 14 站 → 忠孝復興轉文湖線 3 站」；台北車站 → 小碧潭「淡水信義線到中正紀念堂 → 松山新店線到七張 → 小碧潭支線」；新莊 → 蘆洲在大橋頭換車；淡江大學 → 台北車站在紅樹林轉；台中市政府 → 高鐵臺中站 9 站 30 元、約每 9 分一班。
- 測試：`test/metro-route.test.js` 11 項（站名鍵、直達、同系統轉乘、跨系統、北捷支線三種、淡海藍海線、環狀線、看板方向、正規化與票價、示範 tool）；卡片契約 2 組；E2E 卡片預覽與捷運到站頁填目的地
- 文件：MCP_TOOLS.md、CARDS.md、DATA_SOURCES.md
- 下一個：無
## 2026-11-23 台鐵換車走法（查火車不再只有直達）
- 做了：產品負責人回報「查火車都只給直達，這根本很難查到」。TDX 台鐵 OD 時刻表只有直達車，臺北→平溪、集集、內灣一班都沒有。改成直達車照舊用 OD 時刻表，要換車的走法用台鐵定期時刻表（`GeneralTrainTimetable`，一天一次）在本機算（`core/rail-journeys.js` Connection Scan：換車至少 5 分、最多 2 次；`core/services/rail-trips.js` 併進直達車，直達車早開不到 10 分、晚到不到 10 分就不另列）。`tra_timetable` 的文字、發言（中英）、時刻表卡片（換車標籤、每段車次、對號車那段訂票）與 `plan_trip`（台鐵方案每班車一段、在哪換車；改選最早到的班次）都用。實測真實資料：臺北→平溪 16 班（八堵、瑞芳換車）、臺北→集集 11 班、臺北→內灣 15 班、臺北→臺東多 1 班花蓮換車，臺北→高雄直達夠多不多列；一次計算 30～65 ms
- 實測：`DailyTrainTimetable/TrainDate/{Date}`、`/Today` 回空陣列（來源停在 11-20），所以用定期時刻表，換車班次照實標「依定期時刻表推算」
- 測試：`test/rail-transfer.test.js` 11 項（純函式、示範資料、工具、行程規劃）
- 文件：MCP_TOOLS.md、CARDS.md、DATA_SOURCES.md；卡片 schema `timetable.v1.json`
- 下一個：高鐵接台鐵（例：臺北→臺東走高鐵到左營再轉台鐵）還沒列入
- 卡住：無

## 2026-11-23 捷運到站：台中捷運改說班距、卡片契約補齊系統
- 做了：Pixel 實測台中捷運顯示「資料來源暫時無法取得」——TDX 的 LiveBoard、StationTimeTable 都不收 TMRT（400），只有班距 Frequency。台中捷運改成不查看板與時刻表，回 `source: 'frequency'`＋現在的班距（`headwayNow()`：依台灣時間星期幾、國定假日、時段），卡片「市政府 班距／綠線 約每 9 分一班」、中英文字照實說；示範資料也一樣。卡片契約 `metro.v1.json` 的 `system` 只有 4 個系統 → 補成 8 個並以測試對 `METRO_SYSTEMS`。高雄輕軌是環狀線，兩個方向終點都是「籬仔內」（卡片兩列「往 籬仔內」）→ 看板依 TripHeadSign、時刻表依 Direction（同一時間比對看板與時刻表：0＝順行、1＝逆行）在終點後加「（順行）」「（逆行）」，時刻表兩個方向不再合成一班。示範資料高雄輕軌夢時代代碼更正為 C5。高雄輕軌在 Pixel 上是示範資料是額度用完（429），程式沒問題。
- 測試：`test/metro.test.js` 新增 4 項（班距時段、台中捷運只查班距與卡片文字、卡片契約系統一致、高雄輕軌兩個方向）
- 文件：CARDS.md、DATA_SOURCES.md
- 下一個：無
- 卡住：無

## 2026-11-23 捷運到站：三鶯線、各條輕軌、看板單位
- 做了：使用者回報「捷運到站」頁找不到三鶯線——前端系統選單寫死 4 個系統（`public/js/pages/service.js`），改成跟後端 `METRO_SYSTEMS` 一樣 8 個（新北捷運標「三鶯線、環狀線」、淡海、安坑、高雄輕軌），測試檢查兩邊一致。真實資料實測（`core/services/metro.js`）：新北捷運看板只有環狀線、只有進站中 → 跟北捷一樣一律補時刻表；淡海、安坑輕軌 `EstimateTime` 是秒（原本會顯示「720 分」）→ 換成分鐘；台中捷運看板回 400、以前任何非 429 錯誤都整個退回示範的假數字 → 看板查不到先用時刻表，照實標「依時刻表估算」，時刻表也沒有才退回示範。看板列沒有時間（新北捷運常見）不算涵蓋，那個方向用時刻表估（不再顯示「—」）；看板 400／404 記住 10 分鐘不重查（每分鐘只有 5 次額度）。時刻表的英文線名只給代碼不衝突的系統。真實資料驗證：鶯歌車站「三鶯線往頂埔 4 分、往鶯桃福德 6 分（時刻表）」。示範資料各輕軌補到 5 站（淡海崁頂代碼更正為 V11）。
- 測試：`test/metro.test.js` 新增 4 項（選單一致、看板 404／500 改時刻表且不重查、秒換分與新北捷運補時刻表含沒時間的列、示範每系統至少 4 站可查）；npm test 1340 項全過
- 文件：DATA_SOURCES.md §1.2、MCP_TOOLS.md
- 下一個：無
- 卡住：無

## 2026-11-23 交通健檢：行程規劃 7 個問題
- 獨立健檢重現的 7 個問題，先寫測試重現再修（`test/transit-audit.test.js`）：
  1. 台鐵只用內建地標有的車站：鶯歌、樹林、新烏日、新左營整站不能用（台中車站→高鐵台中站沒有台鐵、三峽繞到桃園）→ `railPoint` 先用車站清單的座標（TDX `StationPosition`），沒有才對地標；示範資料補這四站（站距用小數位置，原有各站的示範時間與票價不變）
  2. 深夜等首班只算等 10 分、決策比的是車程：01:00 台北→新竹推 07:27 才到的台鐵（叫車 02:33 就到）→ 真正要等超過 60 分標 `longWait`（「首班 06:02 才開，現在出發要等約 5 小時 1 分」），`decide()` 用 `effMinutes`（＝照抵達時間比），工具文字照實說；想省錢時照分數仍可選等首班（ADR-0010 計分改動，`decide.test.js` 加測試）
  3. 真實資料下，明天才出發的公車套用現在的站牌狀態（「末班已過」不列入）→ 出發超過 15 分以後不套用即時到站與狀態（同一天的「今日未營運」照樣排除），到站時間不明、不盯現在的到站；示範資料照舊
  4. 跨系統捷運說「在頂埔站轉淡水信義線：頂埔 → 台北101」（頂埔是板南線）→ 每一段各自找線與轉乘站（跟同系統共用 `lineRoute`），「在頂埔站轉板南線，到台北車站再轉淡水信義線」，轉乘時間算進去、`transfers`、`metro.vias`
  5. 估算的台鐵 23:45 說沒有車；班表 00:09 的車被丟掉 → 約 05:00～00:30 有車；班表上 03:00 前發車的算 24 小時以後
  6. 長途叫車整段 55 km/h（台北→高雄 418 分）→ 超過 50 公里的部分 95 km/h（台北→台中約 2 小時 11 分、台北→高雄約 4 小時 25 分），自己開車同一套
  7. 跨系統的機場捷運沒用公告票價（總價不是整數 5 元）→ 用 `AIRPORT_EXPRESS`；叫車、YouBike 車資說「以臺北市費率估算（各縣市費率不同）」，不冒充當地費率
- 測試：npm test 1319 項（1318 過、1 todo；新增 13 項）；lint、e2e
- 文件：MCP_TOOLS.md（plan_trip 表格、6.9、6.10）、CARDS.md、trip 卡片 schema（`longWait`、`transfers`）；SW v1.3.20
- 卡住：無（真實 TDX 的台鐵過午夜班次以「03:00 前＝前一天的車」處理，凌晨剛過 00:00 時前一天班表的末班車查不到，寧可少列）

## 2026-11-23 對外介面稽核：示範資料照實標、日期與必填參數、防詐規則與護欄
- 做了（每項先寫會失敗的測試再修）：
  1. 舊版 REST（`/api/v1/thsr/timetable` 等）在 TDX 額度用完改用示範資料時，頂層還寫 `mode: "live"` → `server/rest.js runRoute()` 在與 tool 相同的 `measure()` 裡執行，改用了示範資料就回 `mode: "demo"`＋`fallback: "tdx-limit"`；路由裡再呼叫的 tool（下車提醒）也往外標；前端不把這種回應存成離線的「上次的資料」（SW v1.3.19）
  2. 安全：`date` 沒驗證、沒編碼就放進 TDX 網址（`date=../../../../v2/Bus/Route/City/Taipei?$top=1` 會用我們的 token 取別的端點）→ `T.date` 要是真的日期（`2026-13-45` 回 400）、REST `format: 'date'`、服務層 `railDate()` 再驗一次，站代碼與日期路徑段都 `encodeURIComponent`
  3. 防詐示範：「0912345678 打來說是檢察官要我監管帳戶」只查號碼（中）→ 號碼後面還有話時也比對內容，報較高的風險（高：先不要照做）
  4. REST 必填與數字沒檢查（`bus/eta` 沒 route 示範模式 502、`station-eta` 打 `/Station/undefined`、`thsr/timetable` 沒 `to` 也回時刻表）→ 依路由表檢查必填、數字、整數、日期，400 說要加哪個參數；`findStation` 空站名不比對；示範服務半徑上限 1000 與真實相同；404 改中文
  5. L2 輸出護欄漏網：防詐「可以安心點開」「可以直接點連結付款」「不會有問題的」「This link is safe」、財經「台積電明天會漲」「台積電應該會反彈」「現在是進場的好時機」、問句後的「不會，會跌」→ 補規則，另測正確的提醒不會被誤擋（「不要直接付款」「打 165 查證比較安心」「請直接輸入官方網址」）
  6. 有預設值的參數在 OpenAPI／`/api/v1/tools`／模型工具定義被標成必填 → `describeTool` 用 `z.toJSONSchema(schema, { io: 'input' })`
  7. 限流：`TRUST_PROXY=1` 取 X-Forwarded-For 最左邊（可偽造）→ 取從右邊數第 N 個（`TRUST_PROXY=N` 層代理）
  8. 防詐模型出錯只回「資料來源暫時無法取得」→ 還沒查資料時這一輪改用規則比對回答，並說「AI 模型暫時無法使用」；其他情況說 AI 模型暫時無法回應（不怪資料來源）
  - 小項：MCP `SERVER_INFO.version` 讀 package.json；有金鑰但額度用完時 MCP 文字不說「尚未設定 TDX 金鑰」；log 遮掉 `MOENV_API_KEY`、`JEV_API_KEY`；`0800`／`0809` 是免付費電話不是市話
- 測試：npm test 全過（新增 `test/api-audit.test.js` 16 項、`offline` 1 項）
- 文件：MCP_TOOLS.md、AGENT_ANTIFRAUD.md、DATA_SOURCES.md、ARCHITECTURE.md、.env.example、本紀錄
## 2026-11-23 全功能正確性檢查：前端與提醒
- 前端與提醒的獨立審查，都先重現再修：
  1. App 被關掉、「該出門了」通知響過，點通知打開 App 時到站提醒又恢復，把這班當「來不及」改等下一班、再提醒一次 → 存下排好的通知時間與設定時間；已經響過（或 Android 常駐服務已響過／結束）就不恢復
  2. 英文行程卡出現中文理由、提醒、不列入原因 → 英文卡片不放只有中文的句子（引號裡的地名不算）
  3. 早上看晚上 19:00 的行程，「提醒我出門」按了說「這個裝置無法設定提醒」（超過 12 小時）→ 12 小時內才顯示；提醒滿 5 筆時照實說「先到提醒取消一筆」
  4. 清除本機資料後「我有車」開關還亮著 → 一起回到預設（關）
  5. 手機設成別的時區時，提醒清單時間差好幾小時 → 一律用台灣時間
- 測試：新增 `arrival-resume`、`front-audit`；SW v1.3.19
## 2026-11-23 全功能正確性檢查：生活資料
- 產品負責人：「接續將所有功能先檢查正確性」。四個領域分別獨立審查（交通、生活資料、前端與提醒、對外介面與防詐）；這一筆是生活資料，都先重現再修：
  1. 股票「和碩」被拆成「碩」→ 回碩天（和大、和成同樣）：連接詞前後都有名稱才拆，整個是名稱或代號就不拆
  2. 健康建議在降雨機率高時說「現在在下雨」→ 只有過去 1 小時有雨量才說在下雨，否則說降雨機率
  3. 開放資料上游一直斷，舊資料無限期沿用（垃圾車即時位置可能是幾小時前的）→ 最多沿用 TTL 的 2 倍、至少 2 分鐘，太舊就照實說暫時拿不到
  4. 空品最近的站維護中（沒有 AQI）→ 改用 8 公里內最近有讀數的站，並說哪一站維護中
  5. 垃圾車深夜還說「最近的清運點 17:06」→ 今天還沒收的優先；都收過了照實說
  6. 股票沒成交說「今天沒有成交」但資料是前一個交易日 → 說資料日期
  - 另：只說區名的藥局（「大安區」）好幾個縣市都有 → 只列第一個縣市並說還有哪些；天氣借附近站的氣溫時，標題的縣市鄉鎮仍照最近的站
- 測試：life、weather、health、stock 新增與調整
- 文件：DATA_SOURCES.md、本紀錄
- 卡住：無

## 2026-11-23 天氣沒有溫度：改用附近有氣溫的測站
- 產品負責人：手機首頁的天氣沒有溫度。原因：在大安區最近的測站是「臺灣大學」（1.3 公里），這站只有天氣描述、沒有回報氣溫；原本挑「最近且有氣溫或描述」的站，溫度就是空的（全台抽 118 點另有善化、茂林、新埤同樣情形）。
- 做了：`pickNowStation`：15 公里內最近、有氣溫的站為主（台大附近改用大安森林站 23.1°C）；那站沒有描述時借 10 公里內最近有描述的站；附近都沒有氣溫的站才用最近的站
- 附近 15 公里內都沒有測站回報氣溫時照實說（產品負責人：沒有臨近的要明確說明）：摘要「附近 15 公里內的測站都沒有回報氣溫」（英文同）、天氣卡在數字下面說明、首頁小卡寫「附近沒有氣溫資料」；SW v1.3.18
- 測試：weather 新增 1 項；真實資料驗證
- 文件：DATA_SOURCES.md、本紀錄
- 卡住：無

## 2026-11-23 腦袋頁四格跟實際採用的判斷一致（Pixel 實測）
- Pixel 實測 #150：「你會做什麼？」回答已對，但四格還是手機判的「行程規劃」——點亮動畫延遲執行，把伺服器的更正蓋回去。改成更正存起來、點亮時用更正後的；下面那句改說「手機判成「行程規劃」；伺服器看整句（規則有把握）改用「其他」」；不用查資料的句子，資料格顯示「不用查資料」；SW v1.3.17
- 測試：Pixel 腦袋頁實測（前文排行程時問「你會做什麼？」「台中明天天氣如何」）；npm test、lint、e2e
- 卡住：無

## 2026-11-23 腦袋嚴格審查：8 項判斷問題
- 產品負責人：「要嚴格檢視阿幫腦袋，不要讓他變成一個腦袋不清楚的核心」。獨立審查（不先給結論）找到 8 項，都先重現再修：
  1. 「從西門捷運站到台北101」被當成指定坐捷運，回答變「照你說的選捷運（分數比公車低）」→ 地名裡的捷運站、公車站不算指定方式（Pixel 上「選捷運（分數 46；最高的是公車 939 89）比較好」的根因）
  2. 手機寫的回答拿掉「照你說的」、說低分方案「比較好」也過了護欄 → `edge-write.js` 新增 `userPick` 與 `claim` 檢查
  3. 前文在排行程時，手機把「台中明天天氣如何」「西門町附近藥局」判成行程就去排行程；手機說天氣時「2330 收盤多少」也變天氣 → 有明確關鍵字的生活查詢以規則為準（`KEYWORD_INTENTS`）
  4. 「從捷運內湖站到台北車站」「我在捷運西門站，要去台北101」被當成查捷運到站 → 排行程
  5. 討論串說「比較幾種走法」、腦袋頁四格顯示行程＋趕時間，實際卻查藥局 → 3 修好後一致；四格在意圖或狀態不同時都改成實際採用的
  6. 「我快遲到了」「外面下大雨」規則認不出狀態 → 補上（「會不會下大雨」仍是問天氣）
  7. 補答起點（「你從哪裡出發？」→「西門町」）掉了「趕時間」→ 保留前一句的狀態；接著改同一趟時規則的狀態不被判斷層蓋掉
  8. 「改成明天早上8點出發」還帶著剛剛的趕時間、下雨 → 改時間或日期不沿用當下的狀態；回程不沿用趕時間
  - 小項：「早安」「你好」回招呼並列出能查的；「好啦謝謝」是道謝
- 測試：新增 `test/brain-audit.test.js` 9 項；`edge-judge`、`agent-model` 各調整（規則有關鍵字時照規則；「你好」是招呼不問模型）
- 文件：AGENT.md §5.3、本紀錄
- 下一個：手機上實測腦袋頁與問阿幫
- 卡住：無

## 2026-11-23 「你會做什麼」不再被前文帶成行程規劃
- 產品負責人：腦袋頁打「你會做什麼？」意圖總是行程規劃。原因：腦袋頁帶問阿幫最近幾句給手機上的 AI，前文在排三峽老街、說過「我快遲到了」，Gemini Nano 就判成行程＋趕時間；規則其實判對（聽不懂），但手機的判斷優先、規則蓋不回來，腦袋頁四格也只顯示手機的判斷。
- 做了：①規則認得整句問阿幫能做什麼、是誰、怎麼用（`HELP_ASK`，中英文；「你會做什麼菜」不算）→ `help`；②判斷層：help、謝謝、對不起、只回「好」時以規則為準（unknown），狀態不沿用；③問阿幫：help 列出能查的東西（英文也是），不說「這題我查不到」、模型模式也由規則回答；④手機 AI 指示（`EDGE_INSTRUCTIONS`）與伺服器提示詞（`judge-prompt.txt`）：問能做什麼是 unknown，換新話題不沿用前文的意圖與狀態；⑤腦袋頁：伺服器沒採用手機的判斷時，四格改顯示實際採用的；SW v1.3.16
- 測試：新增 `test/help-intent.test.js` 4 項；npm test 全過（Q-7 仍是 todo）
- 文件：AGENT.md §5.3、本紀錄；順手把誤放進格式範例裡的「到站提醒改成 Android 常駐服務」移出來
- 下一個：腦袋整體嚴格審查（換話題的前文殘留、手機判斷過度信任、手機寫的回答跟程式的決定矛盾）
- 卡住：無

## 2026-11-22 到站提醒改成 Android 常駐服務

- 產品負責人：提醒很重要，要做成常駐服務。原本到站提醒靠 App 畫面每 20 秒查；App 進背景後只靠最後一次查到的時間預先排通知，公車晚到或提早就不準。
- 新增 Android 前景服務 `AbangWatchService`（dataSync）＋外掛 `AbangWatch`：App 關著、螢幕關著也每 20 秒查真實到站時間（同一個 `bus_route_eta`，只送路線、站名、方向），通知列常駐「307 往撫遠街：約 4 分到「臺北車站(忠孝)」・到站前 2 分提醒你」，有「停止」鍵；到點響鈴提醒後結束；設的時候這班已來不及就等下一班；最多 90 分鐘。
- 前端 `public/js/native-watch.js`；`host-web.js` 有服務時不再預排本機通知、App 內提醒或取消時一起停。網頁與 iOS 照原本方式（iOS 一致的鎖定畫面／動態島版本接著做）。
- Pixel 實測：常駐通知在一般通知區頂端、文字隨真實到站更新。
- 待做：下車提醒同樣改常駐服務；iOS Live Activity。

## 2026-11-23 台北市、新北市停車場清單啟動時先下載
- 做了：伺服器啟動後先下載台北市（約 2.9 MB）、新北市停車場清單（免金鑰開放資料，不佔 TDX 額度），第一次「自己開車」查停車場不會因為下載超過 2.5 秒而沒有停車場；`TDX_PREWARM=0` 時不下載
- 測試：parking 新增 1 項
- 文件：本紀錄
- 下一個：等產品負責人決定（ADR-0021 網路搜尋、Q-7、Q-26、去機場預設）
- 卡住：無

## 2026-11-23 整夜改動的整體審查修正（提醒）
- 做了（審查找到 6 項）：
  1. iOS 下車提醒會卡住：iOS 外掛沒有 `startAlight`，橋接不回應 → 下車提醒常駐服務只在 Android（`hasAlightService`），原生呼叫一律 5 秒逾時
  2. Android 到站提醒：App 在背景、畫面先算到該提醒時把服務停了又不自己發通知 → 背景時讓服務自己響
  3. 在通知按「停止」或服務被系統收掉：畫面一直顯示提醒但不會響 → 停止時記 `endedAt`；被收掉時改回畫面查＋預排通知
  4. 到站提醒服務：舊的查詢結果、提早排的提醒在重新設定或車延誤後仍會響 → 加世代編號、每次查到新資料重排
  5. 刪掉發票或清除本機資料後，開獎日通知還會來；清除資料後進行中的提醒仍在跑 → 一起取消、停止
  6. 下車提醒在背景可能響兩次 → 背景交給常駐服務響
- 測試：npm test 1258 全過（新增 iOS 不呼叫 startAlight 的測試）；Android 編譯過
- 文件：本紀錄
- 下一個：手機實測下車提醒常駐通知（要在 App 畫面上設定）
- 卡住：無

## 2026-11-23 iOS 到站提醒的即時動態（Live Activity）
- 做了：跟 Android 通知列常駐（PR #131）對齊，iOS 16.2+ 設到站提醒時在鎖定畫面與動態島顯示即時動態：「307 往撫遠街・約 N 分到「臺北車站(忠孝)」・到站前 2 分提醒你」，右上角 `Text(timerInterval:)` 系統倒數到預估到站、進度條、「HH:mm 的預估・App 開著時更新」；動態島精簡（公車圖示＋路線｜倒數）、展開（路線、倒數、整句）、最小（公車圖示）。新增 Widget Extension target `AbangLiveActivity`（`ios/App/AbangLiveActivity/`，嵌入 App，bundle id `tw.abang.app.LiveActivity`）、App 的 `NSSupportsLiveActivities`、iOS 外掛 `AbangWatch`（`start`／`update`／`stop`／`status`，介面跟 Android 一樣，多一個 `update`；`start` 回 `polls:false`）。
- 限制（照實說）：iOS 不讓 App 在背景一直查到站時間，所以即時動態只有 App 在前景、每 20 秒查到新預估時才更新（`host-web.js` `pollWatch` → `updateWatchService`）；App 在背景時倒數照最後一次預估走，過了預估到站 1 分鐘改說「預估可能過時，打開阿幫看最新」。真正的提醒照舊是排好的本機通知。提醒響過、取消、末班已過、90 分鐘到由畫面結束即時動態；App 被關掉留下的過期即時動態下次打開時清掉。沒有通知權限不顯示。
- 前端：`native-watch.js` 的 `startWatchService` 回 `'service'`（Android 自己查、自己響）／`'live'`（iOS 只顯示）；`watchLine()` 組那一句（中英）；`public/sw.js` 版本 v1.3.12。
- 測試：`test/ios-live-activity.test.js` 新增 4 項（說法、iOS 走 live、更新與取消、原生檔案）；iOS 模擬器建置通過，模擬器上看過動態島精簡／展開與鎖定畫面。
- 文件：UX.md §10、本紀錄
- 下一個：實機確認（iPhone 上關掉 App 後的倒數與過時說明）；之後可評估推播更新（APNs，要伺服器與憑證）
- 卡住：無
## 2026-11-23 下車提醒改成 Android 常駐服務
- 做了：下車提醒跟到站提醒（PR #131）一致：Android App 開前景服務 `AbangAlightService`（dataSync），通知列常駐「307 坐車中・約 6 分到「市府」・快到時提醒你下車」＋「停止」，App 關著、螢幕關著也每 20 秒更新；快到時在響鈴頻道（`abang-watch-alert`）提醒「阿幫：準備下車」後結束；最多 3 小時。跟到站提醒是兩個服務，可以同時進行。
- 設計：「我這台」的判斷不在 Java 重寫。純邏輯搬到 `core/alight.js`（前端以 `/core/alight.js` 載入；`public/js/alight.js` 轉出），新增 `GET /api/v1/bus/alight`（同一個 `bus_route_eta`＋`alightCheck`），服務每 20 秒問一次，拿回 `due`、`etaSec`、`seen`（帶回下一次，判斷「已經過站」用）與通知文字。Java 只做查詢、顯示、計時；連不上伺服器時照最近一次的預估時間準時提醒。只送路線、方向、上下車站與設定時的估計，不送位置。
- 前端：有外掛時不再預排本機通知（第一次查完還在提醒才開服務，太近當下就提醒時不多開）；服務響過或使用者在通知按「停止」（存在 SharedPreferences，App 行程被收掉也知道），畫面跟著結束；服務被系統收掉就改回預排本機通知；App 重開時服務還在跑就接著看不重開。舊版 App、iOS、網頁照原本方式。
- 測試：`test/alight-service.test.js` 新增 9 項（核心判斷與文字、REST 參數與結果、開服務不送位置、沒有通知權限不開、停止與響過、舊版 App、重開恢復、原生原始碼檢查）；`npm test` 全過；Android `compileDebugJavaWithJavac` 過
- 文件：本紀錄、UX.md §4.11、sw.js 加 `/core/alight.js`（v1.3.12）
- 下一個：Pixel 實機確認常駐通知與響鈴；iOS Live Activity
- 卡住：無
## 2026-11-23 自己開車：台北市、新北市停車場
- 做了：TDX 台北市、新北市的停車場清單是空的（只有空位、沒有座標），開車方案在雙北只能估算。改用市府開放資料（免金鑰）：台北市「臺北市停車場資訊」`TCMSV_alldesc.json`＋TDX 台北空位（ID 相同、即時）；新北市「路外公共停車場資訊」＋「公有路外停車場即時賸餘車位數」（data.ntpc.gov.tw 分頁）。TWD97 座標用自己寫的 `core/twd97.js` 換經緯度（不加套件）；台北入口座標與 TWD97 差太多的不列、新北寫反的座標換回來、機車停車場不收；收費說明只留第一句。`parking.nearby` 介面不變，其他縣市照舊走 TDX；示範資料不變。
- 實測（固定資料）：台北車站、台北 101、市府、板橋車站、淡水老街都列得出 600 公尺內的停車場；新北空位 3 分鐘內有變動。
- 測試：新增 `test/parking.test.js` 7 項（fixture 取自實際資料幾筆，不連網）；npm test 全過、e2e 137 項全過
- 文件：DATA_SOURCES.md 停車場（來源、TTL：清單 1 天、新北空位 60 秒）、PLAN.md 待驗證、MCP_TOOLS.md §6.9
- 下一個：伺服器啟動後預先下載台北停車場清單（約 2.9 MB，第一次查可能超過 2.5 秒等待、那一次先不列停車場）
- 卡住：台北 `TCMSV_allavailable` 空位檔停在 10-19／11-19（改用 TDX）；台北有 14 筆入口座標與 TWD97 差超過 300 公尺（先不列），待確認哪個準

## 2026-11-23 發票開獎日提醒
- 做了：我的發票有待開獎的，手機 App 在開獎日 14:00 通知「你存的 N 張發票今天開獎，打開阿幫就自動對獎」（只排最早的一天；存發票時才請通知權限；網頁版照舊打開才對獎）
- 測試：service-remind 新增 1 項
- 文件：本紀錄、我的發票說明文字
- 下一個：Gmail 電子發票（等 Google OAuth client）
- 卡住：無

## 2026-11-23 明天會下雨：明早 7 點提醒帶傘
- 做了：晚上 19 點後問「明天會下雨嗎」、白天降雨機率 ≥ 50% 時，建議多一個「明早 7 點提醒我帶傘」（指定日期的本機提醒，跟出門提醒同一套、可在提醒頁取消）；`host.remind` 可以指定哪一天
- 測試：service-remind 新增 1 項
- 文件：本紀錄
- 下一個：發票開獎日提醒（要超過 12 小時的提醒）
- 卡住：無

## 2026-11-23 垃圾車卡片「前 10 分提醒我」
- 做了：垃圾車卡片上今天還沒到的清運點多一個「前 10 分提醒我」（本機通知，跟出門提醒同一套、可在提醒頁取消）；設好顯示「HH:mm 會提醒你」
- 測試：新增 test/service-remind.test.js
- 文件：本紀錄（CARDS.md 卡片按鈕照字典）
- 下一個：天氣（明天會下雨→早上提醒帶傘）、發票開獎日（超過 12 小時的提醒要先放寬本機通知上限）
## 2026-11-23 自己開車＋停車場
- 做了：行程比較加入「自己開車」（我的 → 設定「我有車」，或說「開車去」；「叫車」照舊）；時間含國道塞車延誤與找車位、花費含油錢與停車（估算）；目的地附近停車場（TDX 路外停車場＋剩餘車位，開到有空位的那一個）；方向盤圖示、中英文字
- 測試：新增 test/drive.test.js 6 項
- 文件：MCP_TOOLS.md §6.9、DATA_SOURCES.md 停車場、PLAN.md 待驗證（台北市、新北市 TDX 沒有停車場座標）
- 下一個：台北市停車場改用市府開放資料（待確認）、iOS 到站提醒的常駐顯示（Live Activity）
- 卡住：無
## 2026-11-22 過期的到站提醒自動清掉
- 做了：到站提醒查到「末班已過／今日未營運」就自動取消並說一聲（App 開著：阿幫說「今天不會再來了，提醒已取消，要改其他方式嗎」；Android 常駐服務：通知「到站提醒已取消」後停止，App 回前景時畫面跟著收掉）；原本 90 分鐘逾時、App 重開時過期就清掉照舊
- 測試：bus-stuck 新增 1 項
- 文件：本紀錄
- 下一個：自行開車＋停車場
- 卡住：無

## 2026-11-22 到站提醒時推一集短劇
- 做了：設了到站提醒、還要等 5～40 分時，每一頁的提醒列下方推一集 MyDrama（「車快到時阿幫會提醒你，不用一直盯著」；產品負責人：設提醒＝想等但不想一直盯著）；每個提醒最多一次、按「不用了」不再出現；設定關掉、英文、離線示範版不推；句子由程式產生（`/api/v1/drama/wait`，core/agent/wait-drama.js `remindAside`）
- 測試：新增 test/wait-drama-remind.test.js 3 項；en-notes 固定白天時間（深夜會改推公車、站名是中文）
- 文件：本紀錄（REST 文件由路由表自動產生）
- 下一個：過期提醒清理、自行開車＋停車場
- 卡住：MyDrama 真的深層連結與商店網址仍待公司提供（沒有時按鈕改成「在演什麼」）

## 2026-11-22 阿幫的腦袋記得前文、用手機定位
- 做了：「阿幫的腦袋」試判斷跟問阿幫一樣，帶問阿幫最近 6 則前文、手機判斷時給情境（能不能定位、常用地點標籤）、伺服器請定位時由手機定位（產品負責人：「地點、時間這都很基本，不應該要問」「沒有資訊就讓手機幫你查」）；畫面說「用了手機的定位」「記得剛剛聊的 N 句」，沒拿到才說從預設起點算
- 測試：ai-trial 新增 1 項；e2e 腦袋 10 項全過
- 文件：本紀錄、隱私說明文字（試判斷會送前文與定位，不送常用地點、習慣、健康資料）
- 下一個：問阿幫也檢查「有定位還問在哪」的路徑（實機）
- 卡住：無
## 2026-11-22 全台捷運、跨系統轉乘、台鐵不限距離
- 做了：捷運加新北捷運（三鶯線、環狀線，分線計算）、淡海輕軌、安坑輕軌、高雄輕軌；同名站跨系統轉乘（三峽 → 頂埔轉板南線、高鐵桃園 → 臺北車站轉台北捷運）；1.2～8 公里外的捷運站用公車／YouBike 接駁估算；台鐵不限距離，8 公里內或車站不順路時列「台鐵（估算）」不查時刻表
- 測試：npm test 全過（改寫捷運、深夜、額度測試的期望）
- 文件：MCP_TOOLS.md §6.8
- 下一個：自行開車＋停車場、過期提醒清理、阿幫腦袋記得上下文
- 卡住：無（真實 TDX 的新北捷運站線別待實測）

---

## 2026-11-22 M15-01 健康與運動：天氣好又動得少時建議去走走（ADR-0018）
- 做了：專案內外掛 `AbangHealth`（Android：Health Connect `connect-client:1.1.0`，只要 READ_STEPS、READ_EXERCISE，`aggregateGroupByDuration` 每天加總（固定 Asia/Taipei 切日）、Kotlin suspend 用 Continuation 從 Java 呼叫、權限說明畫面 `HealthRationaleActivity`〔rationale intent＋Android 14 activity-alias〕、到 Health Connect 允許／到 Play 商店安裝；iOS：HealthKit stepCount、appleExerciseTime 每天加總、`App.entitlements`、`NSHealthShareUsageDescription`，沒有 entitlement 回 no-entitlement）。規則與文案 `core/health-nudge.js`（純函式，前端以 /core/ 共用）：天氣好（沒下雨、降雨 < 30%、體感 15～31°C、AQI ≤ 100、06:00～19:30）、動得少（步數 < 6,000 按清醒時段比例的 60%，而且近 7 天運動 < 150 分的進度；沒有運動紀錄只看步數、不提運動分鐘——產品負責人 2026-11-22 定案）、散步地點（內建地標庫 `walk` 欄位，走路 10～25 分最近的）、一天一次。`public/js/health.js`（預設關閉、示範資料與外掛介面相同、步數只在記憶體）、`public/js/health-ui.js`：首頁「現在」散步小卡（今天不用到明天）、問阿幫回答下面補一句（不進對話紀錄）、設定頁與「我的」同一個開關（第一次打開才問權限；被拒說原因；不能用反白）、隱私權政策段落。`weather_now`／`outing_advice` 加體感溫度 `feelsC`；地標庫加 13 個公園、河濱、步道。iOS 開發安裝腳本：個人團隊不能簽 HealthKit 時改用不含 entitlement 的建置。SW 見下一行。
- 測試：npm test 新增 18 項（health.test.js 17、ios-dev-install 1）；E2E 新增 4 項（首頁小卡與今天不用、問阿幫補一句與一天一次、預設關閉與開關、App 被拒／沒有 Health Connect／達標），請求內容檢查沒有健康資料；Android assembleDebug、iOS xcodebuild（不簽署，模擬器與實機架構）成功
- 文件：ADR-0018、adr/README、UX.md §3.1、§5.0.5、AGENT.md §5.2.16、§7、MCP_TOOLS.md、DATA_SOURCES.md、PLAN.md M15、CLAUDE.md、PROGRESS.md
- 決定（產品負責人 2026-11-22）：截圖可以；iPhone 維持簽不過就裝不含健康的版本；動得少改成「而且」；網頁版維持示範資料並標示；上架事項列進卡住項目
- 獨立審查修正（2026-11-22）：①Android 7（API 24、25）開 App 閃退——外掛類別的 static `ZoneId` 在類別初始化就碰 java.time；改成外掛類別不碰 java.time 與 Health Connect（`HealthConnectReader` 只在 Android 9 以上呼叫，不開 desugaring），單元測試檢查外掛類別的 static 欄位與 import ②沒有定位時不拿台北車站備用天氣建議散步（首頁不出小卡；問阿幫只用離手機定位 3 公里內的天氣，座標只在手機上比對，公園也用你的位置找） ③「自己問運動」排除捷運動物園、看運動比賽、運動中心等，不再蓋過「今天不用」 ④進度文案照實說（步數少但運動跟上、讀不到步數＋運動落後） ⑤Android 8.x 回「需要 Android 9 以上」 ⑥E2E 比對健康開／關時送到伺服器的請求（GET 網址、參數、POST 內容、數量與順序）一樣 ⑦ADR-0018、Swift 註解照實寫（aggregateGroupByDuration、固定 Asia/Taipei）。合併主線 #109（長對話）、#110（深夜原因）、#111（短劇）、#112（動態下一句），SW v1.0.9。
- 接上短劇運動提示（ADR-0019 D-05）：建議去走走時，伺服器設定了 `MYDRAMA_LINK_EXERCISE` 而且沒關短劇提示，就在小卡與補句多一個淡色「看 MyDrama 活動頁」（`host.openApp`）；連結放進 `/api/v1/status` 的 `partner`（每次開 App 都查，跟健康狀態無關），健康資料不交給短劇服務。單元測試 1 項、E2E 1 項（有設定才顯示、請求沒有健康資料），截圖 phone-health-drama.png。
- 合併主線到 #148（2026-11-23）：外掛註冊、`SHARED_CORE`、`build-app.js`、設定頁清除清單、Info.plist、Xcode 專案兩邊都保留；SW v1.3.15
- 下一個：M15-01b 實機確認（Pixel；iOS 改用模擬器）
- 卡住：iPhone 免費個人開發團隊可能不能簽 HealthKit（需要付費帳號才能在 iPhone 上真的讀步數；開發版會反白說原因）

## 2026-11-22 真實資料健檢：意圖判斷與工具參數（fix/live-intents）
- 做了：①判斷層：沒有模型也沒有裝置端提示時，嵌入分類器沒把握不再蓋過規則的明確意圖，規則聽不懂、嵌入 < 0.5 當 unknown（評估集 84.3% → 91.9%）；判斷層指定 rail／metro／bus_route 抽不出合理參數就交回規則（S3）②`bus_route_eta` 所在縣市找不到路線時用預熱路線清單查相鄰縣市（S4）③捷運依句子的系統名或各系統站名清單決定系統、不預設台北；「高雄捷運美麗島下一班」查美麗島；有起訖的捷運句子是行程（S5、S6）④新意圖 traffic：有起訖查國道路況，只說國道幾號先問「從哪裡到哪裡？」（slot `od`），工具拒絕起訖不到 1 公里（S7）⑤「我在等939」「等 939 公車」（S8）⑥地名裡的火車站不是指定台鐵（S10）⑦末班車（公車照實說末班狀態、捷運時刻表末班 `lastTrains`，沒說哪一路先問）⑧人在桃園市區說「桃園」＝桃園車站 ⑨生活阿幫收到詐騙樣式簡訊帶到防詐 ⑩捷運回答兩個方向都說、附近站牌列出路線 ⑪地端模型亂加的叫車、訂票追問：護欄＋程式拿掉
- PR #127 獨立審查修正：路況不搶公車與行程（模型判斷可更正）、帶網址的一般問題不送防詐（官方網域、有起訖、地名不算）、發票號碼、單句油價、捷運誤點、國道有車禍、等 N 號、市區路況照實說、YouBike 末班、判斷層接著問、英文路況
- 測試：TZ=UTC npm test 全過（新增 live-intents 18 項、情境 LA-1～LA-35）；e2e、build:demo、build:cards、lint 全過；健檢原句用真實嵌入分類器＋示範資料重跑全部對
- 文件：AGENT.md（§5.2.11、§5.3）、MCP_TOOLS.md、CARDS.md、ADR-0016／0020 補充；sw v1.3.0
- 下一個：真實資料再跑一次健檢；「去新竹巨城」被拆成「新竹（車站）＋巨城」兩個地名（既有問題，沒在這次範圍）
- 卡住：無

## 2026-11-22 真實健檢 S1：額度用完不推示範班次、估算值保守看
- 做了：真實 TDX 健檢（每分鐘 5 次）發現額度用完改用示範資料後，`plan_trip` 推了「國道客運示範 A」、假的「公車 綠1」（還問到站提醒）、示範的台鐵自強與高鐵。①`withTdxFallback` 記方法的完整名稱（`bus.directTrips`、`intercity.trips`、`rail.thsrTimetable`…，`markFallback(key, path)`）；`core/services/trip.js` 真實模式下來自示範資料的公車、客運、高鐵、台鐵、捷運站表、YouBike 方案不列入（`limitSkip`：「TDX 額度用完，這次查不到客運班次（稍後再問一次）」，`fallback: 'tdx-limit'`），卡片「沒列入」與決策圖照實說；示範路況不加塞車狀態與延誤；示範票價改保守估。輸出 `limited`（一句；大眾運輸全部沒有時先比走路、YouBike、叫車並建議約 1 分鐘後再問），只有一種方式時 `single` 建議「過一分鐘再問一次」。②估算值保守看：`core/decide.js` `UNCERTAIN`（時間 15%、票價 30%，只扣估的部分、只扣自己，`breakdown.uncertain`，決策圖扣分列「估算」）；客運票價缺資料改「起跳 70 元＋道路公里 × 1.2」、鐵路票價查不到不再當 0 元（依距離保守估）；機場捷運直達車用公告參數（台北車站 ↔ 機場第一／第二航廈約 35／38 分、160 元，⚠️ 以公告為準）。③捷運沒列入的原因說哪一端、最近的站多遠、跨系統（公車／台鐵接捷運列 PLAN 待辦 T-MIX）。④公車尚未發車但有預估：行程「尚未發車，預估約 22 分後到站」、公車卡片 `statusText`「尚未發車（預估約 22 分後到）」（英文 Not departed yet (about 22 min)）。⑤PR #126 審查修正：`limited` 用在工具文字、中英 speak、示範中英回答、行程卡片、「接下來可以」（多種方式也建議「過一分鐘再問一次」）；`plan_trip` 標 `fallbackSafe`，額度用完時工具結果不再標示範、不說「這次先用示範資料」；英文只有一種方式時照實說額度用完（不說太遠）、「1 option」單數；YouBike 額度用完英文影響照實說；「查不到 YouBike」空格。⑥一題行程少打 TDX：`plan_trip` 的路況與 agent 先查的 `traffic_status`、客運內部的路況已共用 60 秒快取與同網址併發，`trip.js` 內沒有再省的空間；`run.js` 的建議列 PLAN 待辦 T-QUOTA。SW v1.2.8。
- 測試：TZ=UTC npm test 全過（新增 `test/trip-no-demo.test.js` 13 項、英文卡片 1 項；`trip-considered`、`trip-night`、`trip` 期望更新）；示範 3540 組起訖建議方案不因 `UNCERTAIN` 改變；e2e、build:demo、build:cards、lint 全過
- 文件：ADR-0010、MCP_TOOLS.md（6.7、6.8、方案表）、CARDS.md、PLAN.md、trip.v1.json（`limited`、`est`）
- 下一個：T-QUOTA（`run.js` 行程題不另外先查路況）；T-MIX 公車／台鐵接捷運
- 卡住：無

## 2026-11-22 M1 真實資料健檢修正：明天天氣、站位到站、台鐵票價、股市指數
- 做了（真實資料修正前 → 後，不含金鑰）：
  - ①S2 天氣：`F-D0047-089` 是「全臺各縣市」層級（`Location` 是 22 個縣市），用 `LocationName=三民區` 篩一律空的。改用測站所在縣市的「未來 3 天」鄉鎮預報（`TOWN_FORECAST`，22 個縣市逐一實測 `F-D0047-001～085`），`weather_now` 與 `weather_tomorrow` 共用快取。
    前：`weather_tomorrow`（高雄三民、台北中正）一律 502「資料來源暫時無法取得」；`weather_now` 高雄三民 `pop3h: null`。
    後：`weather_tomorrow` 高雄三民「明天 2026-11-23 多雲，21～28°C，降雨機率 20%」、台北中正「晴，18～26°C，降雨機率 30%」、台中北區「晴，18～27°C，降雨機率 20%」；`weather_now` 高雄三民 `pop3h: 10`、台北中正 `pop3h: 0`。
  - ②S9 站位到站：`/basic/v2/Bus/EstimatedTimeOfArrival/City/{City}/PassThrough/Station/{id}` 是 404「Resouce Not Found」，正確在 `/advanced/v2/…`。
    前：`bus_station_eta`（臺北市 1000）502。後：「此站 2 條路線到站：紅29（返程）5 分；646（返程）今日未營運」。
  - ③台鐵票價：v3 `ODFares` 每個車種×方向一筆，兩個 `Direction` 之一是繞島另一邊（臺北→新竹 78.1 對 797.8 公里），`TrainType` 是車種代碼、沒有 `TrainTypeName`。改成只取最短方向、只列成人單程、代碼依 `/basic/v3/Rail/TRA/TrainType` 轉中文（7 普快與不認得的代碼不列），快取鍵改 `tra-fare-v2-*`；示範版台鐵也只列成人單程。高鐵不變（台北→左營 1,445／1,490／2,440）。
    前：臺北→新竹「成人單程 83 元起（最高 1,932 元）」、車種「車種代碼 7」等 90 行。後：「163 元起（最高 253 元）」，區間／區間快／復興 163、莒光 195、自強／自強3000／普悠瑪／太魯閣 253；臺北→花蓮 376～583、新竹→高雄 529～821。
  - ④股市：「加權指數」「大盤」「台股」「櫃買指數」等指數名稱不再拿去個股清單找（`indexOf`），問到的指數排第一、只問指數不下載個股清單。
    前：`stock_quote`「加權指數」→ speak「加權指數 11/20 收 36033.29，跌 2393.6 點。找不到「加權指數」。」。後：「加權指數 11/20 收 36033.29，跌 2393.6 點。」（`notFound: []`）；「櫃買指數、2330」櫃買指數排第一。
- 測試：TZ=UTC npm test 全過（新增 weather 3 項、transit 2 項、stock 2 項；`test/fixtures/` 放 3 份精簡過的真實回應：CWA F-D0047-065 三民區、TDX 台鐵 ODFare 臺北→新竹、TDX 站位到站臺北市 1000）；e2e、build:demo、build:cards、lint 全過
- 文件：DATA_SOURCES.md（端點表、§3 鄉鎮預報資料集、§5.3 指數）、PLAN.md（M1 待驗證表：站位到站、ODFare、CWA 鄉鎮預報標「已驗證 2026-11-22」）、MCP_TOOLS.md
- 下一個：其他 M1 待驗證端點（路線形狀、客運、路況欄位）
- 卡住：無

## 2026-11-22 P2b PR #122 審查修正（國定假日核對、去機場不搶別的問題）
- 做了：①國定假日清單改由 `scripts/build-holidays.js` 讀人事行政總處官方辦公日曆 CSV（data.gov.tw 14718，原檔放 `scripts/data/dgpa-calendar/`）產生，補 2026-02-15 小年夜、2027-12-31（2028 元旦週六的補假）；測試比對產生結果、今年或明年不在清單就失敗 ②「去機場」不搶天氣、空品、路況、不去了、別人去、帶什麼、先去別處、設提醒（照 main 回答），判斷層可更正 ③打字回答「台北」＝松山機場 ④從家／公司去機場用常用地點座標 ⑤「那去機場呢」沿用上一趟起點 ⑥所有機場有英文名稱，中英猜的一致 ⑦搭機場捷運／機捷去機場＝桃園機場 ⑧答案後的附加詞（「松山，叫車」）帶上交通方式、英文 the Taoyuan one ⑨捷運卡片遇到舊版中文狀態用 etaMin 推回代碼 ⑩英文卡片線名、終點用 lineEn／destinationEn ⑪國定假日標記看路線＋方向＋終點
- 測試：TZ=UTC npm test 全過（新增 holidays 3 項、airport-ask 4 項、metro-status-holiday 2 項、情境 Q-36～Q-45）；e2e、build:demo、build:cards、lint 全過
- 文件：AGENT.md、CARDS.md、DATA_SOURCES.md、PLAN.md
- 下一個：真實 StationTimeTable 是否帶 NationalHolidays（M1）；台北「去機場」先猜松山由產品負責人確認
- 卡住：無

## 2026-11-22 P2b 去機場先查並問、北捷看板狀態走字典、時刻表看國定假日
- 做了：①「去機場」「到機場怎麼走」「叫車去機場」「How do I get to the airport?」原本列功能清單；現在照 #121 的通用機制：有定位（或說了起點）先用最近的機場排行程（台北松山、桃園一帶桃園、台中清泉崗、高雄小港），同時問「要去哪個機場？」（選項最近的放第一、最多 3 個、第一個標猜的）；最近的在 80 公里外或沒定位只問；說了「桃園機場」「松山機場」「第二航廈」（地標庫加航廈別名）不問；打字回答「桃園」「小港」由 `slot:place`＋`pending.airport` 接回；接著改條件不再問；模型模式由程式先問 ②北捷看板 `trains[].status` 改成代碼（arriving／approaching／minutes／scheduled／unknown），卡片用中英字典、英文播報與一句話摘要不出現中文，工具文字仍是中文；`metro.v1.json` status 改 enum、`trains[]` 不收其他欄位 ③站別時刻表：資料有 `ServiceDay.NationalHolidays` 時國定假日（含補假）用假日班表；內建 2026、2027 清單（`core/data/tw-holidays.json`；審查後改由官方 CSV 產生並核對），台灣時間判斷、凌晨看前一天
- 測試：TZ=UTC npm test 全過（新增 airport-ask 6 項、metro-status-holiday 7 項、情境 Q-28～Q-35；情境檢查加 `asksNot`）；e2e、build:demo、build:cards、lint 全過
- 文件：AGENT.md、CARDS.md、MCP_TOOLS.md、DATA_SOURCES.md、PLAN.md
- 下一個：國定假日清單與官方辦公日曆表逐日核對；真實 StationTimeTable 是否帶 NationalHolidays（M1）
- 卡住：無

## 2026-11-22 PR #124 審查修正（1 必修＋5 建議）

- 必修：四條直達都盯到今日未營運時，卡片仍推那班、回答卻改推「步行 102 分」。保底不再拿 ranking 第二名：重排到上限（`MAX_ROUTES − 1` 次，busOff 只增）或重排失敗時，`withoutBus()` 排除盯到不會來的公車、用同一套 `decide()` 重排（大眾運輸優先），卡片、決策圖、回答、討論串一致、各只出一次；重排時公車整個查不到也照樣說盯到的那條為什麼不在。
- 建議：時間不明的公車與叫車同分時公車在前、理由說「到站時間不明」；`matchDirect` 跳過不會停的上車站與交管不停靠的下車站；英文路線列表用英文逗號；尚未發車有 `NextBusTime` 就換算等車時間（新北實測沒有這個欄位，列 PLAN M1 待驗證）；`answerFacts` 帶 `notIncluded`；示範 `DEMO_BUS` 不會來的路線由路線本身決定（不共用可變 Set）。
- 對照（審查腳本 od.mjs，2772 組）：一般示範的變動全是 YouBike 示範車數隨時間變（不是這次的改動）；拿掉預估時理由句改變 104 組，都是「公車 X 到站時間不明」取代跟叫車比價，建議方案不變。
- 測試：`test/bus-not-operating.test.js` 18 項（新增多條連續不會來、重排失敗、只出一次、保底改推捷運、withoutBus、matchDirect、NextBusTime、事實清單、示範固定）。

## 2026-11-22 修正：推了今天不會來的公車（今日未營運）

- 真實 TDX 實測（週日 12:40，三峽 24.934,121.369 問「去台北 101」）：建議「公車 三峽-臺北市信義區」，盯到站才發現「新興街口：今日未營運」，回答還問要不要到站提醒。
- 根因：`core/services/bus-direct.js` `matchDirect` 只把 `etaSec` 帶到上車站、沒帶 `status`，`busOption` 的「3／4 不列入」永遠比不到（舊測試直接在 `board` 塞 status，沒走過 matchDirect）。真實資料：939「尚未發車」與三峽-臺北市信義區「今日未營運」都沒有預估、都以等 10 分估，站數少的那條勝出。
- 修正：上車站狀態 2／3／4 的路線不列入，`missing` 寫出哪一條、為什麼（卡片、決策圖、回答第一句）；到站時間不明標 `etaUnknown`、不排在時間確定的大眾運輸前面（`decide.js` `unsure`）；保底：選公車先盯上車站，今天不會來就帶 `busOff` 重排，重排後仍是它時改推排名下一個、不問提醒（中英、模型模式）。
- 真實資料前後：修正前「選「公車 三峽-臺北市信義區」：省 895 元。三峽-臺北市信義區 在「新興街口」：今日未營運…要我在公車快到站時提醒你」；修正後「公車 三峽-臺北市信義區 今天沒有營運（站牌即時資訊），這次不推。選「公車 939」：省 895 元…」。模擬修正前的資料（規劃時看不到狀態）也會先盯、重排。
- 示範：`DEMO_BUS=off|offLive`（兩條直達、快的那條今日未營運）。
- 測試：`test/bus-not-operating.test.js`（11 項）、情境 S20-1～3、e2e 一項（中英卡片、決策圖）。文件：ADR-0010、AGENT.md §5.2、CARDS.md、MCP_TOOLS.md §7、TESTING.md、`.env.example`。

## 2026-11-22 修正：行程被輔助資料拖垮（「去台北 101」只回天氣空品）

- Pixel 實測：人在三峽問「去台北 101」，國道路況查詢 TDX 回 404，`run.js` 任何一個工具失敗就整輪停下，所以沒排行程，總結還說「找不到這兩個地點」。
- `core/agent/run.js`：天氣、空品、路況（`AUX_TOOLS`）是輔助資料，失敗照樣往下排行程；行程、地點失敗才停。
- `core/services/traffic.js`：國道路況四個端點少了 `/basic` 前綴（真實資料一律 404），補上後實測 live「沿途國道順暢」。
- 總結：地點找到了但行程沒拿到時照實說「這次沒拿到行程資料，請稍後再問一次」（中英），不再說找不到地點。
- 測試：`test/trip-aux-failure.test.js`（路況、天氣、空品失敗仍排行程、有行程卡；中英；手機寫回答模式）。

## 2026-11-22 P2b 審查修正（PR #121 獨立審查：6 項必修＋7 項建議）
- 做了：路名只收具體名稱（走路、逛街、馬路、網路、一路、哪一路…不問；判斷層可更正；「去台北101」→「走路」＝改走路）；名字詞首對齊、通稱連鎖行政區不猜、猜的超過 30 公里只問不先查；說了「站」只找車站（地標庫沒有時用捷運站資料，示範資料補士林、北投）；你就在那裡的追問直接查；票價使用者說的起站不被定位蓋掉；歧義題之後接著改不重問；附近只有一個候選直接用；帶行李、少走路要划算（少走 5 分、每分最多多 50 元）；「這三站」算數字；生活阿幫〔到防詐貼上〕帶句子（`handOff`），附了內容前端直接帶過去；英文最近站說明；「那台鐵呢」沿用起訖；公車站名打字回答只收像站名的。
- 衝突（期望沒改，等產品負責人）：Q-7「去信義」跟建議 a（附近只有一個候選直接用）衝突，標 `known`；Q-26 第 2 輪（人在台北車站問怎麼去火車站）照常排行程——既有 P5-3、P5-4 也是這樣，沒有改成「你就在那裡」。
- 對照（審查工具 3470 段對話，main 與分支同一時間重跑）：改變 429 段（審查時 420 段；多的是這次新增的站名、你就在那裡、方向等有意的改變，已逐類看過）。keyQuestion 5940 組：帶行李＋少走路的問題 main 507、PR 第一版 1047、修正後 786。
- 測試：npm test 全過（ask-q 新增 7 項，含多輪）；e2e、build:demo、build:cards、lint 全過

## 2026-11-22 P2b PM 的 27 個「阿幫問你」Q 情境（該問就問、不該問就不問）
- 做了：PM 的 Q-1～Q-27 寫成 `test/scenarios/life-q.json`（runner 同時跑 life.json 與 life-q.json；開始時 1／27 過，現在 27／27）。全部走既有機制（ADR-0016 ask／pendingAsk、#115 寧可不問、#116 手機出題驗證）：新檔 `core/agent/clarify.js`（題目：地點歧義、路名、你就在那裡、只說類別、高鐵台鐵缺起站／迄站、沒定位問在哪、公車在哪一站、發票號碼、到站提醒、防詐請他貼上）與 `clarify-plan.js`（stop 只問／after 先用猜的查再問，選項第一個標「猜的」）；`PENDING_SLOTS` 加 railFrom、railTo、place、topic、where、busStop、invoiceNo（`to` 帶叫車），zod 同步（system、fare、mode、topic、route、tomorrow）。規則：同名地點跨縣市（猜 30 公里內原本那個，否則離你最近的；15 公里內沒有別的同名就不問）、連鎖醫院、區名、只打名字、路名不當捷運站（車站短名後接路街巷不算）；票價沒說起站有定位用最近的站；「高鐵下一班」最近的站往兩端先查；只說「高鐵」「公車」問要查什麼、只說「叫車」問去哪、有前一趟就改方式；「307 往板橋」是公車方向（`bus_route_eta` `toward`），有定位兩個方向都說（`focus.other`）；「中山站下一班」站名省略捷運、「淡水線」不當地名；「我中獎了嗎」報號碼問號碼；「我要出門」出門建議＋問去哪；只回「好」不列功能清單；英文同步（Call a taxi、train station、HSR ticket、I want to go out）。關鍵因子：建議走路 15 分內不問、趕時間要快 5 分以上、省錢要省 50 元以上才問；選了公車、原本要問帶行李／少走路時改問到站提醒（`watchArrival`）。手機出題（ADR-0020）新種類 railFrom／railTo／place／where／topic：選項要是程式的候選、有猜的要包含；iOS `edgeAskSlots` 同步；「哪一站」不算數字。打字回答被改寫成完整的一句時不採用手機對短答的意圖判斷；判斷層沒有的意圖（防詐請到防詐頁…）不被判斷層蓋掉。模型模式：不用位置、不用先查的那幾題也由程式先問。ask 的 action 加 `navigate`（App 內頁面）、`focusInput`；sw `v1.2.5`。試判斷第 4 段照常顯示新題目（ai-trial 取第一個 ask）。
- 測試：npm test 1068 項全過（新增 `test/ask-q.test.js` 14 項：歧義、意圖、打字回答與拒收、請求驗證、票價起站、關鍵因子門檻、公車方向、到站提醒、模型模式、手機出題形狀、Q 情境＋假外掛「合理／亂來」、code-review 修正；life-q.json 27 則）；既有 life.json、ask-slots、edge-ask（#115 AR／AS 對照）全過；e2e 新增 1 項（只說高鐵 → 票價 → 打「台中」）
- 文件：ADR-0016（第 3 點 PM Q 情境、第 4 點關鍵因子門檻、影響）、ADR-0020（新種類）、AGENT.md §3.1、§3.3、§5.3.1、MCP_TOOLS.md（`bus_route_eta` `toward`、`focus.other`）、TESTING.md、PLAN.md（P2b、狀態看板）
- 下一個：實機（Pixel、iPhone）看手機出題新種類的品質；PM 看 Q-25 的取捨（見 PR）
- 卡住：無

## 2026-11-22 手機上的 AI 在背景被擋不跳斷路器
- 做了：Pixel smoke 抓到 suggest 失敗是 ML Kit `GenAiException` 30＝`BACKGROUND_USE_BLOCKED`（App 不在前景、螢幕關著時 AICore 拒絕推論）。Android `AbangEdgeAIPlugin`：30（背景被擋）與 27（`PER_APP_BATTERY_USE_QUOTA_EXCEEDED` 電量配額）對 judge／write／suggest 都不設 10 分鐘暫停，回 `background`／`battery-quota`；iOS：App 不在前景（`UIApplication.applicationState`）不呼叫 Foundation Models、呼叫中轉到背景的錯誤回 `background`。JS（`edge-judge.js`）：`document.visibilityState !== 'visible'` 時不呼叫 judge／write／suggest／prewarm，直接走伺服器或規則；背景與電量配額的錯誤不跳斷路器、不停掉 suggest；最近一次沒用上的原因（`edgeIssue`）給試判斷第 1 段與寫回答那一行照實說（中英字典）。sw `v1.2.4`。
- 測試：npm test 全過（新增 `test/edge-background.test.js` 7 項：錯誤碼不跳斷路器、judge／write／suggest 遇到背景與電量配額、hidden 不呼叫、試判斷原因、原生原始碼檢查）；Android assembleDebug、iOS xcodebuild（不簽署）通過
- 文件：ADR-0014（錯誤碼表）、AGENT.md §5.3、§5.5
- 下一個：Pixel 實機再跑一次 smoke（螢幕關著、切到別的 App 再回來）
- 卡住：無

## 2026-11-22 決策：花錢換時間要划算（預設大眾運輸，有理由才推叫車）
- 做了：產品負責人真實 TDX 實測西門町→台北101（沒有任何狀況）推叫車（27 分、285 元）勝過捷運（32 分、25 元）——多付 260 元只快 5 分。`core/decide.js` 加 `VALUE_OF_TIME`（每分鐘 5 元；走路、等車體感 2 倍；每轉乘多 5 分）與 `feltMinutes()`：沒有叫車的理由（`STATES.*.reason`：趕時間、帶行李、少走路、長輩、小孩、行動不便、下雨、空品不佳）而且有大眾運輸可比時，叫車多付的錢要 ≤ 省下的體感時間 × 5 元，否則扣分（`breakdown.premium`）排到對它不划算的大眾運輸後面 1 分（比叫車貴、也不划算的方案一起往後，不會改推更貴的高鐵），理由句「選「捷運 …」：省 260 元、只慢 5 分。」。PR #119 審查後加上限（產品負責人授權）：沒有理由狀態、有大眾運輸時，步行超過 25 分、YouBike 超過 30 分不排在最好的大眾運輸前面（`breakdown.tooLong`，理由句「YouBike要 37 分（超過 30 分）」）。權重不變；有理由、深夜沒大眾運輸、指定方式、同意優先叫車都照舊。決策圖明細多一列「不划算」「太久」（橘色、負號「−」）、③ 比較最後一步「划不划算」「太不太久」、英文理由同步；`public/sw.js` v1.2.3。
- 前後（西門町→台北101 實測數字，無狀態）：改前叫車 75、捷運 75（同分、叫車時間短排前面）推叫車；改後捷運 75、叫車 74 推捷運；可能下雨也由叫車改推捷運；趕時間、帶行李、下雨、帶長輩仍推叫車，塞車、想省錢不變。示範資料 1122 組起訖（09:00，審查腳本）：無狀態叫車第一名 314 → 3（剩短程、附近沒有大眾運輸）；步行 > 25 分、YouBike > 30 分卻排在大眾運輸前面：無狀態 0、塞車 0、想省錢 0（原本 50／35）；高鐵第一名數不變。台北車站→西門町（1.5 公里）09:00 無狀態：叫車 → 步行 20 分；00:30（收班）照權重叫車。士林夜市→華山、臺北車站→國父紀念館、塞車時松山機場→板橋：叫車 → 公車。
- 測試：npm test 全過（新增 `test/decide-value.test.js` 10 項、`test/trip-od.test.js` 8 個 OD、e2e 1 項：「不划算」列、③ 最後一步、中英文理由）；改了 2 個違反原則的期望：`trip-od`「很近（約 1.5 公里）」叫車 → 步行、`decide.test`「想省錢」無狀態叫車 → 公車。e2e、lint、build:demo／build:cards 通過。
- 文件：ADR-0010 調整紀錄（含 PR #119 審查修正與上限）、UX.md 明細、CARDS.md `breakdown.premium`／`tooLong`、卡片契約 `trip.v1.json`。
- 下一個：產品負責人用真實資料再試西門町→台北101、台北車站→松山機場
- 卡住：無

## 2026-11-22 TDX 免費額度（每分鐘 5 次）下行程規劃拿得到真實資料；北捷看板改時刻表補
- 做了：①`tdx-client` 額度排程：依時鐘整分計數、回應標頭校正，這分鐘用完直接回 429（不白打）；同網址同時只打一次；即時資料在額度快用完或被擋時先用 60 秒內的舊資料（`updatedAt` 照原本時間、計量 `stale`）；逾時 30 秒；計量 `metrics.upstream` 依端點類別記真的打了幾次（不記參數）。②靜態資料整個縣市一次取、正規化後存檔（`core/tdx-store.js`，`TDX_CACHE_DIR` 預設 `.cache/tdx`，Docker volume）：公車站牌、路線站序、路線起訖、YouBike 站點、捷運／台鐵／高鐵車站、逐條查的站序與形狀、捷運站別時刻表、票價、國道路段、客運站序；只存正規化結果，不存金鑰、token、網址參數、使用者座標。③預熱過的縣市本機算附近站牌（不打 NearBy；用 `LocationCityCode` 判斷涵蓋）；公車到站、YouBike 車數改整個縣市一次取（30 秒共用）；直達公車只查一個縣市、不查形狀；行程規劃只看附近有路網的捷運系統。④背景預熱 `core/tdx-prewarm.js`：台北、新北、桃園（`TDX_PREWARM_CITIES`），每分鐘最多 3 次、留 2 次給使用者、有人排隊先讓，已存檔的跳過、每 6 小時檢查。⑤北捷 `metro_live_board`：實測 TDX 北捷看板**只有「進站中」的站**（全路網約 20 筆、`EstimateTime` 都是 0），不是站名比對問題；改成看板整個系統一次取，其他方向依 `StationTimeTable` 估 60 分鐘內下一班（`scheduled`、`source`、`note`，卡片灰字照實說；speak「依時刻表約 N 分鐘」）。
- 實測（本機 8799、真實 TDX、基本會員每分鐘 5 次）：
  - 改之前的路徑（冷快取、沒預熱）西門町→台北101：第 1 次打 5 次就用完（NearBy ×4、捷運車站），公車退回示範；下一分鐘仍 5 次（逐條站序 ×3、到站、車數）
  - 預熱：新的空目錄 18 次、約 4 分 40 秒完成（每分鐘 3 次）；存檔 19 個檔約 14 MB（台北站序 3.7 MB、站牌 0.9 MB）；重啟後「0 downloaded, 18 from cache」
  - 預熱後西門町→台北101：**2 次**（公車到站、YouBike 車數各一次整個縣市），live；5 秒後再問 **0 次**
  - 板橋車站→台北車站：**3 次**（YouBike 車數新北、台北各 1，到站 1），live；再問 0 次；接著問西門町→台北101 也是 0 次（共用台北的到站與車數）
  - 重啟（讀檔）後馬上問：西門町→台北101 **2 次**、板橋→台北車站 **1 次**，都 live
  - 同一分鐘先用完 5 次、38 秒後再問西門町→台北101：0 次、`stale: true`、live（用 36 秒前的到站與車數），沒有退回示範
  - 預熱期間（使用者只有 2 次）跨縣市行程第 3 次被擋，YouBike 那一段是示範資料（照實標示）
  - `metro_live_board` 台北車站：看板 1 次＋時刻表 1 次（存檔），`source: mixed`：淡水信義線往淡水進站中＋其他 6 個方向依時刻表
- 測試：npm test 全過（新增 test/tdx-quota.test.js 14 項：端點類別、額度用完不白打、標頭校正、背景與使用者額度、同網址只打一次、舊快取、存檔與讀回不含機密、過期先用舊的、一趟行程 2 次／30 秒內 0 次／重啟讀檔 2 次、冷快取逐條查、沒涵蓋改 NearBy、預熱不搶使用者、時刻表估下一班、北捷看板改時刻表；改 transit／metro／metrics 測試配合新端點）；E2E 131 項全過；build:demo、build:cards、lint 通過
- 文件：DATA_SOURCES.md §1.1、§1.2 與端點表、ARCHITECTURE.md §6、MCP_TOOLS.md 捷運、CARDS.md metro、PLAN.md M1、.env.example、Dockerfile／docker-compose.yml（快取 volume）
- 修過的問題：預熱在伺服器裡卡在第一分鐘（`backgroundOk` 先比用量、沒先換分鐘），已修並加測試
- PR #117 獨立審查修正（每項有測試，test/tdx-quota-review.test.js 11 項）：①使用者併入背景預熱的同一份下載、背景讓位時不再跟著退回示範——背景讓位丟 `TdxYield`，併入的前景以前景身分重新下載，也不記成額度用完；②背景碰到每秒上限（分鐘額度還有）不再鎖死整分，只有 `remaining 0` 才鎖；③快取／舊資料的公車到站秒數、捷運看板分鐘扣掉經過時間；④時刻表估算不說成即時：卡片標題「到站（時刻表估算）」、時刻表的列灰字不脈動、英文狀態「~N min」、英文回答加 (timetable)；⑤整個縣市／系統的靜態資料回空當失敗、不存檔；⑥逐條查回空不存檔、記憶體靜態資料 LRU 上限 400；⑦預熱的清單裡找不到路線改逐條查；⑧存檔先看大小再讀、讀不到的 key 記 10 分鐘；⑨北捷看板被擋且時刻表空時走示範（不說「沒有車」），被擋但有時刻表時 `source: timetable`，看板舊資料帶 `stale`；北捷時刻表與看板同時查；⑩多實例只讓一台預熱、每分鐘上限 ≤ 2 時預熱停用並 log；⑪逾時涵蓋讀 body 與 token 請求（504），先拿 token 再扣額度。國定假日班表列入 PLAN 待辦
- 下一個：產品負責人看北捷卡片的「依時刻表估算」灰字；正式環境把 `/app/.cache` 掛 volume
- 卡住：無

## 2026-11-22 只問一題的那一輪不再留著「小幫手討論中」
- 做了：只問你一題、沒查資料的那一輪（規則或手機出題都一樣）沒有 `discussion_end`，討論串一直顯示「小幫手討論中 •••」。`public/js/pages/agent.js` 的一輪畫面加 `view.finish()`：串流（含請定位後的重送）跑完、或中斷時，討論串還在「討論中」就收掉標題與虛線，只剩標題就整個拿掉、有阿幫的說明就留說明；查了工具的一輪照舊收合成摘要。問阿幫頁與底部面板共用同一份。sw `v1.2.1`。
- 測試：npm test 全過；E2E 新增 1 項（問阿幫頁與底部面板、中英文；拿掉修正時會失敗），截圖 `phone-ask-only-turn.png`
- 文件：UX.md §4（討論串）
- 下一個：手機出題實機確認
- 卡住：無

## 2026-11-22 問什麼由手機上的 AI 決定（ADR-0020）
- 做了：產品負責人「決定要問什麼應該交給 edge AI」。手機 judge（AbangEdgeAI，Gemini Nano／Apple Intelligence）一次呼叫回 `{ intent, states, ask? }`，ask＝`{ slot: route|to|from|state, state?, question, options[2～4] }`；情境（定位、常用地點標籤、上一輪問過的題、最近兩輪摘要、頁面）只在手機上組。程式驗證：`core/edge-ask.js edgeAskShape`（手機與伺服器共用，經 `/core/` 提供：種類、長度、問句、沒有數字、選項數與重複、`unsafeAsk`、L2 護欄、代辦說法、語言、狀態題一肯定一否定）＋伺服器 `deviceSlotAsk`／`deviceStateAsk`（規則也認為缺、選項經 `PENDING_SLOTS` 接得回、`keyQuestion` 只試那個狀態會換建議）。通過就用手機的題目與選項（說明、pending、key、這一輪的一句回答仍由程式），與規則衝突以手機為準，手機沒給照規則保底；網頁版不變。`ask.askSource`、最後 `done.askCheck`、log `ask`／`deviceAsk`（不記題目）。試判斷第 4 段標來源、列被擋的題目與原因。Android JSON（輸出 160 token、帶情境）、iOS `@Generable EdgeAsk`。sw `v1.2.0`。
- 測試：npm test 全過（新增 `test/edge-ask.test.js` 16 項：形狀、整理、巢狀 JSON、指示與情境、請求驗證、採用、寧可不問、衝突順序、英文、模型與 edge 模式、log、試判斷；#115 情境 AR-*／AS-* 用假外掛「合理」「亂來」各跑一遍）；E2E 新增 2 項（手機題目、退回規則、網頁版不變、試判斷來源，截圖 `phone-edge-ask*.png`）；Android assembleDebug、iOS xcodebuild（不簽署）通過
- 文件：ADR-0020（新）、ADR-0016、AGENT.md §3、§3.1、§3.6、§5.3.1、UX.md §5.0.1、PLAN.md
- PR #116 獨立審查修正（沒有手機題目時與 main 一致，2229 組對照）：①狀態題題目要問對狀態（`stateQuestionOk`：有那個狀態的字、沒有別的狀態、不反著問、不改問交通方式），選項一律用程式的 `STATE_ANSWERS`；②誘導繞過：NFKC、去掉格式字元與空白後再比 `unsafeAsk`、誘導字、連續數字（國字、圈圈數字）、L2 護欄，伺服器加跑防詐規則庫，題目只能一句、要切題，選項要整個就是地名；③控制與格式字元 zod 400、手機先擋；建議：選項只收前文與情境出現過的地名與路線、起點不能當目的地、指示不放具體例子；Android 截斷撈回判斷只丟 ask；習慣確認與說過的預設狀況優先（手機狀態題只取代關鍵因子）。單元測試 +6、E2E 假外掛加上這些亂來的情況。
- 下一個：實機確認出題品質與延遲（Pixel、iPhone）
- 卡住：實機數據需 Pixel 與 iPhone 15 Pro 以上

## 2026-11-22 缺必要欄位就問（哪一路公車、要去哪裡、從哪裡出發）
- 做了：試判斷看出的三個 agent 行為問題，照「該問就問、不要自己猜」走 ADR-0016 的 ask／pendingAsk。①問公車沒說哪一路（「公車還要多久？」「How long until the bus comes?」）→「哪一路公車？」（選項：這段對話最近提到的路線、看附近有哪些公車；打 307 接回「307 公車還要多久？」）。②只說起點（「從台北車站出發」「我在板橋，要出發了」「I'm leaving from Taipei Main Station」；判斷層說是行程時也一樣）當起點，問「要去哪裡？」；想去沒說哪裡（「我要去」「怎麼去？」）也問；選項是最近說過的地點與回家／去公司（手機有設定才顯示）。③沒定位、預設起點（臺北車站）在目的地 300 公尺內時，不算「臺北車站到臺北車站」，問「你從哪裡出發？」（用我的位置、從家／公司出發）。都在查資料、請定位前問，回答只有一句；示範、edge（手機寫回答）、模型模式都由程式問。`PENDING_SLOTS` 加 `route`／`to`／`from`，`pendingAsk` 多收 `from`、`to`、`lang`；打字的短答接回原問題，在問別的（天氣、油價、有問號）不當答案。試判斷第 4 段顯示這些新問題（缺的欄位被問到時不再標「沒有針對問」；常用地點選項標「有設定才會出現」）。sw `v1.1.1`。
- 測試：npm test 全過（新增 test/ask-slots.test.js 10 項：解析、300 公尺、問句與選項、打字回答與不吞新問題、請求驗證、matchAnswer、runDemo、模型模式；情境 AS-1～AS-7；改 2 項舊測試的句子）；E2E 新增 2 項（問阿幫缺路線／只說起點、沒定位到預設起點＋英文＋常用地點選項），改試判斷 2 項
- 文件：ADR-0016 第 3 點、AGENT.md §3.3、PLAN.md
- PR #115 獨立審查修正（約 250 句對照 main，原則「寧可不問，也不要誤問或吞掉別的問題」）：①缺路線改在 `parseIntentRaw` 最後才判斷、條件收窄（票價、怎麼坐、帶什麼、天氣、收班、班距、老人…都不問），一句問好幾件事的分段不問、模型模式也不攔；②剛選了公車（棕9）時「剛剛那班／那班公車／公車一直不來，還要等多久」查那一班；③一句問好幾件事不放沒有路線的公車、「我等公車等好久，要去台北101」照行程坐公車；④手機判斷是查公車但句子「搭公車到西門町」照行程；⑤打字回答只收地名；⑥中文輪打英文地名、英文輪打中文地名都換成規則聽得懂的句子；⑦「那去／改去台北101」不再問、按「用我的位置」定位又失敗第二次不再給那個選項；⑧前端缺欄位的問題「好／不用」不選按鈕；⑨「要去哪裡？」之後「那叫車呢」起點沿用（`ASKED_DEST`，英文同）。建議項：缺欄位不先呼叫完整版判斷模型、英文「bus station／waiting for the bus／late at night」不問、「about to go home」當回家（沒設定家用英文說明）、「那坐公車要多久」改坐公車、常用地點與最近的火車站也看預設起點、文件寫明「你從哪裡出發？」只在示範與 edge。單元測試 +10、情境 AR-1～AR-19。
- 下一個：產品負責人看截圖
- 卡住：無

## 2026-11-22 「阿幫的腦袋」現場試判斷：四段（意圖與狀態、資料夠不夠、預計回答、下一個預計問你）
- 做了：產品負責人要能判斷阿幫「夠不夠聰明」。`#/ai` 的試判斷按一次逐段出現四段，每段標來源（手機・Gemini Nano／伺服器・規則／伺服器・程式／伺服器＋手機）、耗時、有沒有用網路，可展開原始 JSON（textContent）、「複製這次結果」只到剪貼簿。①意圖與狀態：手機上的 AI（沒有網路，主視覺核心動畫照舊）；網頁版、關掉、不支援、這次沒判斷出來 → 伺服器判斷層的結果並說原因，也寫伺服器有沒有採用手機的判斷。②資料夠不夠：`/api/v1/agent` 在 `clientCaps.trial` 時於判斷完、請定位前送 `trial` 事件（`core/agent/trial.js`：各意圖需要的欄位、有哪些、缺哪些、缺的怎麼補〔定位／現在／預設〕；規則聽不懂但判斷層聽懂時照判斷層列欄位並說「這一輪會當成聽不懂」；會查的資料來源與真實／示範原因：伺服器設定示範、沒有金鑰、沒開開放資料下載；TDX 2 分鐘內曾用完額度時附一句〔`withTdxFallback` 記時間〕）。③預計回答：真的跑一次 edge 模式（不呼叫任何伺服器模型），伺服器請定位時不給（記下「會先問你在哪」，回答是不給定位時的預設起點），列查了哪些工具與一句結果、程式計分的建議、程式版；手機能寫就在手機上改寫，列改寫文字與護欄結果（沒通過也列出被擋的改寫與原因）。④下一個預計問你：這一輪的「阿幫問你」（題目、選項與種類）、缺欄位但沒針對問時照實標出、還會請定位；動態建議前 3 句（手機猜＋伺服器驗證，不能用就規則）標來源。思考動畫沿用「阿幫在想」並多「在猜你接下來想問什麼」階段。5 個測試句（含資料不夠「公車還要多久？」、英文、防詐）。`clientCaps.engine` 在 `trial` 時可省略（網頁版）；log 只多記 `trial: true`。sw `v1.1.0`。
- 測試：npm test 全過（新增 test/ai-trial.test.js 16 項：欄位判斷、固定說明與擋下、英文欄位、資料來源原因與 TDX 額度、請求驗證、trial 事件時機與重送、事件摘要、四段組裝〔網頁版、手機改寫通過／沒通過、手機判斷失敗、英文〕、字典與動畫）；E2E 新增 2 項（App 假外掛四段＋展開 JSON＋複製、網頁版＋防詐＋英文＋不能寫回答），改 3 項（網頁版也能試、送出只有這一句、英文頁）
- 文件：UX.md §5.0.1、AGENT.md §3.1、§3.6，PLAN.md
- 看出來的缺口：缺必要欄位時阿幫只給通用的「這題我查不到」選項，沒有問缺的欄位；「從台北車站出發」被當成目的地（PLAN.md 待產品負責人決定）
- PR #113 獨立審查修正：第一個測試句改「我快遲到了，怎麼去台北101」（原句不給定位時預設起點＝目的地，根本問題下一個 PR 處理）；謝謝／對不起／重來算固定說明；TDX 額度提醒縮成 2 分鐘、不說現在是示範；規則聽不懂時資料來源標「如果聽懂了會查」；重畫時先停掉舊的一輪、複製鍵這一輪好了才能按；`clientCaps` refine 改成 `engine || (trial && edgeWrite)`；補 handler 層級（模型呼叫 0、log `trial: true`）、改寫沒過護欄回 `candidate`／`why`、防詐不送 `trial` 的測試。
- 下一個：產品負責人看截圖；實機（Pixel、iPhone）確認改寫與猜下一句
- 卡住：無

## 2026-11-22 動態「下一句」：手機上的 AI 猜使用者接下來想問什麼（程式驗證查得到）
- 做了：產品負責人回饋「輸入 hint 都一樣」。輸入框 placeholder、輸入框上方建議（問阿幫頁與底部對話面板）、首頁範例改成依情境動態：情境只在手機上組（頁面、最近兩輪問題與結果摘要、時段、常用地點標籤、進行中提醒；不含座標）；App 裡手機上的 AI（外掛 `AbangEdgeAI.suggest()`，Android Gemini Nano、iOS Foundation Models）猜 3～4 句 → `POST /api/v1/suggest/check` 只送句子、用 `parseIntent` 驗證查得到 → 丟掉畫面上已回答的；網頁版、不可用、逾時 1.5 秒或不足 3 句用情境規則補（下雨少淋雨的走法、建議捷運就問下一班、深夜收班、早上去公司、公車頁下車提醒…）；程式計分排序（相關、即時資料優先）；產生中保留舊的、好了再淡入，鍵盤焦點留在建議群組；設定頁「用手機上的 AI 猜我接下來想問什麼」；sw `v0.9.9-suggest`。
- 測試：npm test 736 項全過（新增 test/suggest.test.js 14 項：情境不含座標、驗證、規則逐句 parseIntent、排序與排列、首頁、模型回傳整理、log、judge 優先、讓位後的忙碌錯誤不暫停）；E2E 101 項全過，新增 6 項（建議產生中送出問題、網頁版規則隨情境變、App 假外掛 5 句只留 3 句、設定關閉、公車頁、首頁早上 vs 深夜）；Android assembleDebug、iOS xcodebuild 通過
- 文件：UX.md §3.2、§6、§10，AGENT.md §5.4、§7，ADR-0014 第 8 點，PLAN.md
- 定案（產品負責人看過截圖）：公車／捷運頁或剛查過公車到站時提醒類動作排第一，其他情境問句在前；驗證端點 log 只記句數、設定頁寫明「只送句子、不存」；judge 優先（送出問題時取消正在跑的 suggest，Android suggest 另用執行緒）；規則句地名維持（反正經 parseIntent 驗證）。單元測試 +3（排列、log 不記句子、建議產生中送出問題）、E2E +1（假的單執行緒外掛：建議產生中送出，deviceJudge 仍帶到）。
- 實機風險先處理：取消建議後 3 秒內 judge 遇到忙碌類錯誤（ML Kit `BUSY`／`CANCELLED`；iOS 取消中、限流、同時有請求）回 `busy`、不暫停 10 分鐘、不跳 JS 斷路器，這一題改由伺服器判斷（單元測試 +1）。
- 合主線（#107 阿幫問你、#108 回答在手機上寫）：外掛與斷路器整併——judge ＞ write ＞ suggest：judge 與 write 開始前都先取消正在跑的 suggest（JS `cancelSuggest`、原生端 `stopSuggest`），手機正在寫回答時不猜下一句；write 也用同一個斷路器（`edgeTrips`、取消後 3 秒內的忙碌錯誤不暫停）；`edge-write.js` 改用 `edge-judge.js` 的外掛存取；只剩一種方式時的換條件建議（#108 R1 的 `single.suggest`）標 `pin`，動態建議一律排最前面；sw `v1.0.3`。合主線後 npm test 818 項、npm run e2e 111 項全過，Android assembleDebug、iOS xcodebuild 通過。
- PR #112 獨立審查修正（合主線 #109 長對話後）：suggest 的錯誤一律不設 Android 10 分鐘暫停、取消記號在呼叫模型前檢查、自己逾時記取消時間、iOS 結束時清掉同一個 task；正在判斷或寫回答、網址帶問題進頁時不猜；suggest 不可用只停 suggest；伺服器驗證與手機整理都擋網址、網域、email、@帳號、長號碼、電話、加 LINE、匯款、點連結、座標，去掉意圖欄位後剩超過 16 字也擋；情境遮「25.04,121.51」這類座標；送出中換頁或提醒變了不換建議、送出時先拿掉同一句與上一輪的動作；猜＋驗證共用 1.5 秒；英文句上限 60、英文公車頁動作用英文；保留 #109 的 rounds.touch、follow、確認句寫在那一輪、clear 一起重設（follow 規則寫進 UX.md §3.2）；設定與隱私頁補「句子可能含你剛問過的地名」。單元測試 +6、E2E +4。
- 合主線 #110（深夜原因）：`single.suggest` 與 `missing` 照 #110；「只剩一種方式」的換條件建議仍標 `pin` 排最前面；sw `v1.0.8`。
- CI（UTC）修正：時段、平日／假日改用台灣時間計算（`core/suggest.js` `twClock`，與 `nowTW` 相同，不用 getHours／getDay）；`TZ=UTC npm test`、`TZ=UTC npm run e2e` 全過（單元測試 +1）。
- 合主線 #111（短劇）：動態建議認得找短劇（`drama` 算查得到、比對劇名與排行、等車與晚上有短劇建議、手機模型指示加短劇）；我的規格改為 AGENT.md §5.5（§5.4 是短劇）；首頁問候語也改用台灣時間；sw 維持 `v1.0.8`（單元測試 +2）。
- 下一個：實機確認句子品質與三個任務輪流用模型的延遲

## 2026-11-22 D 審查修正（PR #111 獨立審查）
- 做了：①限制級：分級比對加英文代碼（restrict、R18…），缺分級或不是字串也不推；示範資料改用英文代碼。②找劇不搶交通與天氣：歌劇、京劇、舞台劇、兒童劇、音樂劇、話劇、布袋戲、劇院、藝文中心不算；句子有交通或天氣字眼、說了要去的地名（沒有《劇名》）不判找劇；英文「去劇院怎麼走」也不算。③手機寫回答的護欄比對《劇名》：截短、改字、資料沒有的劇都擋。④repo 掃描加子網域、不帶協定的網域、合作方英文名稱（雜湊比對）、private/ 也掃。⑤測試假資料不用合作方的欄位名；文件、隱私頁改成泛稱（合作的短劇 App、App 內活動頁），DATA_SOURCES 用自己的話寫。⑥下載後先正規化再快取（最多 50 部），回應超過 2 MB 不解析。⑦等車推劇的排行在一輪開始就並行拿，不拖慢回答。⑧輪替輪次改用手機送的 `turn`（訊息只送最近 10 則）。合主線 #109、#110。
- 測試：drama.test.js 18 項（新增分級、50 部上限、回應大小、預先拿排行、輪次驗證、找劇誤判）、edge-write 劇名 1 項、情境 D1-9～D1-13
- 文件：ADR-0019、AGENT.md §5.4、DATA_SOURCES.md §5.4、PROGRESS.md
- 下一個：產品負責人看截圖（D-06）
- 卡住：D-07（合作方提供 `.env`）

## 2026-11-22 D-01～D-05 阿幫・短劇（MyDrama，ADR-0019）
- 做了：第一個非政府開放資料的內容合作來源。`core/services/drama.js`（公開讀取端點：排行、搜尋、單劇、簡介、熱搜；網址、App 連結範本、商店頁只在 `.env`；防禦解析、正規化成阿幫欄位、限制級不列、404／410 轉 UserError、上游錯誤不含網址；快取排行／搜尋 10 分、單劇 1 小時）＋`drama-mock.js`（虛構示範片庫，同一套解析）。工具 `drama_picks`／`drama_search`／`drama_series`（pack `drama`、L1、卡片 `drama`）。找劇意圖（排行、類型、其他題材、《劇名》劇情、沒找到改熱門、英文）。等車推短劇：`execTools` 在到站結果後算在站牌要等幾分（公車扣走過去的時間、捷運最快一班），≥ 5 分、< 40 分從熱門前 5 部可從第 1 集看的裡依台灣日期＋對話輪次輪替推一部（產品負責人定案），新事件 `aside` 接在卡片下方（看這集／不用了），一輪一次、設定可關、英文不推、1.5 秒拿不到劇就不提。`host.openApp`：先開 App，1.6 秒沒離開畫面開商店頁；連結在伺服器、事件、前端三處檢查。運動建議：`exerciseNudge` 句子與 `exerciseLink()`，接線留給運動建議分支。合併主線（#107、#108）後事件型別同時有 ask、answer_draft、aside；手機寫回答的工具包加 drama。SW v1.0.6。
- 測試：npm test 新增 drama.test.js 16 項（含 repo 不含 MyDrama 網址的掃描）、契約 5 項、情境 8 個；既有測試更新工具數、事件數、資料來源。E2E 新增 4 項（等公車出現短劇提示＋設定關掉、手機與桌面短劇卡片、甜寵搜尋與劇情簡介）
- 文件：ADR-0019；MCP_TOOLS.md、CARDS.md、AGENT.md §3.1／§5.4、UX.md §5.0.5、DATA_SOURCES.md §5.4、PLAN.md、README、.env.example
- 下一個：產品負責人看截圖（D-06）；合作方提供 `.env`（D-07）
- 卡住：真實片庫與 App 連結需要 `MYDRAMA_*`；公開端點沒有每集長度（D-08）

## 2026-11-22 R2 審查修正（PR #110 獨立審查）
- 做了：①「明天早上9點前從台北車站到台北101」合成的出發時間從 05:00 改為不早於 06:00（原本把捷運當收班改推叫車，退步），使用者沒說出發時間時深夜一句不帶時間；② 捷運營運判斷看走到站的時刻；③ 05:00～05:59 說「捷運還沒發車」（英文 hasn't started yet）；④ 只有一種方式＋深夜不重複，「明天 00:10 出發：00:10 出發…」去重（`night.body`）；⑤ `directTrips` 內部 routeEta 429 記下並照實說公車資料查不到；⑥ 站牌狀態 4（今日未營運）不當收班；⑦ 起訖 10 公里內沒有捷運站不說「捷運沒列入」；⑧ 決策圖英文讀屏用英文名稱與原因；⑨ 深夜＋TDX fallback 時 speak 只說一次額度；⑩ `departOf` 收到早於現在 1 小時以上的 HH:mm 視為明天（火車查隔天）。合併主線（#107、#108），SW v1.0.5。
- 測試：test/trip-night.test.js 新增 8 項（每個審查項目）；intercity、pm5 兩項依新行為更新；E2E 英文深夜加讀屏檢查
- 文件：MCP_TOOLS.md 6.6、ADR-0010、PROGRESS.md
- 下一個：真實捷運首末班時刻表取代常數
- 卡住：無

## 2026-11-22 R2 深夜與沒列入的原因：00:10 問「去台北101」說清楚公車、捷運為什麼不在
- 做了：產品負責人實機回報半夜 00:10 問「去台北101」沒有公車和捷運，以為是 bug。`core/services/trip.js`：捷運加營運時間常數 `METRO_HOURS`（台北、台中、高雄約 06:00～24:00，機場捷運約 06:00～23:59；⚠️ 以各系統公告為準），收班不列入（`skipped`：「捷運已收班（約 06:00 首班）」）、收班前 30 分列入但 `lastTrain` 提醒末班，真實與示範資料都適用；捷運沒列入也分原因（附近沒有捷運站、走到站太遠、同一站）。真實模式但公車因 TDX 額度用完改用示範資料（`metrics.fellBack('directTrips')`）時，公車深夜也依時間估並標 `fallback: 'tdx-limit'`。輸出 `missing`（任何時候都列沒列入的方式與原因，含中英；太近、太遠不列）與 `night`（`trip-considered.js nightOf`：「現在 00:10，公車和捷運都收班了（捷運約 06:00 首班），先比走路、YouBike、叫車」）。行程小幫手 `speak`、示範回答、英文回答都以這句開頭，模型模式 `mustSay` 漏講時補在最前面；白天公車、捷運沒列入時回答補一句原因、討論串「→ 影響」多「沒列入：…」。卡片「沒列入」清單改用 `missing`（英文用 `whyEn`）、最上面橘底深夜一行；決策圖沒列入節點標「收班／沒列入」、圖下 `.dg-missing` 寫原因。網頁 agent 這一輪的「現在」（示範時鐘）帶進 `plan_trip`，才說得出「現在 00:10」。SW v1.0.0-night。
- 測試：npm test 新增 10 項（test/trip-night.test.js 8 項、cards-schema 深夜與末班 2 組）；E2E 新增 1 項（示範時鐘 00:10：回答第一句、卡片、決策圖，中英；截圖 phone-trip-night*.png），「桃園深夜只剩叫車」改數未排除的方案節點
- 文件：MCP_TOOLS.md 6.6；CARDS.md trip；UX.md 決策圖與深夜；ADR-0010 調整紀錄；PLAN.md R2；PROGRESS.md
- 下一個：真實末班車（TDX 捷運首末班時刻表 `StationTimeTable`／`FirstLastTimetable`）取代常數
- 卡住：無

## 2026-11-21 長對話：舊的輪收成一行、換話題分段、今天問過目錄
- 做了：產品負責人回饋「跟 Abang 談話很久後，整個會變很長」。每一輪包成 `.round`（提問＋回答）；只有最新一輪展開，舊的收成一行摘要按鈕（`public/js/agent/turn-summary.js` 由工具結果、決策、總結產生，不經模型；英文那一輪用英文），點了展開再收起；收起時決策圖停光點（`decision-graph` 加 `pause／resume`）。正在回答、5 秒內操作過、阿幫反問還沒回答的那一輪不收。換話題（類別不同）或隔 30 分鐘插分隔線「新的話題・22:40」。超過 3 輪對話上方「這次問過」目錄、捲上去出現「回到最新」（只在整頁；底部面板一樣收合）。在對話裡設的到站、出門、下車提醒，提醒頁那一筆加「看當時的對話」（`chat-links.js`，只在記憶體；`reminderItems` 加 `ref`）。收合與插分隔線用錨點補捲動、不跳動；reduced motion 不動畫。sw.js `v0.9.9-chat`。
- 測試：npm test 730 項全過（新增 test/chat-collapse.test.js 8 項）；E2E 97 項全過（新增 2 項：連問 5 題、換話題、目錄、回到最新、提醒頁連結、底部面板；動畫開著的收合與決策圖暫停）；「接著問時天氣空品收合同上」改成先展開第二輪
- 文件：UX.md §4.17、PLAN.md（阿幫常駐）、PROGRESS.md
- 下一個：Pixel 實機看長對話的收合手感（iOS Safari 沒有原生捲動錨定，靠程式補）
- 合主線（#107 阿幫問你）：「阿幫問你」用打的回答時，那句話接在問題那一輪裡（收起時一起收）；決策圖沿用 #107 的 `view.dg`（收起時 pause）。sw.js `v1.0.2`。
- 卡住：無
- 產品負責人定案（看過截圖後）：交通類（行程、公車、捷運、高鐵台鐵、YouBike、叫車、路況）算同一個話題，天氣／空品／出門建議一類，30 分鐘規則不變；送出新問題後自動捲到最新一輪（收起動畫播完才捲，reduced motion 直接跳；換話題時連分隔線一起看到），「回到最新」留給自己往上捲時用（露出判斷扣掉輸入列高度）；「今天問過」改「這次問過」（英文 This chat）；「正在操作」5 秒不變。回答途中只用判斷層的意圖判斷換話題（行程會先查天氣，半途的工具結果會誤判），沒有意圖時答完再看全部結果。npm test 730 項、E2E 97 項全過。
- PR #109 獨立審查修正：判斷層 `followUp` 帶到前端、status 只記候選話題（第一個 agent_note／tool_start 再定案），接著改不再誤分段；換話題往前比最近有話題的輪；自動收起時焦點在那一輪裡就移到摘要按鈕，剛出現的摘要先 `aria-hidden` 0.8 秒（讀屏待實機確認）；收起的輪卡片停止刷新、展開（最近兩輪）恢復；lite-motion 不播收合動畫；`?turn` 只收數字、網址依頁面；提醒連結只連 10 分鐘內操作過的輪、取消就拿掉；「阿幫問你」開著或帶 pendingAsk 時上一輪先留著（答完查出自己的卡片就照常收）；到站提醒確認句接在那一輪；排隊的問題保留 follow；桌面目錄 640px 置中。合主線 #108（answer_draft 手機寫回答在同一輪裡、前文送程式版 draft），sw `v1.0.2`。test/chat-collapse.test.js 12 項、E2E 長對話 7 項。

## 2026-11-22 M12-E7 審查修正：回答也在手機上寫（PR #108 獨立審查）
- 做了：程式護欄改成比對「數字＋單位」（同義單位正規化），其他方案的數字只能用在提到它的那一句，關鍵數字順序要一樣；國字（一小時、半小時、一一九、八成、八點）、英文數量（two-minute、one hour、dozen、eighty）、時段（早上…）擋下；ADR-0011 代辦說法（已幫你安排／預約、司機已在路上、已幫你設好提醒、Your Uber is on its way）；L2 輸出護欄直接重用（規則本體搬到 `core/output-guards.js`，`guardrails.js` 改為重新匯出，前端以 /core/ 取得）；提醒或數字前加否定（不用帶傘、不是末班、不用打 119）；沒加引號的站名路名、裸網域、markdown 連結。多輪：送伺服器的前文用程式版總結（畫面顯示改寫）。「聽不懂」與 reply 選項只接受全字相符。上一題還在寫回 busy、逾時 5 秒後強制放掉；給模型的事實帶鍵名與單位、不截掉其他方案；常用地點沒設定那一輪不改寫；原生 write() 輸入超過 4000 字拒絕；頁底照實說、「今天寫了幾次」只算通過的、聽不懂的問句也檢查一輪只問一個。順手修 test/en-notes.test.js 的時間相依（固定時間）。
- 測試：npm test、npm run e2e 全過（test/edge-write.test.js 新增審查案例 9 項；E2E 加接著問的前文檢查、頁底說明）
- 文件：ADR-0017（護欄細節與限制照實寫）、AGENT.md §3.5、PROGRESS.md
- 下一個：實機量 Gemini Nano／Apple Intelligence 的通過率（規則變嚴，預期通過率下降，看實機數據再調）
- 卡住：無

## 2026-11-21 R1 判斷看得到：討論串與決策圖逐項說明天氣、空品、路況怎麼影響建議
- 做了：`core/services/trip-considered.js`：`plan_trip` 輸出 `considered`（天氣、空品、國道路況各一筆：值、資料一句、影響一句、`effect`＝none／score／自動狀態 key、查不到、示範標記）與 `single`（只有一種方式時，依各方式沒列出的原因組說明＋建議）。`execTools` 在行程結論前送三個 `data_note`（新事件；示範與模型模式相同，不經模型），前端以工具發言樣式排在行程發言前面，示範模式另外查過的角色不重複。決策圖資料欄改用 `decision.considered`：每個來源一個節點、帶值與影響，不影響與查不到淡色、不標成勝出關鍵。最近的空品測站超過 25 公里不採用（之前墾丁會拿台中大里測站判斷）；另外查的 `aqi_nearby` 影響也一樣。只有一種方式：`speak`「只找到叫車一種方式」、討論串影響與示範總結說原因（太遠、附近沒有站、幾點以後沒有趕得上的班次、示範資料是模擬的），「接下來可以」給「改成明天早上出發」「改從台北車站出發比較看看」。模型看到的工具文字多「判斷用到的資料」「只有一種方式」兩行。合併主線（#101～#105）後：TDX 額度用完改用示範資料時，路況那一行標示範並說明。審查修正：建議 chip 帶著使用者說的起點；只有一種方式的說明看這次有沒有 TDX fallback（`currentFallback()`）；data_note 去重改在 tool_start 記角色（工具平行時天氣可能晚到）。SW v0.9.9。
- 重現與判斷（第 4 點）：示範的公車、YouBike、天氣本來就以使用者位置產生；「只比了叫車」是 20 公里以上的行程在 23 點後（示範客運 06～23 點、火車沒有班次）。捷運與空品的示範資料是真實站名與真實數值片段，在台北以外「以位置為中心產生示範站」會變成假的捷運站與假測站讀數，所以不做；改成照實說原因（查不到、太遠、沒有班次）並標明示範資料範圍。
- 測試：npm test 新增 13 項（trip-considered.test.js）、agent-model／agent-events 更新；E2E 新增 2 項（模擬模型模式的討論串與資料欄、桃園深夜只剩叫車）
- 文件：AGENT.md §3.1、§5.2.10b；UX.md §4、§5；MCP_TOOLS.md plan_trip 7.1；ADR-0009 補充；PLAN.md R1；PROGRESS.md
- 下一個：「阿幫問你」合進來後，single.suggest 改用它
- 卡住：無

## 2026-11-21 M12-E7 回答也在手機上寫（ADR-0017）
- 做了：手機 App 的系統模型可用、外掛回 `write: true`、開關開著時，請求帶 `clientCaps: { edgeWrite, engine }`（zod strict）；伺服器不論 Claude／地端設定都不呼叫任何 AI 模型（判斷層只用快速版），走規則路徑查資料、`decide.js` 計分，送 `answer_draft { text: 程式版總結, facts: 事實清單（不含座標與起訖點）, lang }` 取代 `text`，`status.mode = 'edge'`。外掛 `AbangEdgeAI.write`：Android ML Kit GenAI Prompt API（Gemini Nano）、iOS Foundation Models（Apple Intelligence），原生 2.3 秒取消、JS 等 2.5 秒。程式護欄 `core/edge-write.js`（`checkRewrite`，經 `/core/` 給前端）：數字與時間只能來自草稿或事實清單、關鍵數字不能少、國字／英文數量、ADR-0011「已幫你叫好／訂好／付款」、投資建議、重要提醒（示範、末班…）、引號名稱、語言、長度；不過、逾時、失敗、草稿太長 → 程式版。防詐不改寫、安全情境照舊。畫面：思考動畫「在手機上寫回答」、回答上方合成一行（「手機上的 Gemini Nano 聽懂你的問題，也寫了這次的回答。」／只有寫回答「這次的回答由手機上的 Gemini Nano 寫。」／「手機上的 Gemini Nano 聽懂你的問題；回答用阿幫的固定說法（沒通過檢查／逾時）。」，產品負責人決定）、設定頁開關「回答也在手機上寫」（預設開）與隱私權政策、`#/ai`「寫回答」一格（引擎、今天幾次、上次多久、通過比例，只存手機）。sw.js `v0.9.9-write`。
- 測試：npm test 739 項全過（新增 test/edge-write.test.js 17 項）；npm run e2e 98 項全過（新增 3 項，截圖 phone-edge-write.png、phone-edge-write-fallback.png）；Android assembleDebug、iOS xcodebuild（不簽署）編譯成功
- 文件：ADR-0017（新）、adr/README.md、ADR-0014、AGENT.md §3.1／§3.5／§7、UX.md §5.0.2、PLAN.md、CLAUDE.md
- 合主線（阿幫問你 #107）後：edge 模式聽不懂時改用 `ask` 給 4 個查得到的選項（`unknownAsk`，產品負責人：edge 模式一律不用伺服器模型）；sw.js `v1.0.1`
- 下一個：實機量 Gemini Nano／Apple Intelligence 的改寫通過率與延遲
- 卡住：實機（Pixel、iPhone 15 Pro 以上）改寫品質待 Austin 確認

## 2026-11-21 真實資料接上：TDX、氣象署、環境部金鑰；TDX 頻率限制
- 做了：Austin 申請並放好 TDX、氣象署、環境部金鑰（只在 .env），交通、天氣、空品、地震都變成即時資料。實測 TDX 新帳號在「加值應用」審核前每分鐘只有 5 次（429），行程比較會連續呼叫而失敗：tdx-client 加請求排隊（同時 3 個、間隔 220ms）、429 時照 Retry-After 重試一次；Austin 決定先不申請加值應用，所以額度用完時這一次改用示範資料（`withTdxFallback`，結果標示範並說明），不讓查詢失敗。
- 測試：npm test 722 項全過（test/tdx-rate-limit.test.js 5 項）
- 文件：DATA_SOURCES.md、PROGRESS.md
- 下一個：TDX 加值應用審核通過後重測額度；行程比較減少 TDX 呼叫次數（快取、合併查詢）
- 卡住：TDX 加值應用審核（Austin）

## 2026-11-21 M14-02 阿幫會看（＋M11-03 原生相機掃發票）
- 做了：專案內外掛 `AbangVision`（Android：系統相機寫 App 暫存檔讀完即刪、Photo Picker、ML Kit 中文文字辨識 16.0.1 與條碼掃描 17.3.0 打包版、Gemini Nano 看圖分類〔選用，試過才回報〕；iOS：UIImagePickerController、PHPicker、Vision 讀字與條碼）。前端 `public/js/vision.js`：輸入列相機鍵（問阿幫、底部對話、防詐頁）、「阿幫在看」動畫、「阿幫看到了：…」確認後才送；可疑訊息走防詐（生活頁先問）、站牌組問題可改、發票存進我的發票並對獎；個資提醒與遮號碼；網頁版只用瀏覽器本機辨識。規則 `core/vision-text.js`（共用給前端）；demo-intent 認得問題裡的站名、`bus_route_eta` 有站名沒縣市時用位置推縣市。設定頁「讓阿幫看照片」、隱私權政策、`#/ai`「阿幫會看」卡。SW v0.9.7-vision。
- 測試：npm test 新增 18 項（vision.test.js）；E2E 新增 6 項（假外掛：簡訊、站牌、發票、權限被拒、網頁降級、reduced motion）；Android assembleDebug、iOS xcodebuild（不簽署）成功
- 文件：ADR-0015、adr/README、UX.md §5.0.4、AGENT_ANTIFRAUD.md §1、PLAN.md（M14-02、M11-03）、CLAUDE.md、PROGRESS.md
- 下一個：Pixel、iPhone 實機確認讀字品質與權限流程
- 卡住：無（APK 大小：打包版 ML Kit 讓 debug APK 約 10→74 MB；產品負責人同意打包在 App 裡）
- 審查修正：拍照暫存檔在 App 被回收時也刪、外掛啟動清空、FileProvider 只開放 cache/vision/；讀圖接住 OutOfMemoryError、解碼時就縮；Gemini Nano 只有 NOT_SUPPORTED 才記不支援；網址降為 1 分、讀到路線時不蓋過站牌；常駐播報區與每步焦點；輸入列相機鍵只在能讀字時顯示；交給防詐頁的文字 30 秒過期；iOS 擋重入、發票不做語言校正。
- 合併主線（語音 M14-01，PR #102）：輸入列＝相機（左）、輸入框、麥克風、送出（375px 不溢出，輸入框 min-width 0，E2E 量寬度）；AbangVision＋AbangVoice 都註冊、Info.plist 相機／麥克風／語音權限都在；設定頁兩個開關與隱私段落、#/ai「聽」「看」兩張卡；「阿幫會看」改為 UX.md §5.0.4；ADR-0015 補語音細節；SW v0.9.8。

## 2026-11-21 M14-01c 語音審查修正
- 做了：權限框與取消的競爭（原生 start 記號碼、權限回來先比對，被取消就 reject client 不開麥克風；Android 權限框的 onPause 不拆；JS 準備聽時的 visibilitychange 不取消）；長按真的放開才結束（start 帶 hold：iOS 不因停頓收尾、Android 停頓 8 秒；提早收尾時 JS 累加那一段接著聽）；Android available 的 checkRecognitionSupport 包 try/catch＋3 秒逾時；Android 13 下載語言包的辨識器延後拆（待實機驗證）；iOS teardown 把音訊類別設回 ambient、監聽音訊中斷與引擎設定改變；原生到背景時送 error 事件。
- 測試：voice.test.js 14 項；E2E 新增權限框不取消、長按帶 hold
- 文件：UX.md §5.0.3、PROGRESS.md
- 下一個：合併主線、送 PR
- 卡住：無

## 2026-11-21 M14-01a 語音只在手機上辨識、協助下載語言包、不支援就反白
- 做了：依產品負責人決定拿掉「退回系統／雲端辨識」：Android 只用手機上的辨識器，API 33+ 看語言包（可下載 → 第一次按麥克風就 `triggerModelDownload`，Android 14+ 用 ModelDownloadListener 回報進度，13 每 3 秒再問；下載中麥克風「準備中」；排在 Wi-Fi／失敗 → 「到手機設定下載」開語音輸入設定）；API 31、32 語言不能用回 `language-missing`。iOS 只在 `supportsOnDeviceRecognition` 時用（SFSpeechRecognizer 沒有下載 API，說怎麼開聽寫）。不支援就反白（`aria-disabled`、仍可按、按了說原因）；網頁版不能本機辨識仍不顯示。`#/ai`「聽」卡片、設定頁、隱私權政策、Info.plist 文案改成「語音只在手機上轉成文字，不錄音、不上傳」。
- 測試：voice.test.js 12 項（新增語言包下載）；E2E 新增 2 項（反白與原因、語言包下載），截圖 phone-voice-unsupported.png
- 文件：UX.md §5.0.3、PLAN.md、PROGRESS.md
- 下一個：M14-01b 實機確認
- 卡住：無

## 2026-11-21 M14-01 阿幫聽得懂：語音問阿幫（手機上辨識）
- 做了：原生外掛 `AbangVoice`（Android `AbangVoicePlugin.java`：API 31+ 手機上辨識器、API 33+ 查語言包、否則系統辨識＋EXTRA_PREFER_OFFLINE；iOS `AbangVoicePlugin.swift`：SFSpeechRecognizer＋AVAudioEngine、`requiresOnDeviceRecognition`、停頓 1.5 秒收尾；都回報 onDevice、partial／level／final／error 事件、錯誤碼對應、到背景就停）。前端 `voice.js`（狀態機、控制器、原生與網頁兩種來源）、`voice-i18n.js`、`agent/voice-ui.js`（麥克風鍵、在聽面板、核心跟著音量）；長按中央鍵放開送出（`abang-dock.js`）；用說的那一句泡泡有小麥克風；設定頁開關與麥克風權限、隱私權政策、`#/ai`「聽」卡片。網頁版只在 Google Chrome 能本機辨識時顯示（無頭 Chromium 呼叫 `available()` 會當掉）。SW v0.9.7。
- 測試：npm test 新增 11 項（voice.test.js）；E2E 新增 6 項（假外掛：麥克風鍵、在聽與即時文字、自動送出接上阿幫在想、長按中央鍵、停頓自動結束、英文辨識、取消、權限被拒、網頁版不顯示／本機辨識才顯示、reduced motion、`#/ai` 與設定）；截圖 phone-voice-listening.png、phone-voice-sent.png；`smoke:android` 外掛清單加 AbangVoice 並檢查麥克風鍵；Android assembleDebug、iOS xcodebuild（不簽署）成功
- 文件：UX.md §5.0.3、PLAN.md M14、CLAUDE.md、PROGRESS.md
- 下一個：M14-01b 實機確認（Pixel、iPhone）
- 卡住：無（實機需 Austin 的手機）

## 2026-11-21 P2 阿幫問你（調整）：同一題 24 小時只問一次；說過的狀況改成每次確認
- 做了：關鍵問題事件帶 `key`（狀態＋起訖座標到小數 2 位），手機 24 小時內問過就不顯示（`habits.js` `seenQ` 只存 8 碼雜湊、最多 50 筆、點「不趕」也算問過）。叫車原因（常帶東西／趕時間／不想走路）不再自動套用：這一輪沒說條件、而且會換建議時問「這次也帶東西嗎？」〔是（猜的）〕〔這次沒有〕，點〔是〕才加上「你說過：常帶東西」重算（`tripAsk` 的 `usualAsk`；kind state＋source usual）。移除 `withUsual`。習慣上限維持 8 分。
- 測試：npm test 全過（`test/ask.test.js`、`test/habits.test.js` 新增題目鍵與「這次也…嗎」）；E2E「阿幫問你」3 項（截圖 `phone-key-question.png`、`phone-usual-ask.png`）
- 文件：ADR-0016、ADR-0010、AGENT.md、UX.md、PROGRESS.md
- 下一個：合併主線（判斷看得到、語音、視覺）
- 卡住：無

## 2026-11-21 P2 阿幫問你：答案取決於使用者時問一句（習慣要確認、叫車問原因、關鍵因子）
- 做了：產品負責人「重要因子應可與用戶互動後完成」「需要使用者互動得到答案會讓整體變快就問」。通用機制 ADR-0016：事件 `ask`（`core/agent/events.js`；options 的 kind：state 加狀態即時重算、reply 送完整的一句、store 存手機偏好、action 手機做事、dismiss；guess；pending）、`core/agent/ask.js`（`tripAsk`、`resolvePending`／`PENDING_SLOTS`）、`core/decide.js` `keyQuestion`（試加趕時間／想省錢／帶行李／少走路，建議會換且差 ≥ 5 分或 ≥ 50 元才問，挑影響最大的）、前端共用區塊 `public/ui/agent/ask.js`（`mountAsk`、`matchAnswer`：直接打「我不趕」「好」也是答案，對不上＝略過並帶 `pendingAsk`）。一輪最多一個（execTools 整輪共用）。習慣改成問過才用：≥ 5 次且 6 成以上問「以後要我優先推捷運嗎？」，說好才送 `userState.habit`；常叫車問原因 → `userState.usual`（你說過的預設狀況，沒說條件時帶入）或叫車加分或不再問。決策圖 chip「你同意：優先推捷運」「你說過：常帶東西」、`addState`／`setHabit`；設定頁列出同意與說過的、可撤銷。情境檢查加 asks／asksNone／askOptions／askKind／askGuess／toNot，情境可指定 `here`、多輪帶 pendingAsk。
- 測試：npm test 717 項（新增 `test/ask.test.js` 14 項、`test/habits.test.js` 改寫 12 項）；E2E「阿幫問你」3 項（截圖 `phone-habit-ask.png`、`phone-key-question.png`、`phone-habit-settings.png`）
- 文件：ADR-0016（新）、adr/README、ADR-0010、AGENT.md §2／§3.1／§3.3、UX.md §5／§5.0、MCP_TOOLS.md、CARDS.md、PLAN.md、PROGRESS.md
- 下一個：P2b PM 的 27 個情境接上 `PENDING_SLOTS`
- 卡住：無

## 2026-11-21 P1 個人化：記住常選的交通方式（只在手機、可關、程式計分）
- 做了：`public/js/habits.js`（localStorage `abang.habits`：只記交通方式與時間，最近 50 次、60 天半衰期、180 天前不算、30 分鐘內同一方式算一次、選滿 5 次才送比例；開關預設開、清除時關著的仍是關的）。「選了」＝行程卡建議方案按導航／叫車／訂票（卡片送 `abang:choice`）、指定方式的決策（「改成 X」、決策圖點方案）、設公車到站提醒或下車提醒（App 重開恢復的不算）。問阿幫送 `userState.habit`（zod：鍵限定、0～1、總和 ≤ 1.01），`execTools` 一律以手機送來的帶進 `plan_trip` `prefs.habit`（模型帶的不採用），示範與模型模式相同。`decide.js` 新增 `HABIT`（最多 +8 分、比例 60% 加滿）：說了／點了狀況、指定方式、不要、抵達時間優先；比最快慢 2 倍且多 20 分以上不加分；理由句「你常搭捷運、省 230 元」。決策圖「你常選：捷運」chip（紫色、可點掉即時重算、「為什麼」看次數、第一次說明一次）、明細「習慣 +8.0」。設定頁「個人化」開關、次數、清除；本機資料清單與隱私權政策補上。sw.js `v0.9.7-habit`。
- 測試：npm test 700 項（新增 19 項：`test/habits.test.js`、`test/decide-habit.test.js`）；E2E 新增 1 項（截圖 `phone-habit-chip.png`、`phone-habit-settings.png`）
- 文件：ADR-0010 權重調整紀錄、UX.md §5 與 §5.0、AGENT.md §2／§3.3、MCP_TOOLS.md plan_trip、PLAN.md、PROGRESS.md
- 下一個：Austin 確認加分上限（8 分）與「常叫車也會推叫車」是否 OK
- 卡住：無

## 2026-11-21 決策權重調整：沒有狀態時以大眾運輸為主，有理由才推叫車
- 做了：Austin 回饋「點去 101 幾乎都是叫車」。叫車在等車、走路、戶外、體力四項永遠最好（合計 45%），費用只佔 15%，無狀態 11 種常見起訖有 10 種推叫車。調整基本權重（費用 20%、戶外 3%、體力 5%、走路 12%）並等比例調高相關狀態倍數；想省錢 ×5 → ×3。結果：無狀態推捷運或公車；趕時間、帶行李、下雨、帶長輩推叫車。ADR-0010 權重調整紀錄。
- 測試：npm test 全過（固定起訖 OD 測試「市區短程（無狀態）」期望改為捷運）
- 文件：ADR-0010、PROGRESS.md
- 下一個：個人化（依使用者過去的選擇微調，只存在手機）
- 卡住：無

## 2026-11-21 模型模式 P5：明確的規則不交給小模型、判斷層不改判
- 做了：PM 第五批地端模型模式 5／8 → 8／8。禮貌話、只有標點、一句多件事、「去火車站」、說了站名的捷運改由規則回答（`ruleFirst`）；runDemo 裡判斷層不再把這幾種改判（「捷運西門站下一般」原本被嵌入分類器判成行程）。另修 ios:dev 在 iPhone 鎖著時誤報失敗、英文公車頁 E2E 隨示範資料時間偶發失敗。
- 測試：npm test 680 項全過
- 文件：AGENT.md §5.2.11、PROGRESS.md
- 下一個：完整模型模式評測（情境 127 個）
- 卡住：無

## 2026-11-21 E9c 合併主線（首頁與導覽重新設計）＋審查修正
- 做了：合進主線（PM 第五批、Λ 圖示、ios:dev、公車街景、首頁與導覽重新設計）。入口接起來：首頁「手機上的 AI」狀態列改連 `#/ai`、我的頁「手機上的 AI」區塊加「看阿幫的腦袋」；`#/ai` 屬於「我的」分區（tabs.js SECTIONS），返回鍵照 backTarget。思考動畫在中央鍵拉出的底部對話面板也正常（E2E）。審查修正：手機判斷那句只在回答上方說一次（頁底不重複，英文提問時英文）；iOS `contextSize` 在 26.x 是 SDK back-deploy 寫死的 4096，改成 iOS 27 起才回報；Android 查模型名稱與 token 上限移到另一條執行緒且只查一次（不擋 judge）；測試不綁 SW 版本號。SW v0.9.6。
- 測試：npm test 678 項全過；E2E 80 項全過；Android assembleDebug、iOS 實機目標 xcodebuild（不簽署）都成功
- 文件：UX.md §5.0.1、§5.0.2、ADR-0014 第 6 點、PROGRESS.md、CLAUDE.md
- 下一個：實機確認（Pixel、iPhone）
- 卡住：無

## 2026-11-21 E9b 思考時的動畫（阿幫在想、試試看至少 1.2 秒）
- 做了：Austin「思考時候一定要有動畫」。問阿幫（含底部對話面板）送出後在回答的位置顯示核心小版本＋「阿幫在想…」，依真實事件換成「手機上聽懂了：行程規劃・趕時間」／「伺服器判斷中」→「正在查：公車・天氣」→「整理答案中」，第一段回答來了就拿掉（`public/js/agent/thinking.js`，取代原本 0.6 秒後才出現的泡泡）。回答上方照實說手機判斷有沒有被伺服器採用。腦袋頁試試看：結果文字立刻寫出，動畫至少播 1.2 秒；訊號改成依序亮起的小光點（只動 opacity）。
- 測試：npm test 新增 test/thinking.test.js 4 項；E2E 新增 4 項（思考指示出現、正在查、收起；手機判斷小標＋回答上方說明；reduced motion 靜態；試試看動畫 ≥ 1.2 秒）
- 文件：UX.md §5.0.1、§5.0.2、CLAUDE.md
- 下一個：實機看動畫流暢度（Pixel）
- 卡住：無

## 2026-11-21 E9 阿幫的腦袋——裝置端 AI 視覺與模型資訊頁（#/ai）
- 做了：新頁 `#/ai`（設定頁裝置端 AI 區塊進入）。主視覺用 App 圖示的「Λ＋琥珀色發光核心＋軌道」：待機呼吸、判斷時脈動、訊號流到「意圖」「狀態」並點亮；圖下方 role=status 的一句話是等義文字，reduced motion 直接顯示結果。「現場試試看」只呼叫手機上的外掛（沒有網路請求）。模型資訊只列系統回報的：外掛 `status()` 擴充（Android：featureStatus、modelName、tokenLimit、下載進度、aicoreVersion、osVersion、device；iOS：availability、languages、contextSize、osVersion），`judge()` 回 `ms`；本機計數 `abang.edgeStats`。`/api/v1/status` 加 `agent`（由誰回答、判斷層成員）。沒有裝置端模型（網頁版、不支援、關掉）時核心不點亮、照實說判斷在伺服器做。設定頁與本頁共用開關（`setEdgeEnabled`）。字典 `ai-i18n.js`（`lang=en`）。
- 測試：npm test 648 項全過（新增 test/ai-info.test.js 11 項）；E2E 64 項全過（新增 3 項：網頁版手機／桌面、假外掛的模型資訊＋試試看＋開關＋英文＋入口）；Android `assembleDebug`、iOS 模擬器 `xcodebuild` 都編譯成功
- 文件：UX.md §5.0.1、ADR-0014 第 7 點、AGENT.md §5.3、PLAN.md E9、README、CLAUDE.md；SW v0.9.3-ai
- 下一個：首頁「手機上的 AI」狀態列接到 `#/ai`（另一個分支）；實機確認欄位
- 卡住：外掛新欄位還沒在實機看過（Pixel：`getBaseModelName`／`getTokenLimit`／AICore 版本實際回什麼；iPhone：`supportedLanguages` 的寫法）——查不到時畫面只是少那一列

## 2026-11-21 首頁與導覽重新設計（阿幫為中心）
- 做了：Austin 回饋「最下面都是公車相關，跟全方位資料整合＋edge AI 的 App 不相符」。底部分頁列改成 首頁｜服務｜問阿幫（中央大鍵）｜提醒｜我的（public/js/tabs.js；子頁標在所屬那一區 aria-current="true"）。中央鍵取代右下角浮動阿幫（同一個 #abang-fab，不兩個並存）：其他頁拉出同一段對話、問阿幫頁回到輸入框；有對話小點、阿幫說了你還沒看的橘點（讀屏「問阿幫（阿幫有話跟你說）」）；提醒泡泡從中央鍵上方冒出（防詐頁也看得到）。首頁：「手機上的 AI」照實說誰在判斷、主視覺「有事問阿幫」＋各領域範例、「現在」（天氣、空品、最近一個提醒；沒定位用台北車站附近並寫明、查不到只留提醒、離線說離線；用現有 /api/v1/tools，不新增端點）、防詐大卡放在格子前面、格子一組一塊面板。新頁：#/services（四組服務＋一句說明，含附近、公車）、#/reminders（到站、下車、出門提醒逐一取消、教怎麼設；設定頁的出門提醒清單搬過來）、#/me（我存的、手機上的 AI 說明、設定與隱私、關於與資料來源）。附近、公車搜尋、收藏不再是分頁（有返回鈕）；舊網址都可用。英文外殼鍵更新（Home／Services／Ask Abang／Reminders／Me）。
- 測試：npm test 全過（新增 test/home-nav.test.js 8 項、shell-en 更新）；E2E 全過（新增服務、提醒取消、我的、舊網址、現在降級、桌面分頁列；常駐、英文外殼、無障礙、設定測試改成新導覽）；smoke-android 的 PAGES 改成檢查中央鍵與分頁列目前位置（要接實機再跑）
- 文件：UX.md §3.1（新）、§4.13、§4.14、§5.0；CLAUDE.md 目錄；SW v0.9.5（新檔加入 SHELL；合併主線後）
- 審查後修正：提醒頁與「現在」內容沒變不重畫（焦點不掉）；「現在」快取記有沒有用到定位（允許定位後作廢）、兩者都查到才快取、回首頁不閃骨架、示範資料標示範；提醒數字的讀屏文字跟著語言；鍵盤開著時阿幫說話也亮未讀點；Android 返回鍵在分頁本身回首頁、只有首頁才離開 App。
- 下一個：Android／iOS 實機看中央鍵與安全區（文案、防詐卡位置、沒定位用台北車站附近先照現在做法）
- 卡住：無

## 2026-11-21 公車街景更有變化
- 做了：使用者回饋「只有即將進站似乎很少」→ 街景疊 SVG 生活感圖層（public/ui/cards/bus-scene-art.js，跟 Blender 同一台相機投影）：中間兩個小站牌與「還有 k 站」（開過的變淡）、你這站越近越亮；台灣時間白天／傍晚／夜晚（柔和的罩子、路燈、店面與車窗亮燈、車頭燈）；等車的人 1～3 個（依站名＋第幾班固定），到站開門上車；這班已過你這站時往右開走、下一班從左邊進來（`departed`）；未發車／末班已過畫空的路與「目前路上沒有這班車」；店面遮雨棚、近側人行道（機車、郵筒、花台…依站名）、偶爾經過的機車與計程車；坐車中車身貼「你」。同一頁沿用同一個街景（`state.box`），不每 20 秒重建；減少動態直接畫最終狀態、不畫經過的車。中英字典 scene.mark／empty／you。
- 測試：npm test 651 項全過（合併主線後；新增 test/bus-scene.test.js 9 項：時段、小站牌、等車的人、固定亂數與洗牌、投影對 scene.json、圖層、開走判斷、字典）；E2E 64 項全過（新增 3 項：遠近時段與沿用、開走與上車、公車頁夜晚；截圖 test/screenshots/bus-scene-*.png）
- 文件：UX.md §4.15、PROGRESS.md；SW v0.9.4（合併主線後）
- 下一個：手機實機看夜晚對比與動畫順不順

## 2026-11-21 iPhone 實機安裝（npm run ios:dev）與 Apple Intelligence 實機確認
- 做了：Austin 的 iPhone 17 Pro Max 第一次裝上開發版（個人開發團隊簽署；要先在 Xcode 登入 Apple 帳號）。iPhone 走同一個 Wi-Fi 連本機伺服器，建置時暫時加 NSAllowsLocalNetworking（建置完還原）。做成 `npm run ios:dev`（scripts/ios-dev-install.js）。伺服器紀錄確認 iPhone 的提問帶著 Apple Intelligence 的判斷（device: apple）；Pixel 上 Gemini Nano 判斷一句約 0.4 秒。
- 發現：伺服器自己有判斷器時，畫面不會顯示手機判斷過（待修：照實顯示一行）。
- 測試：test/ios-dev-install.test.js 2 項
- 文件：CLAUDE.md 指令、PROGRESS.md
- 下一個：手機判斷的顯示、阿幫的腦袋頁
- 卡住：無

## 2026-11-21 App 圖示改用 Λ 標誌（C2），藍鵲留在 App 內
- 做了：產品負責人決定 App 圖示不用藍鵲、改用比較有科技感的標誌（定稿 C2：品牌青綠漸層底、亮白薄荷色的 Λ、琥珀色發光核心、一圈軌道）。`scripts/build-brand.py` 產生 `icon.svg`（圓角）、`icon-square.svg`（方形不透明）、`icon-fg.svg`／`icon-bg.svg`（Android 自適應：前景縮成 2/3 在 66dp 安全區內、背景漸層對齊露出的 72dp，遮罩裁出來和 iOS 一樣）、新增 `icon-mono.svg`（Λ＋核心剪影）。`scripts/build-icons.js` 整理掉藍鵲的換色與位移特例：iOS 深色＝前景放大 1.5 倍（不換色）、著色＝同一張灰階；Android 主題單色用 `icon-mono.svg`；啟動畫面改成圓角圖示＋Abang；Android 12+ `splash_icon` 改放整個圓角圖示（白色 Λ 單獨放在淺色底看不到）。順手修：PWA maskable 改用方形不透明版 `icon-maskable-512.png`、`apple-touch-icon.png`（180，透明角在 iOS 會變黑）；Android 通知小圖示原本沒設定（用系統的 i 圖示），新增 `ic_stat_abang`（Λ 剪影）並在 `capacitor.config.json` 指定（找不到資源時外掛會退回系統圖示）。吉祥物 `abang-*.svg`、對話頭像不動。
- 測試：npm test 642 項全過（test/brand.test.js 新增 5 項：圖示是 Λ 不是藍鵲、前景與單色在安全區內、iOS 深色／著色透明底、通知小圖示、啟動畫面）；lint 零錯誤；重跑 build-brand.py 後 git diff 無差異
- 文件：BRAND.md §2.1（Λ 標誌、檔案、顏色）、UX.md、PLAN.md、README、CLAUDE.md、docs/index.html（品牌區的 App 圖示）；SW 0.9.3-icon
- 下一個：合併後裝到手機看桌面圖示、主題圖示、通知小圖示、啟動畫面
- 卡住：實機確認（Pixel 主題圖示與通知小圖示、iOS 深色／著色）；商標圖形要不要改用 Λ 標誌由營運單位決定

## 2026-11-21 PM 第五批情境 P5-1～P5-10（更正、出發時間、台語、錯字、一句多件事、防詐話術與事後求助）
- 做了：PM 提 10 個（34 輪只過 11 輪），分兩組同時修：生活 agent——中途更正保留起點、出發時間解析（明天早上 8 點出發）、台語與錯字正規化、「去火車站」最近車站、英文 there 與 YouBike near X、一句問多件事都查、禮貌話；防詐 agent——規則疊加計分（stack）與正常通知例外（except）、補假檢警／假親友／投資群組／誤設批發商／和解金／按 9／欠費停話寫法、貼上的詐騙訊息不被 119 攔、「已經匯款了」給 165／110／止付步驟。
- 測試：npm test 637 項全過（test/pm5-intents.test.js、test/pm5-antifraud.test.js；情境 127 個＋防詐情境 2 個）；E2E 61 項全過。審查修正：防詐頁急症仍給 119、事後求助不誤判擔心或一般付款、宣導新聞不疊加、半夜 12 點、一句多件事不丟件、出發與抵達衝突、禮貌詞開頭；實機發現叫車提醒重複一句已修
- 文件：AGENT.md §5.2.15、AGENT_ANTIFRAUD.md、PROGRESS.md、CLAUDE.md
- 下一個：模型模式評測 P5；英文出發時間
- 卡住：防詐規則權重與寫法上架前要專家審核

## 2026-11-21 S12g 外殼英文
- 做了：目前頁面網址帶 `lang=en`（英文公車頁）或問阿幫頁最近一輪是英文時，外殼（底部分頁列、返回鈕、跳到主要內容、浮動阿幫與對話面板、提醒泡泡）用英文；英文公車頁整頁 `<html lang="en">`，問阿幫頁只把外殼元素標 `lang="en"`（上面還有中文對話）；浮動面板開著時問英文，面板也跟著；提醒本文是中文就整個泡泡用中文；離開就回中文（不存設定）。字典 public/js/shell-i18n.js（`data-shell`／`data-shell-label`）。
- 測試：npm test 604 項全過（test/shell-en.test.js）；E2E 61 項全過（英文公車頁、英文提問後外殼英文、回中文）
- 文件：UX.md §4.13、PLAN.md、PROGRESS.md；SW 0.9.2
- 下一個：格子頁英文（頁首、資料來源）；PM 第五批情境
- 卡住：無

## 2026-11-21 S12g 更多英文地名
- 做了：106 個觀光客常去的景點、夜市、車站、機場、醫院加英文名稱（`en`）與英文別名（Taroko、Pier-2、Kenting、Tamsui Fisherman's Wharf、Taipei Fine Arts Museum…），有英文名稱的地標 41 → 147 個；英文別名不重複（測試）。
- 測試：npm test 598 項全過
- 文件：PLAN.md（S12g 完成）、PROGRESS.md
- 下一個：外殼（底部分頁列、返回鈕）英文；PM 第五批情境
- 卡住：英文名稱是常見譯名，上架前可請在地導覽確認

## 2026-11-21 S12g 公車頁英文
- 做了：觀光客用英文問、從卡片或下一步開公車頁時網址帶 `lang=en`，公車頁（到站、到站提醒、坐車中、下車提醒、街景、無障礙文字、錯誤）用英文；到站與下車提醒通知、進行中列也跟著英文；站名、路線名照原文；沒帶 lang 中文畫面不變（審查逐字比對）。字典 public/js/pages/bus-i18n.js。P4-6 情境改成穩定的期望（示範 YouBike 資料隨時間變）。
- 測試：npm test 597 項全過（test/bus-page-en.test.js）；E2E 61 項全過（英文公車頁）
- 文件：UX.md §4.13、PLAN.md（S12g 公車頁英文完成，更多英文地名留待辦）、PROGRESS.md；SW 0.9.1
- 下一個：更多英文地名；底部分頁列等外殼英文
- 卡住：無

## 2026-11-21 模型模式 P4：查數字的生活資料由規則回答、說了地點的附近查詢沿用
- 做了：P4 模型模式 5／10 → 失敗的重跑全過。油價、發票、股市、地震（`RULE_ANSWERS`）地端模型模式由規則回答；「那邊有 YouBike 嗎」模型改用現在位置再查時沿用目的地的結果；P4-6 情境的期望站名改成示範資料真的有的。
- 測試：npm test 590 項全過（新增 2 項）
- 文件：AGENT.md §5.2.11、PROGRESS.md
- 下一個：PM 第五批情境或 S12g 英文公車頁
- 卡住：無

## 2026-11-21 PM 第四批情境 P4-1～P4-10（安全、生活追問、口語）
- 做了：PM 提 10 個情境全部沒過，逐一修；安全優先：胸痛喘不過氣先叫 119、問用藥不做醫療判斷、打了個資提醒且手機上的對話遮掉號碼；油價、發票、股市、地震、慢跑的追問；「那邊有 YouBike」、「市府」、常見醫院、捷運幾點收、注音文；PM 探查到的電梯、站名、代付說法。審查修正：防詐 agent 不擋貼上的號碼、急症常見說法（胸悶、心悸）、「中風復健中心」不誤判、「垃圾車今天收幾點」不是股市。
- 測試：npm test 588 項全過（情境 119 個；回歸測試 test/pm4-intents.test.js）；E2E 60 項全過
- 文件：AGENT.md §5.2.14、PROGRESS.md、CLAUDE.md、docs/index.html
- 下一個：模型模式評測 P4
- 卡住：急症與用藥的說明文字上架前要請醫療專業人員確認

## 2026-11-21 模型模式：起訖相同不再查、明天天氣要說明天
- 做了：完整評測 105／109（地端 qwen3:8b）；P3-8 回程時小模型查「台北101 → 台北101」又出一張卡 → 起訖相同不查；S1-3 問明天天氣模型沒說「明天」→ 程式補；S10-3 是偶發重複卡（已由上一筆修正涵蓋，連跑兩次都過）。
- 測試：npm test 573 項全過（新增 2 項）；失敗的 3 個以地端模型連跑兩次都過
- 文件：AGENT.md §5.2.11、PROGRESS.md、CLAUDE.md（模型模式 105／109）
- 下一個：PM 第四批情境
- 卡住：無

## 2026-11-21 模型模式：同一輪不出兩張行程卡、常用地點附近、叫車付款提醒
- 做了：模型模式完整評測 103／109（PR #84 修正前的程式）；失敗的 6 個裡 4 個是重複行程卡（小模型給沒座標的 `{ name }` 或錯座標再查一次），改成同一輪同目的地沿用；「垃圾車幾點會到我家這邊」模型模式也用家的座標；說要叫車時補付款提醒。PR #84 審查修正（狀態延續、正常分期通知、回程、票價起站、常用地點、英文）已合併。
- 測試：npm test 571 項全過（新增 4 項；審查修正：付款句只在卡片上有叫車時補、地名比對不把「台北車站東三門」當「台北車站」、同一輪可記多趟）；失敗的 6 個重跑剩 A1b-1（「每人分攤」重複，已知）
- 文件：AGENT.md §5.2.11、PROGRESS.md
- 下一個：完整評測確認；PM 第四批情境
- 卡住：無

## 2026-11-21 PM 第三批情境 P3-1～P3-10
- 做了：PM 提 10 個（長輩、觀光客英文、多輪；防詐沒有情境測試框架，改測規則），8 個原本沒過，逐一修；另修 PM 探查到的 4 個錯：高鐵高雄＝左營、英文查不到時說「Here you go」、「高鐵到高雄多少錢」沒說起站、英文下一班高鐵說成當天第一班；防詐解除分期常見寫法判高風險。
- 測試：npm test 566 項全過（情境 109 個；回歸測試）；E2E 60 項全過
- 文件：AGENT.md §5.2.13、PROGRESS.md
- 下一個：模型模式完整評測結果
- 卡住：防詐規則庫仍待專家審核

## 2026-11-21 文件同步（PR #77～#82）
- 做了：CLAUDE.md 進度（App 重開後的對話、情境 99 個與模型模式 97／99、smoke:android）、PLAN 狀態看板、文件網站加「Agent 聰明度」一列
- 測試：無程式變更
- 下一個：PM 第三批情境
- 卡住：無

## 2026-11-21 PM 第二批情境 P2-1～P2-10
- 做了：PM 提 10 個真實說法情境（全部原本沒過），逐一修：口語公車與「那 X 咧」、一句兩件事、「101」、「怎麼坐」、同目的地接著改、比較快、問下雨不是正在下雨、明天行程看明天預報、相對時間（`relMinutes`、`parseIntent` 帶 `now`）、趕車是去車站的行程、「剛剛那班」「那裡」、慢箋、帶小孩去公園、叫一台車、界線（代按代付代訂只給官方連結）、`railOD` 時間詞吃進站名的錯。審查修正（不誤判平常的話）：生活服務換地點不搶行程與 YouBike、明天帶過去；相對時間只在「要到／車要開」才算抵達；「三十分」不是十分老街、中文數字到九十九、時數上限；代按代付不抓「按照、按電梯、按讚、預約、訂位」；數字地名與公車說法共用；問末班不算趕車；說了地點又問怎麼去不算出門建議；連續追問；「來得及」不當站名、「從板橋怎麼去」起點是板橋。模型模式：規則聽得懂時程式先查、工具照規則縮減、`mustSay` 補叫車付款與訂票官方連結、判斷層的下雨問句拿掉。
- 測試：npm test 554 項全過（情境 99 個、新增 test/pm2-intents.test.js）；E2E 60 項全過；模型模式完整 99 個情境 97／99（A1b-1 小模型重複與偶發重複卡、S12-11 已補「照你說的，」）
- 文件：AGENT.md §5.2.12、PROGRESS.md
- 下一個：PM 第三批或其他待辦
- 卡住：無

## 2026-11-21 對話在 App 重開後還在
- 做了：Austin：「阿幫應該是所有資料的擁有者」。`chat-store.js`：只存文字、最近 10 則、12 小時過期；問阿幫打開時收合顯示「上次的對話」（今天／昨天＋時間），只顯示；按「接著上次問」才接回 history（審查：沒按就不送，常用地點不會因昨天說過「回家」又送出），「不用了，重新開始」清掉；清除時還在回答的那一輪不寫回（gen）、排隊的問題丟掉；設定頁本機資料清單、清除時連開著的對話一起清（`abang:clear-local`）；隱私權政策補一句。SW v0.8.9。另：PR #80 煙霧測試在手機螢幕關著時也穩。
- 測試：npm test 540 項全過（chat-store 2 項）；E2E 60 項全過（重新整理後上次的對話、接著問帶前文、清除後畫面也清）
- 文件：UX.md §4.14、PLAN.md、PROGRESS.md
- 下一個：待辦總表其他項目
- 卡住：無

## 2026-11-21 模型模式情境評測：72／89 → 88／89
- 做了：PM 最在意的 agent 聰明度：用地端 qwen3:8b 跑完整情境集。評測腳本補上情境時間與常用地點（原本是腳本的錯）；地端英文改用規則回答；後天天氣照實說；`mustSay` 補模型漏講的「照你說的」與深夜收班／末班；同一輪同一段路只比較一次（不出現兩張行程卡）；`nightNote` 示範與模型模式共用。
- 測試：npm test 537 項全過（新增 test/model-mustsay.test.js）；E2E 59 項全過；模型模式情境 88／89（剩 A1b-1 小模型重複寫分攤，已知）
- 文件：AGENT.md §5.2.11、PROGRESS.md
- 下一個：待辦總表其他項目
- 卡住：無

## 2026-11-21 S12g 第一部分：伺服器說這一輪的語言
- 做了：`status` 事件帶 `lang: 'en'|'zh'`（示範與模型模式都用 `isEnglish`）；問阿幫收到後改用伺服器的判斷（送出前的猜測只用在「討論中」等第一個畫面）。
- 測試：npm test 535 項全過（status lang、英文問 en／中文問 zh）；E2E 59 項全過
- 文件：AGENT.md 事件表、PLAN.md、PROGRESS.md
- 下一個：模型模式情境評測結果的改進
- 卡住：無

## 2026-11-21 T8b Android 實機煙霧測試
- 做了：`scripts/smoke-android.js`（`npm run smoke:android`）：adb＋WebView 偵錯通道＋Playwright connectOverCDP，檢查原生外掛註冊、6 頁、浮動阿幫、返回鍵、沒有錯誤、截圖。審查修正：多個 pid、多台裝置（ANDROID_SERIAL）、forward 與連線失敗也清掉、先設引導旗標再重新載入（開機錯誤也收）、結束時還原手機上的旗標、截圖改用 adb screencap（手機實際畫面）、沒拉出對話不按返回；打開浮動對話時焦點在「問阿幫」標題（讀屏先念）。實機跑出一個真問題：浮動阿幫打開時自動聚焦輸入框，手機會跳鍵盤蓋住半個對話、第一次按返回只收鍵盤 → 手機不自動聚焦（與問阿幫頁相同）。Pixel 實機全過。
- 測試：npm test 534 項全過；E2E 59 項全過；smoke:android 全過
- 文件：TESTING.md、CLAUDE.md、PLAN.md（T8b ✅、T8c iOS 列入）、PROGRESS.md
- 下一個：T8c iOS 或待辦總表其他項目
- 卡住：無

## 2026-11-21 文件同步（PR #65～#75）
- 做了：CLAUDE.md 進度與目錄（abang-dock、page-hero、trip-bar、location-help、metro-colors）、PLAN 狀態看板與待辦總表（對話重開後保留、油價週漲跌）、文件網站加「阿幫常駐與頁面質感」一列
- 測試：無程式變更
- 下一個：待辦總表中可做的項目
- 卡住：無

## 2026-11-21 S12f 英文其餘
- 做了：用英文實際問 8 種問題、逐一找畫面上的中文。伺服器：行程每段說明帶 `detailEn`（`leg()` 收 [中文, 英文]）、決策事件帶 `signalsEn`（km、City、Clear、Rain）。卡片：公車到站文字依狀態與秒數自己說（Arriving、5 min、Not departed yet）、方向「To X」；行程方案名稱（Bus 棕9、MRT 淡水信義線、Taxi）；藥局星期。問阿幫：英文那一輪的 @點名、頭像讀屏、「Demo data」「Abang is thinking」；點名認得程式自己用的角色（定位、行程）。地名、站名、路線名維持中文（S12b 決定）。審查修正：英文到站文字跟每秒倒數同一套規則（不會一秒後換字）；客運留路線號（Coach 1610）、叫車留平台（Taxi (Uber)）、捷運轉乘括號改半形；單複數（1 bike）；(est.)；路況 Local roads／Slow；防詐角色英文。
- 測試：npm test 534 項全過（新增 test/english-s12f.test.js 4 項）；E2E 59 項全過
- 文件：PLAN.md（S12f ✅、S12g 列入）、CARDS.md、PROGRESS.md
- 下一個：S12g 或其他
- 卡住：無

## 2026-11-21 各頁資料小巧思（第二批）
- 做了：捷運官方路線色（`core/metro-colors.js`，真實與示範都帶 `lineColor`）、進站中閃點（6 次就停）；YouBike 可借比例條；公車搜尋「最近查過」（`rememberRoute`）；回首頁圖示飛回格子（app.js 把換頁拆成 `navigate`／`render`，回首頁時 `startViewTransition`；飛完拿掉名稱，點格子前先清掉其他格子的名稱）。SW v0.8.8。審查修正：連按返回不畫兩次、換頁出錯不被吞掉、附近切 YouBike 後回首頁飛回 YouBike 格子、canMorph 共用、閃點 4 次（4.8 秒）、黃橘色條加邊、最近查過資料壞了不出錯且只記縣市代碼、隱私清單寫出最近查過。
- 測試：npm test 530 項全過；E2E 59 項全過（捷運板南線藍、YouBike 比例條、最近查過）
- 文件：UX.md、CARDS.md（lineColor）、PLAN.md、PROGRESS.md
- 下一個：S12f 英文其餘
- 卡住：油價週漲跌需要上週牌價

## 2026-11-21 浮動阿幫知道你在哪一頁
- 做了：頁面宣告 `askHint({ params, query })` → `{ context, chips }`（公車路線、各生活服務、高鐵台鐵、附近）；app.js 抽出 `resolve()`，浮動阿幫打開時讀現在的頁面；問阿幫 `setPage()` 顯示「在這頁可以問」、點了建議問題才把這一頁的說明一起送（自己打的不帶，隱私權政策補一句；與既有 context 合併、≤ 200 字；阿幫忙著時排隊也帶著）；提醒泡泡代問不帶頁面；系統提示把 context 包在［資料開始／結束］並改名「正在看的頁面」；整頁時拿掉。建議問題都用示範規則聽得懂的說法（逐一確認 parseIntent）。
- 測試：npm test 529 項全過；E2E 58 項全過（公車頁打開有「307 到哪了？我在…」；天氣頁打開點建議問題，請求帶「使用者正在看「天氣」頁」、問了就收起來）
- 文件：UX.md §4.14、PLAN.md、PROGRESS.md
- 下一個：S12f 英文其餘、各頁小巧思第二批
- 卡住：無

## 2026-11-21 各頁資料小巧思（第一批）
- 做了：依設計審查（審查修正：用「今天{時段}有登記營業」、分機不進 tel:、垃圾車時段用結束時間判斷並有「現在這個時段」、英文卡片的時段與震度、空品黃色對比）：藥局「今天下午有登記營業」（健保署只登記上午、下午、晚上，所以不說營業中）、電話 `tel:` 一鍵撥；地震最大震度分色；垃圾車兩小時內倒數「再 N 分」、已過變淡；股市每列漲跌色條；天氣頁首依氣溫、空品頁首依 AQI 變色；卡片動作按鈕 ≥ 44px。
- 測試：npm test 529 項全過（藥局時段、垃圾車倒數、震度分色、頁首變色）；E2E 57 項全過
- 文件：UX.md、PLAN.md（第二批列入）、PROGRESS.md
- 下一個：第二批小巧思、S12f 英文其餘
- 卡住：油價週漲跌需要上週牌價資料

## 2026-11-21 首頁格子點進去的頁首（動畫與圖示）
- 做了：Austin：「首頁裡面每個項目點進去都要有美美的動畫與圖示」。新增 `page-hero.js`，外殼 `#pagehero` 依頁面的 `hero` 顯示：格子代表色淡色頁首、56px 立體圖示、一句說明、資料來源；點格子時圖示從格子飛進頁首（View Transitions：home.js 送 `abang:go`，app.js `startViewTransition` 等換頁完成）；14 個服務各自的圖示小動作；reduced motion／精簡模式不動。`TILE_COLOR` 移到 `registry.js` 並新增 `HERO`。SW v0.8.7。設計審查修正：附近切 YouBike 頁首跟著換；小動作做 3 次就停、點圖示再做；發票空狀態不截斷；圖示邊緣不鋸齒；內容多的頁面精簡頁首；說明改成「在這裡可以做什麼」（不重複卡片標題）；台鐵、空品顏色分開；位置併到頁首資料來源一行；天氣欄位名稱不斷行；地震輸入提示不截斷。其餘建議（各頁資料小巧思）列入 PLAN。
- 測試：npm test 528 項全過；E2E 57 項全過（新增：天氣、地震、附近、高鐵、股市點進去有頁首、說明、資料來源、圖示在動；設定頁沒有頁首）
- 文件：UX.md §4.16、PLAN.md、PROGRESS.md
- 下一個：各頁設計審查的修正
- 卡住：無

## 2026-11-21 公車街景會動
- 做了：Austin：「公車會動吧，讓他動起來」。審查修正：存起終點與開始時間、重畫時算現在實際位置（不往前跳）；只開這筆資料剩下的時間（dataAt，提早重畫不多開、舊資料不開）；同一台站數變少不往回開、不超過下一站；剛到站才煞車點一下；開到了就不再震動；推估不出來時清掉狀態。`bus-scene.js` 新增 `driveTo`（兩次更新之間照到站時間往站牌開，最多到站牌前一點；太遠不動）；開車中 `.moving`（震動、前後晃）、到站 `.at-stop`（煞車點一下再停著）；站數沒變的更新從剛剛開到的地方繼續、不往回跳。reduced motion、精簡模式不動。
- 測試：npm test 528 項全過（driveTo）；E2E 56 項全過（新增：公車往站牌開、資料更新不往回跳）
- 文件：UX.md §4.15、PLAN.md、PROGRESS.md
- 下一個：首頁各項目頁面動畫與圖示（Austin）
- 卡住：無

## 2026-11-21 阿幫常駐：對話保留＋浮動阿幫＋提醒泡泡
- 做了：Austin 回報「請阿幫跳去看公車動態，整個紀錄都會不見」、希望阿幫浮在整個 App 上、能提醒與互動。新增 `public/js/abang-dock.js`：問阿幫頁 `keepAlive`（只建一次，換頁收起不清掉、回來原樣與捲動位置）；浮動阿幫（右下角，`<dialog>` 從下方拉出同一段對話，阿幫帶你去別頁時自動收回）；提醒由阿幫說（到站、下車、公車一直不來：記在對話裡，其他頁浮動阿幫冒泡泡，「改其他方式」直接問）。`agent.js` render 回傳 `{ show, say, focus, ask, hasChat }`；`app.js` 換頁先 `detachMain`。SW v0.8.6。審查修正：卡片不在畫面上不刷新、只有最近兩輪的卡片自動刷新（`stop()`）；iOS 鍵盤時面板跟著可見高度（`--vvh`／`--kb`）；打字中提醒改用提示；阿幫還在回答時的新問題排隊不丟；Android 返回鍵直接 close() 也收尾（close 事件）；「放大成整頁」停在最新對話；讀屏用常駐即時區域、泡泡在手指或焦點上時不自動收；防詐對話不保留（貼上的內容離開就清掉）；捲動時浮動阿幫縮小變淡；收起按鈕 44px；有對話小點即時更新。重新建置手機 App 並裝到 Pixel。
- 測試：npm test 527 項全過；E2E 56 項全過（新增：開公車頁再回來對話還在、浮動阿幫拉出同一段對話、Esc 收回焦點回按鈕、提醒泡泡與改其他方式、回到問阿幫頁兩輪與提醒都在）
- 文件：UX.md §4.14、PLAN.md、PROGRESS.md
- 下一個：首頁各項目頁面的動畫與圖示（Austin）、公車街景會動（Austin）
- 卡住：無

## 2026-11-21 行程中模式
- 做了：公車頁坐車中畫面（設了下車提醒：大字「約 N 分到「下車站」」、不再給到站提醒、街景站牌換下車站且看得出是我這台才畫車、時間軸標「你在這下車」）；每一頁上方的進行中列 `trip-bar.js`（坐車中／等車中，點了回公車頁，在那條路線的公車頁不顯示）；問阿幫選公車後「上車後提醒我下車」（公車頁 `?alight=1` 焦點在選下車站）；`alight.js` 新增 `rideLeftSec`／`rideLeftText`；街景 `riding`（讀屏與「快到了，準備下車」）；`host-web.js` 匯出 `currentArrivalWatch`。SW v0.8.5。審查修正：設下車提醒時取消同路線的到站提醒（坐車中畫面也列出還在的提醒並可取消）；重畫保留焦點（選下車站、取消、提醒按鈕）；只有坐車中⇄等車中切換才整頁重畫；進行中列每 30 秒與回到前景更新、等車中說「在 X 上車・約 N 分到站」、同路線別站或別方向照樣顯示、›不念；「上車後提醒我下車」取代開公車頁（有車要來、還沒設時），沒車或已在坐車中不建議；還沒上車不把前一班當我這台；網址 dir 改為方向值（環狀線）。
- 測試：npm test 525 項全過（新增 test/trip-bar.test.js 3 項、next-steps 更新）；E2E 55 項全過（下車提醒加：坐車中畫面、進行中列、點回公車頁、取消回等車中；新增上車後提醒我下車）
- 文件：UX.md §4.13、PLAN.md、PROGRESS.md
- 下一個：S12f 英文其餘
- 卡住：無（第二版 Doze 備援、鎖定畫面倒數需原生評估）

## 2026-11-21 S1c 定位失敗說原因＋到設定開啟
- 做了：`locationReason` 把原生外掛錯誤碼與網頁錯誤分成權限沒開、定位服務關閉、逾時、其他；`lastLocationError` 記最近一次原因。新增 `public/js/location-help.js`（說明文字、開設定、頁面說明區塊）與專案內外掛 `AbangSystem.openSettings`（Android：權限開 App 設定、定位服務開系統定位設定；iOS：App 設定）。附近、生活服務頁定位失敗時說原因＋再試一次（App 多「到設定開啟」，回來自動再定位）；問阿幫定位泡泡依原因說並附按鈕；設定頁權限區「到設定開啟」、Android 拒絕過一次另外顯示、回到畫面重新檢查；引導失敗說原因。SW v0.8.4。審查修正：先掛好「回來就重試」再開設定（iOS 回前景才收到結果）、離開頁面拿掉；設定頁定位服務關閉另外顯示（checkPermissions 丟 0007）；iOS 定位服務關閉不給按鈕（App 設定頁沒有總開關）；各平台設定路徑（Android 權限 → 位置資訊、iOS 設定 → App → Abang → 位置）、網頁「瀏覽器的網站設定」；只有文字是即時區域；開不了設定要說、Android 找不到定位設定改開系統設定且用 Activity 開；引導不說「再試一次」；逾時放棄的舊呼叫晚到不蓋掉原因。
- 測試：npm test 521 項全過（新增 test/location-help.test.js 5 項）；E2E 53 項全過（新增：附近拒絕定位說原因、再試一次不重疊）；Android 編譯、iOS 模擬器編譯
- 文件：UX.md §4.12、PLAN.md、CLAUDE.md、PROGRESS.md
- 下一個：行程中模式
- 卡住：實機確認「到設定開啟」（Android、iPhone）

## 2026-11-21 文件同步與待辦總表
- 做了：PLAN 狀態看板（M13 到 S19、下一個任務）、新增「待辦總表」（開發可繼續做的 vs. 需要 Austin）、被卡住的項目加安全情境審核、隱私權政策〔待補〕、門牌地址；CLAUDE.md 進度、文件網站 M13 列同步
- 測試：無程式變更
- 文件：PLAN.md、CLAUDE.md、docs/index.html、PROGRESS.md
- 下一個：S1c 定位失敗原因與開啟 App 設定
- 卡住：無

## 2026-11-21 S1b 常用地點用地名設定
- 做了：設定頁每個常用地點多一個「輸入地點」：打車站、捷運站、地標名稱，用 `find_place` 查、列最多 5 個台灣範圍內的結果，選一個就存（已設定時先確認）；不必人在那裡。列上顯示「已設定：板橋車站」，用現在位置設的顯示「已設定（用當時的位置）」。畫面照實說「目前查不到門牌地址」。按鈕改成一組，放不下時換行（地點名稱不再被擠成直排）；搜尋框在同一個 listitem 裡。沒設定「家」時的回答也提到「輸入地點」。隱私權政策加一句：輸入地點時，打的地名送到伺服器查座標（不送位置）。SW 快取 v0.8.3。審查修正：結果是按鈕（外層 listitem）、只採用最後一次搜尋、搜尋中停用按鈕、存不了要說、結果帶縣市（`find_place` 新增 `cityName`）、狀態文字與結果分開、伺服器英文錯誤換成中文、Esc 收起、一次只開一個、隱私權政策補「與名稱」。
- 測試：npm test 516 項全過；E2E 51 項全過（設定頁 E2E 加：輸入地點設公司、選結果、收起、存的名稱；find_place 測 cityName）
- 文件：UX.md §設定、MCP_TOOLS.md（find_place cityName）、PLAN.md（S1b ✅、新增 S1e 門牌地址）、PROGRESS.md
- 下一個：S1c 定位失敗原因與開啟 App 設定；文件同步與待辦清單
- 卡住：門牌地址需要地址轉座標的資料來源（S1e）

## 2026-11-21（續）S18 安全情境

- 做了：`core/agent/safety.js`（自傷、正在發生的緊急狀況；中英文；排除口語誤判）；示範與模型模式、所有 agent 都在最前面判斷，回固定求助說明與 guardrail 事件，不查工具、不請定位、不問模型。
- 測試：npm test 516 項全過（新增 safety 四項、情境 S19-1～3）；E2E 50 項。
- 文件：AGENT §5.2.10、PLAN、PROGRESS。
- 下一個：行程中模式或 S12f。
- 卡住：電話與用語建議請專業人員（心理衛生、緊急應變）確認後再上架。

---

## 2026-11-21（續）S12e 英文：到站通知、出門建議與藥局

- 做了：卡片 ctx 帶 `locale`，英文公車卡設的到站提醒記下 `lang`，通知標題與內文英文（App 重開恢復也保留）；英文意圖 outing（bring/wear/umbrella/go out）、pharmacy；出門建議項目帶數字，英文卡片用字典組句；英文總結與小幫手回報（出門建議、藥局）；藥局的說明英文。
- 測試：npm test 507 項全過；E2E 49 項（英文出門建議卡）。
- 文件：AGENT §5.2.7、PLAN、PROGRESS。
- 下一個：行程中模式或 S5。
- 卡住：無。

---

## 2026-11-21（續）S12d 英文：小幫手回報、卡片資料

- 做了：`core/tools/speak-en.js`（找地點、行程、天氣、明天、空品、出門建議、YouBike、附近公車、公車路線、捷運、高鐵台鐵、路況）；`execTools` 的 `lang`（示範與模型模式）；英文那一輪不附中文「→ 影響」；公車盯到站說明英文；字典加空品狀態、主要污染物、「你的位置」，空品卡、出門建議卡、行程卡標題套用。
- 測試：npm test 505 項全過；E2E 48 項（英文提問的小幫手回報、空品狀態、行程卡標題）。
- 文件：AGENT §5.2.7、PLAN（S12e 待做）、PROGRESS。
- 下一個：行程中模式或 S5。
- 卡住：無。

---

## 2026-11-21（續）S12c 英文：討論串、決策圖、接下來可以

- 做了：`en-notes.js`（英文那一輪的小幫手說明；@標籤保留）；討論串標題、收合摘要、「同上」英文；決策圖 `lang` 選項（步驟、欄位、狀態、排除標籤、明細；中文理由句不顯示）；「接下來可以」英文（狀態、提醒、公車頁）；狀態建議改用 `data-state` 對應（不看文字）；點決策圖方案送「Switch to MRT instead」。
- 測試：npm test 504 項全過（新增 en-notes 兩項）；E2E 48 項（英文提問的討論串、決策圖、建議）。
- 文件：AGENT §5.2.7、PLAN（S12d 待做）、PROGRESS。
- 下一個：S12d 或 S5。
- 卡住：無。

---

## 2026-11-21（續）下車提醒

- 做了：`public/js/alight.js`（從到站時間的順序找「我這台」、站序對站、設定前後上車都估得準、看不出來才照時間；App 設定當下就排通知、重開時已響過不重響）；公車頁下車站選單、進行中與取消；App 本機通知與重開恢復；清除本機資料一併取消。順手修上車站卡片的兩欄格線讓新區塊與「一直不來」整列顯示。
- 測試：npm test 502 項全過（新增 alight 六項）；E2E 47 項（選下車站、進行中、取消）。
- 文件：UX §4.11、PLAN、PROGRESS。
- 下一個：S12c 或行程中模式。
- 卡住：無。

---

## 2026-11-21（續）S15 公車一直不來：建議改其他方式

- 做了：`stuckReason`（比第一次預估晚 10 分以上、連續 3 次未發車／末班已過；換下一班不算）；公車卡片警示＋「改其他方式」（送給阿幫沿用起訖、排除公車）；App 外殼 toast；同一句又提到又說不要的方式算不要。
- 測試：npm test 496 項全過（新增 bus-stuck 四項）；E2E 46 項（卡片建議與送出的話）。
- 文件：CARDS、AGENT §5.2.7b、PLAN、PROGRESS。
- 下一個：S12c 或 S5。
- 卡住：無。

---

## 2026-11-21（續）S16 附近的藥局依位置查行政區

- 做了：`weather.district`（真實：最近觀測站的縣市鄉鎮＋測站與距離；示範：`weather-mock.js` 內建 17 個行政區大約中心，6 公里內）；`pharmacy_search` 收 `lat`／`lon`（沒說地區時依位置推估並說明，有 query 也限在那一區）；示範與模型模式「附近的藥局」先定位、說了地標用地標推估、說了哪一區直接查（模型模式不問位置）；「附近的社區藥局」不再被當成行政區。
- 測試：npm test 492 項全過（新增 pharmacy-near 四項）；E2E 45 項。
- 文件：MCP_TOOLS、PLAN、PROGRESS。
- 下一個：S11／S15 公車一直不來時重新規劃或 S12c。
- 卡住：無。

---

## 2026-11-21（續）S12b 卡片英文

- 做了：`i18n/en.js`（237 鍵，子代理翻譯、鍵與佔位符比對）、`i18n/index.js`（tFor、withLocale；缺鍵退回中文）；`renderCard` 依 `payload.lang` 用英文、`<section lang="en">`；共用按鈕與倒數同語言；問阿幫英文提問那一輪卡片英文；改選方案送交通方式；英文總結不再說卡片是中文；「估算」標籤不用全形括號。順手修出門提醒「同一分鐘同文字＝同一筆」（測試偶發失敗）。
- 測試：npm test 487 項全過（新增英文字典與 runtime 兩項）；E2E 45 項（英文提問 → 英文卡片、地名中文、再用中文問回到中文）。
- 文件：CARDS、AGENT §5.2.7、PLAN（S12c 待做）、PROGRESS。
- 下一個：S12c 或 S5。
- 卡住：無。

---

## 2026-11-21（續）離線與弱網

- 做了：`api.js` 只存允許的查詢（到站 10 分鐘、路線與時刻表 24 小時；有座標不存；30 筆、300 KB；過期刪掉）；連不上、逾時、閘道錯誤、Wi-Fi 登入頁時顯示上次的資料與常駐黃底提示；舊的到站資料不念、不給提醒；連回來重新載入；連線錯誤說中文；隱私權政策照實寫。
- 測試：npm test 485 項全過（新增 offline 三項）；E2E 44 項（看過的公車路線離線仍顯示、連回來恢復）。
- 文件：UX §4.10、PLAN、PROGRESS。
- 下一個：S12b 卡片英文。
- 卡住：無。

---

## 2026-11-21（續）T6 iOS 名稱與深色／著色圖示

- 做了：確認主畫面、設定、權限畫面的名稱（`CFBundleDisplayName`）已是 Abang，`PRODUCT_NAME` 維持 App；`scripts/build-icons.js` 產生 iOS 18 深色（透明底、放大置中、深色部分調亮）與著色（灰階、頭用中灰）圖示，`AppIcon.appiconset` 加 luminosity dark／tinted。
- 測試：xcodebuild 模擬器 Debug 編譯成功（actool 通過）；深色主畫面圖示在模擬器仍顯示淺色（推測圖示快取），待實機確認。
- 文件：PLAN T6、PROGRESS。
- 下一個：離線與弱網、S12b 卡片英文。
- 卡住：實機確認深色圖示需 Austin 的 iPhone。

---

## 2026-11-21（續）T7 通知體驗：出門提醒可多筆、可取消、先說明再要權限

- 做了：`public/js/reminders.js`（多筆、同一段路線一筆、取消、打開時過期的從通知列移除；Android 關機錯過的開機後仍會補送一次、擋不住；網頁用 service worker 通知、重新整理後還原、台灣時間）；行程卡「提醒我出門」第一次先說明為什麼要通知、被拒說怎麼開、設好可取消；設定頁「出門提醒」列表可取消；清除本機資料一起取消。
- 測試：npm test 482 項全過（新增 reminders 四項）；E2E 43 項（行程卡說明 → 允許 → 取消、焦點）。
- 文件：CARDS host 介面、PLAN、PROGRESS。
- 下一個：S12b 卡片英文或 T6 iOS 名稱與圖示。
- 卡住：無。

---

## 2026-11-21（續）首次使用引導

- 做了：第一次打開首頁的三步引導（能問什麼、允許定位、允許通知與改選方案），權限按了才要；可略過、Esc；設定頁可再看一次；E2E 其他測試預設已看過。
- 測試：npm test 478 項全過；E2E 42 項（新增引導：三步、要定位、看過不再顯示、深層連結不跳、設定頁再看一次）。
- 文件：UX §4.9、PLAN、PROGRESS。
- 下一個：T7 通知體驗或 S12b 卡片英文。
- 卡住：無。

---

## 2026-11-21（續）出門建議小卡（outing_advice）

- 做了：新工具 `outing_advice`（天氣＋空品，一邊查不到也能用；`with` 小孩／長輩）與 `outing` 卡片（建議最多 3 點，帶傘／防曬／保暖／口罩／安心出門線條圖示，要注意的警示色；氣溫・降雨機率・AQI）；示範與模型模式的出門建議改成一張卡；建議帶 kind／level。
- 測試：npm test 476 項全過（新增 outing 三項、卡片契約兩組）。
- 文件：MCP_TOOLS、CARDS、AGENT §5.2.4、PLAN。
- 下一個：S5 YouBike 空位預測或 S12b 卡片英文。
- 卡住：無。

---

## 2026-11-21（續）A1b 第二批狀態：多人同行（叫車每人分攤）、可能下雨、時間很緊

- 做了：人數解析（中文、數字、一家幾口、英文）與接著改；`plan_trip` `prefs.party` → 叫車每人分攤（4 人一輛）、自動狀態 `group`／`rainSoon`、`tight`、`tips`；卡片理由下方提醒列、決策圖標籤、英文總結；模型模式人數只採使用者說的。
- 測試：npm test 469 項全過（新增 agent-states-2 六項、情境 A1b-1、A1b-2）。
- 文件：AGENT §5.2.9、MCP_TOOLS 6.5、CARDS trip、PLAN。
- 下一個：S5 YouBike 空位預測或出門建議小卡。
- 卡住：無。

---

## 2026-11-21（續）S1 常用地點

- 做了：設定頁「常用地點」（家、公司、學校設成現在位置／重設／清除，台灣範圍外與大概位置不存）；問阿幫只送句子提到的那個座標（`savedPlaces`，「重來」前的不算）；規則與模型模式「回家」「從公司回家」「從家去公司」「下班回家」直接成行程，只是提到（「我家附近的藥局」「明天上班會下雨嗎」）不算；沒設定時告訴他到哪裡設定並附按鈕；接著改沿用；隱私權政策、iOS 定位說明與本機資料清單加上常用地點。
- 審查（PR #46）：設計（焦點、定位中、確認、按鈕層級、文案）、架構（只是提到被當行程、從家去公司、範圍外 400、模型模式解析）、手機（大概位置、範圍外、iOS 權限說明、pending 互清）都已修；S1b～S1d 列入 PLAN。
- 測試：npm test 463 項全過（新增情境 S1-6～S1-11、agent-grounded 兩項、saved-places 三項）；E2E（設定家 → 「回家」只送家）。
- 文件：AGENT §5.2.8、UX §5.0、PLAN。
- 下一個：A1b 第二批狀態或 S5／S6。
- 卡住：無。

---

## 2026-11-21（續）Agent 情境補齊：明天天氣、高鐵台鐵最近站、深夜末班車、捷運與轉乘、英文（PR #38～#42）

- 做了：
  - PR #38：`weather_tomorrow` 明天天氣（白天降雨機率、沒有時區當台灣時間、後天以後明說查不到）。
  - PR #39：高鐵／台鐵沒說起站用最近的車站（最近 3 站依序查、排除迄站、句中地名、票價走 rail_fare）。
  - PR #40：深夜與末班車（示範規則；真實看到站狀態）、示範時鐘 `DEMO_CLOCK`、測試不受跑的時間影響。
  - PR #41：`plan_trip` 捷運方案與轉乘（轉乘站、各系統估算、機捷票價）。
  - PR #42：英文提問（觀光客）：英文地名與官方譯名、英文規則與總結、英文接上一輪、防詐英文不給錯誤安心。
  - 情境集（`test/scenarios/life.json`）全部情境都有第一版，**todo 0**。
- 測試：npm test 451 項全過；npm run e2e 39 項全過。
- 文件：MCP_TOOLS（weather_tomorrow、時刻表 near、捷運方案、深夜）、AGENT §5.2.5～§5.2.7、DATA_SOURCES、CARDS、PLAN（M1 待驗證：預報欄位、車站座標、捷運線別）、.env.example（DEMO_CLOCK）。
- 下一個：設計審查待辦（出門建議小卡、重來分隔線、沒變的卡片收合、決策圖收班節點）、M11-03／04、M12 E8、S12b 卡片英文。
- 卡住：同前（金鑰、iOS 實機、上架帳號、MyDrama）。

## 2026-11-21 App 品牌與返回手勢、裝置端 AI、App 體驗、Agent 聰明度（PR #31～#36）

- 做了：
  - PR #31：App 名稱 Abang、藍鵲 agent 造型（冠羽層次、耳麥、HUD 鏡片）與圖示（保留尾巴、Android 主題單色）；Android 返回手勢；模型模式預先查詢沿用比對與失敗原因。
  - PR #32（ADR-0014）：裝置端 AI——iOS Apple Intelligence、Android Gemini Nano 在手機上判斷意圖與狀態（`deviceJudge`）；Pixel 實機 172 題意圖 90.1%、p50 約 270 ms；組合全對 89.0%（與伺服器地端模型相當）。
  - PR #33：原生定位（iOS 只問一次）、鍵盤打開收起分頁列、定位泡泡更新、同一輪不重複說明、iOS 隱私清單、離線快取補齊。
  - PR #34：轉述受程式約束（模型不能自加時間與方式、下一步依建議方式、不露出工具名稱）、起訖點已知的行程由程式先比較、捷運最近站、情境對話測試集。
  - PR #35：結構化上下文（接著改起點／目的地／時間、不要某方式、重來；決策圖「不要」）。
  - PR #36：帶長輩、帶小孩、行動不便狀態（排除不適合的方式、明講時照選並提醒）、出門建議（天氣＋空品）；判斷層訓練集改標。
  - 每個 PR 由架構師、網頁、Android、iOS、設計師、QA 角色審查後修正再合併。
- 測試：npm test 402 項全過（todo 4）；npm run e2e 39 項全過；情境（地端 qwen3:8b）已實作情境全過；Pixel 實機與 iOS 模擬器驗證。
- 文件：ADR-0014、AGENT.md §5.2.2～§5.2.4、MCP_TOOLS.md、CARDS.md、TESTING.md、BRAND.md、`docs/research/edge-eval.md`、PLAN.md（M12、M13）。
- 下一個：M13 剩餘情境（末班車、轉乘、英文、明天天氣）、M11-03／04、M12 E3／E7／E8。
- 卡住：iOS 實機（iPhone 15 Pro 以上）；TDX／CWA／MOENV 金鑰；MyDrama 短劇串接需 workpack 與公司 repo；上架需 HTTPS 環境與開發者帳號。

## 2026-11-20 以現在位置為起點、接著改交通方式、點方案就改選

- 做了（Austin 回饋：起點都可以用現在位置、提示應該是「要去哪」；選了汽車想改公車卻又選汽車，缺少上下文；點公車圖示應該有作用；「我聽懂了」每次都講沒必要）：
  - 規則：「去 X」、只打地名、「坐公車去 X」都是行程，起點用現在位置；「會下雨嗎」「空氣好嗎」查現在位置；「307 到哪了？」沒說站就聚焦離你最近的站（`bus_route_eta` 新增 `near`、`cityNear` 用最近地標推估縣市）。
  - 上下文：「改坐公車」「那叫車呢」「不要叫車，改公車」「我很趕」沿用上一輪的起訖點與狀態重算（`followUp`）；判斷層遇到改行程以規則為準（分類器只看這一句會誤判成查公車）；天氣、YouBike 等查詢不算改行程。
  - 決策：`plan_trip` 新增 `prefs.mode`（使用者指定交通方式），`decide()` 分數與排名照算、建議改成該方式裡分數最高的，理由「照你說的選…」；決策圖重算也照指定方式。
  - 點方案：決策圖上沒被選的方案、行程卡備案的「改成這個」＝送出「改成 公車 601」，走同一套流程（公車會自動盯到站）。
  - 「我聽懂了」拿掉：只在行程前說一句有資訊的話（你的狀況、或照你說的改成哪種方式）。
  - 建議問題與輸入提示改成「去台北 101」「會下雨嗎？」「附近還有 YouBike 嗎？」；App 打開問阿幫就先定位（2 分鐘內重用），Android／iOS 加定位權限與說明。
  - 起點交給程式：手機實測出現「台北101 → 台北101」（地端模型把目的地也填成起點，所以只剩步行與叫車、看不到公車）。模型模式下使用者沒說起點時，`plan_trip` 的起點一律換成手機定位（還沒定位先請 App 定位；拒絕定位又同點時請模型改問從哪出發）。
  - YouBike 兩端（Austin：起點有車、終點常常沒空位還車）：起點優先選 ≥ 3 台、終點優先選 ≥ 3 個空位的站（多走不到 300 公尺就選它，終點找到 800 公尺）；很緊時警告並給備用站；起點沒車或終點沒空位寫出「沒列入」原因（`skipped`）；卡片顯示「借車：A・5 台」「還車：B・21 位」；討論串行程回報多一行 YouBike 結論。
  - 決策圖點方案後不再出現瀏覽器的橘色焦點框。
  - 有位置就先查好：Pixel 實測地端模型仍會只查目的地就反問「從哪出發」→ 模型模式改成程式先依現在位置跑 `plan_trip`（或天氣、YouBike 等），再請模型轉述；模型重複呼叫時沿用結果（曾出現兩個叫車）。
  - 需要現在位置時（沒說起點的行程、沒說地點的天氣／YouBike 等），模型模式在問模型之前就先請 App 定位，再把位置寫進系統提示（地端模型曾直接反問「請問你現在在哪裡」）。Pixel 實測「去台北 101」→「你的位置 → 台北101」。
- 測試：npm test 296 項全過；npm run e2e 28 項全過
- 文件：AGENT.md、PROGRESS
- 下一個：MyDrama 短劇（等 repo）、判斷層 A 放進 App
- 卡住：無

## 2026-11-20 公車街景（Blender）取代立體路線圖

- 做了：Austin 回饋傾斜的立體路線圖看不懂。`scripts/blender/bus-scene.py`（Blender 4.5，Cycles，程式建模）算出街景 `street.png`、公車 `bus.png` 與 `scene.json`；`public/ui/cards/bus-scene.js` 把公車依 `railOf` 的站數放到路上（停靠、一站、兩站以上停在左邊），站名與「601・還有 N 站・約 M 分」用網頁文字，刷新時開到新位置；公車頁取代立體路線圖，問阿幫公車卡拿掉地圖按鈕（保留進度軌）；刪除 `route3d.js`。SW v0.6.7。
- 測試：npm test 全過（街景座標與 scene.json 一致、站數對應位置）；npm run e2e 28 項全過；Playwright 截圖確認遠近兩種位置文字不被切。
- 文件：UX.md §9
- 下一個：判斷層 A 放進 App（Edge AI）
- 卡住：無

## 2026-11-20 M11-02 到站提醒改手機本機通知

- 做了：`@capacitor/local-notifications` 8.3.1（devDependency，`cap sync` 會帶進原生專案）；`public/js/native-notify.js` 經 `Capacitor.nativePromise` 呼叫（免建置）；`host-web` 的到站提醒每次查到到站時間就把「該出門了」排到預估時間（同一則 id 覆蓋、差不到 20 秒不重排），App 到背景或被關掉時由系統送出，文字註明「依 HH:mm 的到站時間估計」；車比預估早到就馬上送；取消或逾時會取消排好的通知；出發提醒（`remind`）也改本機通知；`host.background` → 文字「App 關著也會提醒」（網頁仍「App 開著時」）。iOS `contentInset: never`（原本頂端重複留白）。
- 實機：iOS 模擬器允許通知 → 排程成功（系統記錄 Added notification request）→ App 關掉後到點送達。Android 實機（Pixel 11 Pro XL）允許通知後排程，App 程序結束後由系統準時送達。
- 測試：npm test 292 項全過（新增 App 到站提醒 1 項）；npm run e2e 28 項全過
- 文件：PLAN（M11-02）、UX、ADR-0013
- 下一個：M11-03 原生相機掃 QR、定位
- 卡住：無（Android 精準鬧鐘權限沒開時系統可能延後幾十秒送；上架前確認 Google Play 政策）

## 2026-11-20 M11-01 手機 App 殼（Capacitor，ADR-0013）

- 做了：ADR-0013（Capacitor 8 包現有網頁、前端打包進 App、API 位址可設定、App 來源 CORS、App 內不註冊 service worker）。`npm run build:app`（`scripts/build-app.js`：複製 public／GSAP／`core/decide.js` 到 `dist/app`，注入 `__ABANG_API_BASE__`、`__ABANG_APP__`；正式版 `APP_RELEASE=1` 只收 https）；前端 API 呼叫改經 `public/js/base.js`；伺服器 `APP_ORIGINS`（預設 `capacitor://localhost`、`https://localhost`）對問阿幫與 REST 讀取路由加 CORS（不用 `*`）；`android/`、`ios/` 原生專案，App ID `tw.abang.app`；Android 網路安全設定只對 localhost／127.0.0.1／10.0.2.2 允許明碼 http。Capacitor 套件 8.6.0 都放 devDependencies（不進 Docker 映像）。
- 實機：Android 模擬器（API 35）裝 debug APK，首頁、狀態、問阿幫串流與決策圖正常；iOS 模擬器（iPhone 18 Pro）編譯、安裝、首頁與問阿幫正常（「我聽懂了」、影響行、自動盯公車）。第一次在 Android 上連不到：WebView 擋明碼 http → 加網路安全設定；REST 讀取路由原本沒有 CORS → 對 App 來源補上。
- 測試：npm test 291 項全過（新增 `test/build-app.test.js` 2 項、agent-http CORS 1 項）；npm run e2e 28 項全過；lint 忽略 `android/`、`ios/`。
- 文件：ADR-0013、adr/README、PLAN（M11、Austin 待辦：開發者帳號）、README（手機 App）、CLAUDE.md、.env.example
- 下一個：M11-02 到站提醒改手機本機通知
- 卡住：給別人用需要 HTTPS 測試環境（M6-06）與 Apple／Google 開發者帳號

## 2026-11-20 動態第四批：分段條、3D 吉祥物、立體路線圖（動畫清單完成）

- 做了：行程分段條依真實分鐘比例（`legShares`）、代幣每段換交通方式並在轉乘點彈一下；首頁 3D 吉祥物（厚度陰影、自己轉身、跟著手指轉頭）；立體路線圖（`route3d.js`：`projector` 經緯度投影、CSS 3D 傾斜地面、路線畫出、「你」圖釘與公車代幣立起來；公車頁預設、公車卡可展開）。修：公車頁沒有卡片色彩變數時路線看不到（地圖內建預設色）。SW v0.6.4。
- 測試：npm test 288 項全過（`test/motion-helpers.test.js` 新增 2 項）；npm run e2e 28 項全過；Playwright 截圖確認分段條換代幣、首頁吉祥物、公車頁與卡片路線圖，無主控台錯誤。
- 文件：UX.md §9
- 下一個：（動畫清單完成）正式 3D 吉祥物渲染圖需設計師
- 卡住：無

## 2026-11-20 動態第三批：公車站間滑動、空品儀表、天氣氛圍

- 做了：公車刷新後同一台車（車牌）從舊站滑到新站（`public/ui/cards/slide.js`；公車頁 `paint({ fresh })`、卡片 `draw({ fresh })` 只在資料刷新時滑）；空品卡改成六級半圓儀表＋指針轉動＋數字跳動（`gauge.js`）；天氣卡上方情境畫面（雨、雲、月亮星星、太陽）。SW v0.6.3。
- 測試：npm test 286 項全過（新增 `test/motion-helpers.test.js` 3 項）；npm run e2e 28 項全過；Playwright 截圖確認儀表與下雨畫面、公車頁實際觸發滑動。
- 文件：UX.md §9
- 下一個：分段條依真實分鐘比例
- 卡住：無

## 2026-11-20 動態第二批：討論串決策感、公車進度軌、中獎紙花

- 做了：討論串從「loading」變成「依資料做決定」：一送出阿幫先說聽懂了什麼（判斷層快速版 `judge.quick`，不等模型；實機原本要 5 秒才出現），完整判斷多找到的狀態再補一句；每筆資料回報下多一行「→ 影響」（`core/agent/impact.js`，`tool_result.impact`，紅扣分／綠有利／灰不影響）；最後回答前超過 600ms 無事件時出現「阿幫在想」。公車卡上車站區塊：「公車還有 N 站到你這」進度軌（`railOf`，公車代幣滑動）、倒數翻牌、進度環、快到時轉綠發光。發票：號碼從最後一碼逐位亮起、對中位數綠底（`hitDigits`）、中獎灑紙花（`confetti.js`，我的發票也會）。修：車已在視窗第一站時公車代幣位置算成負值（跑出軌道）。SW v0.6.2。
- 測試：npm test 283 項全過（新增 `test/decision-feel.test.js` 6 項）；npm run e2e 28 項全過；另以 Playwright 截圖確認討論串影響行與進度軌。
- 文件：UX.md §9、AGENT.md（`tool_result.impact`、§5.3 快速判斷）
- 下一個：站間 FLIP、空品儀表、天氣氛圍
- 卡住：無

## 2026-11-20 L-17 判斷層導入問阿幫

- 做了：依實驗結果把判斷層放進 `core/agent/judge.js`。狀態組合另做比較：規則 ∪（A ∩ B）全對 89.5%（驗收集 88.4%）最好，多數決 87.8%、規則單獨 86.0%（皆以混合意圖計）；為省模型呼叫，B 只在 A 沒把握或行程問題時問。示範模式（`runDemo`）意圖與狀態以判斷層為準、參數照判斷意圖由規則抽（`parseIntent(text, { intent })`，抽不出退回規則）；模型模式（`runModel`）`plan_trip` 狀態改用判斷層＋點選、地端模型有把握時只給該意圖工具（`INTENT_TOOLS`）；`status` 帶 judge。`@huggingface/transformers` 改選用依賴；伺服器背景載入（`judgeFromEnv`，`JUDGE=off`、`JUDGE_MODEL_DIR`）；Docker 建置時先下載模型（`scripts/fetch-judge-model.js`）；CI／E2E `JUDGE=off`。修模型照抄內部備註（followUpText 改成［內部備註，不要照抄］）。
- 實機（8787，地端 qwen3:8b）：「我在等的那班 299 怎麼還沒來」判斷公車（0.98，規則原本判不出）；「很趕，而且想省點錢，從公館到市政府」狀態趕時間＋想省錢、自動盯 212，約 18 秒。
- 測試：npm test 274 項全過（新增 `test/judge.test.js` 6 項）；npm run e2e 28 項全過
- 文件：AGENT.md §5.3、CLAUDE.md、README、.env.example、PLAN.md（L-17）、docs/index.html 實驗結論
- 另：使用者回饋「輸入框上方應該是建議下一步，不是一開始的通用範例」→ `public/js/agent/next-steps.js`（依這一輪工具結果推導：到站提醒、開公車頁、決策圖加狀態、回程、目的地天氣、股市與發票的延伸），「其他問題」換回通用範例；設定到站提醒後建議跟著更新。回報的「回答出現兩次」在頁面上重現不到（DOM 只有一次），待使用者提供截圖。新增 `test/next-steps.test.js` 3 項；E2E 加「接下來可以」檢查。SW v0.6.1
- 下一個：狀態信心低時在決策圖請使用者確認；真實提問擴充評估集（隱私做法待定）
- 卡住：無

## 2026-11-20 實驗（續）：A 嵌入分類器、B 自動優化提示詞、混合

- 做了：使用者會議提到 Google Harness²、Pi agent（都開源）。評估後：Pi 是 TypeScript agent 執行核心（不影響判斷準確度，之後要多模型或裝置上 agent 再考慮）；Harness² 是研究程式碼、偏 coding agent，採用其概念（提出修改 → 試跑 → 只留變好的）。A：`@huggingface/transformers`（dev 依賴）＋multilingual-e5-small，類別中心＋信心、狀態 logistic regression，參數只用訓練範例（`decision-train.json` 176 筆，不與評估集重複）交叉驗證挑；B：`scripts/eval-optimize-prompt.js`，優化集（單數 id）提出／試跑／保留，驗收集（雙數 id）驗收；共用 `scripts/eval/lib.js`。
- 結果（172 題）：規則 68.0%／全對 64.0%；A 86.6%／73.3%（< 5 ms）；混合（A 信心 ≥ 0.8 用 A，否則 qwen3:8b）94.2%／80.2%、驗收集全對 84.9%、69% 題目不用問模型；qwen3:8b 94.8%／58.7%；B 94.2%／81.4%、狀態 F1 45.7% → 70.5%、驗收集全對 61.6% → 80.2%（20.5 分鐘，兩個候選讓分數掉到 21–26%，被擋掉）。
- 文件：`docs/research/decision-eval.md`、`prompt-optimization.json`、`docs/index.html` 新增「13 實驗紀錄」
- 下一個：混合＋B 組合、Jev 待金鑰、A 在瀏覽器／App 實測
- 卡住：Jev 金鑰

## 2026-11-20 實驗：意圖與狀態判斷（規則 vs 地端模型 vs Jev）

- 做了：使用者想評估 TypeSafe Jev（System One 決策模型）能不能用在阿幫的「判斷層」（不取代 `decide.js` 計分）。`scripts/eval/decision-set.json` 172 題自行撰寫的繁中提問（63 容易、109 困難：口語、沒有關鍵字、追問；15 類意圖、6 種狀態，29 題有狀態）。`scripts/eval-decision.js`（`npm run eval:decision`，Node 內建 fetch、不加依賴）：規則（`parseIntent`）、地端模型（OpenAI 相容、JSON 輸出、關閉思考）、Jev（`/v1/systemone`：意圖 choice＋各狀態 noul，信心門檻涵蓋率與正確率）；報告寫到 `docs/research/decision-eval.md`。
- 結果（Jev 待金鑰）：規則意圖 68.0%（困難 51.4%）、狀態 F1 76.7%、0 ms；qwen3:8b 意圖 94.8%（困難 91.7%）、狀態 F1 45.7%（precision 30.2%：常自己加「少走路」「想省錢」）、約 0.7 秒。
- 下一個：取得 Jev 金鑰（TypeSafe console waitlist，或 Requesty／APIMaster 代理）放 `.env` 的 `JEV_API_KEY` 後重跑，比較意圖正確率、狀態 precision、信心門檻
- 卡住：Jev 金鑰（使用者申請）

## 2026-11-20「阿幫在想」會議感（原型的思考過程動畫）

- 做了：使用者希望思考過程像原型 `transit-discussion.html` 一樣以動畫呈現、有 agent 感。decision 事件加 `signals`（`tripSignals`：天氣、空品、路況、地點的一句真實重點）。決策圖改成原型版面（來源圓點 → 阿幫吉祥物 → 方案膠囊、狀態膠囊在上方）；GSAP 編排四步驟（資料膠囊沿線飛進阿幫、狀態彈出、逐項累加真實分數讓連線變粗、決定後阿幫換開心與光點持續流動），步驟列、7 秒保險；方案連線粗細改 inline（原本被 CSS 蓋掉）。討論串會議感：討論中虛線框＋標題跳點，結束收合成頭像堆摘要。
- 測試：npm test 268 項全過；npm run e2e 28 項全過（完整動態截圖：中途「① 收集資料」資料膠囊飛向阿幫、播完「④ 決定」光點流動）
- 文件：UX.md §9、PROGRESS.md
- 下一個：設計 review 第 3 批（公車進度軌）等使用者看過
- 卡住：無

## 2026-11-20 動態設計第一輪（設計 review 建議 1–5、9、決策出爐、交棒）

- 做了：請設計師角色 review（診斷：動畫沒串成故事、結論重複三次、首頁格子扁平、討論串沒生命感）。使用者放寬「可以加套件，以最佳體驗為主」→ 引入 GSAP 3（`npm i gsap`，伺服器 `/vendor/` 白名單、SW 預載；`motion()` 漸進增強）。按壓手感、泡泡進場與三點打字、阿幫表情（think／happy）、首頁立體代幣格子與吉祥物浮動、捲動進場、決策圖 GSAP 時間軸（畫線、彈出、光點沿勝出路徑、4 秒保險）、勝出代幣飛進行程卡、行程卡不重複理由。SW v0.6.0
- 測試：npm test 268 項全過；npm run e2e 全過（完整動態測試加：GSAP 有載入、中途與播完截圖、播完節點都看得到、光點移除）；8787 實機看首頁格子
- 文件：UX.md §9、PROGRESS.md
- 下一個：下一批（公車進度軌、中獎動畫、空品儀表…）等使用者看過
- 卡住：無

## 2026-11-20 交通方式圖示＋3D 動畫

- 做了：使用者覺得設計不夠吸引人（「公車、步行…都要用 icon，之前都會用圖示加動畫，3D 更好」）。新增 `public/ui/cards/mode-icons.js`：交通方式與資料來源線條圖示、立體代幣 `token()`、決策圖用 `svgIcon()`。行程卡：方案代幣（建議的較大且浮動）、分段條加高並立體、每段圖示＋分鐘、依序長出、小代幣沿路線跑一趟、分段明細與排除方案也有圖示。決策圖：來源與方案節點有圖示、勝出節點厚度陰影、建議節點呼吸光暈、勝出路徑虛線流動（修 `.dg-node rect` 誤套到圖示裡的 rect → 改 `> rect`）。公車卡片與公車頁：車的位置用浮動公車代幣、上車站脈衝光圈、倒數旁公車代幣。`dom.js` 的 `style` 支援 CSS 變數。全部只用 CSS，reduced motion 與精簡模式不動。SW v0.5.1
- 測試：npm test 268 項全過；npm run e2e 28 項全過；8787 實機（地端模型）看行程卡、決策圖、公車卡片
- 文件：UX.md §9、CARDS.md、PROGRESS.md
- 下一個：等使用者看過再調整
- 卡住：無

## 2026-11-20 M10 L-14 選公車就盯到站＋到站提醒

- 做了：使用者希望「決定搭公車後，agent 要開公車動態並在快到站時提醒」。core：`matchDirect` 上車站帶站序與方向；`plan_trip` 公車方案帶 `follow`；示範 `directTrips` 用示範路線真的站名（規劃用的到站時間仍固定，測試可重現）；`bus_route_eta` 加 `stop`／`direction` → `focus`（`focusStop`、`focusText`）。agent：`run.js` `busFollowUp`，`execTools` 在 `plan_trip` 的 `decision` 後自動送 `@公車` 與 `bus_route_eta`（示範與模型模式相同，查不到不影響行程）；示範總結說公車多久到、走過去幾分、趕不上就提醒下一班；模型拿到 `followUpText`；life 規則。網頁：`bus-route` 卡片聚焦上車站（大倒數、你在這上車、到站前 3／5 分提醒、開公車頁看動態）；`host-web` `watchArrival`（整頁共用、每 20 秒查、到點通知一次、設定時已趕不上就跳過這班、最多 90 分）、`navigate`；公車頁 `?stop=&dir=` 顯示上車站與同一個提醒；App toast。另：問阿幫頭像改吉祥物與線條圖示；互動模型原型（PR #16）。SW v0.4.9
- 測試：npm test 268 項全過（新增 `test/bus-follow.test.js` 6 項：聚焦、上車站方向、tool focus、`busFollowUp`、示範事件流與總結、網頁 host 提醒的跳過與準時；`agent-model` 更新：模型模式也自動盯、結果接給模型）；npm run e2e 28 項全過（新增：想省錢 → 公車卡片聚焦 → 到站前 5 分提醒 → 開公車頁同一個提醒 → toast；截圖已檢查）
- 文件：AGENT.md §5.2、MCP_TOOLS.md、CARDS.md、UX.md §6–7、PLAN.md（L-14）、PROGRESS.md
- 下一個：L-15 財政部載具（需公司申請 AppID）、L-16 排程（推播需 ADR）——等使用者決定
- 卡住：提醒只在 App 開著時有效；準時推播需推播伺服器（ADR）

## 2026-11-19 M10 L-13 掃發票 QR code

- 做了：`public/js/invoice-qr.js`：`parseInvoiceCode` 依財政部電子發票證明聯條碼規格解析（左邊 QR 前 77 碼：字軌、號碼、民國開立日期…；右邊 `**` 開頭 → 提示掃左邊；一維條碼 Code 39 → 期別，雙數月轉單數起始月）；`openScanner` 用 `BarcodeDetector`＋後鏡頭的 `<dialog>`，連續掃描、同一張只存一次、存到時震動，完成或 Esc 停相機；只取號碼與日期，不保存統編、金額、品項。「我的發票」加「掃發票 QR code」按鈕，關閉後一次對獎；不支援的瀏覽器（iPhone Safari、Firefox）顯示改手動輸入。問阿幫的提議提到可以掃 QR code。SW v0.4.7
- 測試：npm test 新增 `test/invoice-qr.test.js` 5 項（左右 QR、一維條碼、非發票、不支援、期別可直接對獎）；npm run e2e 新增掃發票（假 BarcodeDetector 依序吐右邊 QR、左邊 QR 兩次、一維條碼；canvas 假相機；完成後中獎與待開獎、只存號碼與日期；不支援時改手動），共 27 項全過。E2E 伺服器 `RATE_LIMIT_API` 調高（整套一分鐘內呼叫超過 120 次會被限流，限流本身在 `mcp.test` 測）
- 文件：UX.md §6、PLAN.md（L-13）、PROGRESS.md
- 下一個：等使用者決定
- 卡住：真實發票的實機掃描要使用者在 Android Chrome 或這台 Mac 的瀏覽器試

## 2026-11-19 M10 L-12 股市收盤行情

- 做了：`core/services/stock.js`（證交所上市、櫃買中心上櫃收盤＋加權／櫃買指數；民國／西元日期、「+」「---」與尾端空白、權證略過；解析後才快取、空資料視為上游錯誤）＋示範片段 `core/data/demo/stock-*.json`。tool `stock_quote`（新工具包 `finance`，L1）：代號或名稱、多檔、找不到列 `notFound`、部分相同附 `similar`；文字固定附「不構成投資建議」，漲跌寫成「漲／跌」文字。`stock` 卡片：指數、收盤、漲紅跌綠＋▲▼、卡片內查別檔並 `setContext`。首頁「股市」格子、服務頁記住上次查的股票。問阿幫（互動模型，`AGENT.md` §5.1）：股市意圖與名稱擷取、追問（「那聯發科呢？」「0056 呢」，`parseIntent(text, { history })`）、股市脈絡下「該買嗎」也接著查；問買賣先說不提供投資建議；`PACK_GUARDRAILS.finance`；輸出護欄 `no-investment-advice`（買賣建議、看漲看跌、目標價、明牌整句換掉）。SW v0.4.6
- 量測：真實 API 4 檔查詢 1.2 秒（含上櫃 5.4 MB），第二次 0 ms（快取）。地端 qwen3:8b 5 種情境（查一檔、追問、問買賣、大盤、卡片脈絡「它」）都正確呼叫工具；原本有一次把指數漲說成跌，工具文字改成「漲 102.8 點」後正確
- 測試：npm test 新增 `test/stock.test.js`（解析、指數、比對、tool、fetchers、追問事件流、輸出護欄）、股市意圖與追問、計畫與總結；npm run e2e 新增股市服務頁（預設查詢、漲紅跌綠、卡片內查別檔）與問阿幫（查股價 → 追問 → 問買賣）
- 文件：DATA_SOURCES.md §5.3、MCP_TOOLS.md、CARDS.md、AGENT.md（§5 意圖、§5.1 股市互動模型）、UX.md §6–7、PLAN.md（L-12）、README、CLAUDE.md、docs/index.html
- 下一個：掃發票 QR code
- 卡住：無

## 2026-11-19 M10 L-11 我的發票（本機自動對獎）

- 做了：使用者希望發票能自動對獎、主動提醒。評估 Gmail（讀信是 Google 高敏感權限、需安全審查，且多數發票在載具不在信箱）與財政部載具 API（需保存使用者載具驗證碼）都會保存使用者帳號資料，屬 ADR 變更，先做本機版。core：`invoicePeriodOf`、`invoiceDrawDate`、`invoiceCheckMany`；tool `invoice_check_batch`（1–50 張，號碼只比對不保存）。網頁：`public/js/invoice-wallet.js`（localStorage `invoices`，最多 100 張；新增驗證與去重；`checkWallet` 只送需要對的；`autoCheckOnOpen` 打開 App 時開獎日已到自動對獎，中獎 toast＋已允許時系統通知）；服務頁發票卡片下方「我的發票」。問阿幫：示範總結與 life 規則主動提議存到「我的發票」，不向使用者要載具、Email 或密碼。SW v0.4.5
- 測試：npm test 245 項全過（新增批次對獎 1 項、`test/invoice-wallet.test.js` 4 項）；npm run e2e 25 項全過（新增：存起來立刻對獎、待開獎顯示開獎日、只存本機、打開 App 自動對獎並通知中獎；截圖已檢查）
- 文件：MCP_TOOLS.md、UX.md §6、AGENT.md、PLAN.md（L-11）、PROGRESS.md
- 下一個：掃發票 QR code 自動填號碼（相機，`BarcodeDetector` 支援時）；股市行情（TWSE OpenAPI）
- 卡住：無

## 2026-11-19 地端模型提速：回給模型的工具結果精簡

- 做了：量測地端模型（qwen3:8b）發現兩個問題：① 藥局清單 20 筆全回給模型，模型照抄成長篇回答（30–70 秒）；② 「這期發票號碼是多少」模型把「這期」放進 `number`，工具報錯、回答錯誤。`core/agent/model-loop.js` 新增 `modelText`：有卡片的工具清單最多 6 筆、前面加 `speak`、註明完整清單已用卡片顯示、不要逐條列出（沒有卡片的工具照原文）。`invoice_lottery` 的 `number` 沒有任何數字時視為沒給，描述改為「只查中獎號碼時不要給」。
- 量測（同 4 題，真實開放資料）：油價＋大同區藥局 66.9→23.2 秒（回答 968→143 字）；大安區藥局 34.9→6.8 秒（561→107 字）；發票 12.1 秒錯誤回答 → 7.0 秒正確列出特別獎、特獎、頭獎；行程 7.2→12.7 秒（本次未改，屬模型波動）
- 測試：npm test 240 項全過（新增 modelText、發票非數字參數 2 項）；npm run e2e 24 項全過
- 文件：AGENT.md §4、MCP_TOOLS.md、PROGRESS.md
- 下一個：等使用者決定
- 卡住：無

## 2026-11-19 M10 L-10 空品進決策引擎

- 做了：`core/decide.js` 新增狀態 `badAir`（空品不佳：`exposure` ×3、`effort` ×2），比較項目 `exposure` 標籤改「戶外」，理由句在空品不佳且沒下雨時說「少待在戶外」。`plan_trip` 同時查起點空品（`svc.life.aqiNearby`，失敗不影響規劃），最近測站 AQI > 100 自動加「空品不佳」（detail 帶測站與 AQI），輸出 `air`。卡片契約 states 加 `badAir`、`air`；決策圖 空品 → 空品不佳、勝出關鍵「戶外」在空品不佳時連到空品。示範模式行程第二段多查 `aqi_nearby`；「空氣很差」→ badAir。示範情境 `DEMO_AIR=bad`。
- 測試：npm test 238 項全過（新增 decide 空品、planTrip 空品自動狀態／正常／查不到、OD 市區短程＋空品不佳、意圖關鍵字）；npm run e2e 24 項全過；示範伺服器 `DEMO_AIR=bad` 實測：西門町→101 自動「空品不佳」、選叫車、理由「因為空氣品質不佳…少待在戶外」，決策圖畫出 空品 → 空品不佳
- 文件：ADR-0010（狀態與權重紀錄）、MCP_TOOLS.md、CARDS.md、UX.md、AGENT.md、TESTING.md、README、.env.example、PLAN.md（L-10）
- 下一個：地端模型提速（給模型的工具結果精簡）
- 卡住：無

## 2026-11-19 UI 標示真實／示範資料

- 做了：使用者看不出哪些是真實資料。`core/index.js` 加 `dataSources(svc)`（交通、天氣、空氣品質、地震、藥局等開放資料、防詐各自 live／demo；不含金鑰或環境變數名稱），`/api/v1/status` 回 `sources`。首頁橫幅依來源說明（原本只看 TDX，誤說「全部模擬」）：部分示範時列出示範的類別；首頁格子加 `source`，示範資料的格子標「示範」；卡片角落 live 標「真實資料」、demo 標「示範資料」；問阿幫討論串的工具回報用示範資料時標「示範資料」。SW v0.4.3
- 測試：npm test 235 項全過（新增 dataSources 1 項）；npm run e2e 24 項全過（示範伺服器每個格子都標「示範」；卡片 live／demo 標籤）；本機混合模式（開放資料真實、交通與需金鑰的示範）截圖確認
- 文件：CARDS.md、PROGRESS.md
- 下一個：等使用者決定
- 卡住：無

## 2026-11-19 修正：「提醒我出門」以台灣時間判斷、E2E 不再跨午夜失敗

- 做了：PR #6 的 CI 在 UTC 23:49 跑時 E2E 失敗（測試用「現在＋30 分」當出門時間，跨過午夜變成 00:19，提醒按鈕不出現）。行程卡抽出 `canRemind(leaveAt, date, now)`，日期與時間一律用台灣時間比較（原本時間用裝置時區、日期用台灣時間，裝置不在台灣時區會判錯）；E2E 以 `page.clock.setFixedTime` 固定在台灣上午 10 點。SW v0.4.2
- 測試：npm test 234 項全過（新增 `test/cards-trip.test.js` 3 項：今天／1 分鐘內／已過／明天、UTC 與台灣日期不同、台灣深夜跨午夜）；npm run e2e 24 項全過
- 文件：PROGRESS.md
- 下一個：等使用者決定
- 卡住：GitHub Pages 需在 repo 設定開啟（Source：GitHub Actions）

## 2026-11-19 M10 L-09 問阿幫接上生活服務

- 做了：`core/agents/life.json` v2：packs 加 `life`、工具加 `aqi_nearby`、`earthquake_recent`、`pharmacy_search`、`garbage_truck_nearby`、`fuel_price`、`invoice_lottery`；persona 與規則改為交通＋生活（座標類先 `find_place`、藥局用地區、範圍外問題說明能幫什麼）；建議問題加「大安區有哪些健保藥局？」「這期發票號碼是多少？」。`prompt.js` 加生活工具包護欄（數字以工具為準、不預測地震、藥局與發票以公告為準）。示範模式 `demo-intent.js` 加 7 種意圖（天氣、空品、地震、藥局、垃圾車、油價、發票），座標類共用 NEARBY 表與裝置定位；沒說地點／地區時用示範預設並在總結說明。網頁 @點名加空品、地震、藥局、垃圾車、油價、發票。示範藥局資料補 15 筆臺北市中正區（真實資料片段）。
- 測試：npm test 231 項全過（新增 2 項、調整 3 項）；npm run e2e 24 項全過（建議問題改 8 題，截圖已檢查）；以真實開放資料跑示範規劃：油價、發票、藥局、垃圾車都正確
- 文件：AGENT.md（profile、示範意圖表、定位）、PLAN.md（L-09）、PROGRESS.md、TESTING.md
- 下一個：等使用者決定（M8 產業下一階段；M1 等 TDX）
- 卡住：空品需 `MOENV_API_KEY`、地震需 `CWA_API_KEY`

## 2026-11-19 M10 生活開放資料（首頁格子全部接上）
- 做了：背景 agent 實測 6 種開放資料（網址、金鑰、欄位、樣本）；`#/s/:id` 服務頁；pack `life` 6 個 tools＋7 張卡片（含 `weather_now` 補卡片）；`core/opendata-client.js`；示範片段 `core/data/demo/`（真實資料）；首頁沒有「規劃中」格子了。實測真實資料：油價、發票、藥局（1 萬筆，5.5 秒首次下載）、垃圾車（雙北 3 萬筆）。看截圖修：示範地震類型標錯、垃圾車示範點不在預設位置附近、對獎結果色彩。M8 產業移到下一階段（Austin）
- 測試：npm run lint 無錯誤；npm test 229 項全過（新增 16 項）；npm run e2e 全過（新增首頁 8 格逐一進入）
- 文件：PLAN、MCP_TOOLS、CARDS、DATA_SOURCES §5.2、README、.env.example、CLAUDE、index.html
- 下一個：問阿幫加入生活服務工具（profile 與 persona 調整）；藥局地理編碼、垃圾車其他縣市
- 卡住：空品需 `MOENV_API_KEY`、地震需 `CWA_API_KEY`

## 2026-11-19 M7 阿幫・防詐
- 做了：查證 165 開放資料（停止解析涉詐網站每月約 9.7 萬網域、詐騙闢謠每週；LINE ID 資料集已下架不用）；`AGENT_ANTIFRAUD.md` 規格；零依賴 CSV 解析與 `core/services/antifraud.js`（24 小時快取、更新失敗沿用舊索引、啟動預載；示範片段 `core/data/demo/`）；規則庫 17 條（待專家審核）與 `scam_check_message`／`scam_lookup_url`／`scam_myth_search`／`sms_sender_check`；`scam-risk` 卡片；多 agent 路由（`/api/v1/agent/:id`、`#/agent/:id`、`profile?id=`、首頁防詐格子）；防詐示範意圖；L2 輸出護欄（保證安全的句子整句改寫、guardrail 事件、固定附 165，示範與模型模式都套用）。SW v0.3.6
- 測試：npm run lint 無錯誤；npm test 213 項全過（新增 15 項）；npm run e2e 全過（新增防詐手機＋桌面）；真實 165 資料實測查詢正確
- 文件：AGENT_ANTIFRAUD（新）、MCP_TOOLS、CARDS、AGENT、DATA_SOURCES、README、.env.example、PLAN、CLAUDE、index.html
- 下一個：M8 中小企業概念驗證
- 卡住：規則庫需防詐專家審核；M1 TDX 金鑰

## 2026-11-19 M6 地端部署驗證
- 做了：`docker-compose.yml`（讀 `.env`、地端模型指向主機 Ollama、唯讀、no-new-privileges）；`docker compose up -d --build` 實測：`/healthz` agent=local、網頁 agent 以 qwen3:8b 回答高鐵最早班（約 18 秒、答案正確）、MCP 18 個 tools、卡片資源 404 KB
- 決定：Austin 指示雲端部署、Redis、Lighthouse 留到正式環境階段，先衝刺功能
- 下一個：M7 反詐騙 agent
- 卡住：M1 TDX 金鑰

## 2026-11-18 M6-01、02、04、07 上線準備
- 做了：`Dockerfile`（兩階段、只裝正式依賴、node 使用者、檔案唯讀、HEALTHCHECK）＋`.dockerignore`＋`/healthz`；本機 docker build／run 驗證（發現本機 `core/tools` 等目錄權限 700，COPY 後 node 讀不到 → 映像內統一 `chmod a+rX`）。`server/log.js` 結構化 log（JSON、severity、tenantId、agentId、存取 log 不含 query、錯誤遮金鑰）。無障礙：跳到主要內容、焦點框、`aria-current`、`--off` 對比 3.1 → 5.0、卡片與公車頁播報到站；看截圖發現首頁範例問題白底白字（M5-12 起）→ 已修。`.github/workflows/pages.yml` 發布 docs。SW v0.3.5
- 測試：npm run lint 無錯誤；npm test 198 項全過（新增 7 項）；npm run e2e 21 項全過（新增 2 項）
- 文件：ARCHITECTURE §7／§8、UX §10、README（Docker、/healthz）、TESTING、PLAN、CLAUDE、index.html
- 下一個：M6-03／05 待新依賴同意（Redis、lighthouse）；M6-06 待部署帳號
- 卡住：M1 TDX 金鑰；Pages 需在 repo 設定啟用

## 2026-11-18 M4-04～06、M4-08 MCP Apps 互動卡片
- 做了：新增 devDependency `@modelcontextprotocol/ext-apps` 1.7.5（2.x 需 SDK v2；1.7.x peer 為 v1 → ADR-0006 維持 v1）；`host-mcp-app.js`（callServerTool／sendMessage／updateModelContext／openLink；iframe 沙箱不能 `window.confirm`，L2 確認框與複製連結在卡片下方）；`mcp-app.js` 入口；`scripts/build-cards.js`（`npm run build:cards` → `dist/cards.html`，單檔約 394 KB）；MCP 資源 `ui://abang/cards.html` 與 tool `_meta.ui.resourceUri`（開發時記憶體內打包、正式環境讀 dist）；卡片色彩變數也套到確認框；CI 加 build:cards
- 測試：npm run lint 無錯誤；npm test 191 項全過（新增 4 項）；npm run e2e 19 項全過（新增 AppBridge 經 `/mcp` 載入 7 種卡片、updateModelContext、訂票 → 確認 → openLink；每張卡片截圖已檢查，發現確認框按鈕因色彩變數只在 `.ab-card` 而看不見 → 已修）
- 文件：ADR-0006、CARDS §3／§3.1／§6、TESTING、PLAN、README、CLAUDE、ARCHITECTURE、index.html、CI
- 下一個：M4-09 Claude 實測（Austin：本機 npm start＋cloudflared）；M6 上線準備
- 卡住：M1 TDX 金鑰申請中

## 2026-11-18 M5-05 模型模式（Claude＋地端模型）
- 做了：ADR-0012 三種模式（claude／local／demo，`AGENT_PROVIDER` 或自動選）；`core/agent/claude.js`（`@anthropic-ai/sdk` 串流、prompt cache、effort low）、`local.js`（OpenAI 相容 fetch，Ollama 等，去 `<think>`、可關閉思考）、共用 `model-loop.js`（agent_note、5 輪上限、refusal／截斷、device_location、參數去 null）、`provider.js`；`server/agent.js` 接上每日預算降級與 log（不記內容）；問阿幫頁標示模式與資料去向；plan_trip 自動併入畫面點選的狀態。用地端 qwen3:8b 實玩發現並修正：高鐵／台鐵「下一班」原本回當天第一班 → 工具文字與 speak 只講未開出班次、卡片收起已開出班次；SW 更新會裝進 HTTP 快取的舊檔 → 安裝時 `cache: 'reload'`（v0.3.4）
- 測試：npm run lint 無錯誤；npm test 187 項全過（新增 `test/agent-model.test.js` 等 16 項）；npm run e2e 全過
- 文件：ADR-0012、AGENT §3／§4／§6／§7／§8、ARCHITECTURE、README、.env.example、MCP_TOOLS、CARDS、TESTING、PLAN、CLAUDE、index.html
- 下一個：M5 完成；剩 M4-04／05／06／08（待新依賴 `@modelcontextprotocol/ext-apps` 同意）、M1（TDX 金鑰）
- 卡住：Claude 實機需 `ANTHROPIC_API_KEY`；市區短程權重待決定

## 2026-11-18 M5-13 示範模式建議問題截圖（部分）
- 做了：E2E 逐題點 6 個建議問題（手機＋桌面），檢查討論串、對應卡片（trip／bus-route／youbike／timetable）、行程有決策圖，每題截圖；E2E 伺服器放寬 `AGENT_RPM`。看截圖發現並修正 3 件事：①「明天 8 點前要到左營」在示範資料下全部遲到 → 建議題改 9 點；② 全部遲到時行程卡改說「所有方式都趕不上指定時間…」；③ 高鐵顯示「182 分」（很早出發把 67 分等車算進去）→ 班次制等車最多算 10 分、`leaveAt` 往後延、抵達以實際班次計算（ADR-0010 紀錄；跨城塞車最後一名變叫車）
- 測試：npm run lint 無錯誤；npm test 171 項全過（新增 1 項）；npm run e2e 18 項全過
- 文件：MCP_TOOLS §7、ADR-0010、AGENT、TESTING、PLAN、CLAUDE
- 下一個：無不受阻的任務——M5-05（Claude 模式，待決定 SDK 或 fetch）、M4-04／05／06／08（待新依賴同意）
- 卡住：PR #2 合併、市區短程權重、兩個新依賴決定

## 2026-11-18 M5-12 首頁以問阿幫為入口
- 做了：首頁搜尋框改為「問阿幫」（`#/agent?q=` 自動送出、送出後網址換成 `#/agent`）、3 個範例問題；功能格子與分頁列保留；離線 Demo 版維持公車搜尋；SW v0.3.3
- 測試：npm run lint 無錯誤；npm test 170 項全過；npm run e2e 16 項全過（首頁問題 → bus-route 卡片；公車搜尋改由 `#/bus?q=` 進入）；`npm run build:demo` 正常
- 文件：UX §3、TESTING、PLAN、CLAUDE
- 下一個：M5-13（Playwright 示範 6 個建議問題截圖；Claude 模式 mock 測試待 M5-05）
- 卡住：同前

## 2026-11-18 M5-11 輕量 3D
- 做了：結果卡片與決策圖 `.enter3d` 立體進場（`rotateX(8deg)`＋`translateZ`，依序延遲）；決策圖重算 FLIP 排名翻轉（Web Animations、最多 3 個）；`lite()`（`hardwareConcurrency ≤ 4` 或 reduced motion）→ `html.lite-motion` 只淡入；SW v0.3.2
- 測試：npm run lint 無錯誤；npm test 170 項全過；npm run e2e 16 項全過（新增完整動態模式：3D 進場與翻轉；reduced motion 模式不翻轉）
- 文件：UX §9、TESTING、PLAN、CLAUDE
- 下一個：M5-12（首頁以 agent 為主要入口）
- 卡住：同前

## 2026-11-18 M5-10 結論卡行動
- 做了：trip 卡（M4-02 已有建議、分段條、備案、導航、叫車、訂票）補「提醒我出門」：`plan_trip` 高鐵／台鐵／客運方案帶 `leaveAt`（發車 − 到站時間）；`host-web.remind`（系統通知、需允許、12 小時內）；卡片只對今天且 1 分鐘後的出門時間顯示按鈕，設定後顯示「好，HH:mm 提醒你出門」
- 測試：npm run lint 無錯誤；npm test 170 項全過（trip 測 leaveAt）；npm run e2e 14 項全過（假 host 驗證提醒）
- 文件：MCP_TOOLS Option、CARDS host、TESTING、PLAN、CLAUDE
- 下一個：M5-11（輕量 3D 與排名翻轉）
- 卡住：同前

## 2026-11-18 M5-09 決策圖
- 做了：`public/ui/agent/decision-graph.js`（資料 → 你的狀態 → 方案 → 建議四欄 SVG；自動狀態虛線連回天氣／路況；連線粗細＝分數；排除方案灰階刪除線；勝出路徑與關鍵資料來源亮起；狀態 chips 切換／加選即時以同一份 `decide.js` 重算，關掉自動狀態時理由句加「不考慮『…』的話」；明細長條標示前兩項；SVG `title`／`desc` 文字替代）；伺服器白名單提供 `/core/decide.js`；`plan_trip`／`decision` 帶 `arriveBy`／`arriveByMin`；CSS 分段動畫、reduced motion 直接顯示；SW v0.3.1
- 測試：npm run lint 無錯誤；npm test 170 項全過（新增重算一致性）；npm run e2e 14 項全過（決策圖互動、截圖已檢查）
- 文件：UX §5、TESTING、PLAN、CLAUDE
- 下一個：M5-10（結論卡：建議＋分段條＋備案＋行動）
- 卡住：同前

## 2026-11-18 M5-08 問阿幫頁面
- 做了：`public/js/pages/agent.js`（`#/agent`：使用者泡泡、小幫手討論串 `role=log`／角色色彩頭像／@角色 chip／metrics／討論完成收合與展開、卡片以 `renderCard`、狀態與理由、總結泡泡、建議問題、@ 點名列、裝置定位流程、離線 Demo 版提示）；`public/css/agent.css`；`GET /api/v1/agent/profile`；Service Worker 版本 v0.3.0 並快取新檔
- 測試：npm run lint 無錯誤；npm test 169 項全過；npm run e2e 14 項全過（新增問阿幫流程，手機截圖已檢查）
- 文件：UX、TESTING、README、PLAN、CLAUDE
- 下一個：M5-09（決策圖）
- 卡住：同前

## 2026-11-18 M5-07 裝置端工具（定位）
- 做了：`run.js` 需要位置且客戶端支援時送 `client_tool_call device_location`，`deviceLocation` 只採台灣範圍座標（「你的位置」）；`demo-intent.js` 行程／YouBike／附近公車可用定位座標；`T.point` 座標可帶 `name`；`public/js/agent/client.js`（`runAgent` 讀 NDJSON、執行 client tool、重送；`browserLocation`）
- 測試：npm run lint 無錯誤；npm test 169 項全過（新增 2 項）
- 文件：AGENT §3.4、MCP_TOOLS 共用型別、TESTING、PLAN、CLAUDE
- 下一個：M5-08（網頁 agent 頁面）
- 卡住：同前

## 2026-11-18 M5-06 Agent 端點
- 做了：`server/agent.js` `createAgentHandler`（先驗證、NDJSON 串流 `runDemo`、例外以 `error`＋`done` 結束；限流每分鐘／每日 key＝agent id＋IP；每日計量 requests／toolCalls／modelCalls；log 不記對話與座標）；`server/http.js` 掛上 `POST /api/v1/agent`（無 CORS、405、429 帶 retry-after）；OpenAPI 加 `/api/v1/agent`
- 測試：npm run lint 無錯誤；npm test 167 項全過（新增 3 項）
- 文件：AGENT §6、ARCHITECTURE、README、TESTING、PLAN、CLAUDE
- 下一個：M5-08（網頁 agent 頁面；M5-05 Claude 模式待決定 SDK／fetch，M5-07 client tools 可並行）
- 卡住：同前

## 2026-11-18 M5-04 Agent 共用執行器
- 做了：`core/agent/run.js`：`validateRequest`、`execTools`（平行、先 start 後依完成順序 result、plan_trip 後 decision、profile 白名單、錯誤經 publicMessage）、`runDemo`（示範模式完整事件流；picked 狀態帶進 plan_trip 並在 decision 標 `picked`）
- 測試：npm run lint 無錯誤；npm test 164 項全過（新增 5 項）
- 文件：AGENT §3.3、TESTING、PLAN、CLAUDE
- 下一個：M5-06（`POST /api/v1/agent` NDJSON；M5-05 Claude 模式待決定 SDK 或 fetch）
- 卡住：同前

## 2026-11-18 M5-03 示範模式意圖
- 做了：`core/agent/demo-intent.js`：`placesInText`（內建地標名稱／別名，長的優先、車站短名）、`arriveByOf`、狀態關鍵字、`parseIntent`（trip、bus_route、youbike、nearby_bus、metro、rail、unknown）、`demoSteps`（分段計畫，`agent_note` 以 @角色開頭）、`demoSummary`
- 測試：npm run lint 無錯誤；npm test 159 項全過（新增 6 項；profile 的 6 個建議問題都能以示範資料完整執行）
- 文件：AGENT §5、TESTING、PLAN、CLAUDE
- 下一個：M5-04（共用執行器 run.js）
- 卡住：同前

## 2026-11-18 M5-02 Agent 事件
- 做了：`core/agent/events.js`（11 種事件的建立函式、registry 帶入 title／role／pack／tier、`tool_result` 帶卡片 payload 與 metrics、`decision` 由 plan_trip 資料組成、`toNdjson`、`mergeStates`、`TOOL_ROLES`）；AGENT.md 狀態來源 `said` 統一為 `user`（與 plan_trip／CARDS 一致）
- 測試：npm run lint 無錯誤；npm test 153 項全過（新增 4 項）
- 文件：AGENT §3.1／§3.2、TESTING、PLAN、CLAUDE
- 下一個：M5-03（示範模式意圖）
- 卡住：同前（PR #2 合併、權重、新依賴）

## 2026-11-18 M5-01 Agent profile 與 system prompt
- 做了：`core/agents/life.json`（加 `version`、`persona`、`rules`，建議問題 6 個）；`core/agents/index.js`（zod `.strict()` 驗證、tools 必須在 registry、pack 必須列在 packs、不可重複）；`core/agent/prompt.js`（平台政策 → 工具包護欄 → 角色 → 情境；工具結果與情境只當資料）。新分支 `dev/m5`（疊在 `dev/m4`）
- 測試：npm run lint 無錯誤；npm test 149 項全過（新增 3 項）
- 文件：AGENT §1／§4、ARCHITECTURE、TESTING、PLAN、CLAUDE
- 下一個：M5-02（事件）
- 卡住：M4-04 起新依賴；M5-05 Claude 模式需決定用 `@anthropic-ai/sdk` 或 fetch（新依賴待同意）

## 2026-11-18 M4-07 卡片動態
- 做了：`public/ui/cards/countdown.js`（`etaLabel` 與伺服器 `busStatusText` 同規則；`startCountdown` 每秒依重畫後經過時間遞減 `[data-eta-sec]`、跨門檻換 `soon`、數字變化 `.ab-tick` 提示；reduced motion 只換文字）；bus-route／bus-station 加 `data-eta-sec`（只限正常營運狀態）；公車車牌標記 `.ab-bus`
- 測試：npm run lint 無錯誤；npm test 146 項全過（新增 2 項）；npm run e2e 12 項全過
- 文件：CARDS §1.1、TESTING、PLAN、CLAUDE
- 下一個：M4-04 `host-mcp-app.js`（⛔ 需新增依賴 `@modelcontextprotocol/ext-apps`，等 Austin 同意）；M4-05／06／08 都依賴它
- 卡住：新依賴待同意

## 2026-11-18 M4-02 卡片渲染
- 做了：`public/ui/cards/` 7 種卡片（bus-route 方向切換與點站牌、bus-station、nearby 卡片內展開到站、youbike 借／還排序、metro、timetable 塞車延誤／隔日／排除／訂票、trip 建議＋分段條＋備案＋排除＋狀態 chips）；`index.js` 外框與刷新；`dom.js`（不用 innerHTML、https 白名單）；`actions.js`；`cards.css`（淺色）；`host-web.js`（M4-04 的網頁 host，無新依賴）；`preview.html`；`thsr_timetable`／`tra_timetable` 補 `system`（卡片標題與訂票依它判斷）
- 測試：npm run lint 無錯誤；npm test 144 項全過；npm run e2e 12 項全過（新增卡片預覽，手機＋桌面截圖已檢查）
- 文件：CARDS §1.1、ARCHITECTURE、MCP_TOOLS、TESTING、PLAN、CLAUDE
- 下一個：M4-04 `host-mcp-app.js`（需新增依賴 `@modelcontextprotocol/ext-apps`，停下等 Austin）
- 卡住：新依賴待同意

## 2026-11-18 M4-03 卡片文字字典
- 做了：`public/ui/cards/i18n/zh-TW.js`：`t(key, vars)`、`MESSAGES`（共通、L2 確認視窗、bus-route、bus-station、nearby、youbike、metro、timetable、trip）
- 測試：npm run lint 無錯誤；npm test 144 項全過（新增 3 項）
- 文件：CARDS §1、TESTING、PLAN、CLAUDE
- 下一個：M4-02（卡片渲染）
- 卡住：M4-04 起需新增依賴 `@modelcontextprotocol/ext-apps`（待 Austin）

## 2026-11-18 M4-01 卡片資料契約
- 做了：`public/ui/cards/schema/` 7 種契約（bus-route、bus-station、nearby、youbike、metro、timetable、trip；JSON Schema 2020-12 子集）＋零依賴驗證器 `validate.js`；`bus_nearby_stations`、`youbike_nearby`、`bus_station_eta` 的 `data` 改物件（`stations`／`arrivals`＋查詢參數）；`callTool` 回 `v`（有卡片時）與 `args`，MCP `structuredContent` 帶 `v`／`tool`／`args`；OpenAPI 更新。新分支 `dev/m4`（疊在 PR #2 上）
- 測試：npm run lint 無錯誤；npm test 141 項全過（新增 14 項 cards-schema）；npm run e2e 10 項全過
- 文件：CARDS §4／§6、MCP_TOOLS §1／§3／§4、TESTING、PLAN、CLAUDE
- 下一個：M4-03（卡片文字字典）→ M4-02（卡片渲染）
- 卡住：M4-04 起需新增依賴 `@modelcontextprotocol/ext-apps`（待 Austin）

## 2026-11-18 M3 里程碑收尾驗收
- 驗收（PLAN M3）：`npm test` 127 項全過 ✅；`plan_trip` 10 組 OD 排序與理由句（`test/trip-od.test.js`）✅；示範模式逐一呼叫 18 個 tools 全部成功 ✅；`GET /api/v1/tools` 列出 18 個（≥ 17）✅；`npm run lint` 無錯誤、`npm run e2e` 10 項全過
- 未完成：M3-12 真實導訂票（⛔ TDX 導訂票權限）；所有 TDX／CWA 真實欄位待 M1
- 文件：PLAN 狀態看板、`docs/index.html`（M3 狀態、tools 表、資料來源、架構）
- 待 Austin：① 授權合併 PR #2；② 無狀態市區短程叫車第一是否調整權重（ADR-0010）；③ M4-04 起需新增依賴 `@modelcontextprotocol/ext-apps`
- 下一個：M4-01（卡片資料契約）

## 2026-11-18 M3-12 導訂票（權限前部分）
- 做了：`core/services/booking.js`（`validateBooking`：車次、張數 1～4、日期今天～28 天、車廂只限高鐵、車站比對；真實版在權限前回 `UserError`「尚未開通」並附官方訂票網站，不呼叫 TDX）、`booking-mock.js`（官方網站首頁、15 分時效、標示示範）；tool `rail_booking_link`（transit、L2、`confirmText`）
- 測試：npm run lint 無錯誤；npm test 127 項全過（新增 4 項；tools 18 個）；npm run e2e 10 項全過
- 文件：MCP_TOOLS §2／§6、ARCHITECTURE、TESTING、README、PLAN、CLAUDE
- 下一個：M3 里程碑收尾驗收
- 卡住：真實導訂票需 Austin 在 TDX 申請「臺鐵訂票導訂」「高鐵訂票導訂」權限

## 2026-11-18 M3-14 英文名稱保留
- 做了：`util.en`／`enField`（TDX `En` 非空才輸出）；公車 `routeNameEn`／`stopNameEn`／站位 `nameEn`、YouBike `nameEn`（去前綴）、高鐵台鐵車站 `nameEn`、捷運 `nameEn`／`stationEn`／`lineEn`／`destinationEn`、路況路段 `nameEn`
- 測試：npm run lint 無錯誤；npm test 123 項全過（新增 3 項）；npm run e2e 10 項全過
- 文件：MCP_TOOLS §1、TESTING、PLAN、CLAUDE
- 下一個：M3 里程碑收尾驗收（M3-12 ⛔ 需 TDX 導訂票權限）
- 卡住：M3-12 需導訂票權限；無狀態市區短程叫車第一待 Austin 決定

## 2026-11-18 M3-13 計量 metrics
- 做了：`core/metrics.js`（`measure`、`recordFetch`、`countRecords`；`AsyncLocalStorage` 隔開同時進行的請求）；`tdx-client`、`cwa-client` 在快取命中與上游回應時記錄；`callTool` 回傳 `metrics: { calls, cacheHits, cacheHit, scanned, ms }`；MCP 放結果 `_meta['abang/metrics']`；OpenAPI `ToolResult` 加 `metrics`
- 測試：npm run lint 無錯誤；npm test 120 項全過（新增 5 項 metrics）；npm run e2e 10 項全過
- 文件：MCP_TOOLS §1、AGENT §3.1、ARCHITECTURE、TESTING、PLAN、CLAUDE
- 下一個：M3-14（英文名稱 `nameEn`）
- 卡住：無（計量帶 agent id 於 M5）

## 2026-11-18 M3-11 plan_trip 固定 OD 測試
- 做了：`test/trip-od.test.js` 10 組 OD（市區短程無狀態／下雨／想省錢／帶行李＋少走路、1.5 公里、台中下雨、跨城無狀態／塞車／趕時間＋12:00 前到、新竹想省錢），先確認兩次執行結果相同；「想省錢」`cost` 倍數 3 → 5（×3 時市區叫車與公車同分、叫車勝出），記錄於 ADR-0010 並在 `decide.test.js` 加情境
- 測試：npm run lint 無錯誤；npm test 115 項全過（新增 10 項 OD、1 項 decide）
- 文件：ADR-0010（權重調整紀錄）、TESTING、PLAN、CLAUDE
- 下一個：M3-13（metrics）；M3-12 需 TDX 導訂票權限
- 卡住：待 Austin 決定——無狀態時市區短程（1.5～5 公里）叫車排第一是否符合產品預期（ADR-0010 權重調整紀錄）

## 2026-11-18 M3-10 行程規劃 plan_trip
- 做了：`core/services/trip.js` `planTrip()`：起點天氣＋沿途路況 → 自動狀態（下雨、塞車中）；7 種候選方案（步行、YouBike、公車直達、高鐵、台鐵、國道客運、叫車）各自容錯，失敗列 `unavailable`；`decide()` 排序與理由；`stationPoint` 由內建地標對照車站座標。`core/services/bus-direct.js`（`matchDirect` 以站點座標驗方向、`commonRoutes`）＋ `bus.directTrips`（live 與 mock）。tool `plan_trip`（卡片 `trip`，輸出對齊 `CARDS.md`）
- 測試：npm run lint 無錯誤；npm test 104 項全過（新增 9 項 trip、1 項 decide 跨午夜；tools 17 個）；npm run e2e 10 項全過
- 文件：MCP_TOOLS §2／§7（方案門檻與估算表）、CARDS `trip`、ARCHITECTURE、TESTING、README、PLAN、CLAUDE
- 下一個：M3-11（10 組固定 OD 測試）
- 卡住：無；公車直達、客運、軌道真實欄位待 M1

## 2026-11-18 M3-09 叫車連結
- 做了：`core/providers/ridehail/`（`uber.js` 深層連結：無上車點用 `my_location`、座標 6 位小數、暱稱編碼；`index.js` provider 註冊、`estimateFare` 以臺北市計程車費率＋直線 × 1.3 估區間並標 `estimated`、`createRidehailServices`）；tool `ridehail_link`（pack `ridehail`、L2、`static`，description 要求先確認，回傳 `confirmText` 給 M4 確認視窗）；PR #1 已合併，改在 `dev/m3-2` 開發
- 測試：npm run lint 無錯誤；npm test 93 項全過（新增 4 項 ridehail；tools／REST 數量改 16、packs 加 ridehail）；npm run e2e 10 項全過
- 文件：MCP_TOOLS §2／§6、ARCHITECTURE、TESTING、README、PLAN、CLAUDE
- 下一個：M3-10（`plan_trip`）
- 卡住：無

## 2026-11-18 M3-QA 品質基礎與 review 修正
- 做了：Playwright E2E（`scripts/e2e.js`，手機＋桌面 5 個流程、截圖、每個 context try/finally 關閉）；Swagger（`server/rest.js` 路由表、`server/openapi.js` 產生 OpenAPI 3.1、`/api/docs` Swagger UI 白名單）；ESLint（`eslint.config.js`）；CI 加 `npm run lint` 與 E2E（截圖上傳 artifact）。review 修正：`weather_now` 的 `rainMm1h` 改取雨量站 `O-A0002-001` `Past1hr`（氣象站 `Now.Precipitation` 是當日累積）、新增 `rainStation`；`intercity` ISO 出發用該日星期、深夜列出 3 小時內隔日班次 `nextDay`；REST／MCP 非 `UserError` 只回通用訊息（`publicMessage`）；`/api/docs/constructor` 不再 502 洩漏路徑；`traffic_status` 改 `from`／`to` 名稱＋`fromPoint`／`toPoint`；`zh`／`arr`／`odataStr` 移到 `util.js`；路況 `congestionOf()`、`shapesOf()` 快取
- 測試：npm run lint 無錯誤；npm test 89 項全過（新增 errors、OpenAPI、weather 雨量站與同名鄉鎮、intercity 隔日／跨午夜／ISO、metro 轉乘站代碼、413 與錯誤 CORS）；npm run e2e 10 項全過
- 文件：LOOP（每輪 lint → test → e2e → /code-review → /security-review → push PR 分支）、TESTING、CLAUDE、README、ARCHITECTURE、MCP_TOOLS、DATA_SOURCES、PLAN
- 審查：code-review、security-review、agy 獨立審查結果貼在 PR #1
- 下一個：M3-09（`ridehail_link`）
- 卡住：無

## 2026-11-18 M3-08 現在天氣
- 做了：`core/cwa-client.js`（授權碼只在請求網址、快取鍵不含）；`core/services/weather.js`（自動站＋局屬站取最近有資料者、`-99` 視為無資料、鄉鎮 3 小時降雨機率、`isRaining`）＋ `weather-mock.js`（clear／rain）；tool `weather_now`（pack `weather`）；`defineTool` 加 `modeOf`／`demoNote`，天氣的 live／demo 只看 `CWA_API_KEY`；`loadEnv` 讀 `CWA_API_KEY`、`DEMO_WEATHER`
- 測試：npm test 75 項全過（新增 6 項 weather；tools 15 個、packs transit＋weather）；`npm run build:demo` 正常
- 文件：MCP_TOOLS §1／§2／§7、DATA_SOURCES §3、ARCHITECTURE、TESTING、README、PLAN（M1 待驗證表）、CLAUDE
- 下一個：M3-09（`ridehail_link`）
- 卡住：真實天氣需 Austin 申請 CWA 授權碼（已列 Austin 待辦）；欄位待驗證

## 2026-11-17 M3-07 國道客運班次
- 做了：`core/services/intercity.js`（站牌 1.5 km 配對與方向、`ServiceDay`、站序備援、沒有下車時間時估算、跨日、路況延誤 `arriveWithDelay`、`delayRisk`）＋ `intercity-mock.js`；tool `intercity_bus`（卡片 `timetable`）；`util.nowTW／toMin／toHHMM`；`T.point` 共用（traffic 也改用）
- 測試：npm test 69 項全過（新增 6 項 intercity；tools／mcp 數量改為 14）；`npm run build:demo` 正常
- 文件：MCP_TOOLS §2／§7、CARDS `timetable`、DATA_SOURCES、ARCHITECTURE、TESTING、README、PRD、PLAN（M1 待驗證表）、CLAUDE
- 下一個：M3-08（`weather_now`；真實資料需 CWA 授權碼，先做 mock 與介面）
- 卡住：無；客運端點欄位待 M1 驗證，票價端點未確認

## 2026-11-17 M3-06 沿途國道路況
- 做了：`core/services/traffic.js`（路段形狀走廊＋方向判斷、依行進順序、`summarize`：壅塞累計 5 km 即 jam、延誤只計慢路段、沒資料回 null）＋ `traffic-mock.js`（smooth／jam）；tool `traffic_status`（地名或座標，`core/tools/traffic.js`）；`places.resolvePoint` 供 plan_trip 共用；`createServices({ demo })` 與 `DEMO_TRAFFIC` 接上
- 測試：npm test 63 項全過（新增 6 項 traffic；tools／mcp 數量改為 13）；`npm run build:demo` 正常
- 文件：MCP_TOOLS §2／§7、DATA_SOURCES、ARCHITECTURE、TESTING、README、PLAN（M1 待驗證表）、CLAUDE
- 另：程式推上 GitHub，`main`＝初始匯入，M3 在 `dev/m3`，PR #1
- 下一個：M3-07（`intercity_bus`）
- 卡住：無；國道路況端點與欄位待 M1 驗證

## 2026-11-17 M3-05 高鐵／台鐵票價
- 做了：`rail.thsrFare`、`rail.traFare`（`normFares`：票種、身分、車廂代碼轉中文，成人單程在前，未知代碼顯示「代碼 N」，無效價格略過；台鐵 v3 依車種展開）＋示範版（依站距估算）；tool `rail_fare`
- 測試：npm test 57 項全過（新增 3 項；tools／mcp 數量改為 12）；`npm run build:demo` 正常
- 文件：MCP_TOOLS §2／§5、DATA_SOURCES、README、PRD、TESTING、PLAN（M1 待驗證表）、CLAUDE
- 下一個：M3-06（`traffic_status`）
- 卡住：無；票價代碼對照與台鐵車種代碼待 M1 驗證

## 2026-11-17 M3-04 捷運車站與即時到站
- 做了：`core/services/metro.js`（四系統、同名多線合併、看板依分鐘排序、目的地備援 `TripHeadSign`）＋ `metro-mock.js`（真實站名、近似座標、模擬每 6 分一班）；tools `metro_stations`、`metro_live_board`（卡片 `metro`、附 `nav`），放在 `core/tools/metro.js`；`createServices` 改為 transit 與 metro 共用同一個 TDX client
- 測試：npm test 54 項全過（新增 6 項 metro；tools／mcp 數量改為 11）；`npm run build:demo` 正常
- 文件：MCP_TOOLS §2／§5、CARDS `metro`、DATA_SOURCES、ARCHITECTURE、TESTING、README、PLAN（M1 待驗證表）、CLAUDE
- 下一個：M3-05（`rail_fare`）
- 卡住：無；捷運看板欄位待 M1 驗證

## 2026-11-17 M3-03 內建地標與 find_place
- 做了：`core/data/landmarks.json` 201 筆（車站、機場、景點、夜市商圈、學校、醫院、機關，涵蓋本島與離島各縣市）；`core/services/places.js`（`normPlace` 不省略「站」、分數排序、縣市篩選）；tool `find_place`（附 `nav`）；`defineTool` 新增選填 `source`／`static`，MCP 依 tool 標示資料來源、內建資料不加示範提示
- 測試：npm test 48 項全過（新增 8 項 places；tools／mcp 數量改為 9）；`npm run build:demo` 正常
- 文件：MCP_TOOLS §1／§2／§7、DATA_SOURCES §5、ARCHITECTURE、TESTING、README、PLAN（Austin 待辦加座標校對）、CLAUDE
- 下一個：M3-04（捷運 `metro_stations`、`metro_live_board`）
- 卡住：無；地標座標是近似值待 Austin 校對（`verified: false`）；外部地理編碼待 M1

## 2026-11-17 M3-02 公車路線站點座標與路線形狀
- 做了：新增 `core/geo.js`（`parseWkt`、`pathFromWkt`、`thinPath`）；`bus_route_eta` 站點帶 `lat/lon`（`StopPosition`）與 `nav`，回傳去程 `shape`；形狀端點失敗或格式不明時省略 `shape`；mock 依縣市中心產生站點座標與形狀
- 測試：npm test 40 項全過（新增 9 項：geo 5、transit 3、nav 1）；`npm run build:demo` 正常
- 文件：MCP_TOOLS §2／§3／§6、DATA_SOURCES、ARCHITECTURE、TESTING、PLAN（含 M1 待驗證表）、CLAUDE
- 下一個：M3-03（`landmarks.json`＋`find_place`）
- 卡住：無；Bus Shape 的實際欄位與 WKT 格式待 M1 驗證

## 2026-11-17 M3-01 導航連結與出發時機
- 做了：新增 `core/nav.js`（`navLinks`、`walkMinutes`、`leaveAt`、`withNav`）；`bus_nearby_stations`、`youbike_nearby` 每筆附 `nav`（tool 層包裝，live／mock 一致），tool 描述註明 nav
- 測試：npm test 31 項全過（新增 `test/nav.test.js` 7 項）
- 文件：MCP_TOOLS §6、PLAN、ARCHITECTURE、TESTING、CLAUDE 目錄
- 下一個：M3-02（`bus_route_eta` 站點座標＋路線形狀 WKT）
- 卡住：無（原本資料夾未 `git init`；2026-11-17 Austin 同意後初始化，隨初始 commit 提交）

## 2026-11-17 文件整理 v0.4（規劃 session）
- 做了：全面整理規格以配合討論串、決策引擎、導航／訂票／叫車；新增 UX、CARDS、DATA_SOURCES、TESTING、LOOP、PROGRESS、ADR-0011、ADR 索引；PLAN 改為任務代號與狀態看板；文件網站同步更新。
- 測試：npm test 24 項全過
- 下一個：M3-01
- 卡住：M1（TDX 金鑰）、M3-12（導訂票權限）、M3-08 真實資料（CWA 授權碼）

## 2026-11-17 M3-00 決策引擎、M3-00b speak（規劃 session）
- 做了：`core/decide.js`（比例／絕對計分、狀態權重、arriveBy 硬限制、理由句）；8 個 tools 加 `speak`
- 測試：npm test 24 項全過（decide 7 項）

## 2026-11-17 M2 Tool registry＋遠端 MCP（規劃 session）
- 做了：`core/tools/` registry、`/mcp`、`/mcp/:pack`、REST tools、限流
- 測試：stdio／HTTP／REST 三路徑一致
- 卡住：Claude 實機連線待 Austin 以 cloudflared 驗證
