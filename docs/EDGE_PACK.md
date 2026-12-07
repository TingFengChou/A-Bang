# edge pack：手機判斷用的資料檔

ADR-0025 第 3 點「離線迭代」的規格（HY-06 發布與回滾、HY-07 依模型版本選指示）。手機上的模型（Gemini Nano、Apple Intelligence）用一份**判斷指示**判斷使用者想做什麼；以前指示打包在 App 裡，改一個字要重新上架。現在指示做成**有版本、有簽章、可回滾的資料檔**，App 下載驗證後使用，不必重新安裝。

**下載的是資料，不是程式碼**（App Store 審查指南 2.5.2、Google Play 裝置與網路濫用政策）：文字指示、列舉清單、分類器數字。資料檔只能讓既有意圖判斷得更好，不能開新功能——意圖清單只收這個 App 版本認得的（`minApp`、`checkPack`）。

| 檔案 | 做什麼 |
|---|---|
| `core/edge-pack.js` | 純函式（伺服器與手機共用，前端 `/core/edge-pack.js`）：驗章（WebCrypto）、格式檢查、版本比較、分桶、選版、防降級、本機自動退回、依模型版本選指示 |
| `public/js/edge-pack.js` | 手機：下載、存檔（localStorage）、三份保留、這次開 App 用哪一版 |
| `public/js/edge-pack-keys.js` | 打包在 App 裡的公鑰 |
| `public/js/edge-judge.js` | `BUILTIN_EDGE_PACK`（App 內建版）、`judgeSelection()`（現在用哪一份指示） |
| `core/services/edge-pack.js` | 伺服器：讀發布目錄、快取；不簽章、沒有私鑰 |
| `scripts/edge-pack-publish.js` | 發布者的 Mac：從 Keychain 讀私鑰簽章 |
| `core/data/edge-pack-published/` | 簽好的檔案（公開資料，跟著部署） |

## 1. 格式

### 1.1 資料檔（pack，`schema: 1`）

```jsonc
{
  "schema": 1,
  "version": "2026.12.20-1",        // YYYY.MM.DD-N，可以直接比大小（cmpVersion）
  "minApp": "1.0.0",                // 這個 App 版本以上才用
  "engines": [                      // 依序比對：同引擎第一個 when 成立的（HY-07）；沒有 when＝預設
    { "engine": "gemini-nano", "id": "nano-v4", "instructions": "…", "when": { "modelName": "nano-v4*" } },
    { "engine": "gemini-nano", "id": "nano",    "instructions": "…" },
    { "engine": "apple",       "id": "ios27",   "instructions": "…", "when": { "os": ">=27" } },
    { "engine": "apple",       "id": "apple",   "instructions": "…" }
  ],
  "intents": ["trip", "…", "unknown"], // 選用：必須是 App 認得的（EDGE_INTENTS）而且有 unknown；iOS 動態 schema 用（HY-04）
  "states": ["rush", "…"],             // 選用：必須是 App 認得的
  "classifier": { },                   // 選用：手機上的小模型（E3）參數，HY-03 之後接上
  "eval": { },                         // 選用：實機評測摘要（不影響判斷）
  "source": { }                        // 選用：產生器資訊
}
```

- `engines[].instructions`：20～6,000 字（手機模型上下文約 4,000 token，ADR-0025 P1）。
- `engines[].when` 只有三種條件（外掛 `status()` 回報得到的欄位）：

  | 條件 | 比的欄位 | 寫法 |
  |---|---|---|
  | `modelName` | Android 基礎模型名稱（`getBaseModelName()`，例 `nano-v4-fast`） | 萬用字元 `*`，不分大小寫：`nano-v4*` |
  | `aicore` | Android AICore 版本（`aicoreVersion`） | 版本範圍：`>=1.2`、`>=1 <2`、`1.2.3`（只看前面的數字） |
  | `os` | 系統版本（`osVersion`，iOS 26.1、Android 16） | 版本範圍：`>=26 <27` |

  手機沒回報的欄位（iOS 沒有 `modelName`）只有條件寫 `*` 才成立；所以每個引擎最後要放一項沒有 `when` 的預設。同引擎都不成立時用 App 內建版的指示。
- **App 內建版**（`BUILTIN_EDGE_PACK`，版本 `2026.12.07-0`）：由 HY-03 產生器（`npm run build:edge-pack`，意圖 registry `core/intents/`）產生，寫在 `public/js/edge-pack-builtin.js`，同一份內容也寫到 `core/data/edge-pack.json`（`source` 記產生器、字數、預算、內容雜湊）；`publish` 預設就讀那個檔（產生器輸出的 `schema`、`version`、`minApp` 會被發布腳本覆寫，其餘欄位照上表檢查）。

### 1.2 發布清單（manifest，`schema: 1`）

```jsonc
{
  "schema": 1,
  "issuedAt": "2026-12-20T03:00:00Z",   // 每份一定比上一份新（手機擋重放）
  "expiresAt": "2027-01-19T03:00:00Z",  // 過期的清單手機不收（預設 30 天，最多 90 天）
  "current": { "version": "2026.12.20-1", "rollout": 10, "rollback": true }, // rollback 只在退回舊版時出現
  "versions": { "2026.12.20-1": { "sha256": "…64 位十六進位…", "minApp": "1.0.0", "bytes": 3120 } },
  "revoked": ["2026.12.18-1"]
}
```

### 1.3 簽章信封（資料檔與清單都是）

```json
{ "alg": "ES256", "keyId": "abang-2026-12", "payload": "<JSON 字串>", "sig": "<base64>" }
```

- ECDSA P-256＋SHA-256。Node 內建 `crypto.sign`（`dsaEncoding: 'ieee-p1363'`）簽，手機用 WebCrypto `crypto.subtle.verify` 驗（簽章是 64 bytes 的 r‖s）。不加依賴。
- 簽的是 `payload` **字串本身**（不必重新排序 JSON）；清單的 `sha256` 是資料檔 `payload` 的 UTF-8 雜湊。
- 伺服器回應包在 REST 的 `{ mode, data }` 裡：`data` 就是信封（還沒發布過是 `null`）。

## 2. 手機上的流程

1. **開 App**（只在手機 App；網頁版沒有手機上的模型）：載入存著的版本並**重新驗章**（被改過、金鑰換了就丟掉），馬上生效。
2. **背景檢查**：開 App 3 秒後，最多一天一次 `GET /api/v1/edge-pack/manifest`。
   - 清單驗章、格式、沒過期、`issuedAt` 不比上次收到的舊（防重放）→ 收下（撤銷清單立刻生效）。
   - 決定要不要換（`planUpdate`）：撤銷 → 不換；本機退回過的版本 → 不換；桶號 ≥ `rollout` → 不換；比目前版舊而沒標 `rollback` → 不換（防降級）；目標是內建版或上一版 → 直接換、不下載；`minApp` 不符 → 不下載。
   - 下載 `GET /api/v1/edge-pack/pack?version=…` → 雜湊、簽章、格式、`minApp` 都對才存成「目前版」，原本的目前版變「上一版」。
   - 離線、下載中斷、任何一項不對 → 照用現在這一版；下載失敗的下次開 App 再試（不等一天）。
3. **保留三份**：目前版、上一版、App 內建版。選版順序（`pickActive`）：目前版 → 上一版 → 內建版，跳過被撤銷的、本機退回的、`minApp` 不符的、比內建版舊的（App 更新後內建版較新）。**內建版也被撤銷 → 停用手機判斷**（不呼叫手機模型與小模型），改走伺服器判斷，等於現在不支援手機的路徑。
4. **分批**：第一次開 App 在手機上產生 16 bytes 亂數種子（`abang.edgePack.seed`，**不送伺服器**）；每一版的桶號是 `SHA-256(種子:版本)` 前 4 bytes % 100，`rollout` 大於桶號才用新版——每一版先拿到的是不同的一群人。
5. **本機自動退回**：新版前 20 次判斷裡，解析失敗或逾時 ≥ 4 次，而且失敗率高於上一版同期的 3 倍（上一版是 0 時只看 4 次）→ 退回上一版，記在本機（`localBad`，之後清單還指著它也不再裝），`rollbacks` 計數之後由 HY-14 的計數型指標回報（不含內容）。外掛回錯誤（不支援、背景被擋）不算。
6. **選指示**（HY-07；「阿幫的腦袋」→ 手機上的模型 →「判斷指示（edge pack）」顯示現在用的版本、內建或下載的、哪一項，本機退回過幾次；被撤銷到停用時照實說）：`judgeSelection()` 用現在這一版裡、同引擎（iOS `apple`、Android `gemini-nano`）第一個 `when` 成立的；模型資訊來自外掛 `status()`（首頁、設定頁、「阿幫的腦袋」都會查），還沒查到時只有沒有 `when` 的項目成立。prewarm 與 judge 用同一份。
7. **iOS 的結構化輸出清單**（HY-04）：`judgeLists()` 把現在這一版的 `intents`、`states`（沒寫或空的就用內建的）與出題種類、狀況（`core/edge-ask.js`，狀況前面多一個 `none`）隨 `judge`／`prewarm` 傳給外掛；外掛用 `DynamicGenerationSchema` 在執行時組 schema（欄位、說明、順序與編譯時的 `EdgeJudgement` 相同，列舉用 `init(name:description:anyOf: [String])`——iOS 26.0 SDK 就有，不必每個字串包一層），組好放快取、`prewarm` 先組。外掛自己再檢查一次清單（1～64 個、代碼格式、不重複、意圖要有 `unknown`、狀況要有 `none`），不合格或組不起來就用編譯時的 `EdgeJudgement`（與內建版相同），`judge` 回傳的 `schema` 欄位照實說（`dynamic`／`static`＋原因、耗時）。模型的輸出只收清單裡的值。**改清單不必重建 App**；清單仍只能是這個 App 認得的意圖（`checkPack`），所以這是讓資料檔能縮小或重排清單、並為之後的新意圖鋪路，不是讓資料檔開新功能。Android 不受影響（Gemini Nano 照指示回 JSON，JS 只收認得的值）。
   - iOS 模擬器（iPhone 18 Pro、iOS 27.0，2026-12-07）：兩次建置各量一次：第一次組（App 開啟後 prewarm）2.35／4.57 ms；之後重新組 20 次中位數 0.03／0.04 ms（最慢 0.78 ms）；從快取拿 0.01～0.02 ms。加一個測試用意圖 `hy04_probe`（33 個）0.04～0.05 ms，模型照指示回 `hy04_probe`；清單縮成 `weather`、`unknown` 時「台北車站到松山機場怎麼去」回 `unknown`（輸出被清單限制住）。`npm run smoke:ios` 會檢查這幾項。判斷延遲與靜態 schema 的比較 ⛔ 留到 iPhone 實機。

手機上存的東西（`abang.edgePack`）：資料檔與清單的簽章原文、最後收到的 `issuedAt`、每一版前 20 次判斷的成功失敗次數（最近 10 版）、本機退回的版本、退回次數、上次檢查時間。不含使用者的句子。

## 3. 伺服器

| 端點 | 回應 | 快取 |
|---|---|---|
| `GET /api/v1/edge-pack/manifest` | `{ mode, data: 信封 \| null }` | `public, max-age=300`；伺服器讀檔快取 60 秒 |
| `GET /api/v1/edge-pack/pack?version=YYYY.MM.DD-N` | `{ mode, data: 信封 }`；版本格式不對 400、沒有 404 | `public, max-age=86400`（內容不變） |

- 路由在 `server/rest.js` 路由表（OpenAPI 自動產生，標籤 App）；一般 API 限流（每 IP 每分鐘 `RATE_LIMIT_API`）；CORS 只給本站與 App（`APP_ORIGINS`）。
- 伺服器**不驗章也不簽章**（手機自己驗）；只擋版本號格式（不能拿來讀別的檔）與太大的檔、只回信封的四個欄位。
- 發布目錄：`EDGE_PACK_DIR`，預設 `core/data/edge-pack-published/`（跟著 Docker 映像）。換清單後 60 秒內生效（加上 HTTP 快取最多 5 分鐘）。

## 4. 金鑰（Austin 決定：私鑰放發布者機器的 macOS Keychain）

- **私鑰**：只在發布者 Mac 的 Keychain（服務 `abang-edge-pack`、帳號＝key id）。不進 repo、不進伺服器、不印出、不寫成檔案。腳本每次簽章時用 `security find-generic-password -w` 讀進記憶體。
- **公鑰**：`public/js/edge-pack-keys.js` 的 `EDGE_PACK_KEYS`，打包在 App 裡（`npm run app:sync`）。清單是空的時候 App 不接受任何下載的資料檔（一律內建版）——**現在就是這樣**，正式金鑰建立前什麼都不會變。
- 測試用的金鑰只在測試裡產生（`test/edge-pack.test.js`、`scripts/e2e.js`，在記憶體裡、不存檔）。

### 4.1 建立金鑰（發布者自己做一次）

```bash
node scripts/edge-pack-publish.js keygen --key-id abang-2026-12
```

在記憶體裡產生 P-256 私鑰，用 `security add-generic-password` 存進登入鑰匙圈（`-T ""`：任何程式、包括 `security` 指令每次讀都會跳出鑰匙圈的確認框，所以每次簽章要按一次「允許」；不要選「永遠允許」），印出要貼進 `public/js/edge-pack-keys.js` 的那一行（公鑰）。同名的項目已經存在就不覆蓋。

- 注意：`security add-generic-password -w <值>` 存的那一瞬間，值會出現在這台 Mac 的程序清單（其他本機使用者看得到）；單人使用的 Mac 可接受。要避免的話可以改成手動：用 `openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -outform DER | base64` 產生，再用「鑰匙圈存取」App 新增密碼項目（名稱與帳號同上、密碼貼那一行），最後清掉剪貼簿；公鑰用 `node scripts/edge-pack-publish.js pubkey --key-id …` 印出。
- 備份：私鑰遺失就不能再發新版（只能換金鑰、發新版 App）。建議用鑰匙圈的匯出或 iCloud 鑰匙圈另存一份，不要放在雲端硬碟的純文字檔。
- 換金鑰：新 key id 跑一次 `keygen`，新舊兩把公鑰並列一個 App 版本，舊版 App 大多更新後再拿掉舊的；之後用新 key id 簽。

### 4.2 發布、分批、回滾、撤銷

```bash
# 發布新版（預設讀 HY-03 產生器的 core/data/edge-pack.json；產生器還沒合併時可用 --builtin 把內建版重新包一版測流程）
node scripts/edge-pack-publish.js publish --key-id abang-2026-12 --version 2026.12.20-1 --rollout 10
# 擴大分批
node scripts/edge-pack-publish.js manifest --key-id abang-2026-12 --rollout 50
# 回滾：指回上一版（或內建版 2026.12.07-0），可同時撤銷壞掉的那版
node scripts/edge-pack-publish.js manifest --key-id abang-2026-12 --rollback-to 2026.12.07-0 --revoke 2026.12.20-1
# 只延長清單期限（至少每 30 天一次，否則手機不收新清單、照用手上的版本）
node scripts/edge-pack-publish.js manifest --key-id abang-2026-12
# 用 App 裡的公鑰檢查已發布的檔案
node scripts/edge-pack-publish.js verify
```

腳本先寫資料檔、再寫清單（都是先寫暫存檔再改名），在別人改過的清單上不簽（驗章不過就停）。之後照一般流程 commit `core/data/edge-pack-published/`、開 PR、部署。發布前照 ADR-0025 第 3 點跑回歸與實機評測（`docs/research/edge-eval-checklist.md`；`scripts/eval-edge.js` 的報告會記下引擎、`modelName`、AICore、系統版本與用的 edge pack 項目）。

## 5. 送審說明（草稿，⛔ 文字由 Austin 確認）

> App Review notes／Play 審查備註：阿幫會從自己的伺服器下載「判斷用的文字指示與分類器參數」（JSON 資料檔，ECDSA 簽章，App 驗證後才使用），用來改善手機上系統內建模型（Apple Foundation Models／Gemini Nano）對既有功能的意圖判斷。資料檔不含任何可執行程式碼，不會新增或改變 App 的功能、畫面或權限；意圖清單只能是這個 App 版本已有的項目。

## 6. App Functions

Siri、捷徑與 Android AppFunctions 交給 App 的一句話（`askAbang`）走跟一般提問同一條判斷路徑，所以用的也是現在這一版 edge pack 的指示；edge pack 不新增系統動作（新動作要新版 App）。
