# ARK ALL 埋點事件詞典

本文件盤點前端專案中透過 `logToFirebase` / `logScreenViewToFirebase` 上報的主要事件，供查詢 GA4 / BigQuery、註冊 Custom Dimensions 及規劃數據展示看板時對照。

- 統一入口：`src/utils/firebaseAnalytics.js`
- 導覽頁面映射：`src/utils/navigationAnalytics.js`
- Web 端：`src/web-stubs/firebase-analytics.js` 以 Firebase JS SDK 接到同一個 GA4 Property；每筆事件與使用者屬性都帶 `client`（`web` / `ios` / `android`）。GA4 內建 `platform` 也會是 Web / iOS / Android。請在 GA4 後台把 `client` 註冊為**事件範圍**與**使用者範圍** Custom Dimension，才能按來源拆報表。

---

## 1. 頁面瀏覽（`screen_view`）

由根導覽器自動去重上報（原生自動上報已關閉），參數固定為 `screen_name` 與 `screen_class`（上限 100 字元）。

| 標準 `screen_name` | 對應頁面／分頁 |
| --- | --- |
| `InfoHome` / `InfoEvent` / `InfoClub` / `InfoNews` | 資訊模組四個子頁（PagerView） |
| `HarborHome` | ARK Harbor 論壇首頁 |
| `CourseSearch` / `CourseTimetable` / `CourseSplit` | 選課搵課、課表模擬、寬屏左右分欄 |
| `FeaturesHome` | 服務頁主列表 |
| `MyHome` | 我的分頁 |
| `HomeSearch` | 校內搜尋頁 |

---

## 2. 選課與課表模組

| 事件名稱 | 說明 |
| --- | --- |
| `checkCourse` | 查看課程詳情／操作選單（已自動濾除高基數 `profName`） |
| `course_detail_view` | 檢視課程詳情 |
| `course_section_view` | 檢視課程分班資訊 |
| `course_timetable_add` | 加入模擬課表 |
| `course_timetable_share_open` | 開啟課表分享面板 |
| `course_timetable_export` | 匯出課表 |
| `checkCourseReplacement` / `replaceCourse` | 課程替換相關互動 |

---

## 3. ARK Harbor 論壇模組

| 事件名稱 | 說明 |
| --- | --- |
| `clickHarbor` | 點擊論壇入口 |
| `harbor_feed_view` | 瀏覽論壇資訊流 |
| `harbor_operation` | 論壇核心互動操作（封裝於 `src/utils/harbor/harborAnalytics.js`） |
| `harbor_composer_open` / `harbor_draft` | 開啟發帖編輯器與草稿互動 |
| `harbor_search` / `harbor_search_result_click` | 論壇搜尋與結果點擊 |
| `harbor_drawer_category` / `harbor_drawer_chat` / `harbor_drawer_my` | 論壇側欄導覽切換 |
| `harbor_course_card_click` | 點擊帖子內嵌入的課程卡片 |

---

## 4. 組隊排班（TeamSchedule）模組

| 事件名稱 | 說明 |
| --- | --- |
| `team_schedule_feature_view` / `team_schedule_intro_view` | 進入組隊排班功能或介紹頁 |
| `team_schedule_create` / `team_schedule_update` / `team_schedule_delete` | 建立、編輯、刪除排班 |
| `team_schedule_join` / `team_schedule_leave` | 加入或退出排班 |
| `team_schedule_detail_view` / `team_schedule_availability_save` / `team_schedule_status_change` | 檢視詳情、儲存空閒時間、切換狀態 |
| `team_schedule_invite_share_open` / `team_schedule_invite_link_copy` / `team_schedule_invite_system_share_open` / `team_schedule_invite_status` / `team_schedule_invite_rotate` | 邀請連結分享、複製、開關與重置 |
| `team_timetable_view` / `team_timetable_share` / `team_timetable_stop` | 檢視、共享與停止共享隊伍課表 |

---

## 5. 通用互動與功能點擊

| 事件名稱 | 說明 |
| --- | --- |
| `funcUse` | 服務功能與外部連結點擊（常用參數 `funcName`，如 `moodle`、`harbor_web`、`harbor_new` 等） |
| `clickEvent` | 點擊校園活動項目 |
| `share` | 通用分享動作 |

---

## 6. 適合後續展示的核心指標建議

- **整體活躍**：DAU / WAU / MAU、`client`（web / ios / android）與內建 `platform` 佔比、App 版本分佈（`appVersion`）。
- **模組熱度**：各主分頁 `screen_view` 排行、服務頁 `funcUse`（按 `funcName` 排行，例如校巴、停車場、餐飲、Moodle）。
- **選課季高峰**：`CourseSearch` / `CourseTimetable` 瀏覽與 `course_timetable_add` / `course_timetable_export` 趨勢曲線（適合做學期回顧圖表）。
- **社群與協作**：Harbor 互動趨勢、`team_schedule_create` → `team_schedule_join` → `team_schedule_availability_save` 轉換漏斗。
