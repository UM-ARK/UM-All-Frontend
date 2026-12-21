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
| `course_timetable_action` | 課表按鈕點擊。`entry_source` 為 `empty`（`import`、`add`、`replay`）、`fab`（`add`、`search`）或 `import`／`reimport`（`siweb`、`siapp`、`paste`、`confirm`、`close`），括號內為 `action`，不代表操作成功 |
| `course_timetable_action`（`manual`） | 手動加課，`entry_source` 為 `manual`，`action` 為 `available_only`、`show_all` 或 `drop`（點擊 Drop，尚未確認移除） |
| `course_more_menu_open` / `course_more_menu_action` | 打開選課選單及點擊操作，保留 `entry_source` 及原有 `action`，新增 `add`、`import`、`search` |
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
| `harbor_search` / `harbor_search_result_click` | 論壇搜尋與結果點擊（`result_tab`、結果數用 bucket；不上報原始搜尋詞） |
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
| `clickEvent` | 點擊推薦卡／活動卡（`content_type`、`source`、`in_feed`；不再上報原始標題） |
| `share` | 通用分享動作（`method`、`content_type`、`source`、`outcome`；Android 系統分享為 `attempted`） |

---

## 6. 近期互動埋點（推薦、搜尋、討論、百科、服務頁）

所有事件參數只使用低基數 enum／boolean／bucket，不上報原始搜尋詞、標題、URL、topicId 或個人資料。

### 6.1 資訊推薦與推送

| 事件名稱 | 說明 |
| --- | --- |
| `campus_feed_impression` | 推薦卡前景連續可見 1 秒曝光（`content_type`、`feed_reason`、`has_feed_signal`、`position_bucket`） |
| `campus_feed_read` | 校園內容首次標記已讀（`content_type`；不限推薦流入口） |
| `campus_feed_update_prompt_click` | 點擊更新提示／回到頂部刷新（`trigger`、`pending_count_bucket`） |
| `campus_feed_refresh` | 推薦頁刷新（`trigger`: `pull` / `expired`） |
| `campus_digest_open` | 推薦頁實際取走摘要 keys 時記一次（`entry`: `push` / `foreground`） |

### 6.2 全域搜索與 Harbor 搜尋

| 事件名稱 | 說明 |
| --- | --- |
| `campus_search_submit` | 鍵盤提交全域搜尋（`scope`、`query_length_bucket`） |
| `campus_search` | 全域搜尋遠端結果完成（`scope`、`has_error`、`zero_results` 僅在無錯誤時為 1、各組結果數 bucket） |
| `campus_search_scope_change` | 切換搜尋範圍（`scope`） |
| `campus_search_history` | 搜尋歷史操作（`action`: `open` / `remove` / `clear`） |
| `campus_search_result_click` | 點擊活動／組織／論壇結果（`result_type`、`scope`） |
| `harbor_search_tab` | Harbor 搜尋分頁切換（`result_tab`、`has_searched`） |
| `harbor_search_history` | Harbor 搜尋歷史（`action`: `open` / `remove` / `clear`） |
| `harbor_search_filter` | Harbor 搜尋重設篩選（`action`: `reset`） |

### 6.3 活動討論與方舟百科

| 事件名稱 | 說明 |
| --- | --- |
| `um_event_discussion_action` | 澳大活動討論（`compose_open` 僅在真正打開編輯器時；`compose_blocked`／`open_topic`；`entry`、`has_topic`、`has_replies`、`has_ark_event_id`、`is_first_discussion`、`outcome`） |
| `harbor_composer_open` | 補充 `context`（`um_event` / `topic_reply` / `new_topic` / `edit`）與 `is_first_discussion` |
| `harbor_operation` | 論壇用戶操作；`composer_submit`／`composer_finalize` 帶 `context` 與 `is_first_discussion`。背景載入（活動討論 meta／preview、百科歷史）不上報 |
| `harbor_wiki_action` | 百科功能使用（`open_directory`、`open_index`） |
| `harbor_topic_action` | 活動快照展開／收起（`action: toggle_snapshot`、`expanded`、`source: um_event`） |
| `wiki_search` | 原生 ArkWiki 搜尋（`surface`、`source`、`query_length_bucket`、`result_count_bucket`、`zero_results`） |
| `wiki_search_result_click` | 原生 ArkWiki 搜尋結果點擊（`index_bucket`） |
| `wiki_article_action` | 原生 ArkWiki 條目工具（`share` / `edit` / `history` / `open_browser`）；瀏覽本身走 `screen_view` |
| `wiki_home_action` | 原生 ArkWiki 首頁功能（`random_article`、`open_search`、`open_web_contrib`） |

### 6.4 分享、服務頁與我的

| 事件名稱 | 說明 |
| --- | --- |
| `share_sheet_open` | 開啟通用分享面板（`content_type`、`source`） |
| `share` | 通用分享結果（`method`、`content_type`、`source`、`outcome`；Android 系統分享為 `attempted`，iOS 才分 `success`／`cancel`） |
| `bus_interaction` | 巴士功能使用（`stats_open`、`open_map`）；站點切換等不上報 |
| `features_calendar_action` | 服務頁校曆搜尋跳轉（`search_jump`）；月份滑動／選日不上報 |
| `local_course_inspector` | 課程懸浮窗開啟／分享（`open`、`share`） |
| `harbor_login_consent` | Harbor 登入入口與同意彈窗（`action`、`source`） |
| `harbor_account_setting` | Harbor 帳戶設定操作（`action`、`enabled`、`outcome`） |
| `harbor_profile_action` | Harbor 個人頁操作（`action`、`outcome`） |
| `harbor_inbox_action` | Harbor 收件匣功能（`mark_all_read`、`filter_change`）；單則點擊走 Harbor 自身統計 |

---

## 7. 適合後續展示的核心指標建議

- **整體活躍**：DAU / WAU / MAU、`client`（web / ios / android）與內建 `platform` 佔比、App 版本分佈（`appVersion`）。
- **模組熱度**：各主分頁 `screen_view` 排行、服務頁 `funcUse`（按 `funcName` 排行，例如校巴、停車場、餐飲、Moodle）。
- **選課季高峰**：`CourseSearch` / `CourseTimetable` 瀏覽與 `course_timetable_add` / `course_timetable_export` 趨勢曲線（適合做學期回顧圖表）。
- **社群與協作**：Harbor 互動趨勢、`team_schedule_create` → `team_schedule_join` → `team_schedule_availability_save` 轉換漏斗。
