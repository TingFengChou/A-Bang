# 部署（雲端伺服器＋手機 App 正式版）

2026-11-30 為「先裝到日常手機試用」整理（PLAN M6-06、M11-05）。現在 App 連的是開發電腦（Android 走 USB 轉接、iPhone 走同一個 Wi-Fi），出門就連不到；要先把伺服器放到有 HTTPS 的雲端，再把 App 打包成連那個網址的正式版。

## 1. 伺服器需要什麼

| 項目 | 需求 | 說明 |
|---|---|---|
| 容器 | `Dockerfile`（兩階段、非 root、`/healthz` 健康檢查） | 單一 Node 程序：PWA、REST、`/mcp`、問阿幫 |
| 記憶體 | **至少 1 GiB** | V8-4 壓測：啟動約 820 MB（判斷層嵌入模型、165 九萬多筆、開放資料）→ 高峰 938 MB；只有一個人用時常在 100 MB 上下，但資料載入後會上去 |
| CPU | 1 vCPU | |
| 實例數 | **固定 1 台**（最少 1、最多 1） | TDX 每分鐘只有 5 次額度、站牌站序快取在記憶體與 `TDX_CACHE_DIR`：多台會各自用額度、各自冷啟動 |
| 可寫目錄 | `TDX_CACHE_DIR=/app/.cache/tdx`（映像已設） | 重啟後先讀檔，不必重新下載站牌站序。雲端沒有永久磁碟時重啟會從頭下載（第一批問題比較慢），能掛磁碟就掛 |
| HTTPS | 平台提供（`*.run.app`、`*.fly.dev`） | App 正式版只接受 https（`scripts/build-app.js`） |

### 環境變數

金鑰一律放平台的密鑰管理（Secret Manager 等），**不進映像、不進版控、不寫 log**。

| 變數 | 必填 | 值 |
|---|---|---|
| `TDX_CLIENT_ID`、`TDX_CLIENT_SECRET` | ✅ | 交通部 TDX（密鑰） |
| `CWA_API_KEY` | ✅ | 中央氣象署（密鑰；沒有時天氣、地震用示範資料，附近藥局改用戶政事務所推估所在區） |
| `MOENV_API_KEY` | 建議 | 環境部（密鑰；沒有時空品用示範資料） |
| `TRUST_PROXY` | ✅ | `1`（Cloud Run、Fly 都在一層代理後；限流才看得到真的來源 IP） |
| `NODE_ENV` | | `production`（映像已設） |
| `AGENT_PROVIDER`、`ANTHROPIC_API_KEY`、`LOCAL_LLM_*` | ✗ | **先不設**（2026-11-30 Austin：先不用模型）。不設時由內建規則回答、資料是真的，畫面寫「由內建規則回答（這個伺服器沒有接 AI 模型）」；Pixel 上的 Gemini Nano 照常在手機上判斷與改寫回答 |
| `AGENT_RPM`、`AGENT_RPD`、`AGENT_DAILY_BUDGET` | | 每 IP 每分鐘／每日問阿幫上限、全站每日模型呼叫上限（預設 10／100／5000） |
| `RATE_LIMIT_API`、`RATE_LIMIT_MCP` | | 每 IP 每分鐘（預設 120／60） |
| `APP_ORIGINS` | | 預設 `capacitor://localhost,https://localhost`（iOS、Android App）就對，不用改 |
| `DEMO_MODE`、`DEMO_CLOCK` | ✗ | 不要設（會強制示範資料） |

### 上線前本機實測（2026-11-30）

用正式環境設定在本機跑同一支程式（`NODE_ENV=production TRUST_PROXY=1`，模型變數設成空的，只留 TDX、氣象署、環境部金鑰）：`/api/v1/status` 的 agent 模式是 `nomodel`、交通與生活資料都是 `live`；「台北車站到台北101怎麼去」「附近藥局」用真實資料回答正確。容器映像本身 2026-11-19 已在本機 `docker compose up --build` 驗證過（M6-06 地端部署）。

注意：伺服器啟動時會讀專案根目錄的 `.env`，但**不會蓋掉已經設定的環境變數**；在雲端沒有 `.env`，照平台設定。

## 1.5 在另一台電腦部署

部署（第 2 節）只需要指令列工具，任何一台電腦都可以；手機 App 的打包（第 3 節）建議回到原本的開發 Mac 做，因為 Android Studio、Xcode、簽章、裝置配對都已經在那台設好。

| 步驟 | 在哪台 | 需要什麼 |
|---|---|---|
| 1. 開 Google Cloud 專案、開啟付款 | 任何瀏覽器 | Google 帳號（**Austin**） |
| 2. 部署伺服器（第 2 節） | 另一台電腦 | `git`、[gcloud CLI](https://cloud.google.com/sdk/docs/install)（`gcloud auth login`）、`git clone` 這個 repo。**不需要** Node、Docker：`gcloud run deploy --source .` 在 Cloud Build 上建映像 |
| 3. 放金鑰到 Secret Manager | 另一台電腦 | TDX、氣象署、環境部金鑰的值：從開發 Mac 的 `.env` 用密碼管理器帶過去。**不要**用 email、聊天、git 傳，也不要把 `.env` 檔複製進新 clone 的 repo（雲端不需要 `.env`） |
| 4. 確認 `https://<網址>/healthz` | 任何電腦 | 應回 `"mode":"live","agent":"nomodel"` |
| 5. 打包並安裝 App（第 3 節） | 原本的開發 Mac | 只要帶回第 4 步的網址 |

另一台電腦如果也要打包 App：Node.js ≥ 20、`npm ci`；Android 要 Android Studio（附 JDK 21 與 SDK，跑 gradlew 前設 `JAVA_HOME`、`ANDROID_HOME`；2026-12-07 起是 AGP 9.1、Gradle 9.3、compileSdk 37，Android Studio 要支援 AGP 9.1 的版本，SDK Platform 37 第一次建置時會自動下載）；iPhone 只能在 Mac 上用 Xcode 建置。正式版簽章金鑰檔在哪台產生，就要從那台備份（之後每次更新都要用同一個金鑰檔）。

## 2. Google Cloud Run（建議）

台灣機房（`asia-east1`）、固定的 `https://<服務>-<專案編號>.asia-east1.run.app` 網址。需要 Google Cloud 帳號、開啟付款（**Austin**）。預估每月約 US$10～20（1 台常駐、1 vCPU、1 GiB）。

```bash
gcloud config set project <專案 ID>
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
# 金鑰放 Secret Manager（值從 .env 複製，不要貼進指令歷史：用 --data-file=- 從剪貼簿或檔案讀）
printf '%s' "<值>" | gcloud secrets create tdx-client-id --data-file=-
printf '%s' "<值>" | gcloud secrets create tdx-client-secret --data-file=-
printf '%s' "<值>" | gcloud secrets create cwa-api-key --data-file=-
printf '%s' "<值>" | gcloud secrets create moenv-api-key --data-file=-
# 部署（在 repo 根目錄；用 Dockerfile 建映像）
gcloud run deploy abang --source . --region asia-east1 \
  --memory 1Gi --cpu 1 --min-instances 1 --max-instances 1 --no-cpu-throttling \
  --allow-unauthenticated --port 8787 \
  --set-env-vars TRUST_PROXY=1 \
  --set-secrets TDX_CLIENT_ID=tdx-client-id:latest,TDX_CLIENT_SECRET=tdx-client-secret:latest,CWA_API_KEY=cwa-api-key:latest,MOENV_API_KEY=moenv-api-key:latest
```

- `--min-instances 1 --max-instances 1`：常駐一台（不冷啟動、快取不掉、TDX 額度只有一份）。`--no-cpu-throttling`：背景預熱站牌與到站提醒查詢需要 CPU。
- Cloud Run 的檔案系統可寫但在記憶體裡、重新部署會清掉：`TDX_CACHE_DIR` 重新部署後會從頭下載站牌站序（第一批問題慢一點）。之後要保留可改掛 Cloud Storage 磁碟區。
- 部署完 `curl https://<網址>/healthz` 應回 `{"ok":true,...,"mode":"live","agent":"nomodel"}`。

### 替代：Fly.io

東京機房、可掛永久磁碟（`TDX_CACHE_DIR` 重啟不掉），1 GiB 機器約 US$6／月。需要另開 Fly 帳號。`fly launch --no-deploy` → `fly volumes create abang_cache --size 1` → `fly.toml` 掛到 `/app/.cache` → `fly secrets set TDX_CLIENT_ID=… …` → `fly deploy`。

## 3. 手機 App 正式版

網址拿到後（以下 `<網址>` 例 `https://abang-xxxx.asia-east1.run.app`，只填網域）：

### Android（直接裝 APK，不需要商店）

```bash
APP_RELEASE=1 ABANG_API_BASE=<網址> npm run app:sync
cd android && ./gradlew assembleRelease   # 簽章設定見下方；產出 app/build/outputs/apk/release/app-release.apk
adb install -r app/build/outputs/apk/release/app-release.apk
```

正式版簽章：金鑰檔（keystore）**放在 repo 外面**、密碼不進版控。`android/app/build.gradle` 從環境變數讀：`ABANG_KEYSTORE`（金鑰檔路徑）、`ABANG_KEYSTORE_PASSWORD`、`ABANG_KEY_ALIAS`、`ABANG_KEY_PASSWORD`；沒設時正式版不簽（`assembleRelease` 產出 unsigned，不能裝），可以改用 `assembleDebug`（debug 簽章，同樣連雲端網址）。產生金鑰檔：

```bash
keytool -genkeypair -v -keystore ~/abang-release.jks -alias abang -keyalg RSA -keysize 2048 -validity 10000
```

金鑰檔遺失就不能更新已裝的 App（要先移除再裝），請備份到安全的地方。

**從開發版換成正式版**：簽章不同，Android 不讓直接蓋過去，要先移除開發版（`adb uninstall tw.abang.app`）再裝；手機上存的常用地點、提醒、發票會一起清掉，裝好後重設。版本號：`versionName 1.0.0`、`versionCode 100`（之後每次更新加 1）。

### iPhone

- **免費 Apple ID**：`IOS_DEV_TEAM=<Team ID> ABANG_API_BASE=<網址> npm run ios:dev`，裝到接上的 iPhone；網址是 https 時腳本會建 Release、打包成正式版（`APP_RELEASE=1`）、不加本機網路設定。**每 7 天要重裝一次**（免費帳號的描述檔期限）；同一支 iPhone 蓋過去裝，資料會保留。
- **付費開發者帳號**（每年 US$99，**Austin**）：TestFlight，不必每 7 天重裝，也能給別人裝（M11-05）。

### 裝之前建議先決定

- **F9**（已處理 2026-12-07）：Android 關掉備份（`allowBackup="false"`＋`data_extraction_rules.xml` 排除雲端備份與裝置轉移），WebView 的 localStorage（常用地點座標、發票號碼）不會上傳到 Google；換手機要重設常用地點。

## 4. 上線後

- 首頁改版實機驗收（H6）、深色模式在實機上看一遍。
- 有問題時看伺服器 log（結構化 JSON，不含座標與對話內容）。
- TDX 額度用完時會自動改用示範資料並在畫面照實說。
