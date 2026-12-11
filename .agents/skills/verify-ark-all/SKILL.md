---
name: verify-ark-all
description: 在 iOS 或 Android 模擬器驗收 ARK ALL 行動端的啟動與分頁、搵課與課表、課程分享連結、校巴、更新提醒及埋點。當使用者要求跑特定流程、檢查改動或取證時使用。
---

# 驗收 ARK ALL 行動端

先讀 [流程索引](features/README.md)，只執行這次獲授權的流程。端到端測試操作已安裝的 `one.umall`。純資料與邏輯邊界沿用 Jest。

## 啟動

- 優先沿用 Device Hub 已開的模擬器和對應工作分支的 App。記下平台、機型、系統版本及 build 來源。若同一平台開了多台，指定 UDID 或 Android 裝置 ID。
- 需要本地建置時，iPhone 用 `pnpm iosNew`，iPad 用 `pnpm iosBig`，Android 用 `pnpm android`。若已安裝的開發版需要 Metro，沿用相同 checkout 的 Metro，或從該 checkout 執行 `pnpm start`。
- 先看 App 是否已到資訊首頁或指定流程的入口。若畫面是開發者啟動畫面或連線錯誤，先修正 build 或 Metro 來源，再執行流程。

## 裝置與證據

- 用 `agent-device open one.umall --platform ios --udid "$sim_udid" --foreground` 接上 iOS。Android 用 `--platform android`，同樣指定裝置。
- 以 `agent-device snapshot -i` 讀可見標籤和當前 ref。操作用 `agent-device click '<ref>' --settle`。只有在要判斷裁切、間距、顏色或手勢時才截圖或錄影。
- 每台模擬器同一時間只交給一個測試工具。Maestro 流程結束後才繼續用 agent-device 操作同一台。
- 開始前用 `mktemp -d /tmp/ark-all-verification.XXXXXX` 建立證據目錄。將截圖、錄影或 Maestro 的 `--debug-output` 指向該目錄，保留出錯畫面與步驟輸出。
- 結果交代實際入口、平台及可見結果。缺少原生程式、外部連線、已知資料或適合的裝置時，記下嘗試過的入口和影響。

## 收尾

將測試加入的班別、開啟的更新預覽和臨時主題改回原狀。沿用使用者已開的模擬器時，結束 agent-device 工作階段後保留模擬器。僅關閉本次自行啟動的服務或裝置，保留證據目錄。
