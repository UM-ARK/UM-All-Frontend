# 通知設定

只在要求驗收時執行。App 使用 8019 沙盒帳戶 1。自動測試另用隔離紀錄，不需要登入正式 Harbor、註冊真實裝置或發送 Expo 推送。

## 準備及工具

1. 沿用本地 MongoDB 27028 和沙盒。若未啟動，在相鄰 UM-All-Backend 執行 `sh api/um_events/sandbox.sh serve`。修改後端後要重啟，服務使用 `--noreload`。
2. 在前端根目錄執行 `sh scripts/verify-notification-preferences.sh doctor`。記錄初始開關。若尚未建立帳戶，在後端執行 `sh api/um_events/sandbox.sh sandbox_user --user 1`。保留已有的已讀、通知及排程。
3. `sh scripts/verify-notification-preferences.sh test` 執行前端及 Django 回歸，可在未開 8019 時使用。省略參數會先執行 doctor 再跑測試。Django 須實際執行通知偏好測試，全部跳過不算通過。
4. 使用沙盒 Metro。其他開發工作佔用 8081 時，在前端執行 `EXPO_PUBLIC_CAMPUS_SANDBOX=1 EXPO_OFFLINE=1 node_modules/.bin/expo start --port 8093 --localhost`。使用 Device 面板提供的綁定指令開啟 `open one.umall --relaunch --metro-port 8093`。

## 模擬器驗收

- 未登入 Harbor 時，從「我的 → 設置」進入，通知入口應在課程與應用之間。進入後用 `snapshot -i` 比對 doctor 的兩組標題、開關數量和選取狀態。切換時選 switch 的最新 ref，避免點到同名文字。
- 分別切換「教職員公告」和「私訊及聊天」。返回再進入，用 doctor 確認只有兩項變化。確認 Harbor 精選話題與論壇互動分開，學生與教職員開關互不影響。
- 僅在獨佔且可重啟的測試服務上演練失敗。在詳情頁暫停本次啟動的 8019，切換一項應出現儲存失敗提示並保持原值。離開再進入應可重試。恢復服務，按「重試」後重讀正確狀態。
- 將本次更改的項目逐一還原，重進頁面並用 doctor 對照初始開關。保留設定入口、成功重讀及失敗提示截圖。區分 API、模擬投遞、App 操作與未驗收的正式推送。
