# ARK ALL 行動端流程

| 流程 | 使用時機 | 驗收方式 |
| --- | --- | --- |
| [手機與寬屏視覺一致性](responsive-layout.md) | 共用 UI、列表按壓、視窗大小切換及左右分欄 | Jest、agent-device |
| [選課三分頁與升級回歸](course-plan.md) | 計劃、搵課、課表、課程目錄換學期、歷史封存、導入及本機儲存 | `pnpm test:course`、agent-device、Maestro |
| [大按鈕與操作回饋](action-buttons.md) | 共用按鈕、表單提交、並排確認、分享與更新 | Jest、agent-device |
| [觸覺回饋與滑選刻度](haptics.md) | 一般按壓、氣泡選單、常用服務與發帖圖片排序、百科索引 | Jest、agent-device、真機手感 |
| [底部面板手勢](action-sheet.md) | ActionSheet、內層列表捲動、下拉收起、鍵盤及預覽區手勢 | agent-device |
| [捲動頂欄柔化](scroll-edge.md) | 新增懸浮頂欄、修改列表取樣、模糊或漸變 | Jest、agent-device |
| [捲動指示器](scroll-indicator.md) | 抓手位置、固定搜尋列、狀態欄、底欄與分欄間距 | 原始碼篩查、agent-device 錄影 |
| [冷啟動、主分頁與卡片轉場](navigation.md) | 升級 Expo、React Navigation 或改動主分頁、卡片頂欄與安全區 | agent-device |
| [外部課程分享連結](course-link.md) | 改動 App 連結、域名關聯或課程詳情路由 | agent-device 與外部連結 |
| [Harbor 登入及回跳](harbor-login.md) | 改動授權、主機取址、代理或正式版回跳 | Jest、匿名跳轉及裝置登入 |
| [Harbor 通知直達與未讀同步](harbor-push-read.md) | 推送直達、收件匣、私聊已讀、審核隊列及角標 | Jest、本機測試帳號、裝置通知 |
| [Harbor 與方舟百科帖子](harbor-wiki.md) | 改動 `HarborTopicDetail`、方舟百科正文或章節導航 | agent-device Deep Link 直達 |
| [校巴地圖和到站面板](campus-bus.md) | 改動地圖、面板、深色模式或寬屏佈局 | agent-device |
| [更新提醒](app-update.md) | 改動首頁更新膠囊、更新彈窗或版本預覽 | agent-device 與 App 內的更新測試工具 |
| [iOS 評價邀請](store-review.md) | 改動 App Store 評分入口、活躍天數、冷卻或邀請時機 | Jest、iOS 開發版及真機 |
| [通知設定](notification-preferences.md) | 改動通知目錄、單項訂閱、公告及論壇投遞 | 本機沙盒、Jest、Django、agent-device |
| [頁面瀏覽與事件埋點](analytics-screen-view.md) | 改動導覽路由、Firebase 埋點、外鏈入口或寬屏分欄 | Jest 與 Firebase DebugView |
