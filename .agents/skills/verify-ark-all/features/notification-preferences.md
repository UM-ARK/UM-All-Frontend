# 通知設定

只在要求驗收時執行。App 使用 8019 沙盒帳戶 1。自動測試另用隔離紀錄，不需要登入正式 Harbor、註冊真實裝置或發送 Expo 推送。

## 準備及工具

1. 沿用本地 MongoDB 27028 和沙盒。若未啟動，在相鄰 UM-All-Backend 執行 `sh api/um_events/sandbox.sh serve`。修改後端後要重啟，服務使用 `--noreload`。
2. 在前端根目錄執行 `sh scripts/verify-notification-preferences.sh doctor`。記錄初始開關。若尚未建立帳戶，在後端執行 `sh api/um_events/sandbox.sh sandbox_user --user 1`。保留已有的已讀、通知及排程。
3. `sh scripts/verify-notification-preferences.sh test` 執行前端及 Django 回歸，可在未開 8019 時使用。省略參數會先執行 doctor 再跑測試。Django 須實際執行通知偏好測試，全部跳過不算通過。
4. 在前端執行 `pnpm start:sandbox`（預設 8082）。使用 Device 面板提供的綁定指令開啟 `open one.umall --relaunch --metro-port 8082`。指定其他埠時兩邊要一致，遇到版本不符按 rn-debugging 的 Worklets 流程處理。

## 模擬器驗收

- 未登入 Harbor 時，從「我的 → 設置」進入，通知入口應在課程與應用之間。進入後用 `snapshot -i` 比對 doctor 的兩組標題、開關數量和選取狀態。切換時選 switch 的最新 ref，避免點到同名文字。
- 分別切換「教職員公告」和「私訊及聊天」。返回再進入，用 doctor 確認只有兩項變化。確認 Harbor 精選話題與論壇互動分開，學生與教職員開關互不影響。
- 僅在獨佔且可重啟的測試服務上演練失敗。在詳情頁暫停本次啟動的 8019，切換一項應出現儲存失敗提示並保持原值。離開再進入應可重試。恢復服務，按「重試」後重讀正確狀態。
- 將本次更改的項目逐一還原，重進頁面並用 doctor 對照初始開關。保留設定入口、成功重讀及失敗提示截圖。區分 API、模擬投遞、App 操作與未驗收的正式推送。

## 點擊系統通知（iOS 及 Android）

1. 沿用上面的 doctor、8019、8082 及本機 Harbor。兩端分別確認「我的」顯示的本機帳號，記下各自的數字 ID。只使用本機測試資料。腳本透過相鄰 UM-All-Backend 的 local.sh 暫存帳戶 1 的通知，App 每 15 秒在前景讀取，經 Expo 本機通知走正式點擊監聽。這不涵蓋遠端投遞。
2. 在前端執行 `python3 scripts/verify-notification-taps.py harbor-review-legacy <案件ID>`。允許模擬器通知，按隨機尾碼辨識本輪通知。從另一頁打開系統通知中心，Android 展開通知組後點指定項目，iOS 向右掃該通知並打開。勿用 Deep Link 代替。已登入時應進消息中心。下拉刷新並切換全部／未讀，確認有內容或正確空狀態。若載入失敗，查看本機 NotificationsController 的錯誤，新版不接受 offset，首頁亦然。
3. 執行 `python3 scripts/verify-notification-taps.py harbor-review <案件ID> --harbor-user <收件人ID>`。同帳號應請求 /review/<案件ID>.json。使用有權限的本機帳號確認案件內容，不執行審核動作。普通會員 403 後退回只能證明路由，不能算內容通過。不同帳號應提示登入，不應顯示案件。兩端帳號不同時分輪放入通知。
4. 執行 `python3 scripts/verify-notification-taps.py campus-topic <公開話題ID>`，兩端確認標題與內文。亦可選 um-event、ark-event、um-bulletin。逐案記錄平台、通知尾碼、目標、實際畫面及失敗階段。
5. 結束或中斷時執行 `python3 scripts/verify-notification-taps.py restore` 還原原通知。若收件槽已由其他流程更新，保留新內容。
