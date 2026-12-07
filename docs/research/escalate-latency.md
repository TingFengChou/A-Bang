# 升級到伺服器大模型的延遲與 tokens（ADR-0025 HY-10，2026-12-07）

`scripts/eval-escalate.js`：50 題「手機聽不懂、像在範圍內」的樣本（錯字、台語、口語、英文、長句、有地名但規則聽不懂；開發者寫的，不是使用者原句），照升級那一輪的設定跑：手機判斷 `unknown`、伺服器判斷層（嵌入分類器 A＋規則）算分流訊號，符合才跑 `runModel`（候選 L1 工具白名單、3 輪、只送對話文字、判斷層不再多呼叫模型）。原始資料：`docs/research/escalate-local.json`。

## 地端模型（qwen3:8b，Ollama，這台開發 Mac，`reasoning_effort: none`）

| 項目 | 數字 |
|---|---|
| 樣本 | 50 題；提議 43 題、不提議 7 題（`understood` 5、`not-in-scope` 2）；其中 3 題由程式直接回答（沒有呼叫模型） |
| 有呼叫模型的 40 題：耗時 p50 | **20.5 秒** |
| p95 | **62 秒** |
| 超過 20 秒（`AGENT_ESCALATE_MS`，會中止改規則版） | **21／40（53%）** |
| 只呼叫一次模型（23 題）的中位數 | 16.5 秒 |
| 平均模型呼叫 | 1.6 次（1 次 23 題、2 次 11 題、3～4 次 6 題） |
| 平均 input／output tokens（每題） | 8,469／111 |
| 每次模型呼叫的 input tokens | 約 5,400（system prompt＋候選工具定義佔大部分；工具結果回填讓第二次以後更長） |

**結論（地端）**：ADR-0025 的目標 p50 ≤ 6 秒在這台機器上的地端模型達不到；超過一半會被 20 秒上限截掉、改回規則版。地端模型只適合開發與功能驗證，同意文案的「可能要十幾秒」是照實寫。要讓地端可用，可以（擇一，需另開任務）：升級那一輪精簡 system prompt（只放候選工具包的規則說明）、工具描述只留一行、或把地端的 `AGENT_ESCALATE_MS` 調到 60 秒。

## Claude（待金鑰）

`.env` 沒有 `ANTHROPIC_API_KEY`，Claude 的延遲與實際 tokens **待補**。有金鑰後執行：

```bash
EVAL_PRICE_IN=<每百萬 input tokens 美元> EVAL_PRICE_OUT=<每百萬 output tokens 美元> node --env-file=.env scripts/eval-escalate.js
```

會寫 `docs/research/escalate-claude.json`，摘要多一欄 `usdPer1000`（每千次升級的成本，依當時 Anthropic 官方價格填入）。tokenizer 不同，地端的 tokens 只能當量級參考：每題約 8～9 千 input、約 100 output；system 與 tools 有 `cache_control`，同一段對話的後續呼叫會命中快取。

## 限流與預算（HY-10）

- `AGENT_ESCALATE_RPD`（預設 20）：每 IP 每日，**第一次真的呼叫模型才算**（只提議、程式直接回答都不算）；與全站 `AGENT_DAILY_BUDGET` 共用，任一用完就不提議、同意了也照實說用完。
- `usage()`：`escalations`、`siteEscalations`、`escalateRpd`。
- log：`mode: 'escalate:local'|'escalate:claude'`、`escalate`（理由碼）、`escalateMs`、`tokens`、`modelCalls`；不記句子、IP。
