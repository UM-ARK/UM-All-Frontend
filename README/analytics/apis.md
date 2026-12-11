# GA4 / BigQuery 底層 API 參考

整理三組可用於腳本化查詢、後端定時統計與數據展示頁的官方 API。

---

## 1. Google Analytics Data API v1

- **服務名稱**：`analyticsdata.googleapis.com`
- **適用場景**：拉取 GA4 聚合報表（PV、活躍用戶、事件次數、頁面排行）、即時 30 分鐘數據、漏斗與維度／指標中繼資料。
- **官方 SDK**：
  - Python：`pip install google-analytics-data`
  - Node.js：`pnpm add @google-analytics/data`
- **常用端點**：
  - `runReport`：歷史聚合報表（指定 `dateRanges`、`dimensions`、`metrics`、`dimensionFilter`、`orderBys`）
  - `batchRunReports`：單次請求批量拉取多張報表（適合後端定時產出看板資料）
  - `runRealtimeReport`：最近 30 分鐘即時數據
  - `runFunnelReport`：多步驟漏斗分析（v1alpha）
  - `getMetadata`：列出指定 Property 可用的標準與自訂維度／指標
- **常用 GA4 維度與指標名稱**（勿與舊版 UA 混淆）：
  - 維度：`date`、`unifiedScreenName`、`eventName`、`platform`、`appVersion`、`operatingSystem`、`customEvent:<參數名>`
  - 指標：`activeUsers`、`newUsers`、`sessions`、`screenPageViews`、`eventCount`、`userEngagementDuration`

### Python 最小查詢範例

```python
from google.analytics.data_v1beta import BetaAnalyticsDataClient
from google.analytics.data_v1beta.types import (
    DateRange,
    Dimension,
    Metric,
    RunReportRequest,
)

# 預設自動讀取本機 ADC 或 GOOGLE_APPLICATION_CREDENTIALS 指定的 Service Account
client = BetaAnalyticsDataClient()

request = RunReportRequest(
    property="properties/<GA4_PROPERTY_ID>",
    date_ranges=[DateRange(start_date="30daysAgo", end_date="today")],
    dimensions=[Dimension(name="unifiedScreenName"), Dimension(name="platform")],
    metrics=[Metric(name="screenPageViews"), Metric(name="activeUsers")],
    limit=50,
)
response = client.run_report(request)

for row in response.rows:
    print(
        row.dimension_values[0].value,
        row.dimension_values[1].value,
        row.metric_values[0].value,
        row.metric_values[1].value,
    )
```

### 限制與注意事項

- **完全免費，但受配額限制**：標準 Property 有每小時／每日 Token 上限與並發數上限，因此數據展示頁**不可由訪客即時觸發 API**，必須在後端定時快取。
- **自訂事件參數必須先註冊 Custom Dimension**：例如 `funcUse` 的 `funcName`、`checkCourse` 的 `action`，若未在 GA4 後台建立對應 Custom Dimension，Data API 無法按該參數拆維度查詢（且建立前的歷史資料通常不會回溯）。
- **資料保留期**：GA4 探索／事件級保留期預設 2 個月（建議在 GA4 後台調至上限 14 個月）。

---

## 2. Google Analytics Admin API

- **服務名稱**：`analyticsadmin.googleapis.com`
- **適用場景**：盤點帳號與 Property ID、列出 iOS / Android / Web Data Streams、同步檢查或批次管理 Custom Dimensions 與 Key Events。
- **官方 SDK**：
  - Python：`pip install google-analytics-admin`
  - Node.js：`pnpm add @google-analytics/admin`
- **常用操作**：
  - `list_account_summaries`：快速查出所有可見帳號與 `properties/<ID>`
  - `list_data_streams`：查看 iOS / Android / Web 串流設定與 Measurement ID
  - `list_custom_dimensions` / `list_custom_metrics`：對照前端埋點參數是否已完整註冊
  - `list_key_events`：查看已設定的核心轉換事件

---

## 3. BigQuery API（GA4 原始事件匯出）

- **服務名稱**：`bigquery.googleapis.com`
- **適用場景**：無抽樣原始事件分析、查詢未註冊 Custom Dimension 的任意 `event_params`、長期歷史留存（超過 14 個月）、使用者行為路徑與留存佇列（Cohort）、與後端業務資料關聯。
- **官方 SDK / CLI**：
  - Python：`pip install google-cloud-bigquery`
  - Node.js：`pnpm add @google-cloud/bigquery`
  - CLI：`bq query --use_legacy_sql=false --format=json "..."`

### 啟用前提與費用護欄

1. 在 Firebase Console（整合 → BigQuery）或 GA4 Admin（BigQuery Links）將 `<GCP_PROJECT_ID>` 綁定至 BigQuery，勾選 **Daily export**（免費版每日上限 100 萬事件）。
2. **不會回溯舊資料**：匯出僅從綁定成功當天起產生 `analytics_<PROPERTY_ID>.events_YYYYMMDD`。
3. **Sandbox 60 天自動過期提醒**：未綁定結算帳號的 BigQuery Sandbox 資料表會在 **60 天後自動刪除**；升級標準結算專案後，每月仍享有 **10 GB 儲存 + 1 TB 查詢**免費額度。
4. **查詢安全上限**：程式化查詢務必指定日期分區範圍（`_TABLE_SUFFIX BETWEEN ...`）並設定 `maximum_bytes_billed`，避免全表掃描產生意外費用。

### SQL 查詢範例（統計各功能點擊 `funcUse.funcName`）

```sql
SELECT
  (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'funcName') AS func_name,
  COUNT(*) AS event_count,
  COUNT(DISTINCT user_pseudo_id) AS unique_users
FROM
  `<GCP_PROJECT_ID>.analytics_<GA4_PROPERTY_ID>.events_*`
WHERE
  _TABLE_SUFFIX BETWEEN FORMAT_DATE('%Y%m%d', DATE_SUB(CURRENT_DATE(), INTERVAL 30 DAY))
                    AND FORMAT_DATE('%Y%m%d', DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY))
  AND event_name = 'funcUse'
GROUP BY
  func_name
ORDER BY
  event_count DESC;
```
