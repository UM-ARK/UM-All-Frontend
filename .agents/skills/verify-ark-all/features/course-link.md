# 外部課程分享連結

從 App 外開課程分享連結應到達指定課程詳情，冷啟動和暖啟動各覆蓋一次。

## 涵蓋行為

系統接收連結、把 App 帶到前景，並在課程詳情顯示正確課號及名稱。

## 使用入口

在課程詳情選「分享」，取得 `https://umall.one/app/course/<課號>`。從 App 以外的環境點該網址。

## 用 agent-device 驗收

- 使用目前目錄中找得到的課號。冷啟動可先 `agent-device close one.umall`（結束工作階段並關閉 App），再用 `agent-device open "one.umall://app/course/ACCT3006"` 直達測 App 路由。
- 暖啟動可在 App 開啟狀態下先執行 `agent-device home` 退到桌面，再執行 `agent-device open "one.umall://app/course/ACCT3006"` 並以 `agent-device snapshot -i` 確認課號和名稱。記錄冷、暖兩次的結果。
- 改的是域名或原生關聯設定時，另外從系統備忘錄、訊息或合適的外部入口點實際 HTTPS 分享連結，確認作業系統把 App 喚起。
- 若同時改動共用 Deep Link 解析（`src/utils/appLinks.js`），一併抽測其餘路由族：`club/<id>`、`event/<id>`、`harbor/topic/<topicId>`、`team/<eventId>`。

## 容易踩坑的地方

自訂 scheme 測的是 App 收到連結後的路由。HTTPS 連結是否導入 App 需要另看作業系統、域名關聯與安裝的 build。
