# ARK ALL 前端專案指引

## 產品定位與語氣

- **ARK ALL** 是澳門大學（UM）開源一站式校園生活應用，涵蓋 iOS／iPadOS、Android 與 Web（`https://umall.one/webAPP/`，免安裝輕量 3 Tab 版，不含論壇／Wiki／推送）。
- 介面與程式碼註釋一律使用親切精簡的**港澳繁體中文**（如「搵課」「選課」「課表」「校巴」），避免簡體字或生硬機翻（技術術語、品牌名、API 原文除外）。

## 編輯規則（最高優先級）

- 保留每個檔案現有的縮排（JS 為 4 空格）、空格、換行與風格；只做完成任務所需的最小範圍 patch。
- 禁止順手重排 import、改引號／逗號、排序 object／JSON keys，或未經要求執行 Prettier／`eslint --fix` 等會改寫格式的 formatter。
- 禁止整個檔案重寫；修改 JSON、YAML、i18n 只能局部修改，不得 parse 後重新 serialize。
- 不得改動無關內容或復原使用者原有修改；若無法在不改變既有格式下完成，先停止並說明。

## 核心設計與領域護欄（機器無法完全攔截的判斷）

- **捲動頂欄**：內容會捲到固定頂欄下方時，優先用 `src/components/TopScrollEdgeBackdrop.js` 的 `ScrollEdgeContent` 包住捲動區，每欄獨立取樣。固定按鈕留在外面。分開渲染時見 `.agents/rules/ui-layout-design.md`，勿以液態玻璃支援狀態決定是否柔化。
- **下拉刷新**：統一用 `src/components/TideRefresh.js` 的 `TideFlashList`、`TideAnimatedFlashList`、`TideSectionList` 或 `TideScrollView`。勿另接 `RefreshControl` 或列表內建刷新。`onRefresh` 須回傳實際請求的 Promise，只有成功更新才回傳 `true`。初載、分頁和手動刷新按鈕各自保留。
- **篩選與分段切換**：選課頁的小型文字篩選（如搵課 CMRE／GE）複用 `CourseFilterChip`；頁內滑塊式分段切換用 `SegmentedTabControl`（計劃修讀狀態用 `inset medium fullWidth`），導覽列用 `NativeHeaderSegmentControl`。勿逐頁自製選中樣式。
- **大按鈕**：表單提交、底部面板及並排確認用 `SheetActionButton`。同一組最多一個實心主操作，次要、取消及破壞性操作按 `.agents/rules/ui-layout-design.md` 選 `variant`。勿在頁面另寫膠囊樣式或重複觸發輕觸回饋。
- **主題與排版**：顏色全取 `useTheme()`（`src/components/ThemeContext.js`），日常容器用 `theme.tonal` 淺底配原色前景，跨平台陰影用 `theme.viewShadow`（勿手寫 `shadowColor`/`elevation`），文字套 `uiStyle.defaultText` 與 `scale()`。
- **按壓、觸覺與動效**：一般按壓用 `ScalePressable`，預設不震動（禁按下鋪淺藍底）。長按、拖曳、索引預覽開始時及重要提交結果確定時各回饋一次。手指連續滑選、排序換位或切換預覽章節時，才可用 `trigger` 的限頻刻度，詳見[觸覺規範](.agents/rules/ui-layout-design.md#三觸覺回饋語意trigger)。Modal 轉場與程式化捲動須尊重 `useAppReducedMotion()`。
- **液態玻璃**：每頁只點綴 2–4 個懸浮點（如導覽列、Tabbar、FAB），`isLiquidGlassSupported` 為 `false` 時須手動提供實色／`theme.glass` 與 `theme.viewShadow` 降級。
- **寬屏響應式**：用 `useWindowSizeClass()`（`isExpanded`、`WIDE_CONTENT_MAX_WIDTH`）按可用空間調整佈局，同一內容的視覺樣式、按壓回饋及動效與手機版一致。禁止自寫 `width >= 768` 等魔法斷點或為排版分叉 `.web.js`。
- **列表與鍵盤**：新增或重構動態內容列表（如重要日期、搜尋結果、公告）一律用 `@shopify/flash-list` 的 `FlashList`，每個項目獨立交給 `renderItem`。即使目前資料少，也不可用 `ScrollView` 配 `.map()` 一次渲染整份列表。`.map()` 可用於整理資料或渲染列內固定欄位。含輸入框時，列表用 `renderScrollComponent={KeyboardAwareScrollView}`（參考 `ImportantDatesPanel.js`），一般表單用 `KeyboardAwareScrollView`。
- **i18n**：新 key 優先用港澳繁中；繁中文案即 key 時**只寫 `src/i18n/en-us.json`**，勿在 `zh-hk.js` 新增 identity map。
- **外鏈、埋點與錯誤**：外鏈統一走 `openLink` 並以 `logToFirebase('funcUse', ...)` 記錄（不可記為 `screen_view`，禁放高基數／個人字串）；使用者觸發的請求或持久化失敗須清楚回饋（`Alert`/`Toast`＋狀態回滾，勿靜默吞錯）。
- **Harbor 通知直達**：詳情頁可能先於列表開啟。改動推送、已讀或審核時，按[通知直達與未讀同步](.agents/skills/verify-ark-all/features/harbor-push-read.md)補行為測試，涵蓋首次返回和舊請求遲到。收件匣通知、私聊訊息及待審案件分開計算，查看案件不可扣減待審數。

## 驗證與自動化守門

- 日常 `pnpm start` 使用正式資料。AI Agent 聯測校園動態、組織和 Harbor 時用 `pnpm start:local`（模擬器和真機通用，只限可信私人網絡）及本機測試帳號，不要改寫日常 `.env.local` 或沿用連正式站的 Metro 做測試。沙盒只切換測試服務，不應用來決定一般功能是否顯示。

- 常用腳本見 `package.json`；執行 Jest 須加 `--watchman=false`：`pnpm exec jest <測試檔> --watchman=false`。
- 元件、匯入、硬編碼色值、`Dimensions.get`、`zh-hk.js` identity map、埋點與設定守門均由 `.eslintrc.js`、`src/utils/__tests__/codeConventions.test.js` 與 `src/utils/__tests__/analyticsConventions.test.js` 強制驗證。

## 必須先與使用者確認的邊界

- **Expo CNG 套件安全**：嚴禁未經明確同意修改 `node_modules/**` 或新增／執行 patch（優先用 `app.json`、`plugins/` Config Plugin 或 JS wrapper）。
- **視覺／架構大改與部署**：新增／修改主題配色、整頁資訊架構重構前先討論；執行 Web 部署同步前先確認。

## 按需讀取（依任務類型載入，勿一次全量讀入）

| 任務情境 | 檔案 |
| --- | --- |
| UI 設計細節、Tonal 層級、液態玻璃、觸覺語意、寬屏殼子分流與 `.web.js` 邊界 | `.agents/rules/ui-layout-design.md` |
| i18n、API／v2 課程目錄快取、錯誤回饋與 Firebase 埋點細節 | `.agents/rules/domain-conventions.md` |
| Git commit（Gitmoji + 繁中）與合併 PR 保留原作者 | `.agents/skills/git-commit/SKILL.md` |
| 發版更新說明（GitHub Release `【】`＋`•`，App Store 普通 `*`） | `.agents/skills/release-changelog/SKILL.md` |
| Web 版建置與部署至 `umall.one/webAPP/` | `.agents/skills/web-deploy/SKILL.md` |
| 更新澳大校曆、v2 課程目錄、Harbor Emoji、App Icon | `.agents/skills/update-um-data/SKILL.md` |
| 模擬器驗收流程（agent-device／Maestro／DebugView） | `.agents/skills/verify-ark-all/SKILL.md` |
| 底部面板、停靠點切換、搵課預覽回彈及課程詳情拖曳跳位 | `.agents/skills/verify-ark-all/features/action-sheet.md` |
| 觸覺回饋、選單滑選、拖曳換位及索引刻度的測試與真機手感 | `.agents/skills/verify-ark-all/features/haptics.md` |
| RN／Expo CNG 排錯（Watchman、iOS Maven 403、RN Debugger MCP、截圖狀態列） | `.agents/skills/rn-debugging/SKILL.md` |
