---
name: verify-ark-all
description: 在 iOS 或 Android 驗收 ARK ALL 行動端的手機與寬屏視覺一致性、啟動與分頁、卡片轉場與頂部安全區、觸覺回饋與滑選刻度、ActionSheet 捲動及下拉手勢、搵課與課表、課程分享連結、Harbor／方舟百科帖子、校巴、更新提醒、通知設定及埋點。當使用者要求跑特定流程、檢查改動或取證時使用。
---

# 驗收 ARK ALL 行動端

先讀 [流程索引](features/README.md)，只執行這次獲授權的流程。端到端測試操作已安裝的 `one.umall`。純資料與邏輯邊界沿用 Jest。

驗收共用 UI 或響應式佈局時，按[手機與寬屏視覺一致性](features/responsive-layout.md)記錄手機、中等窗口和寬屏分欄的呈現及操作。

長按、滑選、拖曳排序或 Wiki 索引的震動調整，按[觸覺回饋與滑選刻度](features/haptics.md)分別記錄程式觸發、畫面落點和真機手感。

列表抓手位置、懸浮頂欄或底欄間距變動時，按[捲動指示器](features/scroll-indicator.md)分別檢查真正的頂端與底端。

選課、學期切換、課程目錄或排課儲存的驗收從[選課三分頁與升級回歸](features/course-plan.md)開始。分開記錄舊資料升級、寫入失敗及裝置重開的結果。全新安裝加課成功無法涵蓋升級流程。

改動課程面板、停靠點或捲動容器時，按[底部面板手勢](features/action-sheet.md)區分搵課預覽和課卡詳情。前者要從搵課帶入資料，後者要觀察第二次拖曳的起點。只看展開後的截圖會漏掉兩種故障。

## 啟動

- 通知設定聯測先用 `sh scripts/verify-notification-preferences.sh doctor` 讀取 8019 沙盒狀態，再按[通知流程](features/notification-preferences.md)測試。不要用正式推送測試開關。
- 優先沿用 Device Hub 已開的模擬器和對應工作分支的 App。記下平台、機型、系統版本及 build 來源。若同一平台開了多台，指定 UDID 或 Android 裝置 ID。
- 需要本地建置時，iPhone 用 `pnpm iosNew`，iPad 用 `pnpm iosBig`，Android 用 `pnpm android`。若已安裝的開發版需要 Metro，沿用相同 checkout 的 Metro，或從該 checkout 執行 `pnpm start`。
- 先看 App 是否已到資訊首頁或指定流程的入口。若畫面是開發者啟動畫面或連線錯誤，先修正 build 或 Metro 來源，再執行流程。

## 裝置與證據

- 若經 T3 Code Device 面板操作，先呼叫 `device_open` 取得綁定裝置的 `agent-device` 指令；手動指定時，iOS 用 `agent-device open one.umall --platform ios --udid "$sim_udid"`，Android 用 `--platform android` 指定裝置（目前版本不設 `--foreground` 旗標）。
- **特定頁面直達優先**：若驗收目標是指定頁面內部互動（而非從首頁／搜尋點擊進入的導覽路徑本身），優先用 `agent-device open "one.umall://app/..."` 直達，不經 Tabbar 或搜尋逐層點擊：
  - 課程詳情：`one.umall://app/course/<課號>`。驗收[底部面板手勢](features/action-sheet.md)時從搵課卡片進入，連結可能開啟獨立頁。
  - 社團詳情：`one.umall://app/club/<社團編號>`
  - 活動詳情：`one.umall://app/event/<eventId>`
  - Harbor／方舟百科帖子：`one.umall://app/harbor/topic/<topicId>`（可附 `/<postNumber>`）
  - 組隊課表：`one.umall://app/team/<eventId>`（可附 `?invite=<token>`）
- 必須走多步已知 UI 操作時（例如尚無 Deep Link 的校園巴士或更新測試工具）：
  - 單輪驗收優先用 `agent-device batch --steps '...'` 合併步驟；互動後先看回傳 diff，僅在缺少下個目標時才補跑 `agent-device snapshot -i`。
  - 需反覆改碼重測同一前置路徑時，先用 `open ... --save-script <path>.ad`（或 `session save-script`）錄製，之後以 `agent-device replay <path>.ad --keep-session` 零 token 重跑到目標頁再接續驗收（daemon 端需先安裝 `@agent-device/replay`）。
- 捲動找元素優先用 `agent-device scroll down --until <selector>`（不要多次 `scroll down` 配 `snapshot` 輪詢）；等網路／搜尋結果用 `wait text "..."`；`--settle` 只用於 `press|click|fill|longpress|hover|scroll|back`。在沙盒前綴授權環境下，每條 `agent-device` 指令獨立呼叫，勿用 `;`、`&&` 或 `|` 串接。
- 只在要判斷裁切、間距、顏色或手勢時才截圖或錄影；排查 JS 狀態或卡頓優先搭配 `agent-device react-devtools`、`cdp` 與 `logs`。
- 注意 `APP_LINKING` 只解析實際支援的 Deep Link（例如 `harbor/topic/<topicId>` 必須是正整數 ID，不支援標題字串）；目前 App 未接 `react-native-launch-arguments`，不要用 `--launch-args` 猜測自訂跳轉參數。
- 每台模擬器同一時間只交給一個測試工具。Maestro 流程結束後才繼續用 agent-device 操作同一台。
- 開始前用 `mktemp -d /tmp/ark-all-verification.XXXXXX` 建立證據目錄。將截圖、錄影或 Maestro 的 `--debug-output` 指向該目錄，保留出錯畫面與步驟輸出。
- 結果交代實際入口、平台及可見結果。缺少原生程式、外部連線、已知資料或適合的裝置時，記下嘗試過的入口和影響。

## 收尾

將測試加入的班別、開啟的更新預覽和臨時主題改回原狀。沿用使用者已開的模擬器時，結束 agent-device 工作階段後保留模擬器。僅關閉本次自行啟動的服務或裝置，保留證據目錄。
