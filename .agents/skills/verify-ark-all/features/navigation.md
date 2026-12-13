# 冷啟動與主分頁

停止後重新啟動 App，五個主分頁可到達，從服務子頁能返回。

## 涵蓋行為

冷啟動、切換五個主分頁、推入及返回服務子頁。

## 使用入口

從系統啟動 ARK ALL。依序打開資訊、論壇、選課、服務、我的。

## 用 agent-device 驗收

- 用 `agent-device open one.umall --platform ios --udid "$sim_udid" --relaunch` 冷啟動（若已由 `device_open` 綁定裝置，直接沿用其回傳的 `agent-device` 指令）。Android 使用 `--platform android` 和該裝置 ID。
- 以介面樹找到各分頁，用 `agent-device click '<ref>' --settle` 逐一點擊。每次確認新頁面內容出現，例如選課的「搵課／課表」、服務的「校園巴士」。
- 在服務分頁點「校園巴士」，確認進入後用畫面上的返回鍵回到服務頁。記錄成功到達的頁面及任何卡住的步驟。

## 容易踩坑的地方

iPhone、iPad 和 Android 的分頁入口外觀可能不同。論壇首頁若遇到網絡錯誤，分開記錄分頁是否進得去和遠端資料是否載入。
