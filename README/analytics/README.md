# ARK ALL 數據分析與展示指南

本目錄整理 ARK ALL 的 Firebase Analytics / GA4 資料存取方式、專案級 MCP 設定、底層 API 參考與埋點事件詞典，供後續開發**數據看板、年度／學期回顧或內部營運分析**使用。

- **Firebase / GCP Project ID**：見根目錄 `.env` 的 `GCP_PROJECT_ID`（本機設定，已加入 `.gitignore`，無 `EXPO_PUBLIC_` 前綴不會打包進前端）
- **GA4 Property ID**：見根目錄 `.env` 的 `GA4_PROPERTY_ID`（時區：`Asia/Macau`）
- **BigQuery Export Dataset**：見根目錄 `.env` 的 `BIGQUERY_DATASET`（格式：`<GCP_PROJECT_ID>.analytics_<GA4_PROPERTY_ID>`）
- **前端埋點封裝**：`src/utils/firebaseAnalytics.js`、`src/utils/navigationAnalytics.js`
- **埋點開發規範**：[`.agents/rules/domain-conventions.md`](../../.agents/rules/domain-conventions.md)

## 目錄索引

| 檔案 | 內容 |
| --- | --- |
| [apis.md](./apis.md) | Google Analytics Data API v1、Admin API、BigQuery API 的端點、SDK、查詢範例與配額／費用限制 |
| [events.md](./events.md) | ARK ALL 目前實際上報的 Firebase Analytics 事件清單與展示指標建議 |

---

## 一、專案級 MCP 伺服器（Agent 直接查數）

本專案已在本機三個 Agent 的專案設定檔（均已列於 `.gitignore`，不入版控）註冊以下三個官方 MCP 伺服器：

- Cursor：`.cursor/mcp.json`
- Antigravity：`.agents/mcp_config.json`
- Codex：`.codex/config.toml`

| 伺服器名稱 | 來源套件 | 啟動命令 | 權限／安全設定 | 用途 |
| --- | --- | --- | --- | --- |
| `google-analytics` | `googleanalytics/google-analytics-mcp`（PyPI：`analytics-mcp`） | `/opt/homebrew/bin/uvx analytics-mcp` | 預設唯讀（未加 `--allow-write`）；`GOOGLE_CLOUD_PROJECT=<GCP_PROJECT_ID>` | 查詢 GA4 歷史聚合報表、漏斗、即時 30 分鐘活動與自訂維度 |
| `bigquery` | `googleapis/genai-toolbox`（npm：`@toolbox-sdk/server`） | `/opt/homebrew/bin/npx -y @toolbox-sdk/server --prebuilt bigquery --stdio` | `BIGQUERY_PROJECT=<GCP_PROJECT_ID>`、`BIGQUERY_READONLY=true`、`BIGQUERY_MAXIMUM_BYTES_BILLED=1073741824`（單次上限 1 GB） | 查詢 GA4 匯出至 BigQuery 的原始事件表（`events_*`） |
| `firebase` | `firebase/firebase-tools`（npm：`firebase-tools@latest`） | `/opt/homebrew/bin/npx -y firebase-tools@latest mcp --dir <repo-root>` | 沿用本機 Firebase CLI 登入態 | 專案設定、Crashlytics、FCM、Auth 等 Firebase 開發維運 |

### 本機登入與 API 啟用（一次性前置）

1. **安裝 Google Cloud CLI（如尚未安裝）**：
   ```bash
   brew install --cask gcloud-cli
   ```
2. **啟用 GCP API**（於 `<GCP_PROJECT_ID>` 專案）：
   - `analyticsdata.googleapis.com`（Google Analytics Data API）
   - `analyticsadmin.googleapis.com`（Google Analytics Admin API）
   - `bigquery.googleapis.com`（BigQuery API，如有啟用匯出）
3. **本機完成 Google ADC 授權**（同時供給 `google-analytics` 與 `bigquery` MCP 使用）：
   - ⚠️ Google 已封鎖 `gcloud` 預設 OAuth Client ID 請求 `analytics.readonly` 權限，直接跑 `gcloud auth application-default login --scopes=...` 會出現「已阻止此應用」。請改用下列任一方式：
   - **方式 A（推薦，沿用個人 GA4 權限）**：在 GCP Console（`<GCP_PROJECT_ID>`）設定 OAuth Consent Screen（將自己加入 Test users），建立 **Desktop app** 類型的 OAuth Client ID 並下載至本機（如 `~/.config/gcloud/oauth-client.json`，切勿入版控），然後執行：
     ```bash
     gcloud auth application-default login \
       --scopes="https://www.googleapis.com/auth/analytics.readonly,https://www.googleapis.com/auth/cloud-platform" \
       --client-id-file="$HOME/.config/gcloud/oauth-client.json"
     gcloud auth application-default set-quota-project <GCP_PROJECT_ID>
     ```
   - **方式 B（免 OAuth Consent Screen，且利於未來後端複用）**：建立唯讀 Service Account（例如 `analytics-reader@<GCP_PROJECT_ID>.iam.gserviceaccount.com`），在 GA4 Property 加入為 **Viewer**，並授予個人帳號 `Service Account Token Creator` 角色後執行：
     ```bash
     gcloud auth application-default login \
       --impersonate-service-account="analytics-reader@<GCP_PROJECT_ID>.iam.gserviceaccount.com"
     ```
   - 權限要求：操作帳號／SA 需在對應 GA4 Property 至少具備 **Viewer（檢視者）** 角色；查 BigQuery 時需具備 `BigQuery Data Viewer` + `BigQuery Job User`。
4. **本機完成 Firebase CLI 登入**（供給 `firebase` MCP 使用）：
   ```bash
   npx -y firebase-tools@latest login
   ```

---

## 二、未來做「數據展示」的架構建議

如果之後要在官網、App 內或內部後台展示數據（例如「熱門功能排行」「選課高峰活躍度」「年度回顧」）：

1. **禁止前端直連 GA4 / BigQuery**：憑證與配額必須留在 `UM-All-Backend`（Django）。
2. **定時拉取 + 快取（最穩妥）**：
   - 由後端排程（systemd timer / cron）定時呼叫 GA4 Data API 或 BigQuery API，將結果彙總成小體積 JSON 寫入資料庫／快取（例如每小時或每日更新一次）。
   - 前端與官網只讀後端彙總 API，完全避開 GA4 Data API 的並發與每日 Token 配額上限，也不會因訪客刷新產生 BigQuery 查詢費用。
3. **何時選 Data API vs BigQuery**：
   - **即時概況、近 7/30 天 PV/UV、各頁排行**：優先用 **GA4 Data API**（免費、延遲低）。
   - **跨版本留存、未註冊自訂維度的事件參數明細、使用者路徑漏斗、超過 14 個月的長期歷史趨勢**：優先用 **GA4 → BigQuery Daily Export**。
