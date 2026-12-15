# 領域規範（i18n、API／錯誤回饋、埋點與資料）

## 一、國際化（i18n）

- 語言檔：`src/i18n/en-us.json`（`en`）與 `src/i18n/zh-hk.js`（`tc`，`fallbackLng`；缺 key 時直接顯示 key 本身）；命名空間清單見 `src/i18n/i18n.js`。
- **新 key 一律優先用港澳繁體中文**（避免新增英文 key）。
- **避免冗餘 identity map**：若繁中文案與 key 相同，**只寫 `en-us.json` 的英文譯文，勿改動 `zh-hk.js`**；僅當繁中文案異於 key 或沿用歷史英文 key（如 `setting` 命名空間）時，才同步補寫 `zh-hk.js`。

## 二、API、資料與錯誤回饋

- 端點常數集中於 `src/utils/pathMap.js`：`SCHEDULING_BASE_URI` 等 v2 端點直接基於 `API_HOST`，不可拼接含 `/api/` 的 `BASE_URI`。
- 課程目錄統一走 `src/utils/checkCoursesKits.js` 與 `src/utils/courseProgramme.js`，禁止直接覆寫 `ARK_CourseCatalog_*` 儲存鍵；敏感憑證用 `expo-secure-store`，一般持久化走 `src/utils/storageKits.js`。
- **使用者可見錯誤必須回饋**：使用者觸發的網路請求或持久化操作失敗時，須透過 `Alert.alert` 或 `Toast.show` 顯示清楚的 i18n 繁中提示，不可靜默吞錯；背景靜默刷新（如啟動檢查更新）則不打擾使用者。

## 三、Firebase Analytics 埋點語意

- 路由頁面瀏覽（`screen_view`）已由 `src/utils/navigationAnalytics.js` 自動上報；新增平台分流包裝路由時須同步更新 `ROUTE_SCREEN_NAME_MAP`／`DELEGATED_SCREEN_ROUTES`。
- 僅對 React Navigation 感知不到的非路由子視圖（如 `PagerView` 分頁、寬屏分欄子頁）才可於白名單內手動呼叫 `logScreenViewToFirebase`，且**必須具備 focus／去重保護**，禁止在 `useEffect(..., [])` 無條件打點。
- **外鏈與互動**：透過 `openLink` 開啟外部網頁／InAppBrowser 屬互動行為，一律走 `logToFirebase('funcUse', ...)`，**不可記為 `screen_view`**。
- **隱私與基數上限**：禁止將高基數或個人／原始內容（教授姓名 `profName`、原始搜尋詞、無上限標題、`topicId` 等）放進 `screen_name` 或未控管事件參數；`screen_name` 與 `screen_class` 須同時傳入且 ≤ 100 字元。
- **來源標記**：`client` 由 `logToFirebase` 強制寫入（`web` / `ios` / `android`），呼叫端不得覆蓋或省略。

## 四、命名與新檔匯入

- 元件／頁面用 `PascalCase`，函式／變數用 `camelCase`，常數用 `UPPER_SNAKE_CASE`；一律用相對路徑匯入。
- 新建檔案建議匯入順序：React／React Native → 第三方套件 → 本地模組（既有檔案依 `AGENTS.md` 不重排）。
